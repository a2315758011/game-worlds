# 游戏5 生存建造原型 接口约定 v1

> 施工图。参与开发的 AI 动工前先读 `../../DEV_PROTOCOL.md`（铁律对所有人生效），再读本文。
> 目标：从零做一款 3D 生存建造游戏原型，验收清单全量实现，一口气做完后统一验收。

## 验收清单（全量）
1. 角色移动/攻击/采集  2. 地图探索与资源  3. 建筑放置与基地
4. NPC 和敌对 AI  5. 昼夜循环与生存  6. 背包装备任务
7. 存档读档  8. 完整 UI  9. 实际运行测试修复

## 架构
- three.js r180（本目录自带 `three.module.min.js`），纯前端单机，无联机。
- `index.html` 是唯一入口与总装（由总装人维护，分模块不碰）。
- 模块放 `js/`，测试放 `tests/<名>.test.mjs`，用 `node tests/xxx.test.mjs` 直接跑，断言用 `node:assert`。
- 美术风格：明亮卡通低多边形，基础几何体+纯色材质即可，不引外部模型。

## 文件所有权（并行开发，越界=事故）
| 文件 | 职责 | 负责 |
|---|---|---|
| `js/core.js` | 数据核心：状态、物品、合成、存档清洗 | ✅ 已完成（勿改，缺 API 在报告中提出） |
| `js/world.js` | 地形生成、资源节点（树/石/浆果丛）、采集与再生 | 分模块 A |
| `js/player.js` | 第三人称角色：移动/跳跃/攻击/采集交互、相机跟随 | 分模块 A |
| `js/ai.js` | 敌对怪（游荡/追击/攻击/掉落）+ 友好 NPC（对话/任务） | 分模块 B |
| `js/survival.js` | 昼夜循环（光照/天空/刷怪窗口）、饥饿、生命 | 分模块 B |
| `js/build.js` | 建筑放置：预览/旋转/拆除，消耗物品 | 总装人 |
| `js/inventory.js` | 背包/装备/合成界面逻辑 | 总装人 |
| `js/ui.js` | HUD：血条/饥饿/时钟/快捷栏/任务日志/提示 | 总装人 |
| `js/save.js` + `index.html` 接线 | 存档读档与总装 | 总装人 |
| `tests/stub.mjs` | 共享 THREE 桩 | ✅ 已完成（勿改） |

**每个分模块只能写自己名下的文件 + 自己的测试文件。禁止改 core.js、stub.mjs、index.html、他人文件。禁止 git commit/push。**

## 模块契约
每个模块导出：
- `init<Name>(ctx)` — 必有。ctx 注入 `{THREE, scene, camera, renderer, state, toast, onChange}`；
  `state` 即 core.js 的 createState() 产物（共享引用，直接读写）；
  `toast(msg)` 弹提示；`onChange()` 通知 UI 刷新。
- `update<Name>(dt)` — 有就导出，dt 秒。
- `get<Name>Data()` / `apply<Name>(raw)` — 存档通道：返回纯 JSON / 接受清洗后的数据。

## core.js 公共 API（import from './core.js'）
- 常量：`DAY_LENGTH`（一整天秒数）、`ITEMS`（含 food/equip/atk/def/build 字段）、`RECIPES`。
- `createState()` → `{day, time, hp, hunger, inv, equip, quests, flags}`。
- 背包：`addItem(inv,id,n)`、`takeItem(inv,id,n)`、`hasCost(inv,cost)`。
- 合成：`craft(state,id)` → null=成功 / 失败原因字符串。
- 存档：`sanitizeState(raw)` → 合法 state（index.html 调用，模块不用管）。

## 分模块职责与验收口径

### 模块 A：world.js + player.js（清单 1、2）
- 地形：~200×200 起伏地面（顶点噪声），出生点附近平缓；简单天空盒背景色即可。
- 资源：树（出木头）、石头（出石头）、纤维草、浆果丛（出浆果）散布；采集后消失并按再生时间刷新；节点带位置与剩余次数。
- 玩家：WASD/虚拟摇杆移动、跳跃、攻击挥砍（打怪也打资源）、对准资源采集（自动识别准星最近可采集物）；第三人称相机跟随。
- 打树/石需要对应工具加成（徒手慢，石斧快），掉落进 `state.inv` 并 toast。
- 测试：地形高度函数确定性、资源生成数量与分布、采集扣减与掉落、再生逻辑、玩家移动边界。≥20 断言。

### 模块 B：ai.js + survival.js（清单 4、5）
- 敌对怪：简单几何体造型，出生点外围游荡；夜晚（time>0.6 或 <0.05）加速刷怪并主动追击玩家；接触攻击扣 `state.hp`（考虑护甲 def）；死亡掉落生肉/兽皮进背包。
- 友好 NPC：出生点附近站桩，靠近显示对话，给 1~2 个任务（如"采 10 木头""杀 3 只怪"），完成发奖励，任务状态写 `state.quests`。
- 昼夜：太阳位置/光强/天空色随 `state.time` 变化，`time` 按 `DAY_LENGTH` 推进，跨天 `state.day+1`。
- 生存：饥饿随时间下降，吃食物（浆果/生肉）恢复；饥饿为 0 时扣血；篝火旁缓慢回血（build.js 会放篝火，survival 只读建筑数据）。
- 测试：刷怪窗口判断、追击与攻击逻辑、掉落、任务完成判定、昼夜推进、饥饿扣血。≥20 断言。

### 总装（清单 3、6、7、8、9）——总装人负责
- build.js：建筑预览/放置/拆除（墙/地板/篝火），消耗背包物品，数据进存档。
- inventory.js + ui.js：背包网格、装备槽、合成列表、HUD（血/饥饿/天数时钟）、快捷栏、任务日志、吃食物交互。
- save.js：localStorage 存读档，合并各模块 get/apply 数据，版本号与清洗。
- 测试：合成扣料、装备攻防、存档往返、建筑放置合法性。总回归 ≥30 断言。

## 测试要求（对所有人）
- 每次改动跑自己模块的测试；总装后跑全部 `for f in tests/*.test.mjs; do node $f; done`。
- 沙箱无 WebGL：渲染类逻辑用桩验证数据层，视觉手感如实标"待真机验收"，禁止伪造证据。
