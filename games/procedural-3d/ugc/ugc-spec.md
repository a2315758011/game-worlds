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
