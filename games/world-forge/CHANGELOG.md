# 改动账本 · #24 造物世界
- 2026-12-15 | 灵光 | 电脑端鼠标锁定 | 点击画面锁定光标进入视角控制（移动鼠标转视角、左键放置、右键拆除），按 Esc 释放光标操作界面，画面显示重锁提示；打开建造/零件面板自动释放光标。
- 2026-12-15 | 灵光 | 面板关闭按钮固定 | 地形绘板、零件、世界种子弹窗的标题与关闭按钮改为固定在顶部，内容滚动不再把关闭按钮带出视野；建造抽屉标题栏同样固定，并新增右上角 ✕ 关闭按钮。
- 2026-12-15 | 灵光 | 视角切换 | 顶部栏新增「第一人称/第三人称」切换按钮，电脑端另支持 V 键快捷切换；第一人称下隐藏角色模型，相机位于角色眼位并跟随视角俯仰。
- 2026-12-15 | 灵光 | 触屏建造跟手 | 手机/触屏上放置预览和落点改为跟随手指位置：点哪建哪、长按在哪就拆哪；桌面鼠标仍以屏幕中心准星为准。
- 2026-12-15 | 灵光 | 触屏长按拆除 | 手机/触屏上长按画面约半秒即可拆除准星目标；长按期间移动视角会取消，长按拆除后松手不再误触放置；桌面右键拆除不变。
- 2026-12-15 | 灵光 | 移除赤狐模型 | 按用户要求移除场景中自动生成的赤狐（Quaternius CC0）及其加载、生成、游走 AI 与素材清单条目；脚本语法检查通过，无残留引用。

