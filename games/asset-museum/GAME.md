# 素材博物馆 现状卡

- 定位：素材中央仓库 game-assets 的游戏式展示入口，也是「游戏接入中央仓库」的第一个示范。
- 当前状态：3D 展馆从中央仓库 packs/index.json 动态读取展品；目前 643 件展品（含 65 件特效展区），每件带永久编号（asset_id，悬浮编号牌+信息卡标题），按多环展厅布局自动扩圈，模型限流加载，支持键盘/摇杆移动、拖动转视角、滚轮缩放。
- 当前维护成果：2026-12-13 全馆素材编号：game-assets packs/registry.json 已有 3847 条唯一编号；本轮新增 KinemIQ/Polyy/EvonX 编号 3783–3847，展品上方悬浮 #编号牌，信息卡显示「#编号 · 名称」；对 AI 说编号即可指定素材。
- 当前维护成果：2026-12-13 新增 KinemIQ Free Game Animations：35 个独立 CC0 GLB 动作文件 + 1 个 66 骨骼 mannequin；35 段全部与已入库 Quaternius UAL1/UAL2 动作重复，作为独立导入格式镜像，新增去重动作数为 0；展馆已增加 animation-only clip 与 mannequin 配对播放逻辑。
- 当前维护成果：2026-12-13 新增 EvonX Free 3D Animations：12 个独立 GLB、1 个静态参考人形、1 个包含全部 12 段的合并 GLB；24 骨骼、30 FPS 名义采样、程序化关键帧（非动捕）。与现有动作库 7 个名称精确重复，新增精确动作名称 5 个；另将 5 个语义相近项标注为变体，不隐瞒重复关系。
- 当前维护成果：2026-12-13 新增 Polyy.AI 僵尸包：16 个 CC0 角色 GLB、16 个动态 GIF 预览，每个角色 5 段动作（80 个角色动作实例、5 种动作类型），52 骨骼、30 FPS；Idle/Shamble/Drag/Reach 循环两轮，Attack 单次播放。
- 当前维护成果：2026-12-13 新增翅膀主题包 25 件（巨龙/飞龙多姿态、猛禽、天鹅、渡鸦、翼龙、蝙蝠、帝王蝶、天马、天使、炽天使、狮鹫、鲼类），二进制已镜像入 game-assets（5.16 MB）。
- 当前维护成果：2026-12-13 新增子弹与投掷物包 17 件（Kenney 官方包精选：塔防子弹/炮弹/箭矢/巨石弹、泡沫弹×4、手雷×2、弹匣×2、平台箭矢×2、炸弹、迷你弓箭/弓），二进制已镜像入 game-assets（约 0.17 MB，编号 497-513）。
- 当前维护成果：2026-12-13 新增 3D 特效展区 65 件（Blender 25 式翻页特效图集 40 张、Kenney 粒子贴图 12 张、Public Domain Alphas 光效贴图 12 张、holokat 3D 世界特效 2 张；翻页动画自动播放、静态贴图广告牌+加色光效呼吸，展台橙色光环），素材已镜像入 game-assets vfx/。
- 当前维护成果：2026-12-13 新增环球建筑包 30 栋（3DAssets.dev buildings 分类精选：奇幻城镇、中世纪村落、日式城下町、中式宫殿园林、韩屋、希腊海岛、运河小镇、维京、西部、丛林神庙、雪村、渔港、月球基地），二进制已镜像入 game-assets（17 MB）。
- 别动什么：vendor/ 与 utils/ 与 game-assets 仓库同源，更新引擎时两处一起换；展品内容只由 game-assets 的 packs/ 决定。
- 技术要点：GitHub raw 固定提交号 5cce6f3f129c9719ec06c742ecf54f10c8e79c39 为主路，jsDelivr 为兜底；Draco 解码器在 vendor/draco；展品自动演示逻辑在 index.html 的 activate/showAction；manifest.items[].file 指向中央仓库 GLB，sourceUrl 保留原始来源页；编号总表 packs/registry.json。KinemIQ 的 animationOnly GLB 通过 referenceModelFile/Size 与 66 骨骼 mannequin 配对播放，信息卡提供动作文件和参考角色双下载；Polyy 动作按 loopingAnims/oneShotAnims 控制循环与单次攻击；EvonX 12 段使用官方程序化动作定义导出，24 骨骼、30 FPS名义采样，7 个精确重名、5 个新增动作名。Three.js r160 + 博物馆 GLTFLoader/AnimationMixer 独立复测：公开仓库动作 127/127 通过（KinemIQ 35/35、Polyy 80/80、EvonX 12/12），EvonX 合并包额外 12/12 通过；另有本地私有 Rokoko 35/35 通过（5 个预览 GLB、23 骨骼、19 骨骼映射、69/69 轨道绑定）。公开仓库与本地私有资源合计 162/162 段独立动作测试通过，全部轨道绑定且骨骼姿态发生变化；公开仓库 65/65 个原始 GLB 的 SHA-256/文件大小与 manifest 一致，52/52 个无材质 QA 副本的节点/骨架/动画/访问器结构与原始 GLB 完全一致；Rokoko 本地私有缓存的 43 项（3 ZIP + 5 预览 GLB + 35 ZIP 内 FBX）大小和 SHA-256 全部通过。Rokoko 因公开再分发权未确认而不上传 public game-assets；素材博物馆当前 index.html 的 27,273 字节模块脚本 Node 语法检查通过；其固定 game-assets 提交号 5cce6f3 包含完整 45 个资源包索引，KinemIQ/Polyy/EvonX 三包均在该固定版本中。WebGL 画面截图验收与 Cocos 引擎验收尚未完成。详见 game-assets/qa/2026-12-14-animation-import.json 及本机私有 checkpoint。
