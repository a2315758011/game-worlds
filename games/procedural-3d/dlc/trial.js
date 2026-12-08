// 个人试炼系统（GAME2-PLAY-LOOP-001）：探索/准备 → 放置怪物出生点挑战 → 战斗 →
// 经验与试炼币 → 升级强化 → 更高阶段。奖励只基于当前客户端 combatStats() 可核验的击杀计数，
// 不涉及跨玩家归属，不改网络协议与存档格式（进度存独立 localStorage 键，仅本机有效）。
// 经验升级曲线优化（玩法优化0521）：二次曲线前快后缓加速，老档 level/xp 口径自适应无需迁移。
// 职业专精路线（玩法优化0531）：三条一次性专精对应三系强化线永久加成，与随机天赋池互补。
// 满级后成长目标（玩法优化0546）：宗师之路——满级后击杀累计宗师点，每50杀发里程碑奖，长线不断档。
// 属性变化预览（玩法优化0551）：强化按钮显示「当前→下一级」真实数值（含专精/天赋加成），买前看得见提升。
// 成长方案重置（玩法优化0556）：三系强化可付费重置，返还已花费试炼币的 70%，选错路线有回头路；专精与天赋不受影响。
// 武器类型差异（玩法优化0561）：长剑/重锤/双刃三把武器伤害与冷却各有取舍，可随时切换；伤害×2.5 封顶与冷却 0.5 下限不变，极值端武器收益收敛。
// 装备词条组合（玩法优化0566）：试炼币买断三种词条，集齐两两/全套组合触发共鸣加成，与强化/专精乘算联动。
// 装备稀有度层级（玩法优化0576）：紫色稀有词条单价更高加成更强，不参与共鸣，与普通词条共用乘算管线。
// 装备打造系统（玩法优化0581）：击杀掉精铁，材料+试炼币在打造台随机打造未拥有的词条，获取词条的第二条路。
// 装备对比面板（玩法优化0586）：武器卡显示按当前 Build 试算的实战伤害/冷却（含强化/专精/词条/封顶），换装前直接对比。
// 装备回收（玩法优化0596）：已镶嵌词条可两步确认回收，按直购价五折返还试炼币（普通40/稀有75），共鸣自动重算。
// 金币来源说明（玩法优化0601）：面板汇总展示全部试炼币获取途径与规则，收入构成一目了然。
// 金币消耗出口（玩法优化0606）：试炼币兑换精铁衔接打造台，满级全词条后金币仍有去处；兑换价比直购贵，纯消耗无套利。
// 每日轮换特惠（玩法优化0616）：每天按日期轮换一枚词条八折特惠，给玩家每天打开面板的理由；特惠价仍高于回收价，无买卖套利。
// 环境危险预警（玩法优化0641）：波次预告与待战角标播报词缀效果数值，玩家提前知道这波危险在哪。
// 治疗药水（玩法优化0646）：30币一瓶回50血，战斗中按 H 或面板使用，波次挑战唯一的主动回血手段；只耗币不产币无套利。
// Boss复挑战（玩法优化0276）：波次挑战死亡后按钮变「再战」，一键从第1波重开，死亡 toast 附提示；手动停止不触发。
// 随时重看教程（玩法优化0836）：面板标题栏📖按钮切换教程区块显隐，教程文案抽纯函数 tutorialText。
// 连续通关奖励（玩法优化0901）：整波清空连击递增，每波+5💰封顶+30，超时未清空清零；面板波次区展示当前连击。
const LS_KEY='gw3d_trial_v1';

