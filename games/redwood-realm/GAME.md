# 红杉秘境（#22）

## 现状
- 已上线：程序化风格化红杉森林漫步游戏，致敬 Pure Nature 2: Redwood 的资源清单（巨杉、松树、空心枯木、草地、蕨类、花卉、岩石、水面）与效果（植被风动、颜色变化、岩石苔藓、水面波光、体积感云）。
- 玩法：第一人称自由探索，集齐 12 枚林间光萤后结算计时，最佳成绩存 localStorage。
- 操控：电脑 WASD + 鼠标点击锁定视角；手机左半屏摇杆、右半屏滑动。**A=左移，D=右移，方向映射在 core.js computeMove，有测试锁定，不许改反。**

## 文件
- `index.html` 页面外壳与 HUD
- `main.js` 渲染与交互（three.module.min.js 本地 vendor）
- `core.js` 纯逻辑（地形/移动映射/布点），node 可测
- `tests/smoke.mjs` 逻辑冒烟测试：`node tests/smoke.mjs`

## 谁在改什么
- 2026-12-12 灵光：初版上线，等待用户真机反馈。

## 别动什么
- `three.module.min.js` / `three.core.min.js` 是本地引擎，勿改。
