# 存档版本迁移设计（阶段5局外成长前置）

> 2026-12-12 由稳定观察巡检轮预先评估。阶段5动工前读完本文再改存档代码。

## 现状（阶段4末，v:1）

- 单局存档：`localStorage['dd_save_v1']`，`serialize()` 直接 `JSON.stringify(state)`，state 带 `v: 1`。
- 反序列化：`deserialize()` **硬校验 `s.v === 1`**，然后对新字段逐个补默认值（upgrades/pop/army/castleHp/wave/region/routeChoice/pendingEvent/terrainBias）。
- 最佳成绩：`localStorage['dd_best_v1']`，独立 key。
- 引导标记：`dd_tut_done`；报错日志：`dd_errlog`。

## 风险点（阶段5若不做迁移会踩）

1. **版本号硬等值**：`s.v === 1` 意味着一旦 newState 改写 `v: 2`，所有老档在 deserialize 直接返回 null → 老玩家单局进度全丢。
2. **补丁式兼容不可持续**：字段默认值散落在 deserialize 里，阶段1-4已堆了 9 处；局外成长字段更多，继续堆会难以区分"坏档"和"旧档"。
3. **单局档与跨局数据生命周期不同**：单局档在结算后清除，局外成长（解锁、货币、累计统计）必须独立 key，不能混进 `dd_save_v1`。

## 阶段5落地方案

1. **新增跨局存档 key**：`META_KEY = 'dd_meta_v1'`，结构 `{ v: 1, perks: [], currency: 0, stats: { runs: 0, wins: 0, bestScore: 0 } }`。读写全部走 `loadMeta()/saveMeta()`，与单局存档解耦；单局档损坏/清除不影响 meta。
2. **版本分支替代硬等值**：deserialize 改为
   ```js
   const CUR = 2; // 随版本递增
   if (!s || typeof s.v !== 'number' || s.v < 1 || s.v > CUR) return null;
   while (s.v < CUR) { s = MIGRATIONS[s.v](s); s.v++; } // 每步 try/catch，失败返回 null
   ```
   `MIGRATIONS[1]` = 现有字段补默认值逻辑整体搬入；阶段5新增字段进 `MIGRATIONS[2]`。newState 直接写 `v: CUR`。
3. **迁移测试**：`tests/logic.test.mjs` 加用例——手工构造 v1 档 JSON（含/不含各新字段两种），断言 deserialize 后字段齐全、`v === CUR`；构造 `v: 99` 与烂 JSON，断言返回 null 且不抛异常。
4. **meta 写入时机**：只在结算（gameOver）与解锁变更时写，不在每回合写，避免频繁 localStorage 写放大。
5. **不清档底线**：任何迁移失败时保留原字符串不覆盖（先读后写，写前再校验），宁可回退新局也不吞档。

## 验收口径（阶段5存档项）

- 阶段4老档（v:1）载入后可继续玩，字段自动补齐；
- 结算后重开，meta 数据（货币/解锁/统计）保留；
- 手工灌入损坏 JSON，游戏按无档处理且控制台无未捕获异常。

## 阶段6补充：存档压力测试（2026-12-14）

`node tests/save-stress.mjs`（纯逻辑无 DOM）：模拟 v1 老档迁移 → 阶段5 meta 写入 → 200 轮「开局-游玩-结算-写档」循环，断言：

- `dd_save_v1` / `dd_meta_v1` 200 轮读写零损坏；
- 对局档尺寸有界且不随轮数增长（事件封顶12条生效）、跨局档尺寸稳定；
- 迁移幂等：迁移后再序列化/反序列化结果逐字段一致，v 稳定在当前版本；
- 循环结束后 v1 老档仍可无损迁移（不清档底线），坏档/截断档不抛异常。