// ---------- 可解释的数值表（纯函数，供测试提取） ----------
// 5 个递进阶段：目标为累计击杀数（本客户端可核验口径），奖励为阶段一次性试炼币
export const TRIAL_STAGES=[
  {n:'初出茅庐',kills:5, coins:50},
  {n:'小有所成',kills:15,coins:120},
  {n:'声名鹊起',kills:30,coins:250},
  {n:'身经百战',kills:50,coins:450},
  {n:'一代宗师',kills:80,coins:800},
];
export const MAX_LEVEL=20;                 // 等级上限
export const DIFFS=[1,1.15,1.3,1.5,1.7];   // 阶段难度倍率（怪物生命/攻击），封顶 1.7 不再叠加
// 玩法冲刺R4升级三选一天赋池：每次升级得1张强化券，从池中随机3选1（可叠加，随存档保留）
export const PERKS={
  dmg: {name:'凶猛',icon:'⚔️',desc:'技能伤害 +8%'},
  hp:  {name:'坚韧',icon:'❤️',desc:'生命上限 +20'},
  cd:  {name:'轻盈',icon:'💨',desc:'技能冷却 -6%'},
  coin:{name:'贪婪',icon:'💰',desc:'试炼币收益 +15%'},
  xp:  {name:'悟性',icon:'⭐',desc:'经验收益 +15%'},
};
export const UPGRADES={
  dmg:{name:'技能强化',icon:'⚔️',desc:'技能伤害 +10%/级',max:5,cost:[60,110,180,270,380]},
  hp: {name:'体魄强化',icon:'❤️',desc:'生命上限 +20/级（立即回复差额）',max:5,cost:[50,100,160,240,340]},
  cd: {name:'冷却强化',icon:'💨',desc:'技能冷却 -8%/级',max:5,cost:[55,105,170,250,360]},
};
// 职业专精（玩法优化0531）：开局一次性选定一条路线，对应强化线每级效果永久 +50%，不可更改
export const SPECS={
  dmg:{name:'狂战士专精',icon:'⚔️',desc:'技能强化每级 +10% → +15%'},
  hp: {name:'守护者专精',icon:'❤️',desc:'体魄强化每级 +20 → +30 生命'},
  cd: {name:'迅捷专精',icon:'💨',desc:'冷却强化每级 -8% → -12%'},
};
// 宗师之路（玩法优化0546）：满级后每 MASTERY_STEP 次击杀发一个里程碑奖 MASTERY_REWARD 试炼币
export const MASTERY_STEP=50;
export const MASTERY_REWARD=100;
// 武器类型差异（玩法优化0561）：三把武器伤害/冷却各有取舍，可随时切换（新手友好，试错零成本）
export const WEAPONS={
  sword:{name:'长剑',icon:'⚔️',dmg:1,cd:1,desc:'均衡制式：伤害与冷却无修正'},
  hammer:{name:'重锤',icon:'🔨',dmg:1.25,cd:1.2,desc:'重击流：技能伤害 +25%，冷却 +20%'},
  dagger:{name:'双刃',icon:'🗡️',dmg:0.85,cd:0.8,desc:'迅捷流：技能伤害 -15%，冷却 -20%'},
};
// 装备词条组合（玩法优化0566）：试炼币买断词条（各限一枚），集齐组合触发共鸣加成
export const RUNE_COST=80;
export const RUNES={
  sharp:{name:'锋利',icon:'🗡️',dmg:1.08,cd:1,   hp:1,   desc:'技能伤害 +8%'},
  swift:{name:'轻快',icon:'💨',dmg:1,   cd:0.92,hp:1,   desc:'技能冷却 -8%'},
  tough:{name:'坚韧',icon:'🛡️',dmg:1,   cd:1,   hp:1.10,desc:'生命上限 +10%'},
};
// 装备稀有度层级（玩法优化0576）：紫色稀有词条，单价更高、加成更强，不参与普通词条共鸣
export const RUNE_RARE_COST=150;
export const RUNES_RARE={
  fury:{name:'狂热',icon:'🔥',rare:true,dmg:1.15,cd:1,   hp:1,   desc:'技能伤害 +15%'},
  tempo:{name:'时流',icon:'⏳',rare:true,dmg:1,   cd:0.85,hp:1,   desc:'技能冷却 -15%'},
  vital:{name:'活力',icon:'💗',rare:true,dmg:1,   cd:1,   hp:1.18,desc:'生命上限 +18%'},
};
// 装备打造系统（玩法优化0581）：打造台定价——材料+试炼币随机打造未拥有的词条，比直购省币
export const FORGE={common:{mats:6,coins:60},rare:{mats:10,coins:75}};
export const RUNE_COMBOS={
  gale:   {keys:['sharp','swift'],     name:'疾风利刃',icon:'🌪️',dmg:1,   cd:0.95,hp:1,   desc:'冷却再 -5%'},
  balance:{keys:['sharp','tough'],     name:'攻守兼备',icon:'⚖️',dmg:1.05,cd:1,   hp:1,   desc:'伤害再 +5%'},
  wall:   {keys:['swift','tough'],     name:'游走铁壁',icon:'🧭',dmg:1,   cd:1,   hp:1.05,desc:'生命再 +5%'},
  full:   {keys:['sharp','swift','tough'],name:'全套共鸣',icon:'✨',dmg:1.05,cd:0.95,hp:1.05,desc:'三项再各 +5%'},
};
export function hasRune(st,key){ return Array.isArray(st&&st.runes)&&st.runes.includes(key); }
// 购买词条（普通+稀有共用入口，0576）：非法键/已拥有/试炼币不足返回 false，成功扣费并镶嵌；0616 起支持传入特惠价
export function buyRune(st,key,price){
  const cost=price||(RUNES[key]?RUNE_COST:(RUNES_RARE[key]?RUNE_RARE_COST:0));
  if(!cost||hasRune(st,key)||!(st.coins>=cost))return false;
  st.coins-=cost; st.runes.push(key); return true;
}
// 每日轮换特惠（玩法优化0616）：按日期确定性轮换一枚词条八折特惠（普通64/稀有120），特惠价仍高于回收价（40/75）无买卖套利
export const SPECIAL_DISCOUNT=0.8;
export function dailySpecialKey(now){
  const d=now||new Date();
  const day=Math.floor((d-new Date(d.getFullYear(),0,0))/86400000)+d.getFullYear()*1000;
  const keys=Object.keys(RUNES).concat(Object.keys(RUNES_RARE));
  return keys[day%keys.length];
}
export function specialPriceOf(key){
  const base=RUNES[key]?RUNE_COST:(RUNES_RARE[key]?RUNE_RARE_COST:0);
  return base?Math.round(base*SPECIAL_DISCOUNT):0;
}
// 装备回收（玩法优化0596）：已镶嵌词条按直购价五折返还（低于任何获取成本，无套利空间），移除后共鸣自动重算
export const RUNE_RECYCLE={common:40,rare:75};
export function recycleRune(st,key){
  if(!hasRune(st,key))return false;
  const price=RUNES_RARE[key]?RUNE_RECYCLE.rare:RUNE_RECYCLE.common;
  st.runes=st.runes.filter(r=>r!==key); st.coins+=price; return price;
}
// 当前已触发的组合键列表（全套共鸣与两两组合可同时生效）
export function activeRunes(st){ return Object.keys(RUNE_COMBOS).filter(k=>RUNE_COMBOS[k].keys.every(r=>hasRune(st,r))); }
// 金币来源说明（玩法优化0601）：汇总当前生效的全部试炼币获取途径，规则文案与实际数值函数同源
export function coinSources(st){
  const greedy=st&&st.perks&&st.perks.coin||0;
  return [
    {icon:'⚔️',label:'击杀怪物',detail:'按强度 5+强度/20'+(greedy>0?('，贪婪天赋 '+greedy+' 层收益 +'+(greedy*15)+'%'):'（贪婪天赋每层 +15%）')},
    {icon:'🌊',label:'波次通关',detail:'基础 10+5×波数（丰饶词缀 ×1.5，神速 +15 / 无伤 +10，连续通关每波+5封顶+30）'},
    {icon:'🎯',label:'阶段目标',detail:'累计击杀里程碑，一次性 50~800 试炼币'},
    {icon:'🏆',label:'宗师里程碑',detail:'满级后每 '+MASTERY_STEP+' 杀 +'+MASTERY_REWARD},
    {icon:'♻️',label:'装备回收',detail:'普通 +'+RUNE_RECYCLE.common+' / 稀有 +'+RUNE_RECYCLE.rare},
  ];
}
// 敌人机制图鉴（玩法优化0821）：把散在 combat.js 的敌人机制汇总成面板可查条目，数值与实现同源
export function bestiaryEntries(){
  return [
    {icon:'⭐',label:'精英怪',detail:'生命×5、攻击×1.5、体型×1.6，每3波与阶段高潮出现'},
    {icon:'🎯',label:'弱点部位',detail:'从怪物背后攻击伤害×2，绕后打最划算'},
    {icon:'💥',label:'可破坏弱点',detail:'精英弱点承伤达最大生命15%即破坏，其攻击永久×0.8且不再吃双倍'},
    {icon:'👹',label:'多阶段Boss',detail:'血量66%/33%两档变强（终档速度×1.5/攻击×1.3），转换有0.8秒停顿可喘息'},
    {icon:'😨',label:'低血恐慌',detail:'普通怪残血会一次性后撤2.5秒，此时追击最安全（精英不适用）'},
    {icon:'🌀',label:'波次词缀',detail:'第2波起每波随机1个（迅捷/坚韧/狂暴/丰饶），效果在波次预告播报'},
  ];
}
function runeMult(st,kind){
  let m=1;
  for(const k of (Array.isArray(st&&st.runes)?st.runes:[])){ const r=RUNES[k]||RUNES_RARE[k]; m*=(r&&r[kind])||1; } // 词条自身系数（普通+稀有，0576）
  return activeRunes(st).reduce((acc,k)=>acc*RUNE_COMBOS[k][kind],m); // 再乘组合共鸣系数
}
export function runeDmgMult(st){ return runeMult(st,'dmg'); }
export function runeCdMult(st){ return runeMult(st,'cd'); }
export function runeHpMult(st){ return runeMult(st,'hp'); }
// 升到 level+1 级所需经验（0521 优化曲线：30+20L+2L²，前期升级更快正反馈足，10级后逐步拉开长线目标）
// 前5级 52/78/108/142/180 均快于旧线性曲线（60/100/140/180/220），20级累计约1.05万（旧8800，+20%）
export function xpNeed(level){ return 30+20*level+2*level*level; }
// 阶段难度：stageIdx 为已完成阶段数（0-5），越界封顶最后一档
export function stageDiff(stageIdx){ return DIFFS[Math.max(0,Math.min(stageIdx,DIFFS.length-1))]; }
// 累计击杀对应的已完成阶段数
export function stageOf(kills){ let n=0; for(const s of TRIAL_STAGES) if(kills>=s.kills)n++; return n; }
// 单次有效击杀的收益：怪物越强收益越高（maxhp 为含难度倍率的实际值）
export function killReward(maxhp){
  return {xp:Math.max(8,Math.round((maxhp||100)/6)), coins:5+Math.round((maxhp||100)/20)};
}
export function newTrialState(){
  return {xp:0,level:1,coins:0,seenKills:0,totalKills:0,stageDone:0,upg:{dmg:0,hp:0,cd:0},
    perks:{dmg:0,hp:0,cd:0,coin:0,xp:0},pendingChoices:0,offer:null,onboarded:false,waveBest:0,spec:null,
    mastery:0,masteryDone:0,weapon:'sword',runes:[],mats:0,potions:0,waveRetry:false};
}
// 三选一发牌：从天赋池随机抽3个不重复的
export function sample3(){
  const ks=Object.keys(PERKS), out=[];
  while(out.length<3){ const k=ks[Math.floor(Math.random()*ks.length)]; if(!out.includes(k))out.push(k); }
  return out;
}
// 应用一次三选一选择：券有效且选中的天赋在本轮牌面里才生效
export function applyPerkChoice(st,key){
  if(!st.pendingChoices||!st.offer||!st.offer.includes(key)||!PERKS[key])return false;
  st.perks[key]=(st.perks[key]||0)+1; st.pendingChoices--;
  st.offer=st.pendingChoices>0?sample3():null;
  return true;
}
// 发放一次击杀奖励：经验入级（逐级扣除），贪婪/悟性天赋加成收益，返回本次明细
export function grantKill(st,maxhp){
  const r=killReward(maxhp);
  const cm=1+0.15*(st.perks&&st.perks.coin||0), xm=1+0.15*(st.perks&&st.perks.xp||0);
  const xp=Math.round(r.xp*xm), coins=Math.round(r.coins*cm);
  st.xp+=xp; st.coins+=coins;
  const mats=1+((maxhp||100)>=300?1:0); // 0581 精铁掉落：普通怪1块，高强度怪（精英/Boss）2块
  st.mats=(st.mats||0)+mats;
  let levels=0;
  while(st.level<MAX_LEVEL&&st.xp>=xpNeed(st.level)){ st.xp-=xpNeed(st.level); st.level++; levels++; }
  if(st.level>=MAX_LEVEL){ st.xp=Math.min(st.xp,xpNeed(MAX_LEVEL)-1); st.mastery=(st.mastery||0)+1; } // 0546 满级后经验封顶，击杀转宗师点
  return {xp,coins,levels,mats};
}
// 打造词条（0581）：材料+试炼币随机打造该等级一枚未拥有的词条，成功返回键名；材料不足/余额不足/该等级已全有返回 false
export function forgeRune(st,tier){
  const cfg=FORGE[tier]; if(!cfg)return false;
  const pool=Object.keys(tier==='rare'?RUNES_RARE:RUNES).filter(k=>!hasRune(st,k));
  if(!pool.length||(st.mats||0)<cfg.mats||!(st.coins>=cfg.coins))return false;
  const key=pool[Math.floor(Math.random()*pool.length)];
  st.mats-=cfg.mats; st.coins-=cfg.coins; st.runes.push(key);
  return key;
}
// 试炼币兑换精铁（玩法优化0606）：金币消耗出口——30币换2精铁衔接打造台；经兑换打造普通词条总成本 60+3×30=150币（直购80）、稀有 75+5×30=225币（直购150），兑换价永远贵于直购，纯消耗无套利
export const MATS_EXCHANGE={coins:30,mats:2};
export function exchangeMats(st){
  if(!(st&&st.coins>=MATS_EXCHANGE.coins))return false;
  st.coins-=MATS_EXCHANGE.coins; st.mats=(st.mats||0)+MATS_EXCHANGE.mats;
  return {coins:MATS_EXCHANGE.coins,mats:MATS_EXCHANGE.mats};
}
// 治疗药水（玩法优化0646）：波次挑战唯一的主动回血手段——30币一瓶回50血，战斗中按 H 或面板使用；只耗币不产币，无套利
export const POTION={cost:30,heal:50};
export function buyPotion(st){ // 余额不足返回 false，成功扣费 +1 瓶
  if(!(st&&st.coins>=POTION.cost))return false;
  st.coins-=POTION.cost; st.potions=(st.potions||0)+1;
  return {cost:POTION.cost};
}
export function usePotion(st,curHp,maxHp){ // 无药/满血/死亡/非法上限返回 null，成功 -1 瓶并返回实际可回复量（上限截断）
  if(!(st&&(st.potions||0)>0))return null;
  if(!(maxHp>0)||!(curHp>0)||curHp>=maxHp)return null;
  const healed=Math.min(POTION.heal,maxHp-curHp);
  st.potions--;
  return {healed};
}
// 阶段奖励：按累计击杀补发未结算的阶段，stageDone 防重复触发
export function grantStages(st,killsNow){
  const done=stageOf(killsNow); let bonus=0;
  while(st.stageDone<done&&st.stageDone<TRIAL_STAGES.length){ bonus+=TRIAL_STAGES[st.stageDone].coins; st.stageDone++; }
  st.coins+=bonus; return bonus;
}
// 宗师之路里程碑（0546）：满级后每 MASTERY_STEP 杀发 MASTERY_REWARD，masteryDone 防重复领取
export function grantMastery(st){
  const avail=Math.floor((st.mastery||0)/MASTERY_STEP), n=avail-(st.masteryDone||0);
  if(n<=0)return 0;
  st.masteryDone=avail;
  return n*MASTERY_REWARD;
}
export function upgradeCost(key,curLv){
  const u=UPGRADES[key]; if(!u||curLv>=u.max)return null;
  return u.cost[curLv];
}
export function applyUpgrade(st,key){
  const c=upgradeCost(key,st.upg[key]);
  if(c==null||st.coins<c)return false;
  st.coins-=c; st.upg[key]++; return true;
}
// 成长方案重置（玩法优化0556）：清空三系强化等级，返还已花费试炼币的 RESET_REFUND 比例（向下取整）
export const RESET_REFUND=0.7;
export function spentUpgrades(st){
  return Object.keys(UPGRADES).reduce((sum,k)=>{
    const u=UPGRADES[k],lv=Math.min(st.upg[k]||0,u.max);
    for(let i=0;i<lv;i++)sum+=u.cost[i];
    return sum;
  },0);
}
export function resetUpgrades(st){
  const spent=spentUpgrades(st);
  if(spent<=0)return 0;
  const refund=Math.floor(spent*RESET_REFUND);
  st.upg={dmg:0,hp:0,cd:0};
  st.coins+=refund;
  return refund;
}
// 选择职业专精（0531）：一次性，选定后不可更改；非法键或已选过返回 false
export function chooseSpec(st,key){
  if(st.spec||!SPECS[key])return false;
  st.spec=key; return true;
}
// 切换武器（0561）：可随时切换，非法键返回 false；未知武器键（老档）按长剑兜底
export function chooseWeapon(st,key){
  if(!WEAPONS[key])return false;
  st.weapon=key; return true;
}
export function weaponDmg(st){ return (WEAPONS[st&&st.weapon]||WEAPONS.sword).dmg; }
export function weaponCd(st){ return (WEAPONS[st&&st.weapon]||WEAPONS.sword).cd; }
// 装备对比面板（玩法优化0586）：按当前 Build（强化/专精/词条/封顶全管线）试算每把武器的实战伤害与冷却，只换武器键不改原档
export function weaponCompare(st){
  return Object.keys(WEAPONS).map(k=>({key:k,icon:WEAPONS[k].icon,name:WEAPONS[k].name,
    dmg:Math.round(dmgMult({...st,weapon:k})*100)+'%',cd:Math.round(cdMult({...st,weapon:k})*100)+'%',
    cur:st.weapon===k}));
}
// 强化真实数值（均有上限）：伤害×2.5 封顶、生命 300 封顶、冷却 -52% 封顶；天赋与商店乘算/叠加
// 0531 专精：选中线每级效果 +50%（0.10→0.15 / 20→30 / 0.08→0.12），封顶不变
// 0561 武器：伤害/冷却系数乘算进最终值，封顶与下限仍作用于含武器的结果（极值端武器收益收敛，中盘差异明显）
// 0566 词条：三种词条与组合共鸣系数乘算进最终值，封顶与下限同样作用于含词条的结果
export function dmgMult(st){ const per=st.spec==='dmg'?0.15:0.10; return Math.min(2.5,(1+per*st.upg.dmg)*(1+0.08*(st.perks&&st.perks.dmg||0))*weaponDmg(st)*runeDmgMult(st)); }
export function hpMax(st){ const per=st.spec==='hp'?30:20; return Math.min(300,Math.round((100+per*st.upg.hp+20*(st.perks&&st.perks.hp||0))*runeHpMult(st))); }
export function cdMult(st){ const per=st.spec==='cd'?0.12:0.08; return Math.max(0.5,(1-per*st.upg.cd)*(1-0.06*(st.perks&&st.perks.cd||0))*weaponCd(st)*runeCdMult(st)); }

