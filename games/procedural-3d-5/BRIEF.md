# 游戏5 原型任务书（prototype-fast 技能）

```text
QUESTION:   采集→合成→建造→过夜的生存循环，好不好玩、想不想再来一局？
CORE VERB:  采集（砍树挖石采果）→ 消耗（合成/建造/吃）
THROWAWAY:  no——用户拍板全清单一次做完，代码按可成长结构写
TIMEBOX:    首版已完成（2026-12-03），进入调参迭代期
KEEP IF:    真机试玩的玩家不用解释就自己去砍树，主动合成装备、天黑前盖房或囤粮，死后想再来一局
KILL IF:    玩家需要讲解才知道干什么，或核心动作必须靠任务指引才发生
RETUNE:     单项不对味（太慢/太密/太狠）就改文件顶部常量再试
RESULT:     待真机试玩——沙箱无显卡，手感与节奏必须由玩家报告
```

## 调参入口（都在文件顶部常量区，改一行就能调）
- `js/player.js`：SPEED 移动速度、JUMP_V 跳跃力、ATTACK_CD 攻击间隔、REACH 采集距离
- `js/world.js`：COUNTS 各资源数量、RESPAWN_SEC 再生秒数
- `js/ai.js`：MAX_DAY/MAX_NIGHT 白天夜晚刷怪上限、CHASE_R/GIVEUP_R 追击半径、REACT 反应延迟、ATK 怪物攻击力
- `js/survival.js`：饥饿速度、DAY_LENGTH（js/core.js）一天时长
- 调试面板：游戏里按 ` 键开关，看坐标/怪物数/击杀数/帧率