- 2026-12-13 | ChatGPT | 核心升级 | 加入默认 10×10、可自定义 5–64 格的手绘地形绘板；草地/水域/山地/沙地/森林画笔、笔刷大小、高度、撤销重做、填充、重置、绘板存取与一键应用 3D 地形。
- 2026-12-13 | ChatGPT | 数据与性能 | 分离绘板草稿和已应用世界；种子可封装当前草稿；地形采用 InstancedMesh 分批渲染，避免大尺寸地图产生数千个独立绘制对象。
- 2026-12-13 | ChatGPT | 世界分享 | 新增 WF1 世界种子：封装地图尺寸、压缩地形格、建筑坐标/朝向与探索状态；兼容旧数组地形数据，支持生成、复制、粘贴和加载。
- 2026-12-13 | ChatGPT | 玩家体验 | 强化第三人称探索、基础地形高度限制、建筑碰撞、旋转摆放预览与触屏操作；加入可收集星晶作为第一条探索目标。
- 2026-12-13 | ChatGPT | 验收说明 | 已完成代码与数据路径静态检查；EGO Lite 浏览器未连接，尚未完成浏览器实机和手机触屏验收。
- 2026-12-13 | ChatGPT | 地貌重构 | 将方块地砖替换为单张连续高度场网格；山体采用平滑高斯隆起，地表材质按连续权重融合，湖泊/水域形成平缓低洼；角色地面高度与绘板预览同步使用新采样逻辑，移除像素化预览。已通过模块脚本语法解析、山体高度剖面、网格边界连续性和 64×64 采样性能测试；尚未完成浏览器实机视觉验收。
- 2026-12-13 | ChatGPT | 接缝修正 | 高度与材质采样加入有限半径平滑衰减，避免采样窗口切换造成格线边界跳变；山体高度剖面峰顶/坡面/山脚测试通过，跨格边界高度差低于 0.00005 世界单位。
- 2026-12-13 | ChatGPT | 魔兽式地形工具 | 将绘板拆分为独立材质绘制、高度雕刻、悬崖层级与坡道工具；加入抬高/降低/平台/平滑/噪声/波纹、圆形/方形笔刷、力度控制、橡皮擦与画布笔刷预览；悬崖单独生成岩壁，坡道标记用于打通高差。地形数据升级为 WF2，保存浮点高度、悬崖层级与坡道标记，并保留 WF1 种子读取兼容。已通过模块脚本语法解析、控件引用检查、旧 WF1 地形解码、WF2 64×64（4096 格）数据编码/解码往返测试；EGO Lite 浏览器上下文未连接，尚未完成 3D 实机视觉、实际操作与手机触控验收。
- 2026-12-13 | ChatGPT | 地形笔刷校正 | 平滑工具改为基于单次笔刷采样快照计算，避免同一笔刷覆盖范围内按遍历顺序产生偏差；山地材质画笔重新关联山地高度滑杆。
- 2026-12-13 | ChatGPT | 种子压缩 | WF2 地形层改用每格 2 字节的紧凑二进制编码，覆盖材质类型、量化高度、悬崖层级与坡道标记；64×64（4096 格）地图种子往返验证通过，64×64 地图完整种子约 36.5 KB，其中地形层约 27.3 KB，相比同数据 JSON 表示约缩小至 15.6%；地形高度以 Float32 保存，往返最大误差约 0.00000024 世界单位，WF1 旧种子仍可读取。
- 2026-12-13 | ChatGPT | 高度精度修正 | WF2 紧凑地形编码改为每格 1 字节标志位 + Float32 高度，避免 8 位量化造成的可见高度损失；64×64 全地图种子编码/解码往返通过，实测 Float32 高度最大误差约 2.4e-7。
- 2026-12-13 | ChatGPT | 高度工具校正 | 修正降低工具的高度映射，使高度可从基准面继续下切；修复零高度在本地存档/草稿加载时被错误回退为 1 的问题。已验证基准高度 0.20、降低后 0.08、抬高后 0.91、悬崖层级后 1.18，行为符合预期。
- 2026-12-13 | ChatGPT | 高分辨率地形与水面 | 地形高度从每格单一数值升级为每格 4×4 独立高度采样（64×64 地图共 65,536 个高度点）；高度笔刷支持 0.25 格微型笔刷、抬高/降低/平台/平滑/噪声/波纹；3D 网格按 4×细分重建，角色地面、建筑落点、森林实例与水面采样统一读取高度场。绘板预览增加格内高度阴影；WF2 世界种子与本地世界存档、绘板草稿、撤销/重做均保存高度场；旧 WF1 和早期 WF2（无高度场）按旧数据自动补建高度场。新增独立半透明水面网格，按水域权重生成平滑岸线。已通过脚本语法、DOM 引用、64×64 高度场构建、编码/解码往返（最大误差约 0.000061）、抬高/降低、平滑降方差、噪声确定性、草稿/世界存档字段检查；浏览器实机视觉与触控仍未验收。
- 2026-12-13 | ChatGPT | 平台笔刷修正 | 平台工具在一次按住拖动操作中固定使用起笔位置的高度作为目标值，避免移动笔刷时平台基准漂移；同时按真实起笔坐标采样高分辨率高度场。
- 2026-12-13 | ChatGPT | 河流样条与独立水系 | 新增独立 4×4 高分辨率水域掩码和连续笔迹河流工具，支持按住拖动、河宽/河床深度调整、平滑岸线、河床下切、水面网格、河流橡皮擦与单笔撤销/重做；水域层同步参与地形采样、角色地面、水面生成、绘板草稿、尺寸调整、本地存档和 WF2 种子（旧版种子按水域地形自动迁移）。同时将 HEIGHT_RES 常量前置到高度场初始化之前，修正初始化顺序风险。代码静态语法检查、10×10/32×32/64×64 掩码构建与编码往返、连续斜向河道绘制和覆盖范围测试通过；浏览器实机视觉、河道行走与手机触控仍未验收。
- 2026-12-13 | ChatGPT | 河道精度修正 | 水域掩码改为 8 位覆盖率编码，64×64 河岸最大量化误差降至约 0.00196；地表高度允许河床低于原地表最小高度夹限，确保水面仍回到河岸基准高度，不会因河床下限截断而漂浮过高。
- 2026-12-13 | ChatGPT | 悬崖坡道连通性 | 悬崖层级改为离散台地高度，边缘生成对应真实高差的岩壁；坡道根据相邻层级差自动确定连接方向，在地表采样中形成连续斜坡，只有坡道实际连接的边缘才移除岩壁，其他边缘仍保持阻挡。绘板坡道预览同步显示连接方向；角色上坡按连续坡面采样，河道区域会降低移动速度，出生点避开河道。已通过斜坡高度单调性、坡道连接方向/非连接边界、1.1 高差台阶与 0.82 跳步阻挡阈值的逻辑测试；浏览器实机攀爬、悬崖外观和碰撞手感仍待验收。
- 2026-12-13 | ChatGPT | 模块化房屋建造 | 新增地基、地板、墙体、门墙、窗墙、楼梯、屋顶七类真实组合部件；按 2×2 建筑网格吸附，墙体按地基四边定位并允许向上叠层，门窗采用独立开口模型，屋顶需有墙体支撑，楼梯按边缘方向旋转。放置预览使用对应部件几何，绿色表示可放置、红色表示无效；支持 R 键与手机旋转按钮。墙体加入角色碰撞；模块锚点、朝向和楼层信息进入本地存档与 WF2 种子，保留原整体小木屋作为可选成品。已完成模块几何生成、地基/地板/墙体/楼梯/屋顶吸附逻辑、重复检查、旋转、元数据持久化的脚本测试；浏览器实机视觉、手机触控、墙体碰撞手感及完整存档回载仍待验收。
- 2026-12-13 | ChatGPT | 建筑高度与通行修正 | 统一模块坐标基准：墙体底边准确落在地基顶面，二层墙体按 2 米层高叠放；屋顶斜板与屋脊支撑对齐。地基/地板形成可行走平台，楼梯提供从地面到地板的连续上升高度采样，角色移动和重力落地共用该高度；门墙中央保留通行开口，门框和普通墙仍有碰撞。屋顶要求至少两个不同边的墙体支撑。逻辑测试覆盖平台高度、楼梯高度单调性、门洞通行/门柱阻挡/实墙阻挡与屋顶支撑条件。
- 2026-12-13 | ChatGPT | 楼梯安装条件 | 楼梯现在必须吸附到已铺设的地板平台，避免楼梯悬空或连接到不存在的平台；每个地基的同一侧仅允许一组楼梯。
- 2026-12-13 | ChatGPT | 默认地形与一键清空 | 新建世界/绘板、扩展地图空白区域和橡皮擦恢复统一采用 4 层草地基准高度；山地高度画笔默认值同步设为 4 层。原“重置草地”按钮改为“一键清空”，一次清除草稿中的地表类型、水域覆盖、连续高度雕刻、悬崖层级与坡道标记，并保留单步撤销；仅影响绘板草稿，需点击“应用地形到世界”才会更新已应用世界。
- 2026-12-13 | ChatGPT | 首轮 3D 美术修整 | 玩家改为胶囊体卡通角色并加入五官、背包、鞋子和肢体摆动；森林采用分层锥形树冠，草地加入基于地图坐标的稳定草叶簇；木屋增加双坡屋顶、门窗框和门廊，墙模块增加木板分缝，窗模块增加分格；调整天空色、暖色主光、阴影与 ACES 色调映射；HUD/建造背包/起始界面统一为青绿与暖金卡通风格。新增 ART-DIRECTION.md 记录色彩、造型与质量红线。浏览器实机画面尚未验收。

