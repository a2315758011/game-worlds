// 分享创作包（share）：地图分享码导出/导入 + 🔗分享/📥导入按钮
// 接线：import('./dlc/share.js') → initShare({toast,getPlacements,applyPlacements})
// 纯逻辑（编码/解码/校验和）单独 export 供回归测试；DOM 仅浏览器初始化。
// 约束：不改战斗/存档/联机链路；导入只走 applyPlacements 回调。

const PREFIX = 'GW3D:';

// ---------- 纯逻辑：校验和（简单 djb2 变体，取16进制4位） ----------
export function checksum(str){
  let h = 5381;
  for(let i=0;i<str.length;i++) h = ((h<<5)+h+str.charCodeAt(i))>>>0;
  return h.toString(16).padStart(8,'0').slice(-4);
}

// ---------- 纯逻辑：编码 ----------
export function encodePlacements(list){
  const items = (list||[]).map(s=>String(s));
  const body = JSON.stringify(items);
  return PREFIX + checksum(body) + ':' + btoa(unescape(encodeURIComponent(body)));
}

// ---------- 纯逻辑：解码（非法输入返回 null，不抛异常） ----------
export function decodePlacements(code){
  try{
    if(typeof code!=='string') return null;
    const s = code.trim();
    if(!s.startsWith(PREFIX)) return null;
    const rest = s.slice(PREFIX.length);
    const sep = rest.indexOf(':');
    if(sep<0) return null;
    const sum = rest.slice(0,sep), b64 = rest.slice(sep+1);
    const body = decodeURIComponent(escape(atob(b64)));
    if(checksum(body)!==sum) return null;
    const arr = JSON.parse(body);
    if(!Array.isArray(arr)) return null;
    return arr.map(x=>String(x)).filter(x=>/^[^|]+\|-?\d+(\.\d+)?\|-?\d+(\.\d+)?$/.test(x));
  }catch(e){ return null; }
}

// ---------- 浏览器初始化 ----------
export function initShare(ctx){
  const { toast, getPlacements, applyPlacements } = ctx;

  function copyText(text){
    if(navigator.clipboard&&navigator.clipboard.writeText){
      return navigator.clipboard.writeText(text).catch(()=>prompt('复制失败，手动复制：',text));
    }
    return Promise.resolve(prompt('复制失败，手动复制：',text));
  }

  function exportCode(){
    const list = getPlacements?getPlacements():[];
    if(!list.length){ toast('地图还是空的，先放点东西再分享'); return null; }
    return encodePlacements(list);
  }

  function importCode(code){
    const list = decodePlacements(code);
    if(!list){ toast('分享码不对，检查一下有没有复制全'); return false; }
    if(!confirm(`这份分享码包含 ${list.length} 个物体，导入会合并到当前地图，继续吗？`)) return false;
    if(applyPlacements) applyPlacements(list);
    toast(`📥 导入了 ${list.length} 个物体`);
    return true;
  }

  // ---- 按钮：挂在 quick-fun 按钮列（#qfBtns）下，没有就自己建一列 ----
  if(typeof document!=='undefined'){
    const mk=(txt,fn)=>{const b=document.createElement('button');b.textContent=txt;b.style.cssText='font-size:12px;font-weight:800;padding:6px 9px;border-radius:10px;border:2px solid #e3ecdf;background:#f4faf0e8;color:#40536a;cursor:pointer';b.addEventListener('click',fn);return b;};
    const attach=(box)=>{
      box.appendChild(mk('🔗分享',()=>{
        const code=exportCode();
        if(!code) return;
        copyText(code).then(()=>toast('🔗 分享码已复制，发给朋友吧'));
      }));
      box.appendChild(mk('📥导入',()=>{
        const code=prompt('粘贴朋友的分享码：');
        if(code) importCode(code);
      }));
    };
    const tryAttach=(n)=>{
      const box=document.getElementById('qfBtns');
      if(box){ attach(box); return; }
      if(n>0) setTimeout(()=>tryAttach(n-1),300);
      else{
        const own=document.createElement('div');
        own.id='shareBtns';
        own.style.cssText='position:fixed;left:12px;top:136px;z-index:2;display:flex;flex-direction:column;gap:6px';
        document.body.appendChild(own); attach(own);
      }
    };
    tryAttach(20);
  }

  return { exportCode, importCode };
}
