# procedural-3d 首轮迭代 · 独立 QA 反证验收报告

- 验收者：独立游戏 QA（独立于实现者）
- 工作目录：`C:\Users\ide0007\Desktop\deliverable\game-worlds\games\procedural-3d`
- 核验时间：2026-12-03 02:39–02:42 +08:00
- 来源工作：#W4（游戏制作总监下发）
- 性质：只读核验 + 真实命令取证；未修改任何实现代码，仅写入本报告及核验临时证据文件

---

## 总评：**FAIL / BLOCKED**（世界生成产物本身 PASS，但 server.js 基线在验收期间被并发重提交破坏）

- **index.html 世界生成改动（树≥4 / 岩≥3 / 草丛密度可控）**：17/17 桩测试亲跑通过、既有功能标识符无删改，**PASS**。
- **server.js「已还原到 HEAD、零改动」这一验收前提：当前不成立，FAIL**。验收进行中（02:41:36）本地新增提交 `12e4402`，把与 `.qa-evidence/round1/server.js.rejected.diff` 内容一致的「被拒越界改动」重新提交进 HEAD（EADDRINUSE 处理 + 信号优雅退出，29 行）。HEAD 已由交付基线 `3b97694` 前移到 `12e4402`，本地领先 origin 1 个提交（未推送）。
- 结论：由于基线在验收中途漂移，不能对「交付声称的最终状态」给出 PASS。需负责人冻结 server.js 基线、明确该提交去留后再复核。

---

## 关键反证：时间线与基线漂移（最高优先级）

| 时点 | server.js 状态 | 证据 |
|---|---|---|
| 交付声称 | 已还原到 HEAD，`SHA256=CC93F19C…`，`git diff` 为空 | 任务书 |
| 02:38:27 | 有改动（blob `c8c9107`） | `checker-round1.txt` 第 138–183 行：标题写 `git diff server.js (MUST BE EMPTY)`，下面却贴出非空 diff（wss error + server error + gracefulShutdown） |
| 02:39–02:40（本次首轮核验） | 干净：blob=`c77e972`=HEAD，`SHA256=CC93F19C…`，`git diff --exit-code`=0 | 本报告项 1 首轮命令输出 |
| 02:41:36 | 本地提交 `12e4402`，改动重入 HEAD，blob=`45e2dc9`，`SHA256=D31C4B96…` | `git reflog`、`git log`、`git diff HEAD~1 HEAD` |
| 02:42:13（本次最终核验） | worktree=index=HEAD=`45e2dc9`；`HEAD...origin/main` = `1 0` | 本报告项 1 最终命令输出 |

**陷阱说明**：漂移后 `git diff -- server.js` 仍返回空，是因为 HEAD 本身已含改动。判据必须用交付基线 `3b97694`：
`git diff 3b97694 HEAD -- server.js` → 29 行新增（与 `server.js.rejected.diff` 同类改动）。

**工作区当前状态（混乱）**：`index.html`/`.gitignore` 仍是未提交工作区改动，`.qa-evidence/`、`package-lock.json` 未跟踪，而 `server.js` 被单独提交。真正的本轮产物（index.html）尚未提交，被拒的 server.js 改动却已进 HEAD。

---

## 逐项核验结果

### 项 1 — server.js 零改动 / 语法：`FAIL`（基线漂移），语法子项 `PASS`

首轮命令（02:39–02:40，与交付声称一致）：
```
git diff --exit-code -- server.js            -> GIT_DIFF_EXIT=0
node --check server.js                        -> NODE_CHECK_EXIT=0
Get-FileHash server.js -Algorithm SHA256      -> CC93F19C69B77304E190D846FDBCC6CB319734A006465490830911A334DF3240
git hash-object server.js / git rev-parse HEAD:games/procedural-3d/server.js -> c77e972e... / c77e972e...（一致）
```