- 2026-12-13 | ChatGPT | 第二轮地表生态美术 | 山地增加坐标确定性低多边形岩石簇，草地按稳定概率增加暖黄色花簇，邻接水域的陆地格增加浅色卵石以强化岸线过渡；三类装饰统一使用 InstancedMesh 批量渲染，避免逐物体 draw call。脚本语法检查通过；尚未取得浏览器运行截图，视觉密度、穿插与移动端帧率仍待实机验收。

- 2026-12-13 | ChatGPT | 美术方向重设 | 用户明确要求真实、高品质、以《原神》为画面品质标杆；正式废止此前低多边形玩具沙盒方向。新方向调整为高品质幻想动漫写实：真实自然地貌、精细植被、PBR 材质、精致模块建筑、完整角色资产、电影感光照。明确采用 GLB/glTF 资产管线、来源与许可证登记、垂直切片先验收再扩产。此前程序几何资产仅保留为占位，不再认定为最终美术成果。

- 2026-12-13 | ChatGPT | PBR 环境材质首轮接入 | Three.js 升级为 import map + 模块化 addon 入口；接入 Poly Haven Forest Ground 01 的 1K Base Color / OpenGL Normal / Roughness / AO 纹理，并为地形网格补齐 uv2；接入 Forest Slope 1K HDRI，经 PMREM 转换为场景环境反射/补光，原有天空背景与方向光保留为回退。新增 `games/world-forge/assets/asset-manifest.json` 记录作者、CC0、来源、地图 URL、运行分辨率及拒绝的超高面数候选。已提交运行时接入与来源清单；纹理/HDRI CDN 在真实浏览器中的加载、色彩空间观感、帧率和移动端内存尚未实机验收。