// 属性变化预览（玩法优化0551）：返回强化线「当前→下一级」真实数值（含专精/天赋加成与封顶），满级返回 null
export function upgradePreview(st,key){
  if(!UPGRADES[key]||st.upg[key]>=UPGRADES[key].max)return null;
  const nxt={...st,upg:{...st.upg,[key]:st.upg[key]+1}};
  if(key==='dmg')return {label:'伤害',cur:Math.round(dmgMult(st)*100)+'%',next:Math.round(dmgMult(nxt)*100)+'%'};
  if(key==='hp')return {label:'生命',cur:String(hpMax(st)),next:String(hpMax(nxt))};
  if(key==='cd')return {label:'冷却',cur:Math.round(cdMult(st)*100)+'%',next:Math.round(cdMult(nxt)*100)+'%'};
  return null;
}

// 词条购买前后属性展示（玩法优化0631）：未拥有词条卡显示按当前Build（已镶词条+共鸣）试算的实战数值变化，只列受影响项；已拥有/非法键返回 null
export function runePreview(st,key){
  if(!(RUNES[key]||RUNES_RARE[key])||hasRune(st,key))return null;
  const pct=v=>Math.round(v*100)+'%';
  const names={dmg:'伤害',cd:'冷却',hp:'生命'};
  const cur={dmg:runeMult(st,'dmg'),cd:runeMult(st,'cd'),hp:runeMult(st,'hp')};
  const st2=Object.assign({},st,{runes:(Array.isArray(st&&st.runes)?st.runes:[]).concat(key)});
  return ['dmg','cd','hp']
    .map(k=>({label:names[k],cur:pct(cur[k]),next:pct(runeMult(st2,k))}))
    .filter(x=>x.cur!==x.next);
}

// ---------- 波次挑战（玩法优化0281/0286/0291/0296/0301/0306/0311） ----------
// 在试炼系统上叠加可选挑战节奏：预告→准备期→刷一波→清空结算→下一波，死亡或手动停止即结束。
// 只用 combat 模块既有公开接口（combatSpawnOne/combatStats/combatDebug/makeBossCfg），不改刷怪内核。
export const WAVE_PREP=8;        // 0296 波间准备时间（秒），预告下一波构成
export const WAVE_LIMIT=90;      // 单波超时（秒）：防出生点方块怪干扰清空判定永不结束
export const WAVE_FAST=45;       // 0291 额外目标：45 秒内清波算「神速」，额外奖励
export const WAVE_SPAWN_GAP=0.8; // 波内刷怪间隔（秒），避免同帧全部落地
export const AFFIXES={           // 0301 随机波次词缀：纯数值乘算，不改行为
  swift:{name:'迅捷',icon:'💨',spd:1.35,desc:'怪物移速 +35%'},
  tough:{name:'坚韧',icon:'🛡️',hp:1.4,desc:'怪物生命 +40%'},
  frenzy:{name:'狂暴',icon:'💢',atk:1.3,desc:'怪物攻击 +30%'},
  rich:{name:'丰饶',icon:'💰',reward:1.5,desc:'通关奖励 +50%'},
};
export function waveCount(w){ return Math.min(4+w,12); }        // 每波数量：5,6,7…12 封顶（可解释）
export function isEliteWave(w){ return w%3===0; }               // 0286 每 3 波混入精英（与阶段精英同构）
export function rollAffix(w){                                   // 第 2 波起每波随机 1 个词缀
  if(w<2)return null;
  const ks=Object.keys(AFFIXES); return ks[Math.floor(Math.random()*ks.length)];
}
// 合成本波怪物配置：词缀乘算 + 精英放大（与 combat.makeBossCfg 同构：hp×5/atk×1.5/体型×1.6）
export function buildWaveMon(base,affixKey,elite){
  const a=(affixKey&&AFFIXES[affixKey])||{};
  const attrs={...(base.attrs||{})};
  if(a.hp)attrs.hp=Math.round((attrs.hp||100)*a.hp);
  if(a.atk)attrs.atk=Math.round((attrs.atk||10)*a.atk);
  if(a.spd)attrs.spd=Math.round(((attrs.spd||1.5)*a.spd)*100)/100;
  const size={...(base.size||{}),s:((base.size&&base.size.s)||1)*(a.spd?0.92:1)};
  const cfg={...base,attrs,size};
  if(!elite)return cfg;
  return {...cfg,name:'精英·'+(cfg.name||'怪物'),boss:true,
    attrs:{...attrs,hp:Math.round((attrs.hp||100)*5),atk:Math.round((attrs.atk||10)*1.5)},
    size:{...size,s:(size.s||1)*1.6}};
}
export function waveClearBonus(w,affixKey){ // 波通关基础奖（0296/0311 之外的部分），丰饶词缀加成
  const base=10+5*w;
  return Math.round(base*((affixKey&&AFFIXES[affixKey]&&AFFIXES[affixKey].reward)||1));
}
// 连续通关奖励（玩法优化0901）：整波清空连击递增，第2波起每波+5💰封顶+30，超时未清空清零（纯函数供测试）
export function waveStreakBonus(streak){ return Math.max(0,Math.min((streak||0)-1,6))*5; }

