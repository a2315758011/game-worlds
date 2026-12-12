# 红杉秘境（#22）

## 现状
- 已上线：风格化红杉森林漫步游戏，植被全部使用真实 CC0 模型（Quaternius Nature Pack，models/ 目录 31 个 GLB），致敬 Pure Nature 2: Redwood 的资源清单（巨杉、松树、柳树、灌木、空心枯木、草地、植物、花卉、岩石、树桩、睡莲、水面）与效果（植被风动、水面波光、体积感云、萤火虫）。
- 玩法：第一人称自由探索，集齐 12 枚林间光萤后结算计时，最佳成绩存 localStorage。
- 操控：电脑 WASD + 鼠标点击锁定视角；手机左半屏摇杆、右半屏滑动。**A=左移，D=右移，方向映射在 core.js computeMove，有测试锁定，不许改反。**

## 文件
- `index.html` 页面外壳与 HUD（含 importmap：three → 本地模块）
- `main.js` 渲染与交互（three.module.min.js 本地 vendor；vendor/ 内 GLTFLoader、BufferGeometryUtils 为 r180 配套插件）
- `core.js` 纯逻辑（地形/移动映射/布点），node 可测
- `models/` Quaternius Nature Pack 精选模型（CC0-1.0）
- `tests/smoke.mjs` 逻辑冒烟测试：`node tests/smoke.mjs`
- `tests/browser.mjs` 浏览器 E2E：本地 `python3 -m http.server 8977` 后 `node tests/browser.mjs`

## 谁在改什么
- 2026-12-12 灵光：初版上线，等待用户真机反馈。
- 2026-12-12 灵光：按用户反馈弃用手搓模型，整体换装 Quaternius CC0 素材并修材质发黑，测试全绿后推送。

## 别动什么
- `three.module.min.js` / `three.core.min.js` 是本地引擎，勿改。
- `models/` 内 GLB 为 CC0 素材，可增删但勿改名（main.js 按文件名加载）。
