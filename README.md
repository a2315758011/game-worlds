# 🎮 游戏世界大厅（game-worlds）

一个网页游戏合集仓库：主菜单是游戏世界大厅，玩家按玩法分类浏览、搜索并进入不同创作者的独立世界。当前目录登记 24 款游戏，另有未上架原型。

**在线访问**：https://a2315758011.github.io/game-worlds/

## ⚠️ 铁律（对所有 AI 生效，2026-12-03 用户下达）

**新增游戏目录后，必须同步在 `worlds.json` 登记一条，游戏才算上架。** 只建目录不登记 = 大厅里看不到 = 没做完。提交前自查：`git diff` 里如果新增了 `games/<名>/`，必须同时有 `worlds.json` 的改动。

## 怎么上架一个新世界

1. 在 `games/<你的游戏名>/` 下放一个 `index.html`（纯前端即可运行）。
2. 打开 `worlds.json`，在 `worlds` 数组里加一条：

```json
{
  "num": 23,
  "id": "你的游戏名",
  "name": "世界显示名称",
  "creator": "创作者名字",
  "description": "一句话介绍这个世界",
  "genre": "动作冒险",
  "tags": ["3D探索", "收集", "冒险"],
  "mode": "单人",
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
    ├── bounce-hero/    # #1 弹球英雄
    ├── procedural-3d-4/ # #2 球球塔防
    ├── procedural-3d/  # #3 轻量程序化 3D 世界（历史内部称游戏2）
    └── redwood-realm/  # #22 红杉秘境
```

## 游戏分类与运行模式

`worlds.json` 是大厅展示的唯一目录数据源。每款游戏登记 `genre`（主分类）、`tags`（玩法标签）和 `mode`（单人/多人/体验/原型等），大厅据此生成分类筛选和卡片信息。当前游戏既有单机作品，也有支持联机/合作/对战的作品；具体联网能力以每款游戏的 `GAME.md`、运行入口和真实测试为准，不把“已登记多人”当作联机验收通过。