// ---------- 运行时 ----------
let C=null;            // {combat,toast}
let st=newTrialState();
let chip=null,panel=null;
let uiT=0,showIntro=false;

export function initTrial(ctx){
  C=ctx; C._pending=C._pending||[];
  try{ const saved=JSON.parse(localStorage.getItem(LS_KEY));
    if(saved&&typeof saved==='object'){ st={...newTrialState(),...saved,
      upg:{...newTrialState().upg,...(saved.upg||{})},
      perks:{...newTrialState().perks,...(saved.perks||{})}};
      if(!SPECS[st.spec])st.spec=null; // 0531 非法专精键清洗（老档无 spec 字段自然为 null）
      if(!WEAPONS[st.weapon])st.weapon='sword'; // 0561 非法/缺失武器键清洗为长剑（老档无需迁移）
      st.runes=Array.isArray(st.runes)?[...new Set(st.runes)].filter(k=>RUNES[k]||RUNES_RARE[k]):[]; // 0566 词条数组清洗：去重+剔除非法键（0576 起稀有键同样合法；老档无字段自然为空）
      st.mats=Number(st.mats)||0; // 0581 精铁数量清洗（老档无字段自然为0）
      st.potions=Math.max(0,Math.floor(Number(st.potions)||0)); // 0646 药水持有数清洗（老档无字段自然为0）
      st.waveRetry=!!st.waveRetry; } // 0276 复挑战标记清洗（老档无字段自然为false）
  }catch(e){}
  // 对齐本会话击杀计数基线（kills 每次进页从 0 开始，历史累计另存 totalKills）
  st.seenKills=C.combat?C.combat.combatStats().kills:0;
  // 治疗药水（玩法优化0646）：波次战斗中按 H 快速喝药（桩环境 document 可能无监听能力，守卫）
  if(typeof document!=='undefined'&&typeof document.addEventListener==='function')document.addEventListener('keydown',e=>{
    if(e.key!=='h'&&e.key!=='H')return;
    if(!wave||wave.phase!=='fight')return;
    drinkPotion();
  });
  applyUpgrades();
  buildChip();
  if(!st.onboarded){ st.onboarded=true; showIntro=true; save(); setTimeout(openPanel,1200); }
}
// 连击加成（玩法冲刺R3）：连击数≥3时，每杀额外获得「连击数」枚试炼币（可解释：越连贯越赚）
export function comboBonusCoins(combo){ return combo>=3?combo:0; }
export function onKill(maxhp,combo){ // combat.js 本地击杀回调：先挂起，等对账确认计数前进后才发奖
  if(C&&C._pending)C._pending.push({hp:maxhp||100,combo:combo||1});
}
export function trialDiff(){ return stageDiff(st.stageDone); } // 提供给 combat.js 的刷怪难度
export function cdMultLive(){ return cdMult(st); }             // 提供给主脚本 playSkill
export function trialInfo(){ return {level:st.level,xp:st.xp,next:xpNeed(st.level),coins:st.coins,
  totalKills:st.totalKills,stage:st.stageDone,spec:st.spec,weapon:st.weapon,runes:[...st.runes],mats:st.mats||0,mastery:st.mastery||0,masteryDone:st.masteryDone||0,
  stageName:st.stageDone>=TRIAL_STAGES.length?'已通关':TRIAL_STAGES[st.stageDone].n}; }

function applyUpgrades(){
  if(!C||!C.combat)return;
  try{ C.combat.setDamageMult(dmgMult(st)); C.combat.setMaxHp(hpMax(st)); }catch(e){}
}
function save(){
  try{ localStorage.setItem(LS_KEY,JSON.stringify({xp:st.xp,level:st.level,coins:st.coins,
    seenKills:st.seenKills,totalKills:st.totalKills,stageDone:st.stageDone,upg:st.upg,
    perks:st.perks,pendingChoices:st.pendingChoices,offer:st.offer,onboarded:st.onboarded,waveBest:st.waveBest,spec:st.spec,
    mastery:st.mastery,masteryDone:st.masteryDone,weapon:st.weapon,runes:st.runes,mats:st.mats||0,potions:st.potions||0,waveRetry:!!st.waveRetry})); }catch(e){}
}
// 对账发奖：只有 combatStats().kills 前进才结算（挂起队列仅提供怪物强度明细；
// 无击杀前进时丢弃挂起——没有怪、没打死，就绝无虚假进度）
function reconcile(){
  if(!C||!C.combat)return;
  const pend=C._pending||[];
  const k=C.combat.combatStats().kills;
  if(k<=st.seenKills){ if(pend.length>8)pend.length=0; return; }
  const delta=k-st.seenKills;
  st.seenKills=k; st.totalKills+=delta;
  let xp=0,coins=0,levels=0,cbBonus=0;
  for(let i=0;i<delta;i++){
    const p=pend.length?pend.shift():null;
    const hp=(p&&typeof p==='object')?(p.hp||120):(p||120);
    const cb=(p&&typeof p==='object')?(p.combo||1):1;
    const r=grantKill(st,hp); xp+=r.xp; coins+=r.coins; levels+=r.levels;
    const cb2=comboBonusCoins(cb); coins+=cb2; cbBonus+=cb2; // 连击加成
  }
  pend.length=0;
  const bonus=grantStages(st,st.totalKills);
  const mBonus=grantMastery(st); if(mBonus>0)st.coins+=mBonus; // 0546 宗师里程碑奖
  if(levels>0){ st.pendingChoices+=levels; if(!st.offer&&st.pendingChoices>0)st.offer=sample3(); } // 玩法冲刺R4：升级发三选一券
  applyUpgrades(); save(); refreshChip();
  if(levels>0)C.toast('⬆️ 升到 Lv.'+st.level+'！打开 🏆 试炼面板选强化');
  if(cbBonus>0)C.toast('🔥 连击加成 +'+cbBonus+' 试炼币');
  if(mBonus>0)C.toast('🎯 宗师之路：满级后第 '+st.masteryDone+' 个里程碑 +'+mBonus+' 试炼币');
  if(bonus>0){ C.toast('🏆 阶段完成：'+(TRIAL_STAGES[st.stageDone-1]||{}).n+' 奖励 '+bonus+' 试炼币');
    // 玩法冲刺R2：阶段完成刷出精英怪（高潮时刻），击倒拿大额经验与试炼币
    try{ if(C.combat&&C.combat.combatSpawnBoss){ C.combat.combatSpawnBoss(); C.toast('⚠️ 精英来袭！击倒它拿大奖'); } }catch(e){} }
}
export function trialTick(dt){ // 主循环驱动：对账 + 波次状态机 + 界面节流刷新
  reconcile();
  waveTick(dt);
  uiT+=dt; if(uiT>0.5){ uiT=0; refreshChip(); if(panel&&panel.style.display==='flex')renderPanel(); }
}

