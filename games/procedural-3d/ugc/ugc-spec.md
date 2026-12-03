# GW-UGC v1 资源包规范

游戏2「轻量程序化3D世界」开放式 UGC 资源包标准。所有玩家创作内容以 ZIP 包上传，系统自动解析、校验、预览并发布进游戏。

## 包结构

```
MyCharacter.ugc.zip
├── manifest.json          # 必需，包描述与资源清单
├── models/                # 3D 模型（GLB/glTF）
├── animations/            # 动画（GLB 或模型内嵌动画引用）
├── effects/               # 特效配置（JSON，声明式）
├── interactions/          # 互动动作配置（JSON）
├── audio/                 # 音频（OGG）
└── preview/               # 预览图（PNG/WebP）
```

## manifest.json Schema

```json
{
  "spec": "gw-ugc",
  "specVersion": 1,
  "type": "character-pack",        // model | animation | effect | audio | interaction | character-pack
  "id": "my-character",            // 包内唯一，[a-z0-9-]，≤48字符
  "name": "我的角色",
  "version": "1.0.0",              // semver
  "author": "玩家名",
  "license": "CC0",                // 授权标识，必填
  "description": "可选说明",
  "deps": [],                      // 依赖的其他 UGC 包 id
  "preview": "preview/thumbnail.png",
  "models": [
    { "file": "models/character.glb", "role": "body", "skeletonMap": {} }
  ],
  "animations": [
    { "file": "animations/dance.glb", "action": "dance", "loop": true }
  ],
  "effects": [
    { "file": "effects/aura.json", "bind": "idle" }
  ],
  "interactions": [
    { "file": "interactions/actions.json", "kind": "emote" }
  ],
  "audio": [
    { "file": "audio/voice.ogg", "bind": "victory" }
  ]
}
```

### 字段规则

| 字段 | 必填 | 规则 |
|---|---|---|
| spec | 是 | 必须为 `"gw-ugc"` |
| specVersion | 是 | 当前为 `1` |
| type | 是 | 六类之一：model / animation / effect / audio / interaction / character-pack |
| id | 是 | `[a-z0-9-]{1,48}` |
| name | 是 | 1–64 字符 |
| version | 是 | semver 格式 `x.y.z` |
| author | 是 | 1–64 字符 |
| license | 是 | 授权标识（如 CC0、CC-BY-4.0），下载与导出时随包携带 |
| deps | 否 | 字符串数组，依赖包 id；缺失时发布前报错 |
| models/animations/effects/interactions/audio | 否 | 各类资源条目数组，file 路径必须在包内且通过安全校验 |
| preview | 否 | 包内预览图路径 |

### 动作映射（animMap）

动画条目 `action` 取统一动作名：`idle / walk / run / attack / hurt / death / dance / victory / emote`。不同来源动画通过此映射接入游戏统一动作系统；缺失动作在管理后台明示，不假装完整。

### 骨骼映射（skeletonMap）

模型条目可携带 `skeletonMap`：`{ "源骨骼名": "游戏标准骨骼名" }`。未提供时使用模型自带骨骼命名；映射表在管理后台可查看和编辑。

## 安全规则

1. **禁止任意代码执行**：包内不解析、不执行任何 JavaScript；特效与互动仅支持声明式 JSON 配置。
2. **路径穿越检查**：包内所有文件路径规范化后必须仍在包根目录内，拒绝 `../`、绝对路径、盘符、空路径。
3. **文件类型白名单**：仅允许 `.glb`、`.png`、`.webp`、`.ogg`、`.json`；其余扩展名一律拒绝。（`.gltf` 因外部依赖 `.bin`/贴图文件难以自包含，v1.1 起不再接受，模型统一用 `.glb`。）
4. **大小限制**：单包 ≤ 50MB；单文件 ≤ 30MB；manifest.json ≤ 64KB；全包解压后总体积 ≤ 50MB（防压缩炸弹）。
5. **ZIP 解析防护**：解压前按中央目录声明的解压大小预检；拒绝重复文件名、越界偏移；每个文件解压后做 CRC32 校验。
6. **完整性**：每个包入库时计算 SHA-256；从公共目录下载安装时与发布哈希比对，不一致拒绝安装；重新导入同 id 同版本包时与已发布哈希比对。
7. **性能预算**：单模型面数建议 ≤ 50000 三角面、贴图 ≤ 2048×2048；超限给出警告，由管理员决定是否发布。

## 版本与发布

- 同一 id 的新版本覆盖旧版本前必须通过解析校验；旧版本暂不在本地保留多份，版本历史与回滚能力规划中（v2 议题）。

## 分发（v1.1）

- 管理员发布后，包文件以 `<id>-<version>.zip` 命名，放入仓库 `ugc/packs/` 目录随静态托管分发；公共目录条目携带 `url` 字段。
- 玩家在资源库「公共目录」区看到未安装的资源，点击「⬇ 下载安装」：下载 → SHA-256 与发布哈希比对 → 解析校验 → 入库，任一步失败即拒绝。
- 包文件未上传时，目录条目显示「包文件待管理员上传」，玩家无法下载。

