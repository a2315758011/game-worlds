# 素材博物馆 现状卡

- 定位：素材中央仓库 game-assets 的游戏式展示入口，也是「游戏接入中央仓库」的第一个示范。
- 现在谁在改什么：无人在改。
- 别动什么：vendor/ 与 utils/ 与 game-assets 仓库同源，更新引擎时两处一起换；展品内容只由 game-assets 的 packs/ 决定。
- 技术要点：jsDelivr 主路 + raw 兜底；Draco 解码器在 vendor/draco；展品自动演示逻辑在 index.html 的 activate/showAction。
