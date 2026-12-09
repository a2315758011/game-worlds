# 林间驿站资产导入验收记录

日期：2026-12-09（同日更新：移除人物模型）
目标：在 #9「星光小岛」中导入一组场景资产。
正式入口：`games/procedural-3d-6/index.html`
变更说明：2026-12-09 应用户要求移除 KayKit Mage 人物（「林间旅人」NPC）及其分块资产；NPC「乐乐」同日一并移除。驿站仅保留场景资产。

## 资产与运行时结果

| 资源 | 文件 | 运行时结构 |
|---|---|---|
| Kenney House | `assets/external/kenney-house.glb` | 1 mesh、1,174 triangles |
| Kenney Oak Tree | `assets/external/kenney-oak-tree.glb` | 2 meshes、196 triangles |
| Kenney Large Rock | `assets/external/kenney-rock-large.glb` | 2 meshes、80 triangles |

## 浏览器实测

- 测试方式：独立 Edge Headless + 本地 HTTP 静态服务器。
- 正式默认 URL：`http://127.0.0.1:8097/index.html`。
- `window.__gameReady === true`：通过。
- `window.__assetImportQA.ready === true`：通过。
- `window.__assetImportRuntimeReady === true`：通过。
- 房屋、橡树、岩石：全部加载成功。
- `window.__gameErrors`：空数组。
- 游戏结束覆盖层：未显示。
- 运行时渲染质量：`lite`（本次 headless 软件 WebGL 环境）。

## 场景摆放

- 林间驿站中心：`x=92, z=-50`。
- 已加入房屋、橡树、岩石的简化碰撞体。
- 已加入「林间驿站」地标牌和靠近提示。
- 原出生点、原有玩法未被替换。
- 仅测试时临时传送到驿站取景；测试出生点覆盖已从正式源码移除。

## 未验证事项

- 尚未在用户实际 GPU、手机浏览器和目标分辨率上验收帧率及画面质量。
- 当前游戏本身使用 Three.js，不是 Cocos 工程；本次按现有运行时集成，没有迁移引擎。

结论：本地浏览器集成验收通过；用户设备体验仍待实际游玩确认。