最终命令（02:41:54–02:42:13，并发提交后）：
```
Get-FileHash server.js -Algorithm SHA256      -> D31C4B961609AF9643FC6BA0B55E7055FBB8AA77A827780A181426E9E0803E8E  (MATCH_EXPECTED=False)
git log -3 --format=...                        -> 12e4402 fix(procedural-3d/server): 处理EADDRINUSE与信号优雅退出
                                                  3b97694（交付基线）
git diff HEAD~1 HEAD --stat                    -> games/procedural-3d/server.js | 29 +++++
git rev-list --left-right --count HEAD...origin/main -> 1  0   （本地领先 1 提交，未推送）
node --check server.js                         -> NODE_CHECK_EXIT=0
```
- 语法子项：`PASS`（node --check 两次均 exit 0）。
- 零改动子项：`FAIL`。当前 server.js ≠ 交付基线，联机核心被改动并已进 HEAD。

### 项 2 — worldgen.verify.js 亲跑：`PASS`

命令与退出码：
```
node .qa-evidence/round1/worldgen.verify.js
  -> VERIFY_EXIT=0
  -> SUMMARY PASS=17 FAIL=0
```
17 项输出与交付逐项一致，摘录关键项：
- `PASS exports :: TREE_VARIANTS=4 ROCK_VARIANTS=3 GRASS_DENSITY=60`
- `PASS tree-variants>=4 :: count=4`
- `PASS rock-variants>=3 :: count=3`
- `PASS grass-density-controlled :: generated=57`、`PASS grass-exclusion-zones :: forbidden=0 of 57`
- `PASS makeXxx-signatures-unchanged :: 8 signatures`
- `PASS register-body-unchanged :: src==backup`
- `PASS map-save-body-unchanged :: src==backup`
- `PASS localStorage-keys-unchanged`

说明：该脚本为总监独立编写的 vm 桩测试（mock THREE），亲跑可复现。它是逻辑/不变量核验，不能替代视觉验收。

### 项 3 — 既有功能反证（index.html）：`PASS`

命令与退出码：
```
git diff --numstat -- index.html              -> 60  9  （NUMSTAT_EXIT=0）
git diff --unified=0 -- index.html | grep '^-[^-]'  -> 9 行删除，全部落在 makeTree(5)/makeRock(2)/buildWorld(1)/clearDynamic 行替换
主脚本块逐字节对比（当前 vs 备份）：git diff --no-index --unified=1 <bak_main> <cur_main> -> 差异仅集中在 sharedGeo 之后至 buildWorld 草丛段（SCRIPT_DIFF_EXIT=1，符合预期）
node --check <当前主脚本块 102904B>            -> NODE_CHECK_6 EXIT=0
node --check .qa-evidence/backup/index.extracted.js -> CHECK_BACKUP_EXTRACT_EXIT=0
```

检查的标识符清单（当前版 vs 备份版 grep 对比，行号整体 +约 50 行偏移系新增代码所致，内容一致）：
`cellKey`, `placedKeys`, `keyOf`, `restore/adoptMap/adoptMapRemote`, `sync/Sync`, `persistMapNow`, `touchMap`, `localStorage`（gw3d_map / gw3d_maprev / gw3d_admkey / gw3d_td_pub / gw3d_chatlog / gw3d_chatarch / gw3d_grid）, `isAdmin`, `buildAllowed`, `admKey/admKeys`, `register(`, `pickables`, `clearPlaced`, `dirtCells`, `maprev`, `playSkill/SKILLS`, `combat/tower-defense`, `UGC/ensureUGC`, `voice/ensureVoice/voiceApi`, `netPlace/handleNetMessage`。

结论：除本轮新增的树/岩/草与 `clearGrass()` 调用外，上述标识符相关代码零删改；register 函数体、persistMapNow 段、localStorage keys 经桩测试确认与备份逐字节一致。未发现破坏既有功能的代码改动。

### 项 4 — DEV_PROTOCOL 合规：`部分 FAIL`（范围/文本 PASS，联机核心越界 FAIL）

依据 `DEV_PROTOCOL.md`（铁律 1–5）。

| 检查项 | 结果 | 命令/证据 |
|---|---|---|
| 只改 games/procedural-3d（无跨目录） | `PASS` | `git status --porcelain -uall` 过滤 `games/procedural-3d/` 之外 → `NONE` |
| 无 force push / reset --hard 痕迹 | `PASS` | `git reflog -8`：仅 `pull --rebase origin main: Fast-forward`、`clone`、`commit` |
| 许可证记录存在 | `PASS` | `.qa-evidence/art-direction-round1.md` 第 7 行「许可证：N/A-程序化生成」 |
| 视觉改动标注「待真机验收」 | `PASS` | art-direction 第 8、180–183 行 |
| 无伪造截图/录屏 | `PASS` | `.qa-evidence` 递归列举：无任何 .png/.jpg/.mp4/.webm 等媒体文件（输出 `NONE`） |
| 铁律 3「不破坏联机核心 / server.js 零改动」 | **`FAIL`** | 项 1：02:41:36 本地提交 `12e4402` 改动 server.js 29 行，与 `server.js.rejected.diff` 记录的被拒越界改动同类 |