- 2026-12-13 | ChatGPT | PBR 资源可用性验证 | Windows 工作站对 Forest Ground 01 的 4 张 1K 贴图与 Forest Slope 1K HDRI 共 5 个 CDN URL 执行 HEAD 检查，5/5 返回 HTTP 200 且 `Access-Control-Allow-Origin: *`；总传输体积约 5.09 MB。提取 GitHub 测试副本的 66,949 字节 ES Module 后 `node --check` 通过，本地预览服务返回 HTTP 200。尚未完成 EGO Lite 浏览器 WebGL 画面检查、移动端 GPU/内存和最终视觉验收。

- 2026-12-13 | ChatGPT | 首个真实植被 GLB 接入 | 接入 Mint Giant Redwood Tree CC0 GLB（19,104 triangles、3 张内嵌贴图、约 2.18 MB），通过 GLTFLoader 异步加载并归一化至 2.8 世界单位高度；可放置树木优先使用真实模型，加载失败保留旧程序模型回退。资产来源、授权、面数、尺寸与运行时 URL 写入 asset-manifest.json；GAME.md 美术方向同步修正，明确早期卡通几何模型仅为占位。脚本语法与接入锚点待本轮验证；浏览器 CDN 加载、实际视觉与移动端性能未验收。

- 2026-12-14 | ChatGPT | 森林近景资产 LOD | 将首个 Redwood CC0 GLB 从“仅手动放置”扩展为玩家附近近景树实例：最多 32 株使用真实 GLB，远景继续使用轻量程序树代理；基于玩家位置约 850ms 更新近景批次，复用 GLB Geometry/Material 并通过 InstancedMesh 降低 draw call。地形重建时避免释放共享 GLB 资源，防止实例资源失效。同步登记 Brown Karoo Boulder CC0 候选（19,393 triangles、852 KB、3 张贴图、2.41×1.47×3.07m），因直接 GLB URL 尚未核实，仅进入候选清单、不加载。浏览器视觉、CDN 加载和移动端性能尚未验收。
- 2026-12-14 | ChatGPT | 岩石与河岸资产审查 | 扩充 CC0 资产候选库：Mint Basalt Column Rock、Mossy Boulder、Pebble Cluster、Granite Cliff Rock，按面数、文件体积、贴图数和尺寸记录用途；Poly Haven 增加 Mossy Rock、River Small Rocks、Rocks Ground 03 三套河岸/岩面 PBR 候选。来源页规格与 CC0 已审查，但直接 GLB/贴图 URL、实际文件字节和 CORS 尚未独立验证，因此只登记候选、不加载、不替换现有占位。下一步优先取得并验证 Pebble Cluster + Mossy Boulder GLB，以及 River Small Rocks 1K 贴图，再进入运行时接入。
- 2026-12-14 | ChatGPT | 河岸 PBR 材质接入 | 为河岸 InstancedMesh 卵石增加 River Small Rocks 1K PBR 异步材质加载（Base Color / OpenGL Normal / Roughness / AO），为实例几何补齐 uv2，AO 可用时启用；材质作为共享资源复用，地形重建时重置实例引用，加载失败保留原程序材质。河岸散布检测扩展到连续 waterField 河流掩码，不再只识别 type=water 的整格水域。已通过模块语法与结构检查；CDN HTTP/CORS、浏览器纹理解码、实际视觉与移动端性能仍未验收。
- 2026-12-14 | ChatGPT | 悬崖苔藓岩面 PBR | 为离散悬崖岩壁加入 Mossy Rock 1K PBR 异步材质（Base Color / OpenGL Normal / Roughness / AO），新增 cliffWall 工厂统一创建岩壁、补齐 uv2 并标记 cliffFace；纹理加载后替换现有岩壁材质，后续地形重建复用共享材质，加载失败保留原石材质。已通过模块语法与结构检查；CDN HTTP/CORS、浏览器纹理解码、视觉效果与移动端性能仍未验收。

- 2026-12-14 | ChatGPT | 森林 LOD 距离门控 | Redwood 近景实例由无距离上限的“全图最近 32 株”改为玩家 18 个世界单位半径内最近最多 32 株；半径外继续显示程序化远景代理，避免稀疏森林或大地图中把远处树木错误提升为近景真实模型。静态逻辑检查待本轮执行；浏览器画面与移动端性能仍未实测。

