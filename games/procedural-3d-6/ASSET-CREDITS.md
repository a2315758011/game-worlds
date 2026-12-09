# 外部 3D 资源来源与许可

更新日期：2026-12-09
目标游戏：#9 星光小岛（games/procedural-3d-6）
运行格式：glTF 2.0 Binary（GLB）；场景模型本地加载。
变更说明：2026-12-09 应用户要求移除 KayKit Mage 人物模型与 NPC「乐乐」（含 `assets/lele.glb` 与 `assets/external/kaykit-mage-parts/`），仅保留以下场景资产。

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

- Kenney 资源按其来源声明采用 CC0 1.0；可复制、修改、分发和商用，署名不是许可条件。
- CC0 许可正文：https://creativecommons.org/publicdomain/zero/1.0/
- 本项目新增的摆放、碰撞、名牌与加载代码按 game-worlds 仓库自身许可处理。
- 文件来源和 SHA-256 与本地文件逐项核对；重新打包/替换资产时必须更新本文件。
