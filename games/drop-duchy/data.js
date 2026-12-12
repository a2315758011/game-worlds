// data.js — 方块公国配置表（地形/方块/建筑/卡牌/研究/阵营/任务/组合/市场/冒险地图），扩展改这里
export const COLS = 7, ROWS = 10, TARGET = 60, MAX_TURNS = 24, HAND_MAX = 4;

// 冒险地图（阶段4）：一局分 segments 段区域，每段 turnsPerSegment 回合；
// 第 8/16 回合段末选分支路线；第 24 回合段末打 Boss（打赢=通关 boss_win）
// early_pros：段末（第8/16回合）提前胜利门槛（高于 TARGET，让 24 回合 Boss 成为主要通关终点，速build流派可提前获胜）
export const REGIONS = { segments: 3, turnsPerSegment: 8, early_pros: 90 };

// 分支路线池：段末随机抽 3 条供选择；grant 开局赠送 / repair 修城堡 / terrainBias 下一区域地形偏向 / encounter 遭遇类型
export const ROUTES = {
  rich_ore:   { name: '富矿区', icon: '⛏️', desc: '获得石料25与金币15，下一区域矿脉更多', grant: { stone: 25, gold: 15 }, terrainBias: 'ore' },
  supply:     { name: '补给镇', icon: '🏘️', desc: '获得粮食20与木材20，并修复城堡10点耐久', grant: { food: 20, wood: 20 }, repair: 10 },
  market_town:{ name: '商会镇', icon: '🏪', desc: '随行商店开张：低价买牌、招兵、修城堡', encounter: 'shop' },
  event_cross:{ name: '岔路村', icon: '🎲', desc: '随机事件，福祸难料', encounter: 'event' },
  peril_pass: { name: '险峻关', icon: '🗡️', desc: '遭遇伏击战：胜得12繁荣+10金币，败则城堡受损', encounter: 'ambush', reward: { pros: 12, gold: 10 } },
};

// 随机事件：options 带选择；cost 支付 / gain 收获 / unit 招兵 [兵种,数量] / random 随机结果之一
export const EVENTS = [
  { id: 'wanderers', name: '流浪者队伍', icon: '🧑‍🤝‍🧑', desc: '一队流浪者请求分些口粮，承诺日后报答。', options: [
    { label: '分给他们口粮（-15粮食）', cost: { food: 15 }, gain: { pros: 8, pop: 2 } },
    { label: '婉言拒绝（+5金币）', gain: { gold: 5 } },
  ]},
  { id: 'ruins', name: '古代遗迹', icon: '🏛️', desc: '荒废的石柱群中似乎藏着宝物。', options: [
    { label: '派人探索（-10木材）', cost: { wood: 10 }, random: [
      { gain: { stone: 30, gold: 15 }, text: '找到了石料与金币！' },
      { gain: { pros: 5 }, text: '只带回些古老浮雕。' },
    ]},
    { label: '绕开遗迹', gain: {} },
  ]},
  { id: 'festival', name: '路边庆典', icon: '🎪', desc: '村庄正举办丰收庆典，邀请队伍休整。', options: [
    { label: '参加庆典（-10粮食）', cost: { food: 10 }, gain: { pros: 10 } },
    { label: '婉拒赶路（+8金币）', gain: { gold: 8 } },
  ]},
  { id: 'storm', name: '山洪暴发', icon: '🌊', desc: '暴雨引发山洪，辎重车队受困。', options: [
    { label: '抢修辎重（-12木材）', cost: { wood: 12 }, gain: { pros: 6 } },
    { label: '弃车保帅（-5繁荣）', gain: { pros: -5 } },
  ]},
  { id: 'deserter', name: '敌军逃兵', icon: '🗡️', desc: '一名敌军逃兵愿投效你，但索要安家费。', options: [
    { label: '收编入伍（-20金币）', cost: { gold: 20 }, unit: ['sword', 2] },
    { label: '礼送出境（+3繁荣）', gain: { pros: 3 } },
  ]},
];

// 商店（商会镇路线）：比市场略便宜的即时补给
export const SHOP = {
  card_price: 20,          // 买随机牌（市场25）
  unit_cost: 25, unit_n: 2, // 25金币招2名随机兵种
  repair_cost: 15, repair_n: 5, // 15金币修5点城堡耐久
  res_cost: 8, res_n: 5,   // 8金币买5资源
};

// 最终Boss（第24回合段末）：从兵种池随机2种各2/1名3级兵；打赢=通关（boss_win）
export const BOSS = {
  name: '要塞领主', icon: '👹',
  win_pros: 15, win_gold: 30,
};