// ---------- 波次挑战运行时 ----------
let wave=null;        // {n,phase:'prep'|'fight',t,quota,spawned,spawnT,affix,elite,startHp,elapsed}
let waveChip=null;
export function waveState(){ // 供 UI 与测试读取
  if(!wave)return null;
  const remain=wave.phase==='fight'?(wave.quota-wave.spawned)+(wave.live||0):wave.quota;
  return {n:wave.n,phase:wave.phase,t:Math.max(0,Math.ceil(wave.t)),quota:wave.quota,
    spawned:wave.spawned,remain,affix:wave.affix,elite:wave.elite,elapsed:Math.round(wave.elapsed)};
}
export function startWaves(){
  if(!C||!C.combat)return false;
  if(wave)return false;
  st.waveRetry=false; // 0276 开新挑战即清复挑战标记
  wave={n:0,phase:'prep',t:1,quota:0,spawned:0,spawnT:0,affix:null,elite:false,startHp:0,elapsed:0,base:null};
  buildWaveChip();
  nextWave(); // 直接进入第1波预告期（n=0 → n=1，配额/词缀/精英在 nextWave 统一判定）
  C.toast('⚔️ 波次挑战开始！怪物会一波波来袭，坚持到死为止');
  return true;
}
export function stopWaves(reason){
  if(!wave)return false;
  const n=wave.n>0?wave.n:(st.waveBest||0);
  if(wave.n>0&&(reason==='down'||reason==='manual'))C.toast(reason==='down'
    ?'⚔️ 波次挑战结束：倒在第 '+wave.n+' 波，最高纪录 '+(st.waveBest||0)+' 波（点「再战」从第 1 波重开）'
    :'⚔️ 波次挑战已停止：坚持到第 '+wave.n+' 波，最高纪录 '+(st.waveBest||0)+' 波');
  if(reason==='down')st.waveRetry=true; // 0276 死亡后置复挑战标记，面板按钮变「再战」
  wave=null; refreshWaveChip();
  if(panel&&panel.style.display==='flex')renderPanel();
  return true;
}
// Boss复挑战（玩法优化0276）：按钮文案纯函数——死亡后「再战」，其余「开始」
export function waveStartLabel(stt){
  return stt&&stt.waveRetry?'再战':'开始';
}
// 随时重看教程（玩法优化0836）：教程文案纯函数，面板区块与重看入口共用
export function tutorialText(){
  return '怎么玩：放置「怪物出生点」方块开战 → 击杀怪物得经验和试炼币（5秒内连续击杀有连击加成）→ 攒币在下面强化自己 → 完成阶段目标拿大奖并迎战精英。难度随阶段缓慢上升（封顶 1.7 倍），进度存在本机。';
}
// 环境危险预警（玩法优化0641）：波次预告 toast 与待战角标播报词缀效果数值，玩家提前知道这波危险在哪
// 波次预告文案（玩法优化0641）：纯函数供测试；词缀带效果说明，无词缀明示「无词缀」
export function wavePrepMsg(n,quota,affixKey,elite){
  const a=affixKey&&AFFIXES[affixKey];
  return '📢 第 '+n+' 波预告：'+quota+' 只怪'+(elite?'（含精英）':'')+' '
    +(a?a.icon+a.name+'·词缀（'+a.desc+'）':'无词缀')+'，'+WAVE_PREP+' 秒后来袭';
}
function nextWave(){ // 进入下一波的预告期
  wave.n++;
  wave.affix=rollAffix(wave.n);
  wave.elite=isEliteWave(wave.n);
  wave.quota=waveCount(wave.n)+(wave.elite?1:0); // 精英波多刷 1 只精英
  wave.phase='prep'; wave.t=WAVE_PREP; wave.spawned=0; wave.spawnT=0; wave.elapsed=0;
  C.toast(wavePrepMsg(wave.n,wave.quota,wave.affix,wave.elite));
}
// 喝药统一结算（玩法优化0646）：按当前 combatStats 结算实际回复量，经 combatHeal 落到战斗系统
function drinkPotion(){
  if(!C||!C.combat)return false;
  const s=C.combat.combatStats();
  const r=usePotion(st,s.hp,s.maxhp);
  if(!r)return false;
  const got=C.combat.combatHeal?C.combat.combatHeal(r.healed):0;
  save(); refreshChip();
  C.toast('🧪 喝下药水，回复 '+got+' 点生命（剩 '+(st.potions||0)+' 瓶）');
  return true;
}
function spawnOneWave(){ // 刷一只本波怪：基础配置套词缀与精英放大，走 combatSpawnOne 完整实战流程
  if(!lastBaseMon)return false;
  return !!C.combat.combatSpawnOne(buildWaveMon(lastBaseMon,wave.affix,wave.elite&&wave.spawned===wave.quota-1));
}
// 波次基础怪物配置：与 combat.js 默认史莱姆同源（combatSpawnOne 需要显式 cur 模型 ID；
// 不从 combat 内部池取以免跨模块耦合，词缀/精英在 buildWaveMon 统一合成）
let lastBaseMon={id:'w-slime',name:'史莱姆',cur:'slime',attrs:{hp:60,atk:8,spd:1.2},
  size:{bw:1.1,bh:1.2,bd:1.15,s:1,mx:1,my:1,mz:1},anim:{map:{}}};
function waveTick(dt){
  if(!wave||!C||!C.combat)return;
  if(wave.phase==='prep'){
    wave.t-=dt;
    if(wave.t<=0){ wave.phase='fight'; wave.startHp=C.combat.combatStats().hp; wave.elapsed=0;
      C.toast('⚔️ 第 '+wave.n+' 波来袭！'); }
  }else if(wave.phase==='fight'){
    wave.elapsed+=dt; wave.spawnT-=dt;
    if(wave.spawned<wave.quota&&wave.spawnT<=0){
      if(spawnOneWave()){ wave.spawned++; wave.spawnT=WAVE_SPAWN_GAP; }
    }
    try{ wave.live=C.combat.combatDebug().myMonsters; }catch(e){ wave.live=0; }
    const hpNow=C.combat.combatStats().hp;
    if(hpNow<=0){ st.waveBest=Math.max(st.waveBest||0,wave.n-1); save(); stopWaves('down'); return; } // 死亡即结束
    const cleared=wave.spawned>=wave.quota&&(wave.live||0)===0;
    if(cleared||wave.elapsed>WAVE_LIMIT){
      const fast=cleared&&wave.elapsed<=WAVE_FAST;
      let bonus=waveClearBonus(wave.n,wave.affix);
      let msg='✅ 第 '+wave.n+' 波通关 +'+bonus+'💰';
      if(fast){ bonus+=15; msg+='（神速 +15💰）'; } // 0291 额外目标：限时清波
      if(cleared&&hpNow>=wave.startHp){ bonus+=10; msg+='（无伤 +10💰）'; } // 0311 无伤通关奖励
      // 连续通关奖励（玩法优化0901）：整波清空连击递增，第2波起每波+5💰封顶+30；超时未清空连击清零
      if(cleared)st.clearStreak=(st.clearStreak||0)+1; else st.clearStreak=0;
      const stk=waveStreakBonus(st.clearStreak);
      if(stk>0){ bonus+=stk; msg+='（连续'+st.clearStreak+'波 +'+stk+'💰）'; }
      st.coins+=bonus; st.waveBest=Math.max(st.waveBest||0,wave.n); save(); refreshChip();
      C.toast(msg+' · 最高纪录 '+(st.waveBest||0)+' 波');
      nextWave();
    }
  }
  refreshWaveChip();
}
function buildWaveChip(){
  if(waveChip||!C||!C.toast)return;
  waveChip=document.createElement('div');
  waveChip.id='waveChip';
  waveChip.style.cssText='position:fixed;left:12px;top:152px;z-index:29;background:rgba(64,20,20,.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1px solid rgba(255,120,90,.4);border-radius:12px;padding:6px 11px;font-size:12px;color:#ffd9c8;white-space:nowrap;box-shadow:0 4px 18px rgba(0,0,0,.35)';
  document.body.appendChild(waveChip);
  refreshWaveChip();
}
function refreshWaveChip(){ // 0306 战斗中可见的剩余敌人数
  if(!waveChip)return;
  if(!wave){ waveChip.style.display='none'; return; }
  waveChip.style.display='block';
  const s=waveState();
  const an=s.affix?AFFIXES[s.affix].icon+AFFIXES[s.affix].name:'';
  waveChip.innerHTML=s.phase==='prep'
    ?('⚔️ 第 '+s.n+' 波 '+s.t+'s 后来袭 · '+s.quota+' 只'+(s.affix?' '+an+'（'+AFFIXES[s.affix].desc+'）':'')+(s.elite?' ⭐精英':''))
    :('⚔️ 第 '+s.n+' 波 剩余 '+s.remain+' 只'+(s.affix?' '+an:'')+(s.elite?' ⭐精英':''));
}

