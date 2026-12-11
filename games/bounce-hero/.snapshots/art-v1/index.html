<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no, viewport-fit=cover">
<title>弹球英雄</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { height: 100%; overflow: hidden; }
  body {
    background: #070b18; color: #e2e8f0;
    font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
    display: flex; flex-direction: column; user-select: none;
  }
  /* ---------- 顶部 HUD ---------- */
  #hud {
    display: flex; justify-content: space-around; align-items: center;
    padding: 6px 8px; background: linear-gradient(180deg, #101830, #0b1026);
    border-bottom: 1px solid rgba(148,163,184,0.2); font-size: 14px; flex-shrink: 0;
  }
  #hud .item {
    display: flex; align-items: center; gap: 4px;
    background: rgba(15,23,42,0.65);
    border: 1px solid rgba(148,163,184,0.18);
    border-radius: 999px; padding: 3px 10px;
  }
  #hud b { color: #fbbf24; font-size: 16px; }
  #hud .life b { color: #f43f5e; }
  #hud .opp b { color: #38bdf8; }
  /* ---------- 中间场地 ---------- */
  #gameWrap { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; }
  #field { border-radius: 8px; box-shadow: 0 0 24px rgba(56,189,248,0.15); touch-action: none; }
  /* ---------- 底部操作栏 ---------- */
  #bottomBar {
    display: flex; align-items: center; gap: 8px;
    padding: 8px 10px; padding-bottom: calc(8px + env(safe-area-inset-bottom));
    background: linear-gradient(0deg, #101830, #0b1026);
    border-top: 1px solid rgba(148,163,184,0.2); flex-shrink: 0;
  }
  #gachaBtn {
    background: linear-gradient(135deg, #7c3aed, #4f46e5);
    border: none; border-radius: 10px; color: #fff;
    font-size: 15px; font-weight: bold; padding: 12px 16px;
    box-shadow: 0 0 14px rgba(124,58,237,0.5), inset 0 1px 0 rgba(255,255,255,0.25); cursor: pointer; flex-shrink: 0;
  }
  #gachaBtn:disabled, #gachaBtn.dim { opacity: 0.4; box-shadow: none; }
  #gachaBtn small { display: block; font-size: 11px; font-weight: normal; }
  #pendingBar { flex: 1; display: flex; gap: 6px; align-items: center; min-height: 48px; overflow: hidden; }
  #pendingBar .hint { font-size: 12px; color: #64748b; }
  .chip {
    position: relative; display: flex; align-items: center; justify-content: center;
    width: 48px; height: 48px; border-radius: 8px;
    background: linear-gradient(180deg, #1e293b, #0f172a);
    border: 2px solid #94a3b8; cursor: pointer;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.08);
  }
  .chip.sel { outline: 2px solid #fff; transform: scale(1.08); }
  .chip .icon { font-size: 24px; }
  .chip .sell {
    position: absolute; bottom: -16px; right: -4px; border: none; border-radius: 6px;
    background: rgba(250,204,21,0.15); color: #facc15; font-size: 10px; padding: 1px 4px; cursor: pointer;
  }
  #muteBtn { background: none; border: none; font-size: 22px; cursor: pointer; flex-shrink: 0; }
  /* ---------- SP技能栏 ---------- */
  #skillBar { display: flex; gap: 5px; flex-shrink: 0; }
  #skillBar button {
    background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.5); border-radius: 8px;
    color: #7dd3fc; font-size: 16px; padding: 4px 7px; cursor: pointer; line-height: 1.15; text-align: center;
  }
  #skillBar button i { display: block; font-size: 9px; font-style: normal; color: #64748b; }
  #skillBar button:disabled { opacity: 0.35; cursor: default; }
  /* ---------- 局内升级三选一 ---------- */
  #upCards { display: flex; flex-direction: column; gap: 10px; width: 100%; max-width: 340px; }
  .upCard {
    background: linear-gradient(135deg, rgba(30,41,59,0.97), rgba(15,23,42,0.97));
    border: 1px solid rgba(251,191,36,0.5); border-radius: 12px; color: #e2e8f0;
    padding: 13px 18px; cursor: pointer; display: flex; align-items: center; gap: 14px; text-align: left;
  }
  .upCard:hover { border-color: #fbbf24; box-shadow: 0 0 16px rgba(251,191,36,0.3); }
  .upCard .ic { font-size: 28px; }
  .upCard .nm { font-weight: bold; font-size: 16px; }
  .upCard .ds { display: block; font-size: 12px; color: #94a3b8; margin-top: 2px; }
  /* ---------- 五球阵容选择 ---------- */
  #deckBox { width: 100%; max-width: 360px; }
  #deckBox .dk-title { font-size: 12px; color: #94a3b8; margin-bottom: 6px; }
  #deckChips { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
  .deckChip {
    background: rgba(15,23,42,0.8); border: 1.5px solid rgba(148,163,184,0.35); border-radius: 8px;
    color: #94a3b8; font-size: 17px; padding: 4px 8px; cursor: pointer; line-height: 1.2;
  }
  .deckChip i { display: block; font-size: 10px; font-style: normal; }
  .deckChip.on { border-color: #4ade80; color: #e2e8f0; background: rgba(74,222,128,0.12); }
  /* ---------- 菜单 / 结算 ---------- */
  .overlay {
    position: fixed; inset: 0; z-index: 20;
    background: radial-gradient(ellipse at 50% 30%, rgba(79,70,229,0.25), rgba(7,11,24,0.96));
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
    overflow-y: auto; -webkit-overflow-scrolling: touch;
    text-align: center; padding: 20px;
  }
  /* 内容超高时伪元素间距归零、内容顶起可滚动；不超高时保持垂直居中（2026-12-07 美术专场修复①） */
  .overlay::before, .overlay::after { content: ''; margin: auto 0; }
  .overlay.hide { display: none; }
  /* 二级弹层（菜单/对局之上）：实底防透字，底层文字不再与弹层内容叠压（2026-12-07 美术专场修复②） */
  #upgradeOv, #relicOv, #evoOv, #simOv, #libOv, #codexOv, #result {
    background: radial-gradient(ellipse at 50% 30%, rgba(23,37,84,0.97), rgba(7,11,24,0.99));
  }
  .overlay h1 {
    font-size: 42px; font-weight: 900; letter-spacing: 4px;
    background: linear-gradient(135deg, #fbbf24, #f43f5e, #38bdf8);
    -webkit-background-clip: text; background-clip: text; color: transparent;
    text-shadow: 0 0 30px rgba(251,191,36,0.3);
  }
  .overlay .sub { color: #94a3b8; font-size: 14px; line-height: 1.7; }
  .overlay .stats { color: #64748b; font-size: 12px; }
  .overlay button.big {
    background: linear-gradient(135deg, #f59e0b, #f43f5e);
    border: none; border-radius: 14px; color: #fff;
    font-size: 20px; font-weight: bold; padding: 14px 44px;
    box-shadow: 0 0 24px rgba(244,63,94,0.5), inset 0 1px 0 rgba(255,255,255,0.3); cursor: pointer;
  }
  .overlay button.ghost {
    background: none; border: 1px solid rgba(148,163,184,0.4); border-radius: 10px;
    color: #94a3b8; font-size: 14px; padding: 10px 24px; cursor: pointer;
  }
  #mpBox {
    display: flex; flex-direction: column; gap: 8px; align-items: center;
    border-top: 1px solid rgba(148,163,184,0.2); padding-top: 14px; width: 100%; max-width: 320px;
  }
  #mpBox .row { display: flex; gap: 8px; }
  #mpRoom {
    background: rgba(15,23,42,0.9); border: 1px solid rgba(148,163,184,0.4);
    border-radius: 8px; color: #e2e8f0; font-size: 16px; padding: 8px 12px;
    width: 110px; text-align: center; letter-spacing: 3px; text-transform: uppercase;
  }
  #mpBox button {
    background: rgba(56,189,248,0.15); border: 1px solid #38bdf8; border-radius: 8px;
    color: #38bdf8; font-size: 14px; padding: 8px 14px; cursor: pointer;
  }
  #mpStatus { font-size: 12px; color: #64748b; min-height: 16px; }
  #resStats { font-size: 15px; line-height: 2; color: #cbd5e1; }
  #resStats b { color: #fbbf24; }
  /* ---------- 抽卡动画 ---------- */
  .gachaCard {
    position: fixed; top: 50%; left: 50%; z-index: 30;
    transform: translate(-50%, -50%);
    background: rgba(15,23,42,0.97); border: 3px solid #fbbf24; border-radius: 14px;
    padding: 20px 34px; text-align: center; pointer-events: none;
    animation: pop 1.1s ease forwards;
    box-shadow: 0 0 40px rgba(251,191,36,0.4);
  }
  .gachaCard .rar { font-size: 13px; font-weight: bold; letter-spacing: 2px; }
  .gachaCard .icon { font-size: 52px; margin: 8px 0; }
  .gachaCard .nm { font-size: 17px; font-weight: bold; }
  .gachaCard .wh { font-size: 12px; color: #64748b; margin-top: 4px; }
  @keyframes pop {
    0% { transform: translate(-50%, -50%) scale(0.3); opacity: 0; }
    15% { transform: translate(-50%, -50%) scale(1.1); opacity: 1; }
    25% { transform: translate(-50%, -50%) scale(1); }
    80% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
    100% { transform: translate(-50%, -50%) scale(0.9); opacity: 0; }
  }
  /* ---------- 下一波预览（OVERNIGHT-002 G7） ---------- */
  #wavePreview {
    position: fixed; top: 54px; left: 50%; transform: translateX(-50%);
    background: rgba(15,23,42,0.92); border: 1px solid rgba(244,63,94,0.5);
    border-radius: 10px; padding: 6px 14px; font-size: 12.5px; z-index: 15;
    color: #e2e8f0; opacity: 0; transition: opacity 0.25s ease; pointer-events: none;
    max-width: 92vw; text-align: center;
  }
  #wavePreview.show { opacity: 1; }
  /* ---------- 敌人图鉴（OVERNIGHT-002 G7） ---------- */
  #codexList { max-width: 420px; width: 100%; max-height: 56vh; overflow-y: auto; text-align: left; font-size: 13px; }
  /* ---------- Toast ---------- */
  #toast {
    position: fixed; top: 18%; left: 50%; transform: translateX(-50%) translateY(-8px);
    background: rgba(15,23,42,0.95); border: 1px solid rgba(251,191,36,0.5);
    border-radius: 10px; padding: 10px 20px; font-size: 15px; z-index: 25;
    opacity: 0; transition: all 0.25s ease; pointer-events: none;
    box-shadow: 0 0 20px rgba(0,0,0,0.5); max-width: 86vw; text-align: center;
  }
  #toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
</style>
</head>
<body>
  <div id="hud">
    <div class="item life">❤️<b id="hudLife">15/15</b></div>
    <div class="item">💰<b id="hudGold">25</b></div>
    <div class="item sp">🔮<b id="hudSp">0</b></div>
    <div class="item">🌊<b id="hudWave">-</b></div>
    <div class="item">⚪<b id="hudBalls">1</b></div>
    <div class="item opp">🆚<b id="hudOpp">-</b></div>
  </div>
  <div id="gameWrap"><canvas id="field"></canvas></div>
  <div id="bottomBar">
    <button id="gachaBtn">🎲 抽卡<small>💰25</small></button>
    <div id="pendingBar"></div>
    <div id="skillBar">
      <button id="skill_bolt" title="雷劈血量最高的怪">⚡<i>25SP</i></button>
      <button id="skill_coin" title="立即获得25金币">💰<i>20SP</i></button>
      <button id="skill_heal" title="回复5点生命">❤️<i>40SP</i></button>
    </div>
    <button id="muteBtn">🔊</button>
  </div>

  <div id="menu" class="overlay">
    <h1>弹球英雄</h1>
    <p class="sub">球撞方块 → 方块攻击路上的怪物<br>抽卡合成升级，守住 15 波进攻！</p>
    <div id="deckBox">
      <div class="dk-title">出战阵容（选 <b id="deckCount">5/5</b>，抽卡只出阵容内的球球）</div>
      <div id="deckChips"></div>
    </div>
    <button class="big" id="startBtn">开始游戏</button>
    <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
      <button class="ghost" id="customBtn">🗺 自定义关卡</button>
      <button class="ghost" id="libBtn">📚 我的关卡</button>
      <button class="ghost" id="simBtn">🔬 阵容模拟</button>
      <button class="ghost" id="codexBtn">📖 敌人图鉴</button>
    </div>
    <div class="stats"><a href="editor.html" style="color:#38bdf8;text-decoration:none;">🎨 打开地图编辑器</a></div>
    <div id="mpBox">
      <div class="row">
        <button id="mpCreateBtn">创建房间</button>
        <input id="mpRoom" placeholder="房间码" maxlength="4">
        <button id="mpJoinBtn">加入</button>
      </div>
      <div class="row">
        <button id="coopCreateBtn" style="width:100%">🤝 合作房间 · 两人一图共守一波怪</button>
      </div>
      <div class="row">
        <button id="indCreateBtn" style="width:100%">🛡️ 独立棋盘合作 · 各守各盘，一人通关全队胜</button>
      </div>
      <div class="row">
        <button id="dualCreateBtn" style="width:100%">⚔️ 双路线对战 · 你一条路我一条路，血先空的人输</button>
      </div>
      <div id="mpStatus">1V1 对战 / 合作：一人开房，好友输码加入</div>
    </div>
    <div class="stats" id="menuBest"></div>
  </div>

  <div id="upgradeOv" class="overlay hide">
    <h2 style="font-size:26px;letter-spacing:2px;">⬆️ 选择一项强化</h2>
    <div id="upCards"></div>
  </div>

  <div id="relicOv" class="overlay hide">
    <h2 style="font-size:26px;letter-spacing:2px;">🎁 BOSS掉落 · 选择一件遗物</h2>
    <div id="relicCards" style="display:flex;flex-direction:column;gap:10px;width:100%;max-width:340px;"></div>
  </div>

  <div id="evoOv" class="overlay hide">
    <h2 style="font-size:26px;letter-spacing:2px;">✨ 进化！选择分支</h2>
    <div id="evoCards" style="display:flex;flex-direction:column;gap:10px;width:100%;max-width:340px;"></div>
  </div>

  <div id="simOv" class="overlay hide">
    <h2 style="font-size:26px;letter-spacing:2px;">🔬 阵容模拟</h2>
    <div class="sub" id="simSyn" style="max-width:360px"></div>
    <button class="ghost" id="simRollBtn">🎲 模拟 100 抽</button>
    <div class="sub" id="simDist" style="max-width:360px"></div>
    <button class="ghost" id="simCloseBtn">关闭</button>
  </div>

  <div id="libOv" class="overlay hide">
    <h2 style="font-size:26px;letter-spacing:2px;">📚 我的关卡</h2>
    <div class="sub" id="libList" style="max-width:380px;width:100%;display:flex;flex-direction:column;gap:8px;max-height:46vh;overflow-y:auto"></div>
    <button class="ghost" id="libCloseBtn">关闭</button>
  </div>

  <div id="codexOv" class="overlay hide">
    <h2 style="font-size:26px;letter-spacing:2px;">📖 敌人图鉴 · 战斗情报</h2>
    <div id="codexList"></div>
    <button class="ghost" id="codexCloseBtn">关闭</button>
  </div>

  <div id="result" class="overlay hide">
    <h1 id="resTitle">通关胜利！</h1>
    <div class="sub" id="resSub"></div>
    <div id="resStats"></div>
    <button class="big" id="restartBtn">再来一局</button>
    <button class="ghost hide" id="endlessBtn">♾️ 无尽模式 · 继续守下去</button>
    <button class="ghost" id="menuBtn">回主菜单</button>
  </div>

  <div id="wavePreview"></div>
  <div id="toast"></div>
  <script src="mqtt.min.js"></script>
  <script type="module" src="main.js"></script>
</body>
</html>