export const TERRAIN = {
  grass:  { name: '草原', color: '#8fbf5a', res: 'food',  icon: '🌱' },
  forest: { name: '林地', color: '#4e8a4a', res: 'wood',  icon: '🌳' },
  water:  { name: '水域', color: '#5aa7d6', res: 'gold',  icon: '💧' },
  ore:    { name: '矿脉', color: '#a08a6a', res: 'stone', icon: '⛰️' },
};
export const TERRAIN_WEIGHTS = [['grass', 40], ['forest', 25], ['water', 20], ['ore', 15]];

export const RES = {
  food:  { name: '粮食', icon: '🌾' },
  wood:  { name: '木材', icon: '🪵' },
  gold:  { name: '金币', icon: '🪙' },
  stone: { name: '石料', icon: '🪨' },
  pop:   { name: '人口', icon: '👥' },
};

// 兵种：atk 攻击力 / beats 克制的兵种（克制链：剑士→弓手→骑兵→剑士）；克制时攻击×1.5，被克×0.75
export const UNITS = {
  sword:   { name: '剑士', icon: '⚔️', atk: 3, beats: 'bow',     desc: '克制弓手' },
  bow:     { name: '弓手', icon: '🏹', atk: 3, beats: 'cavalry', desc: '克制骑兵' },
  cavalry: { name: '骑兵', icon: '🐎', atk: 4, beats: 'sword',   desc: '克制剑士' },
};

// 敌军进攻（阶段3军事）：每 interval 回合敌军来攻一波；城堡耐久归零整局失败（result='siege'）
export const SIEGE = {
  interval: 4,        // 第4/8/12/16/20/24回合各一波，共6波
  castle_hp: 20,      // 城堡耐久
  win_gold: 3,        // 击退奖励金币
  win_pros: 2,        // 击退奖励繁荣
  max_lvl: 3,         // 兵种合并等级上限
};

