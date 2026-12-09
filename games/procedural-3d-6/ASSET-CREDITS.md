# 外部 3D 资源来源与许可

导入日期：2026-12-09
目标游戏：#9 星光小岛（games/procedural-3d-6）
运行格式：glTF 2.0 Binary（GLB）；场景模型本地加载。KayKit 人物原始 GLB 按 600KB 分为 6 个二进制片段存储，运行时并行读取并在内存中无损合并；不需要外部模型 CDN。

## 人物：KayKit — Adventurers Character Pack 1.0 / Mage

- 原作者：Kay Lousberg（KayKit）
- 官方资源页：https://kaylousberg.itch.io/kaykit-adventurers
- 官方资产仓库：https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0
- 上游文件：https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/blob/main/addons/kaykit_character_pack_adventures/Characters/gltf/Mage.glb
- 资源许可：CC0 1.0 Universal；仓库内保留原始 `KAYKIT-LICENSE.txt`。
- 仓库文件：`assets/external/kaykit-mage-parts/part-01.bin` 至 `part-06.bin`（按文件名顺序拼接）。
- 重建脚本：`assets/external/reassemble-kaykit-mage.ps1`。
- 原始 GLB：3,589,240 bytes；SHA-256：`cf898585da33fab50c724d31605fb931eb2912e6d2280092141e98ca81ad507d`。
- 实测结构：12 meshes、1 skin、41 joints、76 个原生动画片段；当前使用原生 `Idle` 待机动画。
- 本项目只调整运行时比例、位置、朝向、补光与动画播放；不修改原始网格、骨骼和动画数据。分块重组后可用重建脚本核验原始 SHA-256。

## 场景：Kenney Nature Kit / City Kit

- 房屋：`assets/external/kenney-house.glb`
  - 上游文件：https://github.com/syuhei176/ai-game-assets/blob/main/models/environment/building_house.glb
  - 原始套件：Kenney City Kit
  - SHA-256：`49f32e20b9dcd24b1c8f6d6488807b8c8cb684cbb595bfb0bb36ad903e470faa`
- 橡树：`assets/external/kenney-oak-tree.glb`
  - 上游文件：https://github.com/syuhei176/ai-game-assets/blob/main/models/environment/tree_oak.glb
  - 原始套件：Kenney Nature Kit
  - SHA-256：`d7fd8773674928c50c11b66d12c636d49bdcc15a8b1c7fbb98e6f63a3439a3f3`
- 大岩石：`assets/external/kenney-rock-large.glb`
  - 上游文件：https://github.com/syuhei176/ai-game-assets/blob/main/models/environment/rock_large.glb
  - 原始套件：Kenney Nature Kit
  - SHA-256：`6dd15390fd96501dcd1454765a17ba61dbbd8d47705dfe5149c8dd92b353ce25`
- 原作者/许可：Kenney；CC0 1.0 Universal。Kenney 官方许可说明：https://kenney.nl/support
- 上游打包索引与资产对应关系：https://github.com/syuhei176/ai-game-assets
- 说明：场景由上述房屋、橡树、岩石和本项目程序化石径组合；没有复制第三方游戏场景。

## 许可与改动

- KayKit 与 Kenney 资源均按各自来源声明采用 CC0 1.0；可复制、修改、分发和商用，署名不是许可条件。
- CC0 许可正文：https://creativecommons.org/publicdomain/zero/1.0/
- KayKit 原始许可副本：`assets/external/KAYKIT-LICENSE.txt`
- 本项目新增的摆放、碰撞、名牌、补光与加载代码按 game-worlds 仓库自身许可处理。
- 文件来源和 SHA-256 与本地文件逐项核对；重新打包/替换资产时必须更新本文件。
