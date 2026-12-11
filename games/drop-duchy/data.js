// data.js — 方块公国配置表（地形/方块/建筑/卡牌/研究/阵营/任务），扩展改这里
export const COLS = 7, ROWS = 10, TARGET = 60, MAX_TURNS = 24, HAND_MAX = 4;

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
};

// 建筑：cost 建造费 / pros 建成繁荣 / prod 每回合产出 / adjTerrain 相邻地形加成 / adjBuilding 相邻建筑加成 / adjBuildingType 相邻指定建筑加成
export const BUILDINGS = {
  farm:     { name: '农舍',   icon: '🏡', cost: { wood: 12 },              pros: 3,  prod: { food: 2 }, adjTerrain: { water: { food: 1 } }, desc: '每回合+2粮食；相邻每格水域再+1' },
  sawmill:  { name: '锯木厂', icon: '🪚', cost: { food: 15 },              pros: 3,  prod: { wood: 2 }, adjTerrain: { forest: { wood: 1 } }, desc: '每回合+2木材；相邻每格林地+1' },
  market:   { name: '市集',   icon: '🏪', cost: { wood: 18 },              pros: 4,  prod: { gold: 2 }, adjBuilding: { gold: 1 }, desc: '每回合+2金币；相邻每座建筑+1' },
  quarry:   { name: '采石场', icon: '⛏️', cost: { food: 22 },              pros: 4,  prod: { stone: 2 }, adjTerrain: { ore: { stone: 1 } }, desc: '每回合+2石料；相邻每格矿脉+1' },
  granary:  { name: '粮仓',   icon: '🧺', cost: { food: 25, wood: 15 },    pros: 6,  prod: { food: 3 }, adjBuildingType: { farm: { food: 1 }, windmill: { food: 1 } }, desc: '每回合+3粮食；相邻农舍/磨坊各+1' },
  temple:   { name: '神殿',   icon: '⛩️', cost: { wood: 35, stone: 25 },   pros: 12, prod: { gold: 1 }, desc: '建成即+12繁荣，每回合+1金币' },
  castle:   { name: '城堡',   icon: '🏰', cost: { wood: 50, stone: 35, gold: 25 }, pros: 20, prod: { food: 1, gold: 1, stone: 1 }, desc: '建成即+20繁荣，每回合各资源+1' },
  windmill: { name: '磨坊',   icon: '🌬️', cost: { wood: 22 },              pros: 6,  prod: { food: 2 }, adjBuildingType: { farm: { food: 1 }, granary: { food: 1 } }, faction: 'agrarian', desc: '农邦专属：+2粮食；相邻农舍/粮仓各+1' },
  bank:     { name: '钱庄',   icon: '🏦', cost: { stone: 28 },             pros: 8,  prod: { gold: 3 }, adjBuilding: { gold: 1 }, faction: 'mercantile', desc: '商邦专属：+3金币；相邻每座建筑+1' },
  workshop: { name: '工坊',   icon: '⚒️', cost: { wood: 18, stone: 18 },   pros: 8,  prod: { wood: 1, stone: 1 }, faction: 'guild', desc: '匠邦专属：+1木+1石；建成即+8繁荣' },
};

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
  c_swap:     { type: 'action', name: '换块', icon: '🔄', desc: '把当前方块换成新方块', rarity: 1 },
  c_morph:    { type: 'action', name: '沃土', icon: '🌱', desc: '当前方块整块变草原', rarity: 1 },
  c_rush:     { type: 'action', name: '督工', icon: '📣', desc: '本回合产出翻倍', rarity: 2 },
  c_demolish: { type: 'action', name: '拆除', icon: '🔨', desc: '拆一格领地，返还一半地形资源', rarity: 1 },
};

export const RESEARCH = {
  deep_farming: { name: '深耕',     icon: '🌾', cost: { food: 25 },           req: [],              effect: 'farm+1',        desc: '农舍产出+1粮食' },
  deep_wood:    { name: '伐木术',   icon: '🪓', cost: { food: 25 },           req: [],              effect: 'sawmill+1',     desc: '锯木厂产出+1木材' },
  minting:      { name: '铸币',     icon: '🪙', cost: { wood: 30 },           req: [],              effect: 'market+1',      desc: '市集产出+1金币' },
  cheap_build:  { name: '营造法式', icon: '📐', cost: { food: 40, wood: 20 }, req: ['deep_farming'], effect: 'cost75',       desc: '所有建筑费用-25%' },
  crown:        { name: '王冠特权', icon: '👑', cost: { gold: 50 },           req: ['minting'],      effect: 'pros125',       desc: '繁荣获取+25%' },
  morph2:       { name: '沃土术',   icon: '🌱', cost: { wood: 30, stone: 20 }, req: ['deep_wood'],   effect: 'add_morph',     desc: '牌库加入2张沃土' },
};

export const FACTIONS = {
  agrarian: {
    name: '绿野农邦', icon: '🌾', color: '#5a9e3d', start: { food: 30, wood: 15 }, unique: 'windmill',
    tagline: '产粮流 · 开局多30粮食',
    deck: ['c_farm', 'c_farm', 'c_sawmill', 'c_granary', 'c_swap', 'c_windmill', 'c_farm', 'c_market', 'c_morph', 'c_rush'],
    quests: [
      { name: '垦荒',     desc: '累计获得40粮食',        type: 'acc_food', target: 40, reward: { wood: 20 }, rwPros: 5 },
      { name: '谷仓满盈', desc: '同时拥有2座产粮建筑',    type: 'count_food_b', target: 2, reward: { gold: 25 }, rwPros: 8 },
      { name: '丰饶之地', desc: '繁荣度达到60',          type: 'pros', target: 60, reward: { card: 'c_granary' }, rwPros: 10 },
    ],
  },
  mercantile: {
    name: '金潮商邦', icon: '💰', color: '#c9932a', start: { gold: 40, wood: 15 }, unique: 'bank',
    tagline: '金币流 · 开局多40金币',
    deck: ['c_market', 'c_market', 'c_bank', 'c_rush', 'c_swap', 'c_farm', 'c_sawmill', 'c_quarry', 'c_market', 'c_demolish'],
    quests: [
      { name: '第一桶金', desc: '累计获得50金币',        type: 'acc_gold', target: 50, reward: { food: 20 }, rwPros: 5 },
      { name: '商路通达', desc: '同时拥有3座建筑',        type: 'count_b', target: 3, reward: { stone: 20 }, rwPros: 8 },
      { name: '富甲一方', desc: '繁荣度达到60',          type: 'pros', target: 60, reward: { card: 'c_bank' }, rwPros: 10 },
    ],
  },
  guild: {
    name: '岩匠行会', icon: '⚒️', color: '#7a6a8a', start: { wood: 25, stone: 15 }, unique: 'workshop',
    tagline: '建造流 · 开局多木材石料',
    deck: ['c_workshop', 'c_sawmill', 'c_quarry', 'c_morph', 'c_swap', 'c_market', 'c_granary', 'c_temple', 'c_demolish', 'c_rush'],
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