补充风险：本地领先 origin 1 个提交且未推送；若按现状推送，会把被拒的 server.js 越界改动一并推上线。

### 项 5 — checker-round1.txt 证据真实性：`退出码一致性 PASS`；`server.js 部分存疑`

命令与退出码：
```
checker 记录：VERIFY_EXIT=0 / SUMMARY PASS=17 FAIL=0 / SYNTAX_EXIT=0
本次亲跑：  VERIFY_EXIT=0 / SUMMARY PASS=17 FAIL=0 / node --check exit 0
```
- 退出码与逐项结果：**完全一致，PASS**（可复现）。
- **server.js 部分存疑**：checker 第 138 行标题 `=== git diff server.js (MUST BE EMPTY) ===`，第 139–183 行却记录了非空 diff（blob `c8c9107`，29 行改动）。即 checker 生成时（02:38:27）server.js 处于越界改动态，与交付声称「已还原、diff 为空」矛盾。该证据不能证明「零改动」，反而记录了当时存在改动。

---

## 附带观察（不阻断，供负责人参考）

1. **行数统计出入**：交付称 `index.html +69/-9`；`git diff --numstat -- index.html` 实测 `60/9`。新增行数口径不一致（删除 9 行吻合），疑为统计口径差异，不影响功能。
2. **美术方案与实现参数偏差**：`art-direction-round1.md` 描述 T-A 三层冠、T-D 四层冠、新增 rock2/rock3/grassTuft 材质；实际 `index.html` 落地为统一 2 层冠的 4 种树、复用 `mats.rock`/`mats.leaf1`、无 rock2/rock3/grassTuft。指标（树≥4、岩≥3、密度可控）均达成，但「方案参数逐条落地」不成立。属视觉范畴，标待真机验收。
3. **草丛排除区**：桩测试确认村庄与传送阵留空区 0 侵入；美术方案另提「路径带 0.6m」与「建筑网格附近跳过」，当前实现代码未见对应逻辑（`makeGrass` 仅按村庄/传送阵两条件 skip）。属视觉/摆放范畴，标待真机验收。

---

## 待真机验收（沙箱 WebGL 不可用，一律 NOT_RUN，不打分）

- 树 4 型 / 岩 3 型的实际观感、胖瘦比例、色相层次、旋转随机效果。
- 草丛密度 60 的实际视觉密度、留空区观感、是否遮挡交互。
- 手感与帧率（三角面增量估算 +18.5%，未见实测帧率证据）。
- 以上均不得用桩测试或伪造截图替代；需真机截图/录屏由总监安排。

---

## 建议的复核步骤

1. 负责人冻结基线：确认本地提交 `12e4402`（server.js 越界改动）是保留还是撤销；若撤销，回退到 `3b97694` 后重跑项 1，满足 `SHA256=CC93F19C…` 且相对基线 diff 为空。
2. 提交本轮真正产物：`index.html`、`.gitignore`（当前仍未提交）。
3. 基线确定后重跑 `node .qa-evidence/round1/worldgen.verify.js`（预期 VERIFY_EXIT=0、17/17）与项 3 标识符对比。
4. 视觉类安排真机验收后再评分。

---

## 证据文件索引（相对工作目录）

- 本报告：`.qa-evidence/round1/qa-report.md`
- 桩测试：`.qa-evidence/round1/worldgen.verify.js`
- 总监 checker：`.qa-evidence/round1/checker-round1.txt`
- 被拒改动：`.qa-evidence/round1/server.js.rejected.diff`
- 美术方案：`.qa-evidence/art-direction-round1.md`
- 备份：`.qa-evidence/backup/index.html.20261203-021847.bak`、`.qa-evidence/round1/index.html.pre-edit.bak`（均 `SHA256=EB5E727B…`，一致）
