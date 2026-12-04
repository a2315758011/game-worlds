// GW 自动错误上报（游戏2 娱乐大厅定位）
// 背景：进游戏后的未捕获错误此前只进控制台（第25轮门控后），玩家撞到问题只能口述现象。
// 本模块把进游戏后的未捕获 JS 错误自动记入聊天档案（💡建议通道）：
//   - 本机 archStore 落档，并经 LOG 主题（archPublish，retain）同步到所有设备的「聊天档案→只看建议」；
//   - 不进世界频道、不弹遮罩、不打断游戏（第25轮 boot 门控语义不变，本模块只补"进游戏后"的记录）。
// 限流：每会话最多 3 条、间隔≥30秒、资源加载错误（img/script 等）不记（噪音）。
// 接线：index.html 在 __gw3d_ok 置位后 import('./dlc/feedback.js') → initFeedback({archStore, archPublish, toast, getMyName})

export function initFeedback(ctx){
  const store = ctx && ctx.archStore;
  const publish = ctx && ctx.archPublish;
  if (typeof store !== 'function' || typeof publish !== 'function') return null;
  const toastFn = (ctx && typeof ctx.toast === 'function') ? ctx.toast : null;
  const getName = (ctx && typeof ctx.getMyName === 'function') ? ctx.getMyName : function(){ return '玩家'; };

  let count = 0, lastTs = 0, toastShown = false;

  function report(msg){
    try{
      const t = String(msg || '').replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!t) return;
      const now = Date.now();
      if (now - lastTs < 30000) return;   // 限流：30 秒内不重复记
      if (count >= 3) return;             // 每会话上限 3 条
      lastTs = now; count++;
      const mid = now.toString(36) + Math.random().toString(36).slice(2, 7);
      const txt = '⚠️自动上报：' + t;
      store({ mid: mid, id: 'sys-feedback', name: getName() + '·自动', txt: txt, ts: now, sug: 1 });
      publish(mid, txt, 1);
      if (!toastShown){ toastShown = true; if (toastFn) toastFn('检测到一个问题，已自动记入聊天档案（💡）'); }
    }catch(e){ /* 上报自身绝不二次抛错 */ }
  }

  // 真实 JS 运行时错误（capture 捕获；资源加载错误 e.target 非 window，跳过）
  window.addEventListener('error', function(e){
    if (e && e.target && e.target !== window && !e.message) return; // 资源加载错误无 message
    if (e && e.target && e.target !== window && e.target.tagName) return;
    report(e && e.message ? e.message + (e.filename ? ' @' + String(e.filename).split('/').pop() + ':' + e.lineno : '') : '');
  }, true);

  window.addEventListener('unhandledrejection', function(e){
    const r = e && e.reason;
    report(r ? (r.message || String(r)) : 'promise error');
  });

  return { report: report };
}
