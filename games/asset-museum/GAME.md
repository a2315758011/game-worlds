# 素材博物馆 现状卡

- 定位：素材中央仓库 game-assets 的游戏式展示入口，也是「游戏接入中央仓库」的第一个示范。
- 当前状态：3D 展馆从中央仓库 packs/index.json 动态读取展品；目前 412 件展品，每件带永久编号（asset_id，悬浮编号牌+信息卡标题），按多环展厅布局自动扩圈，模型限流加载，支持键盘/摇杆移动、拖动转视角、滚轮缩放。
- 当前维护成果：2026-12-13 全馆素材编号：412 件展品分配永久编号（game-assets packs/registry.json 有总表），展品上方悬浮 #编号牌，信息卡显示「#编号 · 名称」；对 AI 说编号即可指定素材。
- 当前维护成果：2026-12-13 新增翅膀主题包 25 件（巨龙/飞龙多姿态、猛禽、天鹅、渡鸦、翼龙、蝙蝠、帝王蝶、天马、天使、炽天使、狮鹫、鲼类），二进制已镜像入 game-assets（5.16 MB）。
- 当前维护成果：2026-12-13 新增环球建筑包 30 栋（3DAssets.dev buildings 分类精选：奇幻城镇、中世纪村落、日式城下町、中式宫殿园林、韩屋、希腊海岛、运河小镇、维京、西部、丛林神庙、雪村、渔港、月球基地），二进制已镜像入 game-assets（17 MB）。
- 别动什么：vendor/ 与 utils/ 与 game-assets 仓库同源，更新引擎时两处一起换；展品内容只由 game-assets 的 packs/ 决定。
- 技术要点：GitHub raw 固定提交号 961138b 为主路，jsDelivr 为兜底；Draco 解码器在 vendor/draco；展品自动演示逻辑在 index.html 的 activate/showAction；manifest.items[].file 指向中央仓库 GLB，sourceUrl 保留原始来源页；编号总表 packs/registry.json。