// 建筑：cost 建造费 / pros 建成繁荣 / prod 每回合产出 / adjTerrain 相邻地形加成 / adjBuilding 相邻建筑加成 / adjBuildingType 相邻指定建筑加成 / unit 每回合招募的兵种
// 定位：基础产出（farm/sawmill/market/quarry）· 聚合（granary/temple/castle）· 人口（cottage/tavern/chapel/academy/plaza）· 转换（foundry/bakery）· 地形协同（harbor/lighthouse）· 奇观（observatory/statue）· 军事（barracks/archery/stable）
export const BUILDINGS = {
  farm:       { name: '农舍',   icon: '🏡', cost: { wood: 12 },              pros: 3,  prod: { food: 2 }, adjTerrain: { water: { food: 1 } }, desc: '每回合+2粮食；相邻每格水域再+1' },
  sawmill:    { name: '锯木厂', icon: '🪚', cost: { food: 15 },              pros: 3,  prod: { wood: 2 }, adjTerrain: { forest: { wood: 1 } }, desc: '每回合+2木材；相邻每格林地+1' },
  market:     { name: '市集',   icon: '🏪', cost: { wood: 18 },              pros: 4,  prod: { gold: 2 }, adjBuilding: { gold: 1 }, desc: '每回合+2金币；相邻每座建筑+1' },
  quarry:     { name: '采石场', icon: '⛏️', cost: { food: 22 },              pros: 4,  prod: { stone: 2 }, adjTerrain: { ore: { stone: 1 } }, desc: '每回合+2石料；相邻每格矿脉+1' },
  granary:    { name: '粮仓',   icon: '🧺', cost: { food: 25, wood: 15 },    pros: 6,  prod: { food: 3 }, adjBuildingType: { farm: { food: 1 }, windmill: { food: 1 } }, desc: '每回合+3粮食；相邻农舍/磨坊各+1' },
  temple:     { name: '神殿',   icon: '⛩️', cost: { wood: 35, stone: 25 },   pros: 12, prod: { gold: 1 }, desc: '建成即+12繁荣，每回合+1金币' },
  castle:     { name: '城堡',   icon: '🏰', cost: { wood: 50, stone: 35, gold: 25 }, pros: 20, prod: { food: 1, gold: 1, stone: 1 }, desc: '建成即+20繁荣，每回合各资源+1' },
  windmill:   { name: '磨坊',   icon: '🌬️', cost: { wood: 22 },              pros: 6,  prod: { food: 2 }, adjBuildingType: { farm: { food: 1 }, granary: { food: 1 } }, faction: 'agrarian', desc: '农邦专属：+2粮食；相邻农舍/粮仓各+1' },
  bank:       { name: '钱庄',   icon: '🏦', cost: { stone: 28 },             pros: 8,  prod: { gold: 3 }, adjBuilding: { gold: 1 }, faction: 'mercantile', desc: '商邦专属：+3金币；相邻每座建筑+1' },
  workshop:   { name: '工坊',   icon: '⚒️', cost: { wood: 18, stone: 18 },   pros: 8,  prod: { wood: 1, stone: 1 }, faction: 'guild', desc: '匠邦专属：+1木+1石；建成即+8繁荣' },
  cottage:    { name: '民居',   icon: '🏠', cost: { wood: 10, food: 8 },     pros: 2,  prod: { pop: 1 }, desc: '每回合+1人口，人口是高级建筑与研究的费用' },
  tavern:     { name: '酒馆',   icon: '🍺', cost: { wood: 18, food: 15 },    pros: 4,  prod: { gold: 1, pop: 1 }, adjBuildingType: { cottage: { gold: 1 } }, desc: '+1金币+1人口；相邻每座民居+1金币' },
  harbor:     { name: '港口',   icon: '⚓', cost: { wood: 25, stone: 12 },   pros: 5,  prod: { gold: 2 }, adjTerrain: { water: { gold: 2 } }, desc: '每回合+2金币；相邻每格水域再+2' },
  chapel:     { name: '祈愿堂', icon: '🕯️', cost: { stone: 18, wood: 12 },  pros: 5,  prod: { pop: 1 }, adjBuildingType: { temple: { pop: 2 } }, desc: '每回合+1人口；相邻神殿再+2人口' },
  academy:    { name: '学院',   icon: '📚', cost: { wood: 30, stone: 20, gold: 15 }, pros: 6, prod: { pop: 1, gold: 1 }, desc: '每回合+1人口+1金币，人文荟萃' },
  plaza:      { name: '广场',   icon: '🏛️', cost: { stone: 15, gold: 10 },   pros: 4,  prod: { gold: 1 }, adjBuilding: { pop: 1 }, desc: '每回合+1金币；相邻每座建筑+1人口' },
  foundry:    { name: '铸造厂', icon: '🏭', cost: { wood: 20, stone: 15 },   pros: 4,  prod: { stone: 1, gold: 1 }, desc: '每回合+1石料+1金币，矿冶双收' },
  bakery:     { name: '面包坊', icon: '🥖', cost: { wood: 20, gold: 10 },    pros: 4,  prod: { food: 1, gold: 1 }, adjBuildingType: { farm: { gold: 1 } }, desc: '每回合+1粮+1金；相邻每座农舍+1金币' },
  lighthouse: { name: '灯塔',   icon: '🗼', cost: { stone: 20, gold: 15 },   pros: 6,  prod: { gold: 1 }, adjTerrain: { water: { food: 1 } }, desc: '每回合+1金币；相邻每格水域+1粮食' },
  observatory:{ name: '天文台', icon: '🔭', cost: { gold: 40, stone: 30, pop: 5 }, pros: 15, prod: { gold: 2 }, desc: '奇观：耗人口建成，+15繁荣，每回合+2金币' },
  statue:     { name: '巨像',   icon: '🗿', cost: { stone: 45, gold: 20, pop: 3 }, pros: 18, prod: {}, desc: '奇观：耗人口建成，+18繁荣' },
  barracks:   { name: '兵营',   icon: '🛡️', cost: { wood: 18, food: 10 },    pros: 4,  unit: 'sword', desc: '军事：每回合招募1名剑士（克弓手）' },
  archery:    { name: '射箭场', icon: '🎯', cost: { wood: 15, gold: 8 },    pros: 4,  unit: 'bow', desc: '军事：每回合招募1名弓手（克骑兵）' },
  stable:     { name: '马厩',   icon: '🎪', cost: { wood: 18, stone: 10 },   pros: 5,  unit: 'cavalry', desc: '军事：每回合招募1名骑兵（克剑士）' },
};

