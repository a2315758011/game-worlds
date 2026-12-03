# GAME2-PLAY-LOOP-001 个人试炼系统 — QA 证据

## 结论
- 完成度：100%（核心循环全部实现并实测通过）
- commit：`4fea486`（已推送 main，线上核验通过）
- 单元测试：`node tests/stub-smoke.mjs` → **668 通过, 0 失败**（套件45新增35断言）

## 文件清单
| 文件 | 改动 |
|---|---|
| `dlc/trial.js` | 新增（约190行）：数值表、纯函数、运行时对账、UI（徽章+面板） |
| `dlc/tower-defense/combat.js` | 4个最小挂钩：setMaxHp、setDamageMult（只作用于出生点怪）、killMonster→onKill、spawnFromBlock 阶段难度倍率；**附带修复**动画查找崩溃（见下） |
| `index.html` | 5处接线：trialApi 句柄、playSkill 冷却乘 cdMultLive、combatCtx 暴露、trial.js 导入（大厅+沙盒通用）、主循环 trialTick、资料面板试炼行 |
| `tests/stub-smoke.mjs` | 套件45：35条断言（数值曲线、发奖对账、强化上限、combat 真实模块行为、峡谷隔离、存档独立键） |

## 数值表
- 阶段：5/15/30/50/80 累计击杀 → 奖 50/120/250/450/800 试炼币；难度倍率 1/1.15/1.3/1.5/1.7（封顶1.7）
- 升级：xpNeed(level)=20+40·level（60/100/140…），MAX_LEVEL=20
- 击杀收益：xp=max(8, maxhp/6)，币=5+maxhp/20（史莱姆 hp60 → 10xp+8币）
- 强化：⚔️伤害+10%/级（×1.5封顶）、❤️生命+20/级（200封顶，立即回复差额）、💨冷却-8%/级（-40%封顶）；成本 60/110/180/270/380、50/100/160/240/340、55/105/170/250/360

## 关键修复（既有 bug，非本次引入，但挡住核心循环）
`spawnFromBlock`/`updateRemoteMonster` 的动画查找 `find(n)` 在怪物未配置 `anim.map` 时收到 `undefined`，gltf 内任一命名动画会触发 `n.toLowerCase()` TypeError，被 `.catch` 吞掉 → 怪物永远注册不进 `myMonsters`（干净 main 分支同样复现）。修复：`a.name&&n&&…`（两处）。另注：`combatSpawnOne` 预设 `hinted:true`，导致"模型加载失败"toast 也被抑制，该问题曾长期不可见。

## 测试证据
1. 单元：`node tests/stub-smoke.mjs` → 668/668（含 combat.js 真实模块 setMaxHp/setDamageMult、峡谷隔离、damagePlayer 不碰击杀计数）
2. 沙盒 e2e（真实 Chromium + SwiftShader，本地 8791）：
   - 引导：徽章渲染、面板自动弹出、引导横幅 ✓
   - 战斗：`__tdSpawnOne` 刷怪 → 技能1击杀 → 击杀数/经验/币入账（8杀 → Lv.2、116币含阶段奖50）✓
   - 强化：面板购买体魄强化 116→66 币，●○○○○→● ✓
   - 持久化：刷新后 Lv.2/66币/8杀/stageDone=1/onboarded=true，引导不重弹 ✓
   - 无 pageerror、无 console error
   - 截图：`e2e_1_onboard.png`、`e2e_2_kills.png`（游戏内徽章 Lv.2·💰116·小有所成 8/15）、`e2e_3_upgrade.png`（面板阶段1已完成+50💰、体魄强化已升1级）
3. 线上核验（`https://jmqxgp.5yu.fun/games/procedural-3d/`，2026-12-04 推送后约2分钟）：
   - `dlc/trial.js` 可访问，`combat.js` 含修复（grep 2处命中）
   - 真实浏览器线上沙盒实测：击杀 4 次入账、+32 币、阶段进度 0/5→4/5，无页面错误（截图 `online_verify.png`）

## 边界确认
- 未改网络协议、存档格式（试炼用独立键 `gw3d_trial_v1`）、账号系统
- 奖励只基于当前客户端 `combatStats().kills` 可核验的击杀，无跨玩家归属
- 已知既有问题（未修，与本次无关）：联机大厅 `adoptMapRemote→netPlace→makeAny` 对未知物件类型抛错（干净分支同样存在）

## 未完成事项
- 无阻塞项。大厅模式刷怪依赖上述 combat.js 修复后已恢复（修复前大厅与沙盒均无法刷怪；修复后沙盒实测通过，大厅走同一 spawnFromBlock 代码路径）。
