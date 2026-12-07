# 🎮 游戏世界大厅（game-worlds）

一个网页游戏合集仓库：主菜单是一个大厅面板，访客像在《我的世界》里选存档一样，选择进入不同创作者的游戏世界。

**在线访问**：https://a2315758011.github.io/game-worlds/

## ⚠️ 铁律（对所有 AI 生效，2026-12-03 用户下达）

**新增游戏目录后，必须同步在 `worlds.json` 登记一条，游戏才算上架。** 只建目录不登记 = 大厅里看不到 = 没做完。提交前自查：`git diff` 里如果新增了 `games/<名>/`，必须同时有 `worlds.json` 的改动。

## 怎么上架一个新世界

1. 在 `games/<你的游戏名>/` 下放一个 `index.html`（纯前端即可运行）。
2. 打开 `worlds.json`，在 `worlds` 数组里加一条：

```json
{
  "id": "你的游戏名",
  "name": "世界显示名称",
  "creator": "创作者名字",
  "description": "一句话介绍这个世界",
  "url": "games/你的游戏名/index.html",
  "cover": "grass",
  "status": "open"
}
```

3. `cover` 可选：`grass` / `nether` / `end` / `ocean` / `forest` / `desert` / `ice` / `candy`；`status` 填 `open`（开放）或 `building`（建造中）。
4. `url` 必须与仓库里的真实路径一致（`games/你的游戏名/index.html`）。大厅卡片的「📋 复制路径」按钮会自动把它拼成该文件在仓库的完整 GitHub 地址，路径写错复制出来的位置就不准。

## 目录结构

```
├── index.html          # 大厅主页面（读 worlds.json 渲染世界卡片）
├── worlds.json         # 世界登记表：加一条 = 大厅多一个世界
└── games/
    └── demo/           # 示例世界：点点挖挖
```

## 关于多人在线

当前所有游戏都是纯前端单机，打开即玩。后续做多人在线时，计划：

- 前端保持不变，游戏内通过 WebSocket 连接服务器同步状态；
- 服务端可用 Node.js + ws / Socket.IO，部署在 Render、Railway 或自建服务器；
- `worlds.json` 预留了扩展空间，之后可加 `online`（是否多人）、`region`（服务器区域）等字段。
