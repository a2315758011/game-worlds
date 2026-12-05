# assets/forest — 山毛榉森林生物群系素材

## 来源与许可

- 模型：白桦 Birch_1~5、枯木 DeadTree_1/2、灌木 Bush_Common/Bush_Large/Bush_Long_1、
  蕨类 Fern_1/2、草丛 Grass_Common_Tall/Grass_Wispy_Tall、三叶草 Clover_1、
  蘑菇 Mushroom_Common/RedCap、石头 Rock_Medium_1/2、卵石 Pebble_Round_1/2，
  均出自 Quaternius「Stylized Nature Megakit」
- 许可：**CC0 1.0 Universal（公有领域）**，无署名义务、无使用限制
  - 许可原文见素材包内 License_Source.txt（CC0 1.0）
  - 来源镜像：github.com/tilakpatell/tilakverse-assets → `quaternius/stylized-nature-megakit/glTF/`
  - 作者主页：quaternius.com（可自愿支持其 Patreon）
- 处理：树干/枯木减面（fast-simplification，UV 按 collapse 映射保留），灌木蕨类草丛保留原面数；
  贴图压缩（基色 512-1024，JPEG/PNG 按需；法线 512 JPEG）。
  几何数据提取至 `dlc/forest-tree-data.js`（base64），本目录 birch-trees.glb 为中间产物，保留备查。

## 文件

| 文件 | 用途 |
| --- | --- |
| bark.jpg / bark-normal.jpg | 白桦树皮基色 / 法线 |
| leaves.png | 白桦叶卡（白色基底，季节色由实例色调制） |
| bark-dead.jpg / bark-dead-normal.jpg | 枯木树皮基色 / 法线 |
| leaves-bush1.png | 灌木1（Bush_Common）叶卡（白色基底可染） |
| leaves-bush2.png | 灌木2（Bush_Large）叶卡（白色基底可染） |
| leaves-bush3.png | 灌木3（Bush_Long_1）叶卡（白色基底可染） |
| leaves-fern.png | 蕨类/三叶草叶卡（自带绿色，不染色） |
| grass.png | 草丛叶卡（近白，可染季节色） |
| mushrooms.jpg | 蘑菇基色 |
| rocks.jpg | 石头基色 |
| pebbles.jpg | 卵石基色 |
| birch-trees.glb | 5 变体合成模型（中间产物，几何已提取进 dlc/forest-tree-data.js） |

## 使用

仅 dlc/forest-biome.js（沙盒 ?biome=forest 地图）使用；植被为纯景观，无碰撞、不进 pickables。
