# 素材博物馆 现状卡

- 定位：素材中央仓库 game-assets 的游戏式展示入口，也是「游戏接入中央仓库」的第一个示范。
- 当前状态：3D 展馆从中央仓库 packs/index.json 动态读取展品；目前 194 件展品，按多环展厅布局自动扩圈，模型限流加载，支持键盘/摇杆移动、拖动转视角、滚轮缩放。
- 当前维护成果：2026-12-13 新增 6 个 CC0 动画角色包 55 只模型（KayKit 骷髅×4、Kenney 方块人×18、墓地怪物×5、迷你小人×12、Quaternius 终极动画角色×10、末日求生角色×6 含德牧巴哥），全部带骨骼动画，二进制已镜像入 game-assets（约 51 MB）。
- 别动什么：vendor/ 与 utils/ 与 game-assets 仓库同源，更新引擎时两处一起换；展品内容只由 game-assets 的 packs/ 决定。
- 技术要点：jsDelivr 固定提交号 11e5006 为主路，GitHub raw 为兜底；Draco 解码器在 vendor/draco；展品自动演示逻辑在 index.html 的 activate/showAction；manifest.items[].file 指向中央仓库 GLB，sourceUrl 保留原始来源页。