## GW-UGC 2.0：全类型资源导入与运行时适配（规划 → 分期落地）

2.0 不是新系统，是在 v1 解析/存储/分发链路上的正式架构升级。原则：GLB/GLTF 为运行时统一格式；GW-UGC ZIP + manifest.json 不变；v1 包全部兼容。

### 资源类型全景（v2 逐步开放）

| 大类 | 内容 | v2 落地 |
|---|---|---|
| 角色与模型 | 人物/怪物/NPC/宠物/武器/装备/建筑/载具/部件替换 | v1 已有 model/character-pack，逐步加 role 细分 |
| 骨骼与蒙皮 | 人形/非人形骨骼、重定向、IK、挂点 | 骨骼探查+映射建议（inspect）→ 挂点编辑器 |
| 动画 | 9 标准动作 + 混合/过渡/打断/根运动 | v1 已有 9 动作映射；混合与打断进动画编辑器 |
| 技能与 UI | 技能/动作/装备/Buff 图标、冷却遮罩、UI 皮肤 | icons 目录 + 自动生成缩略图 |
| 特效 | 粒子/轨迹/范围提示/命中特效/触发时机 | v1 已有声明式 JSON 特效；补挂点与尺寸校验 |
| 世界与地图 | 地形/植被/水体/天气/碰撞/出生点 | 后置（G5 物理与地图模块） |
| 音频 | 技能/受击/环境/BGM/3D 空间音效 | v1 已有 audio+bind；补 3D 空间衰减 |
| 交互与逻辑 | 商店/拾取/触发器/使用规则 | v1 已有 interactions；保持声明式，禁止脚本 |

### manifest v2 增补（specVersion: 2，v1 字段全部保留）

```json
{
  "spec": "gw-ugc", "specVersion": 2,
  "icons": [ { "file": "icons/skills/attack.png", "for": "attack" } ],
  "collision": [ { "for": "models/character.glb", "shape": "capsule", "radius": 0.35, "height": 1.7 } ],
  "attachments": [ { "bone": "RightHand", "model": "models/sword.glb", "scale": 1.0 } ],
  "config": { "moveSpeed": 4.2, "lod": [ { "dist": 20, "ratio": 0.5 } ] }
}
```

- `icons`：技能/动作/装备图标，`for` 指向动作名或模型条目；缺失时适配中心自动生成缩略图。
- `collision`：声明式碰撞体（capsule/box/sphere），供物理模块（G5）使用；未声明时按包围盒自动生成并提示。
- `attachments`：挂点，`bone` 为目标骨骼名；适配中心校验骨骼是否存在。
- `config`：声明式参数（速度/LOD 等），只允许白名单字段，禁止逻辑。

### 资源自动修复与适配中心（本 2.0 的核心机制）

上传成功 ≠ 可用。每个包入库即运行体检（`ugc/ugc-inspect.js`），产出四类处置：

1. **自动修复（autoFix）**：路径规范化、未引用文件提示等，无需玩家操作。
2. **自动生成（autoGen）**：缺预览图用模型首帧生成；缺 idle 动画生成默认待机；缺图标生成缩略图。
3. **需玩家配置（needConfig）**：音频/特效未绑定触发时机、武器无挂点、骨骼命名不标准——给可视化配置入口，不让玩家碰 Blender。
4. **不兼容（incompatible）**：模型损坏、动画文件无片段等——明确原因，禁止发布，不给玩家一个跑不起来的资源。

体检报告在资源库上传后立即展示；发布前再次校验，存在 incompatible 项时拒绝发布。

### 八大工程模块与验收（G1–G8）

| 模块 | 验收目标 | 状态 |
|---|---|---|
| G1 资源上传 | 规定类型可识别导入，上传即出体检报告 | 体检中心 v1 已落地 |
| G2 骨骼系统 | 骨骼探查、命名识别、映射建议 | 探查已落地；映射编辑器待做 |
| G3 动画系统 | 动作播放/混合/打断/同步 | v1 播放已有；混合待做 |
| G4 图标系统 | 技能/动作/物品图标齐全 | 自动生成待做 |
| G5 物理系统 | 碰撞/攻击判定/受击/交互正确 | 碰撞声明已定义；运行时待接 |
| G6 资源编辑器 | 预览/调整/测试 | v1 预览已有；编辑器待做 |
| G7 资源管理 | 下载/收藏/更新/回滚/分享 | v1 下载收藏已有；回滚待做 |
| G8 运行时系统 | PC/移动/多人正常运行 | 持续验收 |

落地顺序按依赖：G1 → G2 → G4 → G3 → G5 → G6 → G7 → G8；每个模块真机验收后进入下一个。
