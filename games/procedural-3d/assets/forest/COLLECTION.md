# assets/forest — 山毛榉森林生物群系素材

## 来源与许可

- 模型：白桦树 Birch_1 ~ Birch_5，出自 Quaternius「Stylized Nature Megakit」
- 许可：**CC0 1.0 Universal（公有领域）**，无署名义务、无使用限制
  - 许可原文见素材包内 License_Source.txt（CC0 1.0）
  - 来源镜像：github.com/tilakpatell/tilakverse-assets → `quaternius/stylized-nature-megakit/glTF/`
  - 作者主页：quaternius.com（可自愿支持其 Patreon）
- 处理：树干减面至约 1100 面/棵（fast-simplification，UV 按 collapse 映射保留），树叶卡保留原面数；
  贴图压缩（树皮 1024 JPEG / 法线 512 JPEG / 树叶 1024 PNG 白色基底）。
  几何数据提取至 `dlc/forest-tree-data.js`（base64），本目录 birch-trees.glb 为中间产物，保留备查。

## 文件

| 文件 | 用途 |
| --- | --- |
| bark.jpg | 树皮基色（白桦灰白皮） |
| bark-normal.jpg | 树皮法线 |
| leaves.png | 树叶卡（白色基底，季节色由实例色调制） |
| birch-trees.glb | 5 变体合成模型（中间产物，几何已提取进 dlc/forest-tree-data.js） |

## 使用

仅 dlc/forest-biome.js（沙盒 ?biome=forest 地图）使用；树木为纯景观，无碰撞、不进 pickables。
