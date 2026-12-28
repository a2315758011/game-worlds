# 游戏大厅/游戏内资源商店接入记录

## 已完成
- GLB 已复制到：
  `games/procedural-3d/assets/packs/wooden-cabin-bedroom-demo/wooden-cabin-bedroom.glb`
- 已在 `games/procedural-3d/assets/packs/manifest.json` 注册资源包：
  - pack id：`wooden-cabin-bedroom-demo`
  - item id：`wooden-cabin-bedroom`
  - 资源尺寸目标：8.4（保留约 8.4m 场景宽度，避免默认缩到 1.7m）
- 资源商店现有逻辑会读取 manifest，将条目加入背包，并从 `assets/packs/{packId}/{file}` 加载 GLB。

## 游戏内使用
1. 打开「游戏2 / procedural-3d」。
2. 进入「资源商店」页签。
3. 在「官方资源包」找到「木屋卧室场景」。
4. 点击「木屋卧室」将它加入背包。
5. 选中底部物品栏的木屋卧室资源，再点击地面放置。
6. 进入建造/观察模式检查朝向和比例；需要时可删除并重新摆放。

## 验收证据
- manifest JSON 可解析，新增 pack id 唯一。
- 本地文件存在：GLB 1,782,560 bytes。
- HTTP GET：manifest 返回 200，GLB 返回 200。
- Three.js 预览页已加载该 GLB，页面状态显示 302 个顶层对象。
- Blender 5.2.1 headless 构建和导出退出码 0。

## 尚未完成
- 尚未实际进入目标游戏 UI 点击「下载/放置」完成端到端交互测试。
- 尚未把它自动设置成游戏主菜单/大厅的背景场景；当前是游戏内官方资源包，可由玩家放置到大厅/沙盒世界。
- 该模型是可用的程序化低模首版，不是最终写实资产；需要后续增加真实 UV/PBR 贴图、碰撞体和移动端 LOD。
