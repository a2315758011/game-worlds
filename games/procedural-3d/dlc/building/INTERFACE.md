# 建造系统（dlc/building/）接口约定 v1

> 本文档是所有参与建造系统开发的 AI 的施工图。动工前先读 `../../DEV_PROTOCOL.md`（铁律对所有人生效），再读本文。

## 目标
在游戏2沙盒地图内实现环世界式建造体验：快速规划基地、自由摆放建筑、调整房间布局、管理区域，建造过程直观顺手。

## 已有能力（不重复造）
- MAP-001 网格地图：沙盒已有格子网格 + 尺寸选择（SB_SIZES 60/120/200/300）。
- MAP-002 地形编辑：`dlc/terrain-paint.js` 已有。
- 矩形拖放/单步撤销：`dlc/block-paint.js` 已有（本系统在其上升级为多步撤销重做）。
- 存档通道：`dlc/sandbox.js` 的 get/apply 数据对（参考 index.html 中 sbApi.initSandbox 的接线）。

## 文件所有权（并行开发，越界=事故）
| 文件 | 负责模块 | 状态 |
|---|---|---|
| `core.js` | 数据核心：状态、变更单、撤销栈、合法性、房间洪水填充、存档清洗 | ✅ 已完成（勿改，缺 API 在报告中提出） |
| `walls.js` | 墙体+地板：拖动连画、自动连接、门窗、渲染 | 🚧 分模块 A |
| `furniture.js` | 家具：摆放/旋转/移动/复制/删除、放置预览 | 🚧 分模块 B |
| `rooms.js` | 房间识别显示、区域规划、蓝图保存/加载/复制 | 🚧 分模块 C |
| `build-ui.js` + `index.html` 接线 | 工具栏与总装 | 由总装人（灵光主会话）完成，分模块不碰 |

**每个分模块只能写自己名下的文件 + 自己的测试文件（`tests/<名>.test.mjs`）。禁止修改 core.js、他人文件、index.html、其他 dlc/ 模块。禁止 git commit/push。**

## core.js 公共 API（import from './core.js'）
- `createState()` → `{walls, openings, floors, zones, furniture}` 五个 Map。
- 墙：`wallKey(x,z,s)`（自动规范化，S/W 边折算到邻格），`WALL_N/E/S/W`，`WALL_MATS`，`WALL_H`。
- 几何：`lineCells(x0,z0,x1,z1)`（Bresenham 拖动连线）、`rectCells(x0,z0,x1,z1,mode)`（1=周长 2=实心）、`inBounds(x,z,lim)`。
- 变更单：`makeRecorder(state)` → `record(coll,key,after)`，`recorder.changes`；`applyChanges(state,changes)`；`invertChanges(changes)`；`createHistory(limit)` → `push/undo/redo/canUndo/canRedo/clear`。
- 家具：`checkFurniture(state,f,defs,lim)`（null=合法）、`furnitureFootprint(def,rot)`。
- 房间：`floodRoom(state,sx,sz,lim)` → `{cells,area}`（不跨无门窗的墙）。
- 存档：`serializeBuilding(state)` / `sanitizeBuilding(raw,lim)`。
- 常量：`ZONE_TYPES`（居住/仓库/农田/工作/禁入）、`FLOOR_MATS`、`BUILD_LIMITS`。

## 分模块职责与验收口径

### 模块 A：walls.js（MAP-003/004/006/011~015）
- 拖动连画墙：按住拖动沿 `lineCells` 连续生成墙段，拐角自动补齐（十字/转角处相邻边自动连接）。
- 地板铺设：矩形（周长/实心）、自由笔刷、区域填充（flood fill 同色替换）。
- 门窗：在已有墙边上安装 door/window（墙上开洞，渲染留缺口），可移除恢复整墙。
- 渲染：墙段 InstancedMesh（含门窗开洞），地板 InstancedMesh 贴地；放置前预览（半透明合法/红色非法）。
- 导出：`initWalls(ctx)`、`setOn(bool)`、`getBuildingData()`、`applyBuildingData(raw)`、`setTool(mode)`（wall/floor/door/window/erase）。
- ctx 注入：`{THREE, scene, SB_SIZE, SB_LIMIT, CELL, toast, onChange, onEnable, history, state, defs?}`。

### 模块 B：furniture.js（MAP-007/008/016~020）
- 家具定义表 `FURN_DEFS`（至少：床、桌、椅、箱、灯、田，各含 footprint w/d、颜色/简易模型）。
- 摆放：点选类型→地面预览（跟随指针吸附格子）→确认放置；旋转（R 键/按钮，rot 0-3）；移动（选中拖动）；复制（选中+复制按钮）；删除。
- 预览必须显示：占地范围、合法性（`checkFurniture`，非法红色）。
- 导出：`initFurniture(ctx)`、`setOn(bool)`、`setTool(mode)`（place/move/copy/delete）、`getFurnitureData()`、`applyFurnitureData(raw)`。

### 模块 C：rooms.js（MAP-005/010/021~030）
- 房间识别：基于 `floodRoom`，从每个地板格触发，识别封闭空间并以描边/着色显示房间边界；墙变动后标记重算。
- 区域规划：画笔刷 `ZONE_TYPES` 五类区域（半透明色块覆盖格子），支持矩形与笔刷，可清除。
- 蓝图：把当前 walls/floors/openings/furniture 打包为命名蓝图（本机 IndexedDB，经 sandbox 存档通道或 localStorage），支持加载（叠加到当前地图，重叠可选拒绝/替换）、复制已有布局。
- 导出：`initRooms(ctx)`、`setOn(bool)`、`setTool(mode)`（zone/erase/blueprint）、`getRoomsData()`、`applyRoomsData(raw)`、`recalcRooms()`。

## 测试要求（每模块必做）
1. 纯逻辑用 Node 直跑：`node tests/<名>.test.mjs`，断言数≥10，覆盖核心场景（如：拖动连线拐角、门窗挂墙、家具重叠拒绝、房间识别、蓝图往返序列化、撤销重做还原）。
2. 渲染/手感类无法在沙箱验证的，如实标注"待真机验收"，禁止伪造证据。
3. 测试文件只 import 自己的模块和 core.js，不依赖 DOM。

## 汇报格式（每模块）
- 完成的 MAP 编号清单；修改文件；测试结果（通过/失败数）；遗留问题；对 core.js 的 API 缺口建议（只提不改）。