- 2026-12-14 | ChatGPT | 岩石 GLB 来源链补全 | 从 Mint 官方公开 `free-3d-models/catalog.json` 快照（commit `6d9d0f554925ff9029737876db521e42563f92d6`）提取 Pebble Cluster、Mossy Boulder、Basalt Column Rock、Granite Cliff Rock 的明确 GLB CDN URL，并写入资产清单。目录元数据与模型详情页的 Mossy Boulder 贴图数量存在 3/4 差异；已记录冲突。CDN 文件字节、SHA-256、HTTP/CORS 与 GLTFLoader 实际解析尚未验证，因此四个模型仍为候选，不进入运行时。

- 2026-12-14 | ChatGPT | Mossy Boulder 贴图规格冲突复核 | 复查 Mint 当前官方模型详情页，确认其从 GLB 文档测得 3 张内嵌贴图（baseColorTexture / metallicRoughnessTexture / normalTexture）、19,720 triangles、1 mesh、1 material、3,314,400 bytes；与目录快照的 3 张一致。资产清单已将贴图数统一为 3，并保留来源页交叉核对记录。先前详情页 4 张的记录视为过期/不一致数据。此项仅完成官方元数据交叉核验，尚未重新下载 CDN 二进制、计算 SHA-256 或执行 GLTFLoader，因此模型仍为候选资产，不进入运行时。

## 2026-12-14 — Pebble Cluster runtime integration

- Added a Three.js GLTFLoader path for Mint Pebble Cluster using the official published GLB URL and embedded material.
- Loader rejects unexpected structure, triangle-count mismatch, or invalid bounds and leaves the procedural shoreline instances intact on failure.
- Added player-proximity LOD: at most 12 real GLB instances within 22 world units; far shoreline positions remain procedural proxies.
- LOD is refreshed during gameplay as the player moves. This keeps the 19,462-triangle asset from being multiplied across the entire shoreline.
- Asset manifest now distinguishes runtime integration from runtime acceptance.
- Not yet verified: CDN HTTP/CORS, actual binary byte count and SHA-256, live GLTFLoader decode, rendered appearance, mobile frame time and memory. No runtime acceptance claim is made.

## 2026-12-14 — World Forge static CI added

- Added `.github/workflows/world-forge-static-check.yml`.
- CI extracts the inline module script and runs `node --check`.
- CI parses the asset manifest and checks the Pebble Cluster metadata, proximity LOD limits, runtime loader entry point and procedural fallback contract.
- Workflow file is committed, but GitHub returned no workflow run or commit status for the latest push. CI execution is therefore pending/unverified.

## 2026-12-14 — 游戏零件系统 P0 第一刀

- 新增游戏零件系统 P0：物体可定义为「零件」，包含身份多标签（建筑/植物/岩石/生物/武器/道具，不互斥）、耐久属性与行为（砍伐/开采/破坏/拾取）及掉落物。
- 新增零件编辑弹窗（顶部「零件」按钮或 P 键）：创造模式准星对准已放置物体即可编辑；保存后定义真实生效。
- 默认零件：树=砍伐→木材×2、石块=开采→石料×2、原木=拾取→木材×1、补给箱=破坏→木材×2；其余物体默认无零件，可自行定义。
- 探索模式 E 键 / 触屏互动键统一走互动链路：附近有星晶优先拾取星晶，否则触发最近零件的行为；血量归零后对象消失并掉落资源进背包。
- 世界状态面板新增木材/石料资源计数；存档与 WF2 种子新增零件数组（与对象数组按索引对齐）及资源计数；旧种子/旧存档加载不报错，自然物体自动获得默认零件行为。
- 环世界式 HUD 重排：顶部时间栏（暂停/1×/2×/4×、本地时钟与星元历）、右侧世界状态面板、底部功能栏（建造/地形/零件/模式/保存/种子/帮助）；暂停时时间与移动停止。
- 验证：模块脚本 node --check 通过；DOM 引用检查通过（assetCredit 为运行时动态创建，非缺失）；提取真实 snapshot/restore/采集链路在 Node 模拟环境中执行 19 项断言全部通过（零件序列化对齐、种子往返、旧种子兼容、砍伐/开采/拾取/破坏链路、星晶优先级、自定义零件覆盖）。浏览器实机与手机触屏验收待做。

