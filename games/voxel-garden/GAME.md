# 体素花园保卫战（#25）

## 现状
- 已上线：体素（Minecraft方块风）3D 植物保卫战，参照用户提供的 4399 体素 PVZ 视频画面复刻：黄昏暖光（落日在右侧马路上空、向左长影子、ACES色调映射）、低角度斜视镜头、棋盘格草坪、白尖桩栅栏、红瓦瓦楞民居、背景树篱树冠、右侧人行道+柏油路+弯头路灯、草丛小花、飘落树叶、画面暗角暖罩。
- 玩法：5 车道 × 9 列；阳光经济（向日葵产+天降，点击收集）；顶部选卡栏带冷却；僵尸 8 波配置驱动（LEVEL.waves，在 core.js），最后一波大潮有旗帜僵尸；每行一辆割草机保底一次，第二次突破判负。
- 植物 7 种：向日葵/豌豆射手/寒冰豌豆/坚果墙/樱桃炸弹/土豆雷/大嘴花（core.js PLANTS 表），模型整体放大 1.22 倍；坚果墙有三档损伤外观（≤2/3 出裂纹、≤1/3 裂得快碎）。
- 僵尸 5 种：普通/路障/铁桶/读报（报纸打掉后狂暴）/旗帜，模型放大 1.05 倍。
- 全部模型 three.js 程序化体素拼装（main.js），无外部素材；音效 WebAudio 程序化合成（SFX 类）。
- 存档：localStorage `voxel-garden-save-v1`（战绩）+ `-run`（进行中战场，关页面再进可继续）。

## 文件
- `index.html` 外壳与 HUD（importmap：three → 本地模块）
- `core.js` 纯逻辑（种植/阳光/僵尸/波次/结算），node 可测
- `main.js` 渲染与交互（three.module.min.js 本地 vendor）
- `tests/smoke.mjs` 逻辑测试：`node tests/smoke.mjs`（39 项）
- `tests/browser.mjs` 浏览器 E2E：本地 `python3 -m http.server 8977` 后 `node tests/browser.mjs`（15 项）

## 谁在改什么
- 2026-12-13 灵光：首版上线，等用户真机反馈。
- 2026-12-13 灵光：按用户反馈做画面保真度返工（7轮迭代），对比图存 review/ 目录；改动前先对照参考图 /root/workspace/assets/images/f4059d0b9d0f4783963110823ba43d94。

## 别动什么
- `three.module.min.js` / `three.core.min.js` 本地引擎勿改。
- `core.js` 的 emit 事件 type 字段不能被数据覆盖（曾因 Object.assign 顺序导致视图不生成，已修）。
