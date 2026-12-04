# 游戏2微信小游戏适配实验

本目录是独立的微信小游戏运行时验证工程，不替换网页版本 `../index.html`。

## 目标

先验证 Three.js 0.180.0 在微信小游戏中的基础 WebGL 渲染与触摸输入，再逐步迁移游戏2的程序化场景。当前不是完整游戏移植版。

## 技术选择

- Three.js 固定为 0.180.0，与网页游戏2保持一致。
- 使用 `@minisheep/three-platform-adapter` 的 `wechat-game` 入口和 `@minisheep/mini-program-polyfill-core`。
- 使用 Vite + 官方适配插件构建。
- 微信小游戏运行入口为 `game.js`，构建产物输出到 `dist/`。

## 构建

先在本目录执行：

```bash
npm install
npm run build
```

需要配置私有 npm registry（见同目录 `.npmrc`）。将构建产物 `dist/` 作为微信开发者工具项目目录导入；不要直接导入源码目录。

## 当前验收边界

- [ ] 依赖能从私有 npm registry 安装
- [ ] Vite 构建成功
- [ ] 微信开发者工具能加载构建产物
- [ ] Three.js WebGLRenderer 成功创建
- [ ] 程序化几何体、灯光、相机正常显示
- [ ] 触摸拖动能旋转相机
- [ ] Android / iOS 真机验证

任何一项未经对应环境实际运行，都不得标记通过。
