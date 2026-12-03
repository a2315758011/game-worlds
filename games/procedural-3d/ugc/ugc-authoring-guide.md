# GW-UGC 资源包制作指南（AI 可执行版）

> 读者：AI 助手。你的任务：按本指南为游戏2「轻量程序化 3D 世界」制作一个能通过校验、可上传发布的 GW-UGC 资源包。
> 规范原文见同目录 `ugc-spec.md`；本指南是它的操作版——照做就能过。

## 0. 你需要先知道的事

- 资源包 = 一个 ZIP，里面是 `manifest.json` + 素材文件。**包内不允许任何 JavaScript**，一切行为用声明式 JSON 描述。
- 上传后系统自动做这些检查，任何一条不过就拒绝：路径穿越、扩展名白名单、大小限制、manifest 完整性、SHA-256 记账。
- 参考实现：同目录 `test-pack/`（一个能通过全部校验的最小包），拿它对照你的产物。

## 1. 制作流程（五步）

```
① 确定包类型 → ② 准备素材文件 → ③ 写 manifest.json → ④ 打 ZIP → ⑤ 自检清单 → 交付
```

### ① 确定包类型

`type` 六选一：`model`（纯模型）/ `animation`（纯动画）/ `effect`（特效）/ `audio`（音频）/ `interaction`（互动动作）/ `character-pack`（完整角色，最常用）。

### ② 准备素材文件

| 素材 | 格式 | 建议预算 |
|---|---|---|
| 模型 | `.glb` | ≤ 50000 三角面，贴图 ≤ 2048×2048 |
| 动画 | `.glb` 内嵌动画 clip，或独立动画 GLB | 每个动作一个 clip，命名见 §3 |
| 特效 | `.json`（声明式） | 单动作粒子 ≤ 200，同屏 ≤ 5 个特效源 |
| 音频 | `.ogg` | 短音效优先 |
| 预览图 | `.png` / `.webp` | 512×512 左右 |

**禁止的扩展名**（会被直接拒绝）：`.js`、`.html`、`.exe`、`.sh` 等一切白名单之外的文件。白名单：`.glb .png .webp .ogg .json`（v1.1 起 `.gltf` 不再接受，模型统一用 `.glb`）。

### ③ 写 manifest.json

最小可用模板（character-pack，直接复制改字段）：

```json
{
  "spec": "gw-ugc",
  "specVersion": 1,
  "type": "character-pack",
  "id": "my-cool-slime",
  "name": "我的酷史莱姆",
  "version": "1.0.0",
  "author": "作者名",
  "license": "CC0",
  "description": "一句话说明",
  "deps": [],
  "preview": "preview/thumbnail.png",
  "models": [
    { "file": "models/body.glb", "role": "body" }
  ],
  "animations": [
    { "file": "models/body.glb", "action": "idle", "loop": true }
  ],
  "effects": [],
  "interactions": [],
  "audio": []
}
```

字段硬规则：
- `id`：`[a-z0-9-]`，≤48 字符，全库唯一，定了别改（改了就是新资源）。
- `version`：semver `x.y.z`。同 id 新版本覆盖旧版前必须过校验，后台保留 20 个版本可回滚。
- `license` 必填（CC0 / CC-BY-4.0 等），随下载和导出携带。**不要打包禁止再分发的素材。**
- `deps`：依赖的其他包 id 数组；发布时缺依赖会明确报错，不会假装完整。

### ④ 打 ZIP

- ZIP 根目录直接放 `manifest.json`（不要套一层文件夹）。
- store 或 deflate 均可；单包 ≤ 50MB，单文件 ≤ 30MB，manifest ≤ 64KB。

### ⑤ 自检清单（交付前逐项确认）

- [ ] manifest.json 在 ZIP 根目录，JSON 语法合法（无注释、无尾逗号）
- [ ] `spec`=`"gw-ugc"`、`specVersion`=1、`type` 六类之一
- [ ] `id` 全小写合规且不与现有包重名；`version` 是 semver
- [ ] manifest 里引用的每个 `file` 路径都真实存在于包内（路径大小写一致）
- [ ] 所有路径无 `../`、无绝对路径、无盘符
- [ ] 无白名单外扩展名文件（包括隐藏文件如 `.DS_Store`——别打进去）
- [ ] 动画 `action` 用的是标准动作名（见 §3）
- [ ] 面数/贴图/大小在预算内；license 填了
- [ ] （可选）preview 图存在且路径正确

## 2. 目录布局约定

```
my-pack.ugc.zip
├── manifest.json          # 必需
├── models/body.glb
├── animations/*.glb       # 或直接引用模型内嵌动画
├── effects/*.json
├── interactions/*.json
├── audio/*.ogg
└── preview/thumbnail.png
```

## 3. 动作映射（最容易错的地方）

动画条目的 `action` 必须用这 9 个标准动作名之一：

```
idle / walk / run / attack / hurt / death / dance / victory / emote
```

- 不同来源的动画靠这个名字接入游戏统一动作系统；缺的动作在管理后台明示缺失，不会假装完整。
- 模型自带动画时，`file` 直接填模型路径（见 test-pack：`animations` 引用了 `models/slime.glb`）。
- **自定义动作（联机同步）**：注册后以 `ugc:<animId>` 引用。联机播放时双方客户端都必须已注册同名片段，否则远端玩家看不到。注册接口：`registerUgcAnimation(animId, {clip, loop})`，animId 全局唯一。

## 4. 特效与互动（声明式 JSON）

- 特效 JSON 描述粒子/光效等，`bind` 到标准动作名（如 `"bind": "idle"` = 待机时挂载）。
- 不支持脚本；需要新行为类型时先在规范层提议，不要在包里塞代码。

## 5. 常见报错对照

| 现象 | 原因 | 修复 |
|---|---|---|
| 上传即被拒：非法扩展名 | 打进了 `.DS_Store` / 其他文件 | 重打 ZIP，只留白名单文件 |
| 路径校验失败 | manifest 里写了 `./xxx` 或绝对路径 | 改为包内相对路径 |
| 动画不播 | `action` 拼错或不在 9 个标准名里 | 对照 §3 改名 |
| 联机看不到自定义动作 | 只有本机注册了 `ugc:<animId>` | 双方客户端都注册同名片段 |
| 发布报缺依赖 | `deps` 里的包 id 不存在或未发布 | 先发布依赖包，或去掉依赖 |
| 解析成功但列表不显示 | id 与现有包重复被覆盖/或校验未过 | 换 id 或修校验错误 |

## 6. 本地验证（有代码环境时）

```js
import { parseUgcZip, computeSha256 } from './ugc/ugc-core.js';
const res = await parseUgcZip(zipArrayBuffer);   // 零错误 = 通过
const sha = await computeSha256(zipArrayBuffer); // 入库记账用
```

`parseUgcZip` 返回解析结果与错误列表；有错误就修，不带错上传。

## 7. 交付

- 把最终 ZIP 交给玩家在游戏内「UGC → 资源库」上传，或交给管理员发布进公共资源库。
- 发布后所有玩家按 资源ID+版本 加载，多人看到同一内容。
