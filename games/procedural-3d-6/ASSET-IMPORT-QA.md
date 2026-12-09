# 林间驿站资产导入验收记录

日期：2026-12-09
目标：在 #9「星光小岛」中导入一个完整人物和一组场景资产。
正式入口：`games/procedural-3d-6/index.html`

## 资产与运行时结果

| 资源 | 文件 | 运行时结构 |
|---|---|---|
| KayKit Mage | `assets/external/kaykit-mage-parts/part-01.bin … part-06.bin` | 合并为 3,589,240-byte GLB；12 meshes、5,683 triangles、41 joints、76 个动画片段；原生 `Idle` 已播放 |
| Kenney House | `assets/external/kenney-house.glb` | 1 mesh、1,174 triangles |
| Kenney Oak Tree | `assets/external/kenney-oak-tree.glb` | 2 meshes、196 triangles |
| Kenney Large Rock | `assets/external/kenney-rock-large.glb` | 2 meshes、80 triangles |

## 浏览器实测

- 测试方式：独立 Edge Headless + 本地 HTTP 静态服务器。
- 正式默认 URL：`http://127.0.0.1:8097/index.html`。
- `window.__gameReady === true`：通过。
- `window.__assetImportQA.ready === true`：通过。
- `window.__assetImportRuntimeReady === true`：通过。
- 人物骨骼：41 joints；原生 Idle 动画：已加载并播放。
- 人物 6 个分块：并行读取、合并和 GLTFLoader.parse 成功。
- 房屋、橡树、岩石：全部加载成功。
- `window.__gameErrors`：空数组。
- 游戏结束覆盖层：未显示。
- 运行时渲染质量：`lite`（本次 headless 软件 WebGL 环境）。

## 场景摆放

- 林间驿站中心：`x=92, z=-50`。
- KayKit Mage：`x=98.5, z=-42`。
- 已加入房屋、橡树、岩石的简化碰撞体；NPC 会播放 Idle，并在玩家靠近时转向。
- 已加入「林间驿站」地标牌、「林间旅人」名牌和靠近提示。
- 原出生点、原有 NPC、原有玩法未被替换。
- 仅测试时临时传送到驿站取景；测试出生点覆盖已从正式源码移除。

## 未验证事项

- 尚未在用户实际 GPU、手机浏览器和目标分辨率上验收帧率及画面质量。
- 当前游戏本身使用 Three.js，不是 Cocos 工程；本次按现有运行时集成，没有迁移引擎。
- 人物当前使用原生 Idle；其余 75 个动画片段保留在 GLB 中，未接入战斗/移动状态机。

结论：本地浏览器集成验收通过；用户设备体验仍待实际游玩确认。
