# 塔防资源收集盘点（G1）

日期：2026-12-02。共入库 47 个 GLB（约 42MB），全部为 CC0 许可证，已通过二进制头校验与动画清点。

## 来源与许可证

| 来源 | 许可证 | 入库数 | 说明 |
|---|---|---|---|
| Kenney Tower Defense Kit（kenney.nl） | CC0（可商用、可修改、可再分发） | 29 | 炮塔12、武器4、弹药4、UFO敌人4、装饰5；从镜像仓库 marcwess/tiny-tower-defense 获取其转好的 GLB 版（原版为 OBJ/FBX） |
| oosawak/cc0-monsters 镜像 | CC0（收录 OpenGameArt / Grab3D / Quaternius 转档） | 18 | 带动画怪物，逐个解析 GLB 动画片段 |
| Kenney Tower Defense Kit 贴图 Textures/colormap.png | CC0 | 1 | 2026-12-04 美术冲刺补入：512×512 官方调色板（11KB），29 个引用该贴图的 GLB 由白模恢复原色；同镜像仓库获取，sha256 前16位 1ce81aab65734b29 |

- itch.io 两个来源（GOBA Games 塔防包、Shuriken 238 GLB）：沙箱直连不通（curl 000），本轮未获取，标注待定；可用 Kenney 包替代覆盖炮塔/敌人需求。
- Quaternius 官方 Drive 直链：接口 504，未直接获取；其转档资源已通过 cc0-monsters 镜像入库（slime 等）。
- Kenney UI Pack / Impact Sounds：本轮未入库（UI/音效暂无消费方），后续需要时再收。

## 动画完整度（怪物）

- 动作很全（可映射 Idle/Walk/Attack/Hurt/Death）：森林怪(6)、战斗鸡(13)、巨鼠(14)、公鸡(12)、幸运兔(12)、萌系外星人(10)、兔子(9)、吸血蝙蝠(6)、史莱姆(3: Attack/IDLE/ROAM)、狐猴(4: idle/run/AttackMelee)
- 仅移动动画：石魔像(2: walk/run)、狼人(2: walk/run)——适合 Boss，攻击/死亡动画缺失需在映射面板明示
- 无动画（静态模型）：小猫、小龙、大黄蜂、UFO×4、全部炮塔/弹药/装饰——正常，映射面板会显示缺失
- 飞行单位：吸血蝙蝠、大黄蜂、蝴蝶、UFO×4

## 查重与美术方向

- 无重复模型；Kenney 明亮卡通低多边形，符合美术方向；Grab3D 石魔像/狼人为写实风，作 Boss 储备，管理员可自行取舍。
- 缩略图：沙箱无 GPU 暂未渲染，预览器内可实时 3D 预览替代；静态缩略图待补。

## 未验证项

- 手机端实机加载表现与帧率（G6 验收时测）。
- 石魔像/狼人体积较大（各14MB），首次下载需 WiFi 建议。