## 2026-12-14 — P0 资产保真：档案核对与候选全链路核验

- 新增 `assets/asset-fidelity-profile.md`：对在用 5 项资产逐项核对六项保真能力（原始文件/材质/骨骼/动画/碰撞/LOD），并列出程序化占位的缺口清单与中央仓库可用补齐来源。
- 3 个 Mint 岩石候选（Mossy Boulder / Basalt Column Rock / Granite Cliff Rock）完成 CDN 实际下载核验：HTTP 200、字节数与登记值完全一致、SHA-256 已记录、glTF 2.0 结构（JSON+BIN chunk）完整、三角数与内嵌贴图数与清单一致。状态从「仅登记候选」升级为「下载核验通过」，进入运行时仍待浏览器画面验收。
- Giant Redwood Tree 与 Pebble Cluster 补记 CDN 下载核验（HTTP 200、精确字节、SHA-256、结构校验）。
- Poly Haven Mossy Rock / River Small Rocks 共 8 张 1K 贴图 URL 实测 HTTP 200 + CORS *；浏览器端解码仍待真机。
- 遗留：骨骼/动画缺口（两个 GLB 均为静态模型，玩家角色替换属 P1）；碰撞缺口当前不阻塞零件行为（距离判定）；程序化岩石替换待画面验收后执行。
- 未触碰 vendor/GLTFLoader.js 的未提交改动（import 路径修复，属其他窗口工作，不代为提交）。

## 2026-12-14 — 补记：账号系统接入与 GLTFLoader 路径修复

- 大厅账号系统接入 index.html：游客默认账号+进游戏丢数据提醒，注册登录对接云数据库（云库配置待填）（6995208）。
- vendor/GLTFLoader.js 的 sibling import 路径修复（../utils → ./utils）已提交，修复 vendor 化后模块加载失败（ca31be3；此前 P0 资产保真小节记录为「未提交改动」，现已落账）。

## 2026-12-14 — 游戏零件系统 P1：行为事件驱动 + 资源可再生 + 首个生物 AI

- 行为系统重构：砍伐/开采/破坏/拾取从 harvestPart 硬编码改为事件驱动——新增 `on_interact` / `on_destroy` 两类行为事件（onPartEvent / emitPartEvent），harvestPart 只负责发射 on_interact；拾取类行为直接转发 on_destroy，耐久归零后触发 on_destroy 统一执行掉落、再生登记、移除与存档。P0 行为与存档格式完全兼容（pickup 即时拾取、hp 递减提示、无行为提示均保持原样）。
- 资源可再生：树被砍伐后 2880 游戏分钟（2 个游戏日）原位重生，石头被开采后 4320 游戏分钟（3 个游戏日）重生；再生计时使用新增 worldTick（随游戏时间推进，暂停不加、倍速生效），到期由 tickRegrow 重建对象（保留 collectible 状态）。原木/补给箱等不再生。
- 存档扩展：snapshot/restore 新增 `wt`（worldTick）与 `rg`（再生队列，含 id/坐标/朝向/到期时间/collectible）；旧种子与旧存档缺少这两个字段时默认 worldTick=0、队列为空，完全兼容；restore 过滤未知 id 与坐标非有限数的坏条目。
- 首个生物 AI：接入 game-assets 中央仓库 Quaternius Animal Pets 赤狐 GLB（CC0 1.0，71,256 字节，asset_id=126，SHA-256 已登记；raw.githubusercontent 主路 + jsDelivr 兜底，双地址实测 HTTP 200），加载后归一化至 0.62 世界单位高度、居中落地、骨骼动画 ArmatureAction（1.066s）经 AnimationMixer 循环播放；在非水域草地随机生成 3 只，游走（0.85 u/s，每 3–6 秒换目标）+ 玩家靠近 4.2 单位内逃跑（2.3 u/s），朝向随速度向量、贴地地形高度、避水避界；暂停时生物停止。资产署名栏新增「赤狐(Quaternius CC0)」。
- 验证：模块脚本 node --check 通过；提取真实 tickTime/行为事件/再生/快照代码在 Node 模拟环境执行 10 项断言全部通过（砍伐 3 次摧毁掉落、pickup 即时、再生到期时间、暂停/倍速对 worldTick 的影响、wt+rg 种子往返、旧种子兼容、坏数据过滤、自定义零件不再生、无行为提示）。浏览器实机与手机触屏验收待做。