// 卡牌：建筑牌由 BUILDINGS 生成（c_<bid>），行动牌在此定义；rarity 1普通 2稀有 3史诗
export const CARDS = {
  c_farm:     { type: 'building', bid: 'farm',     rarity: 1 },
  c_sawmill:  { type: 'building', bid: 'sawmill',  rarity: 1 },
  c_market:   { type: 'building', bid: 'market',   rarity: 1 },
  c_quarry:   { type: 'building', bid: 'quarry',   rarity: 1 },
  c_granary:  { type: 'building', bid: 'granary',  rarity: 2 },
  c_temple:   { type: 'building', bid: 'temple',   rarity: 2 },
  c_castle:   { type: 'building', bid: 'castle',   rarity: 3 },
  c_windmill: { type: 'building', bid: 'windmill', rarity: 2 },
  c_bank:     { type: 'building', bid: 'bank',     rarity: 2 },
  c_workshop: { type: 'building', bid: 'workshop', rarity: 2 },
  c_cottage:  { type: 'building', bid: 'cottage',  rarity: 1 },
  c_tavern:   { type: 'building', bid: 'tavern',   rarity: 2 },
  c_harbor:   { type: 'building', bid: 'harbor',   rarity: 2 },
  c_chapel:   { type: 'building', bid: 'chapel',   rarity: 2 },
  c_academy:  { type: 'building', bid: 'academy',  rarity: 3 },
  c_plaza:    { type: 'building', bid: 'plaza',    rarity: 2 },
  c_foundry:  { type: 'building', bid: 'foundry',  rarity: 2 },
  c_bakery:   { type: 'building', bid: 'bakery',   rarity: 2 },
  c_lighthouse:{ type: 'building', bid: 'lighthouse', rarity: 2 },
  c_observatory:{ type: 'building', bid: 'observatory', rarity: 3 },
  c_statue:   { type: 'building', bid: 'statue',   rarity: 3 },
  c_barracks: { type: 'building', bid: 'barracks', rarity: 2 },
  c_archery:  { type: 'building', bid: 'archery',  rarity: 2 },
  c_stable:   { type: 'building', bid: 'stable',   rarity: 2 },
  c_swap:     { type: 'action', name: '换块', icon: '🔄', desc: '把当前方块换成新方块', rarity: 1 },
  c_morph:    { type: 'action', name: '沃土', icon: '🌱', desc: '当前方块整块变草原', rarity: 1 },
  c_rush:     { type: 'action', name: '督工', icon: '📣', desc: '本回合产出翻倍', rarity: 2 },
  c_demolish: { type: 'action', name: '拆除', icon: '🔨', desc: '拆一格领地，返还一半地形资源', rarity: 1 },
  c_remodel:  { type: 'action', name: '塑地', icon: '🎨', desc: '把一格领地变成随机另一种地形', rarity: 1 },
  c_ore:      { type: 'action', name: '矿化', icon: '⛏️', desc: '当前方块整块变矿脉', rarity: 2 },
  c_bless:    { type: 'action', name: '祈福', icon: '🎊', desc: '立即+5繁荣', rarity: 2 },
};

// 研究：req 前置节点；高级科技改变打法（商路改汇率、工程学加建成繁荣、嘉年华加消除繁荣、档案馆加手牌上限）
export const RESEARCH = {
  deep_farming: { name: '深耕',     icon: '🌾', cost: { food: 25 },           req: [],              effect: 'farm+1',        desc: '农舍产出+1粮食' },
  deep_wood:    { name: '伐木术',   icon: '🪓', cost: { food: 25 },           req: [],              effect: 'sawmill+1',     desc: '锯木厂产出+1木材' },
  minting:      { name: '铸币',     icon: '🪙', cost: { wood: 30 },           req: [],              effect: 'market+1',      desc: '市集产出+1金币' },
  masonry:      { name: '石工术',   icon: '⛏️', cost: { stone: 25 },          req: [],              effect: 'quarry+1',      desc: '采石场产出+1石料' },
  cheap_build:  { name: '营造法式', icon: '📐', cost: { food: 40, wood: 20 }, req: ['deep_farming'], effect: 'cost75',       desc: '所有建筑费用-25%' },
  crown:        { name: '王冠特权', icon: '👑', cost: { gold: 50 },           req: ['minting'],      effect: 'pros125',       desc: '繁荣获取+25%' },
  morph2:       { name: '沃土术',   icon: '🌱', cost: { wood: 30, stone: 20 }, req: ['deep_wood'],   effect: 'add_morph',     desc: '牌库加入2张沃土' },
  trade_routes: { name: '商路',     icon: '🐫', cost: { gold: 35 },           req: ['minting'],      effect: 'trade+',        desc: '市场卖出汇率提升（5资源→3金币）' },
  urbanization: { name: '城邦化',   icon: '🏘️', cost: { food: 35, wood: 25 }, req: ['deep_farming'], effect: 'cottage+1',     desc: '民居产出+1人口' },
  engineering:  { name: '工程学',   icon: '⚙️', cost: { wood: 35, stone: 30 }, req: ['deep_wood'],   effect: 'build_pros2',   desc: '每座建筑建成额外+2繁荣' },
  festival:     { name: '嘉年华',   icon: '🎉', cost: { gold: 40, food: 30 }, req: ['crown'],        effect: 'clear_pros2',   desc: '消除每格繁荣+1' },
  archive:      { name: '档案馆',   icon: '📜', cost: { gold: 30, pop: 5 },   req: ['minting'],      effect: 'hand5',         desc: '手牌上限+1' },
};

