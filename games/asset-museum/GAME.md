# 素材博物馆 现状卡

- 定位：素材中央仓库 game-assets 的游戏式展示入口，也是「游戏接入中央仓库」的第一个示范。
- 当前状态：3D 展馆从中央仓库 packs/index.json 动态读取展品；目前 139 件展品，按多环展厅布局自动扩圈，模型限流加载，支持键盘/摇杆移动、拖动转视角、滚轮缩放。
- 当前维护成果：新增 12 件博主推荐 CC0 GLB 模型，二进制已镜像入 game-assets（合计 2,581,452 字节）；靠近展台展示动作/信息卡，提供模型来源详情与仓库文件下载，标注「仓库内 GLB」和「AI 辅助生成」。
- 别动什么：vendor/ 与 utils/ 与 game-assets 仓库同源，更新引擎时两处一起换；展品内容只由 game-assets 的 packs/ 决定。
- 技术要点：jsDelivr 固定提交号 d5471ae 为主路，GitHub raw 为兜底；Draco 解码器在 vendor/draco；展品自动演示逻辑在 index.html 的 activate/showAction；manifest.items[].file 指向中央仓库 GLB，sourceUrl 保留原始来源页。