// ---------- 界面（轻量：徽章 + 面板，不重做全局 UI） ----------
function buildChip(){
  chip=document.createElement('div');
  chip.id='trialChip';
  chip.style.cssText='position:fixed;left:12px;top:118px;z-index:29;background:rgba(15,22,34,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:6px 11px;font-size:12px;box-shadow:0 4px 18px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.08);pointer-events:auto;cursor:pointer;color:#e8eef6;white-space:nowrap';
  chip.onclick=openPanel;
  document.body.appendChild(chip);
  refreshChip();
}
function refreshChip(){
  if(!chip)return;
  const nextSt=st.stageDone<TRIAL_STAGES.length?TRIAL_STAGES[st.stageDone]:null;
  chip.innerHTML='🏆 Lv.'+st.level+' · 💰'+st.coins+(st.pendingChoices>0?' · 🎁'+st.pendingChoices:'')+(nextSt?' · '+nextSt.n+' '+Math.min(st.totalKills,nextSt.kills)+'/'+nextSt.kills:' · 已通关');
  chip.title='个人试炼：点开看目标、奖励与强化';
}
let resetArmed=false; // 0556 重置两步确认：第一次点变确认态，再点执行，防误触
let recycleArm=null;  // 0596 回收两步确认：记录当前处于确认态的词条键，openPanel 时复位
function openPanel(){ if(!panel)buildPanel(); panel.style.display='flex'; resetArmed=false; recycleArm=null; renderPanel(); }
function closePanel(){ if(panel)panel.style.display='none'; showIntro=false; }
function buildPanel(){
  panel=document.createElement('div');
  panel.id='trialPanel';
  panel.style.cssText='position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(4,8,16,.5)';
  panel.onclick=e=>{ if(e.target===panel)closePanel(); };
  document.body.appendChild(panel);
}
function renderPanel(){
  if(!panel)return;
  const rows=TRIAL_STAGES.map((s,i)=>{
    const done=i<st.stageDone, cur=i===st.stageDone;
    return '<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:8px;margin:3px 0;'+
      (done?'background:rgba(110,200,90,.14);color:#9fd48a':cur?'background:rgba(255,200,80,.14);color:#ffd88a':'background:rgba(255,255,255,.06);color:#8a93a3')+'">'+
      '<span>'+(done?'✅':cur?'🎯':'🔒')+' 试炼'+(i+1)+'·'+s.n+'</span>'+
      '<span style="font-size:12px">'+(done?('已完成 +'+s.coins+'💰'):(s.kills+' 击杀 · 奖 '+s.coins+'💰'))+'</span></div>';
  }).join('');
  const ups=Object.keys(UPGRADES).map(k=>{
    const u=UPGRADES[k],lv=st.upg[k],cost=upgradeCost(k,lv);
    const pips='●'.repeat(lv)+'○'.repeat(u.max-lv);
    const afford=cost!=null&&st.coins>=cost;
    const pv=upgradePreview(st,k); // 0551 买前看得见：当前→下一级真实数值
    return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1px solid rgba(255,255,255,.12);border-radius:8px;margin:4px 0">'+
      '<div><div>'+u.icon+' <b>'+u.name+'</b> <span style="color:#8a93a3;font-size:11px">'+pips+'</span></div>'+
      '<div style="font-size:11px;color:#8a93a3">'+u.desc+'（上限 '+u.max+' 级）</div>'+
      (pv?'<div style="font-size:11px;color:#ffd88a;margin-top:2px">'+pv.label+' '+pv.cur+' → <b style="color:#9fd48a">'+pv.next+'</b></div>':'')+'</div>'+
      (cost==null?'<span style="color:#9fd48a;font-size:12px">已满级</span>':
        '<button type="button" data-upg="'+k+'" '+(afford?'':'disabled style="opacity:.45"')+
        ' style="border:0;border-radius:8px;padding:6px 12px;background:'+(afford?'#6fb648':'rgba(255,255,255,.14)')+';color:#fff;cursor:'+(afford?'pointer':'default')+'">'+cost+' 💰</button>')+
      '</div>';
  }).join('');
  // 玩法冲刺R4：升级三选一（有待选券时显示牌面，点选立即生效）
  let perkHtml='';
  if(st.pendingChoices>0){
    if(!st.offer)st.offer=sample3();
    const cards=st.offer.map(k=>{
      const p=PERKS[k],n=st.perks[k]||0;
      return '<button type="button" data-perk="'+k+'" style="flex:1;border:1px solid rgba(255,215,100,.45);border-radius:10px;padding:10px 6px;background:rgba(255,200,80,.12);color:#e8eef6;cursor:pointer;text-align:center">'+
        '<div style="font-size:22px">'+p.icon+'</div><div style="font-size:13px;margin:3px 0"><b>'+p.name+'</b></div>'+
        '<div style="font-size:11px;color:#a8c4e2">'+p.desc+'</div>'+
        (n>0?'<div style="font-size:10px;color:#9fd48a;margin-top:2px">已有 '+n+' 层</div>':'')+'</button>';
    }).join('');
    perkHtml='<div style="margin:10px 0 4px;font-size:12px;color:#ffd88a"><b>🎁 升级强化（'+st.pendingChoices+' 张待选，点一张立即生效）</b></div>'+
      '<div style="display:flex;gap:8px">'+cards+'</div>';
  }
  // 职业专精（玩法优化0531）：一次性选定一条强化线加成路线
  let specHtml='';
  if(st.spec){
    const s=SPECS[st.spec];
    specHtml='<div style="display:flex;justify-content:space-between;align-items:center;background:rgba(140,110,255,.12);border:1px solid rgba(140,110,255,.35);border-radius:8px;padding:8px 10px;margin:8px 0">'+
      '<div><div>🧬 <b>职业专精：'+s.icon+' '+s.name+'</b></div><div style="font-size:11px;color:#a8c4e2">'+s.desc+'（已定型，不可更改）</div></div></div>';
  }else{
    const cards=Object.keys(SPECS).map(k=>{
      const s=SPECS[k];
      return '<button type="button" data-spec="'+k+'" style="flex:1;border:1px solid rgba(140,110,255,.45);border-radius:10px;padding:10px 6px;background:rgba(140,110,255,.10);color:#e8eef6;cursor:pointer;text-align:center">'+
        '<div style="font-size:22px">'+s.icon+'</div><div style="font-size:13px;margin:3px 0"><b>'+s.name+'</b></div>'+
        '<div style="font-size:11px;color:#a8c4e2">'+s.desc+'</div></button>';
    }).join('');
    specHtml='<div style="margin:10px 0 4px;font-size:12px;color:#b9a8ff"><b>🧬 职业专精（三选一，选定后永久生效不可更改）</b></div>'+
      '<div style="display:flex;gap:8px">'+cards+'</div>';
  }
  // 武器类型差异（玩法优化0561）：三把武器随时切换，伤害/冷却各有取舍；0586 装备对比：每卡附当前 Build 实战数值
  const cmpList=weaponCompare(st);
  const weaponCards=Object.keys(WEAPONS).map(k=>{
    const w=WEAPONS[k], cur=st.weapon===k, c=cmpList.find(x=>x.key===k);
    return '<button type="button" data-weapon="'+k+'" style="flex:1;border:1px solid '+(cur?'rgba(255,200,80,.6)':'rgba(255,255,255,.2)')+';border-radius:10px;padding:10px 6px;background:'+(cur?'rgba(255,200,80,.14)':'rgba(255,255,255,.06)')+';color:'+(cur?'#ffd88a':'#e8eef6')+';cursor:pointer;text-align:center">'+
      '<div style="font-size:22px">'+w.icon+'</div><div style="font-size:13px;margin:3px 0"><b>'+w.name+'</b></div>'+
      '<div style="font-size:11px;color:#a8c4e2">'+w.desc+'</div>'+
      '<div style="font-size:10px;color:#8fd0ff;margin-top:2px">实战 伤害 '+c.dmg+' · 冷却 '+c.cd+'</div>'+
      (cur?'<div style="font-size:10px;color:#ffd88a;margin-top:2px">使用中</div>':'')+'</button>';
  }).join('');
  const weaponHtml='<div style="margin:10px 0 4px;font-size:12px;color:#ffd88a"><b>⚔️ 武器（随时切换，伤害与冷却各有取舍）</b></div>'+
    '<div style="display:flex;gap:8px">'+weaponCards+'</div>';
  // 装备词条组合（玩法优化0566）：买断词条，集齐组合触发共鸣；稀有词条行（0576）：紫色边框，不参与共鸣
  const spKey=dailySpecialKey(); // 每日轮换特惠（0616）：今天八折的那枚词条
  const runeCard=(k,cost,rare)=>{
    const r=RUNES[k]||RUNES_RARE[k], own=hasRune(st,k);
    const border=rare?'rgba(190,120,255,':'rgba(120,220,150,';
    const refund=RUNES_RARE[k]?RUNE_RECYCLE.rare:RUNE_RECYCLE.common;
    const armed=own&&recycleArm===k; // 装备回收（0596）：两步确认，第一次点进确认态，再点执行
    const sp=!own&&k===spKey, spCost=sp?specialPriceOf(k):0; // 0616 特惠态：未拥有且是今日特惠
    const pv=!own?runePreview(st,k):null; // 0631 购买前后属性：未拥有卡显示按当前Build试算的实战变化
    return '<button type="button" data-rune="'+k+'" style="flex:1;border:1px solid '+(armed?'rgba(255,120,90,.8)':(sp?'rgba(255,200,80,.6)':border+(own?'.6)':'.2)')))+';border-radius:10px;padding:10px 6px;background:'+(own?(armed?'rgba(255,120,90,.15)':'rgba('+(rare?'190,120,255':'120,220,150')+',.12)'):(sp?'rgba(255,200,80,.1)':'rgba(255,255,255,.06)'))+';color:'+(own?(armed?'#ff9d80':(rare?'#d9a8ff':'#9fd48a')):'#e8eef6')+';cursor:pointer;text-align:center">'+
      '<div style="font-size:22px">'+r.icon+'</div><div style="font-size:13px;margin:3px 0"><b>'+r.name+'</b>'+(rare?' <span style="font-size:9px;color:#d9a8ff;border:1px solid rgba(190,120,255,.5);border-radius:4px;padding:0 3px">稀有</span>':'')+(sp?' <span style="font-size:9px;color:#ffd88a;border:1px solid rgba(255,200,80,.5);border-radius:4px;padding:0 3px">🏷️今日特惠</span>':'')+'</div>'+
      '<div style="font-size:11px;color:#a8c4e2">'+r.desc+'</div>'+
      (own?(armed?'<div style="font-size:10px;color:#ff9d80;margin-top:2px">再点确认回收 +'+refund+'💰</div>':'<div style="font-size:10px;color:'+(rare?'#d9a8ff':'#9fd48a')+';margin-top:2px">已镶嵌 · ♻️回收 +'+refund+'💰</div>'):(sp?'<div style="font-size:10px;color:#ffd88a;margin-top:2px">🏷️ 特惠 💰'+spCost+'（原 '+cost+'）</div>':'<div style="font-size:10px;color:#ffd88a;margin-top:2px">💰 '+cost+'</div>'))+
      (!own&&pv?'<div style="font-size:10px;color:#8fd0ff;margin-top:2px">实战 '+pv.map(x=>x.label+' '+x.cur+'→'+x.next).join(' · ')+'</div>':'')+'</button>';
  };
  const runeCards=Object.keys(RUNES).map(k=>runeCard(k,RUNE_COST,false)).join('');
  const rareCards=Object.keys(RUNES_RARE).map(k=>runeCard(k,RUNE_RARE_COST,true)).join('');
  const act=activeRunes(st);
  // 打造台（玩法优化0581）：击杀掉精铁，材料+试炼币随机打造未拥有的词条，比直购省币
  const mats=st.mats||0;
  const forgeBtn=(tier,label)=>{
    const cfg=FORGE[tier], can=mats>=cfg.mats&&st.coins>=cfg.coins;
    return '<button type="button" data-forge="'+tier+'" style="flex:1;border:1px solid rgba(255,216,138,'+(can?'.5)':'.2)')+';border-radius:10px;padding:8px 6px;background:'+(can?'rgba(255,216,138,.1)':'rgba(255,255,255,.04)')+';color:'+(can?'#ffd88a':'#8a93a3')+';cursor:pointer;text-align:center;font-size:11px">🔨 '+label+'<div style="margin-top:2px">💰'+cfg.coins+' + ⛓️'+cfg.mats+'精铁</div></button>';
  };
  const forgeHtml='<div style="margin:6px 0 0;font-size:12px;color:#ffd88a"><b>🔨 打造台（击杀掉精铁，随机打造一枚未拥有的词条，比直购省币）· 精铁 '+mats+'</b></div>'+
    '<div style="display:flex;gap:8px;margin-top:4px">'+forgeBtn('common','打造普通词条')+forgeBtn('rare','打造稀有词条')+
    // 金币消耗出口（玩法优化0606）：试炼币兑换精铁，缺材料时用币补足，满级后金币仍有去处
    '<button type="button" data-exchange="1" style="flex:1;border:1px solid rgba(140,200,255,'+(st.coins>=MATS_EXCHANGE.coins?'.5)':'.2)')+';border-radius:10px;padding:8px 6px;background:'+(st.coins>=MATS_EXCHANGE.coins?'rgba(140,200,255,.1)':'rgba(255,255,255,.04)')+';color:'+(st.coins>=MATS_EXCHANGE.coins?'#8fd0ff':'#8a93a3')+';cursor:pointer;text-align:center;font-size:11px">💱 换精铁<div style="margin-top:2px">💰'+MATS_EXCHANGE.coins+' → ⛓️'+MATS_EXCHANGE.mats+'精铁</div></button>'+'</div>';
  const runeHtml='<div style="margin:10px 0 4px;font-size:12px;color:#ffd88a"><b>💎 装备词条（买断永久生效，集齐组合触发共鸣）</b></div>'+
    '<div style="display:flex;gap:8px">'+runeCards+'</div>'+
    '<div style="margin:6px 0 0;font-size:12px;color:#d9a8ff"><b>🔮 稀有词条（加成更强，不参与共鸣）</b></div>'+
    '<div style="display:flex;gap:8px">'+rareCards+'</div>'+
    forgeHtml+
    '<div style="font-size:11px;color:'+(act.length?'#9fd48a':'#8a93a3')+';margin-top:4px">'+(act.length?('已触发共鸣：'+act.map(k=>RUNE_COMBOS[k].icon+' '+RUNE_COMBOS[k].name+'（'+RUNE_COMBOS[k].desc+'）').join('、')):'组合：锋利+轻快 / 锋利+坚韧 / 轻快+坚韧 / 三枚全套，各有共鸣加成')+'</div>';
  // 敌人机制图鉴（玩法优化0821）：面板常驻可查，数值与 combat.js 实现同源
  const bestHtml='<div style="margin:6px 0 2px;font-size:12px;color:#a8c4e2"><b>👾 敌人图鉴</b></div>'+
    '<div style="display:flex;flex-wrap:wrap;gap:3px 14px;font-size:11px;color:#8a93a3;line-height:1.6">'+
    bestiaryEntries().map(s=>'<span>'+s.icon+' <b style="color:#a8b8c8">'+s.label+'</b> '+s.detail+'</span>').join('')+'</div>';
  panel.innerHTML='<div style="width:min(420px,92vw);max-height:82vh;overflow:auto;background:rgba(15,22,34,.92);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:14px;font-size:13px;color:#e8eef6;box-shadow:0 8px 32px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.08)">'+
    '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:15px">🏆 个人试炼</b>'+
    '<span><span data-tutorial="1" style="cursor:pointer;color:#8ab8ff;margin-right:10px;font-size:12px">📖 教程</span><span id="trialClose" style="cursor:pointer;color:#8a93a3">✕</span></span></div>'+
    (!showIntro?'<div style="background:rgba(80,140,255,.12);border-radius:8px;padding:8px 10px;margin:8px 0;font-size:12px;color:#8ab8ff">'+
      tutorialText()+'</div>':'')+
    '<div style="display:flex;gap:8px;margin:8px 0">'+
    '<div style="flex:1;background:rgba(255,255,255,.06);border-radius:8px;padding:8px 10px">等级 <b>Lv.'+st.level+'</b>/'+MAX_LEVEL+'<div style="height:8px;background:rgba(255,255,255,.12);border-radius:4px;margin-top:4px;overflow:hidden"><div style="height:100%;width:'+(st.level>=MAX_LEVEL?100:Math.round(st.xp/xpNeed(st.level)*100))+'%;background:#6fb648;box-shadow:0 0 6px rgba(140,220,110,.55)"></div></div>'+
    '<div style="font-size:11px;color:#8a93a3;margin-top:2px">'+(st.level>=MAX_LEVEL?('🎯 宗师之路：'+(st.mastery||0)+' 杀 · 下一里程碑还差 '+(MASTERY_STEP-(st.mastery||0)%MASTERY_STEP)+' 杀（每'+MASTERY_STEP+'杀 +'+MASTERY_REWARD+'💰）'):('距下一级还差 '+(xpNeed(st.level)-st.xp)+' 经验'))+'</div></div>'+
    '<div style="flex:1;background:rgba(255,255,255,.06);border-radius:8px;padding:8px 10px">试炼币<br><b style="font-size:16px">💰 '+st.coins+'</b><div style="font-size:11px;color:#8a93a3">累计击杀 '+st.totalKills+'</div></div></div>'+
    // 金币来源说明（玩法优化0601）：全部试炼币获取途径与规则汇总展示
    '<div style="margin:6px 0 2px;font-size:12px;color:#a8c4e2"><b>💰 试炼币来源</b></div>'+
    '<div style="display:flex;flex-wrap:wrap;gap:3px 14px;font-size:11px;color:#8a93a3;line-height:1.6">'+
    coinSources(st).map(s=>'<span>'+s.icon+' <b style="color:#a8b8c8">'+s.label+'</b> '+s.detail+'</span>').join('')+'</div>'+
    bestHtml+
    '<div style="margin:6px 0;font-size:12px;color:#a8c4e2"><b>阶段目标</b></div>'+rows+
    // 波次挑战（玩法优化0281-0311）：可选挑战节奏，死亡即结束，纪录存本机
    '<div style="display:flex;justify-content:space-between;align-items:center;background:rgba(255,120,90,.1);border:1px solid rgba(255,120,90,.3);border-radius:8px;padding:8px 10px;margin:8px 0">'+
      '<div><div>⚔️ <b>波次挑战</b>'+(st.waveBest>0?' <span style="font-size:11px;color:#ffb89e">最高纪录 '+(st.waveBest||0)+' 波</span>':'')+(st.clearStreak>1?' <span style="font-size:11px;color:#ffd88a">连续通关 '+st.clearStreak+' 波</span>':'')+'</div>'+
      '<div style="font-size:11px;color:#a8b8c8">怪物一波波来袭（每3波含精英、第2波起随机词缀），清波得试炼币，无伤/神速有额外奖，连续通关每波再+5💰（封顶+30）</div></div>'+
      (wave?'<button type="button" data-wave="stop" style="border:0;border-radius:8px;padding:6px 12px;background:rgba(255,255,255,.16);color:#fff;cursor:pointer">停止</button>'
           :'<button type="button" data-wave="start" style="border:0;border-radius:8px;padding:6px 12px;background:#d96b4f;color:#fff;cursor:pointer">'+waveStartLabel(st)+'</button>')+
    '</div>'+
    // 治疗药水（玩法优化0646）：波次战斗唯一的主动回血手段，30币一瓶回50血
    '<div style="display:flex;gap:6px;align-items:center;background:rgba(110,220,140,.08);border:1px solid rgba(110,220,140,.25);border-radius:8px;padding:6px 10px;margin:6px 0;font-size:12px">'+
      '<div style="flex:1;color:#a8c4e2">🧪 <b>治疗药水</b> 持有 '+(st.potions||0)+' 瓶<div style="font-size:11px;color:#8a93a3">战斗中按 H 或点「使用」回复 '+POTION.heal+' 血（💰'+POTION.cost+'/瓶）</div></div>'+
      '<button type="button" data-potion="use" style="border:0;border-radius:8px;padding:6px 12px;background:'+((st.potions||0)>0?'#4f9e6b':'rgba(255,255,255,.12)')+';color:#fff;cursor:'+((st.potions||0)>0?'pointer':'not-allowed')+'">使用</button>'+
      '<button type="button" data-potion="buy" style="border:0;border-radius:8px;padding:6px 12px;background:'+(st.coins>=POTION.cost?'#d96b4f':'rgba(255,255,255,.12)')+';color:#fff;cursor:pointer">买 💰'+POTION.cost+'</button>'+
    '</div>'+
    perkHtml+
    specHtml+
    weaponHtml+
    runeHtml+
    '<div style="margin:10px 0 4px;font-size:12px;color:#a8c4e2"><b>强化（试炼币购买，立即生效）</b></div>'+ups+
    (spentUpgrades(st)>0?'<div style="display:flex;justify-content:flex-end;margin:6px 0"><button type="button" id="trialReset" style="border:1px solid rgba(255,120,90,.4);border-radius:8px;padding:5px 10px;background:'+(resetArmed?'#d96b4f':'rgba(255,255,255,.08)')+';color:'+(resetArmed?'#fff':'#a8b8c8')+';font-size:11px;cursor:pointer">'+(resetArmed?'确认重置？返还 '+Math.floor(spentUpgrades(st)*RESET_REFUND)+' 💰（再点一次）':'🔄 重置强化（返还 '+Math.floor(spentUpgrades(st)*RESET_REFUND)+' 💰）')+'</button></div>':'')+
    '</div>';
  panel.querySelector('#trialClose').onclick=closePanel;
  panel.querySelectorAll('[data-spec]').forEach(b=>{
    b.onclick=()=>{
      const key=b.getAttribute('data-spec');
      if(chooseSpec(st,key)){ applyUpgrades(); save(); refreshChip(); renderPanel(); C.toast('🧬 '+SPECS[key].name+'已定型：'+SPECS[key].desc); }
    };
  });
  // 武器切换（玩法优化0561）：点卡即换，伤害/冷却立即生效
  panel.querySelectorAll('[data-weapon]').forEach(b=>{
    b.onclick=()=>{
      const key=b.getAttribute('data-weapon');
      if(chooseWeapon(st,key)){ applyUpgrades(); save(); refreshChip(); renderPanel(); C.toast(WEAPONS[key].icon+' 已切换为'+WEAPONS[key].name+'：'+WEAPONS[key].desc); }
    };
  });
  // 词条购买/回收（玩法优化0566/0576/0596）：未拥有点卡买断（普通80/稀有150）；已拥有两步确认回收，返还五折试炼币
  panel.querySelectorAll('[data-rune]').forEach(b=>{
    b.onclick=()=>{
      const key=b.getAttribute('data-rune'), R=RUNES[key]||RUNES_RARE[key];
      if(hasRune(st,key)){
        if(recycleArm===key){
          const got=recycleRune(st,key);
          recycleArm=null;
          if(got){ applyUpgrades(); save(); refreshChip(); renderPanel(); C.toast('♻️ 已回收 '+R.icon+' '+R.name+'：+'+got+' 试炼币'); }
        }else{ recycleArm=key; renderPanel(); }
      }
      else if(buyRune(st,key,key===spKey?specialPriceOf(key):undefined)){ applyUpgrades(); save(); refreshChip(); renderPanel(); C.toast(R.icon+' '+R.name+'已镶嵌'+(key===spKey?'（🏷️特惠价 '+specialPriceOf(key)+' 币）':'')+'：'+R.desc); }
    };
  });
  // 打造台（玩法优化0581）：材料+试炼币随机打造未拥有的词条，成功即生效
  panel.querySelectorAll('[data-forge]').forEach(b=>{
    b.onclick=()=>{
      const tier=b.getAttribute('data-forge'), cfg=FORGE[tier];
      const key=forgeRune(st,tier);
      if(key){ const R=RUNES[key]||RUNES_RARE[key]; applyUpgrades(); save(); refreshChip(); renderPanel(); C.toast('🔨 打造出 '+R.icon+' '+R.name+'：'+R.desc); }
      else{ const left=Object.keys(tier==='rare'?RUNES_RARE:RUNES).filter(k=>!hasRune(st,k)).length;
        C.toast(left?('材料不足：打造需要 💰'+cfg.coins+' + ⛓️'+cfg.mats+' 精铁（现有 '+(st.mats||0)+'）'):'该等级词条已全部拥有'); }
    };
  });
  // 试炼币兑换精铁（玩法优化0606）：点按钮 30币换2精铁，不改变战斗属性只补材料
  panel.querySelectorAll('[data-exchange]').forEach(b=>{
    b.onclick=()=>{
      if(exchangeMats(st)){ save(); refreshChip(); renderPanel(); C.toast('💱 兑换成功：-'+MATS_EXCHANGE.coins+' 试炼币，+'+MATS_EXCHANGE.mats+' 精铁'); }
      else C.toast('试炼币不足：兑换需要 💰'+MATS_EXCHANGE.coins);
    };
  });
  panel.querySelectorAll('[data-perk]').forEach(b=>{
    b.onclick=()=>{
      const key=b.getAttribute('data-perk');
      if(applyPerkChoice(st,key)){ applyUpgrades(); save(); refreshChip(); renderPanel(); C.toast(PERKS[key].icon+' '+PERKS[key].name+'生效：'+PERKS[key].desc); }
    };
  });
  panel.querySelectorAll('[data-wave]').forEach(b=>{
    b.onclick=()=>{
      const ok=b.getAttribute('data-wave')==='start'?startWaves():stopWaves('manual');
      if(ok){ save(); refreshChip(); renderPanel(); }
    };
  });
  // 随时重看教程（玩法优化0836）：📖 按钮切换教程区块显隐
  panel.querySelectorAll('[data-tutorial]').forEach(b=>{
    b.onclick=()=>{ showIntro=!showIntro; renderPanel(); };
  });
  // 治疗药水（玩法优化0646）：买/用都在面板内完成，使用走 drinkPotion 统一结算
  panel.querySelectorAll('[data-potion]').forEach(b=>{
    b.onclick=()=>{
      const act=b.getAttribute('data-potion');
      if(act==='buy'){
        if(buyPotion(st)){ save(); refreshChip(); renderPanel(); C.toast('🧪 买到 1 瓶治疗药水：-'+POTION.cost+'💰'); }
        else C.toast('试炼币不足：药水 💰'+POTION.cost+'/瓶');
      }else{
        if(drinkPotion())renderPanel();
        else C.toast((st.potions||0)>0?'现在用不上：满血或未在战斗':'没有药水了，先买一瓶');
      }
    };
  });
  panel.querySelectorAll('[data-upg]').forEach(b=>{
    b.onclick=()=>{
      const key=b.getAttribute('data-upg');
      if(applyUpgrade(st,key)){ applyUpgrades(); save(); refreshChip(); renderPanel(); C.toast(UPGRADES[key].name+'生效：'+UPGRADES[key].desc); }
    };
  });
  // 成长方案重置（玩法优化0556）：两步确认，执行后返还70%投入
  const rb=panel.querySelector('#trialReset');
  if(rb)rb.onclick=()=>{
    if(resetArmed){
      const r=resetUpgrades(st); resetArmed=false;
      if(r>0){ applyUpgrades(); save(); refreshChip(); C.toast('🔄 强化已重置，返还 '+r+' 试炼币'); }
      renderPanel();
    }else{ resetArmed=true; renderPanel(); }
  };
}
// 供测试与调试
export function trialDebug(){ return {level:st.level,xp:st.xp,coins:st.coins,seenKills:st.seenKills,totalKills:st.totalKills,stageDone:st.stageDone,upg:{...st.upg},spec:st.spec,weapon:st.weapon,runes:[...st.runes],mats:st.mats||0,potions:st.potions||0,waveRetry:!!st.waveRetry}; }
export function trialTestReset(){ st=newTrialState(); wave=null; if(C)C._pending=[]; try{localStorage.removeItem(LS_KEY);}catch(e){} }