// 建筑组合：相邻建成触发额外繁荣（双向匹配）
export const COMBOS = [
  { a: 'market', b: 'tavern',    pros: 3, name: '酒市相成' },
  { a: 'temple', b: 'chapel',    pros: 3, name: '圣所相辉' },
  { a: 'harbor', b: 'lighthouse', pros: 3, name: '港灯相映' },
  { a: 'granary', b: 'bakery',   pros: 3, name: '粮香相溢' },
  { a: 'academy', b: 'plaza',    pros: 3, name: '学市相隆' },
];

// 市场交易：卖出/买入/买卡/卖卡/升卡
export const MARKET = {
  sell_n: 5, sell_gain: 2, sell_gain_trade: 3, // 卖5资源得2金币（商路后3）
  buy_cost: 10, buy_n: 5,                     // 10金币买5资源
  card_price: 25, sell_card: 10, upgrade_cost: 20, upgrade_max: 2,
};

export const FACTIONS = {
  agrarian: {
    name: '绿野农邦', icon: '🌾', color: '#5a9e3d', start: { food: 30, wood: 15 }, unique: 'windmill',
    tagline: '产粮流 · 开局多30粮食',
    deck: ['c_farm', 'c_farm', 'c_sawmill', 'c_granary', 'c_swap', 'c_windmill', 'c_farm', 'c_market', 'c_morph', 'c_rush', 'c_barracks'],
    quests: [
      { name: '垦荒',     desc: '累计获得40粮食',        type: 'acc_food', target: 40, reward: { wood: 20 }, rwPros: 5 },
      { name: '谷仓满盈', desc: '同时拥有2座产粮建筑',    type: 'count_food_b', target: 2, reward: { gold: 25 }, rwPros: 8 },
      { name: '丰饶之地', desc: '繁荣度达到60',          type: 'pros', target: 60, reward: { card: 'c_granary' }, rwPros: 10 },
    ],
  },
  mercantile: {
    name: '金潮商邦', icon: '💰', color: '#c9932a', start: { gold: 40, wood: 15 }, unique: 'bank',
    tagline: '金币流 · 开局多40金币',
    deck: ['c_market', 'c_market', 'c_bank', 'c_rush', 'c_swap', 'c_farm', 'c_sawmill', 'c_quarry', 'c_market', 'c_demolish', 'c_archery'],
    quests: [
      { name: '第一桶金', desc: '累计获得50金币',        type: 'acc_gold', target: 50, reward: { food: 20 }, rwPros: 5 },
      { name: '商路通达', desc: '同时拥有3座建筑',        type: 'count_b', target: 3, reward: { stone: 20 }, rwPros: 8 },
      { name: '富甲一方', desc: '繁荣度达到60',          type: 'pros', target: 60, reward: { card: 'c_bank' }, rwPros: 10 },
    ],
  },
  guild: {
    name: '岩匠行会', icon: '⚒️', color: '#7a6a8a', start: { wood: 25, stone: 15 }, unique: 'workshop',
    tagline: '建造流 · 开局多木材石料',
    deck: ['c_workshop', 'c_sawmill', 'c_quarry', 'c_morph', 'c_swap', 'c_market', 'c_granary', 'c_temple', 'c_demolish', 'c_rush', 'c_stable'],
    quests: [
      { name: '备料',     desc: '累计获得30木材',        type: 'acc_wood', target: 30, reward: { food: 20 }, rwPros: 5 },
      { name: '大兴土木', desc: '累计建造4座建筑',        type: 'built', target: 4, reward: { gold: 25 }, rwPros: 8 },
      { name: '巧夺天工', desc: '繁荣度达到60',          type: 'pros', target: 60, reward: { card: 'c_temple' }, rwPros: 10 },
    ],
  },
};

export const SHAPES = {
  I: { cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
  O: { cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  T: { cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
  L: { cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
  J: { cells: [[1, 0], [1, 1], [1, 2], [0, 2]] },
  S: { cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  Z: { cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
};
export const SHAPE_KEYS = Object.keys(SHAPES);
