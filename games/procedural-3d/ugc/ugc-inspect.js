// GW-UGC 2.0 资源自动识别与适配中心
// 职责：上传后自动盘点包内资源、发现问题、给出修复计划。
// 四类处置：autoFix 自动修 / autoGen 自动生成 / needConfig 需玩家配置 / incompatible 不兼容禁止发布。
// 只做静态解剖，不实例化 GPU 资源（probeGlb 除外，按需调用）。

// ---------- GLB 轻量解剖：读 JSON 块，不建 GPU 资源 ----------
export function probeGlb(data) {
  try {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) return { ok: false, error: '不是 GLB 文件' };
    let ptr = 12, json = null;
    while (ptr + 8 <= data.byteLength) {
      const len = dv.getUint32(ptr, true), type = dv.getUint32(ptr + 4, true);
      ptr += 8;
      if (type === 0x4e4f534a) { json = JSON.parse(new TextDecoder().decode(data.slice(ptr, ptr + len))); break; }
      ptr += len + (len % 4);
    }
    if (!json) return { ok: false, error: 'GLB 缺少 JSON 块' };
    const bones = [];
    (json.skins || []).forEach(s => (s.joints || []).forEach(j => { const n = json.nodes && json.nodes[j] && json.nodes[j].name; if (n) bones.push(n); }));
    const clips = (json.animations || []).map(a => a.name || '未命名');
    return {
      ok: true,
      meshes: (json.meshes || []).length,
      materials: (json.materials || []).length,
      images: (json.images || []).length,
      bones,
      animations: clips,
      hasSkin: (json.skins || []).length > 0,
    };
  } catch (e) { return { ok: false, error: 'GLB 解剖失败: ' + e.message }; }
}

// ---------- 人形骨骼识别（常见命名规范） ----------
const HUMANOID_HINTS = ['hips', 'spine', 'head', 'hand', 'foot', 'arm', 'leg', 'shoulder', 'mixamorig', 'pelvis', 'chest', 'neck'];
function looksHumanoid(bones) {
  const joined = bones.join(' ').toLowerCase();
  return HUMANOID_HINTS.filter(h => joined.includes(h)).length >= 3;
}

// ---------- 包内资源盘点 ----------
export function inspectPack(manifest, files) {
  const inv = { models: [], animations: [], icons: [], audio: [], effects: [], interactions: [], unreferenced: [] };
  const issues = [];
  const plan = { autoFix: [], autoGen: [], needConfig: [], incompatible: [] };
  const mFiles = new Set();
  const addRef = f => f && mFiles.add(f);

  (manifest.models || []).forEach(e => { addRef(e.file); inv.models.push(e); });
  (manifest.animations || []).forEach(e => { addRef(e.file); inv.animations.push(e); });
  (manifest.audio || []).forEach(e => { addRef(e.file); inv.audio.push(e); });
  (manifest.effects || []).forEach(e => { addRef(e.file); inv.effects.push(e); });
  (manifest.interactions || []).forEach(e => { addRef(e.file); inv.interactions.push(e); });
  if (manifest.preview) addRef(manifest.preview);
  (manifest.icons || []).forEach(e => { addRef(e.file || e); inv.icons.push(e.file || e); });
  for (const f of files.keys()) if (!mFiles.has(f) && f !== 'manifest.json') inv.unreferenced.push(f);

  // 模型解剖：损坏 / 骨骼 / 动画
  let totalClips = [];
  (manifest.models || []).forEach(m => {
    const data = files.get(m.file);
    if (!data) return;
    const p = probeGlb(data);
    if (!p.ok) { issues.push({ level: 'error', msg: `模型损坏或无法解析: ${m.file}（${p.error}）` }); plan.incompatible.push(`修复或替换模型 ${m.file}`); return; }
    // 不回写 _probe：全仓库无读取点，且发布流程会先把 manifest 交给本函数体检、再原样导出 manifest.json，
    // 回写会把骨骼清单等解剖垃圾带进分发包（extractFullDesign 直接 JSON.stringify manifest）
    totalClips = totalClips.concat(p.animations);
    if (p.hasSkin && !looksHumanoid(p.bones)) issues.push({ level: 'warn', msg: `模型 ${m.file} 有蒙皮骨骼但未识别出常见人形骨骼命名，动作重定向可能需要手动映射` });
    if (!p.hasSkin && (manifest.type === 'character-pack')) issues.push({ level: 'warn', msg: `角色模型 ${m.file} 没有骨骼蒙皮，只能整体播放内嵌动画` });
  });
  // 动画：文件里真的有片段吗
  (manifest.animations || []).forEach(a => {
    const data = files.get(a.file);
    if (!data) return;
    const p = probeGlb(data);
    if (!p.ok || !p.animations.length) { issues.push({ level: 'error', msg: `动画文件 ${a.file} 里没有可用动画片段（动作 ${a.action} 无法播放）` }); plan.incompatible.push(`重新导出 ${a.file}，确认包含动画片段`); }
  });
  const ACTIONS = ['idle', 'walk', 'run', 'attack', 'hurt', 'death', 'dance', 'victory', 'emote'];
  if (manifest.type === 'character-pack') {
    const bound = new Set((manifest.animations || []).map(a => a.action));
    if (!bound.has('idle')) { issues.push({ level: 'warn', msg: '角色缺少待机动画（idle），上场会僵硬站立' }); plan.autoGen.push('为角色生成默认 idle 待机动画'); }
    if (!bound.has('attack')) { issues.push({ level: 'warn', msg: '角色缺少攻击动画（attack），战斗时没有出手动作' }); plan.needConfig.push('绑定攻击动画（可复用模型内嵌片段或另上传）'); }
  }
  // 图标：缺预览/缺技能图标 → 自动生成
  if (!manifest.preview && files && [...files.keys()].some(k => k.endsWith('.glb'))) {
    issues.push({ level: 'info', msg: '包内没有预览图，资源库将显示占位图标' });
    plan.autoGen.push('用模型首帧自动生成预览图');
  }
  if (manifest.type === 'character-pack' && !(manifest.icons || []).length) {
    issues.push({ level: 'info', msg: '角色包没有技能/动作图标，技能栏会显示默认图标' });
    plan.autoGen.push('为缺失的动作生成默认图标');
  }
  // 音频/特效：没绑定触发时机
  (manifest.audio || []).forEach(a => { if (!a.bind) { issues.push({ level: 'warn', msg: `音频 ${a.file} 未绑定触发时机（bind），不会自动播放` }); plan.needConfig.push(`为 ${a.file} 选择触发时机（如 attack/victory）`); } });
  (manifest.effects || []).forEach(e => { if (!e.bind) { issues.push({ level: 'warn', msg: `特效 ${e.file} 未绑定挂载动作（bind），不会自动触发` }); plan.needConfig.push(`为 ${e.file} 选择挂载动作`); } });
  // 未引用文件
  if (inv.unreferenced.length) { issues.push({ level: 'info', msg: `有 ${inv.unreferenced.length} 个文件没被 manifest 引用（不生效）：${inv.unreferenced.slice(0, 3).join(', ')}${inv.unreferenced.length > 3 ? '…' : ''}` }); plan.autoFix.push('把未引用文件补进 manifest 或从包内移除'); }
  // 挂点：角色包有武器类模型但没有挂点配置
  if ((manifest.models || []).some(m => m.role === 'weapon') && !(manifest.attachments || []).length) {
    issues.push({ level: 'warn', msg: '包内有武器模型但没有挂点（attachments）配置，武器不会跟随手部' });
    plan.needConfig.push('在挂点编辑器里为武器指定手部骨骼挂点');
  }
  return { inventory: inv, issues, plan };
}

// ---------- 体检报告渲染（纯 HTML 字符串，调用方决定放哪） ----------
export function reportHtml(inspection, esc) {
  const e = esc || (s => String(s == null ? '' : s));
  const sec = (title, arr, color) => arr.length
    ? `<div style="margin:6px 0"><b style="color:${color}">${title}（${arr.length}）</b><ul style="margin:4px 0;padding-left:18px;font-size:12px">${arr.map(x => `<li>${e(typeof x === 'string' ? x : x.msg)}</li>`).join('')}</ul></div>`
    : '';
  const lv = { error: '#c0392b', warn: '#b58900', info: '#567' };
  return `<div style="border-top:1px dashed #cbd5dd;margin-top:8px;padding-top:6px">
    <b style="font-size:13px">🩺 资源体检报告</b>
    ${sec('不兼容（禁止发布）', inspection.plan.incompatible, lv.error)}
    ${sec('需要你配置', inspection.plan.needConfig, lv.warn)}
    ${sec('可自动生成', inspection.plan.autoGen, '#2b7cb9')}
    ${sec('可自动修复（待执行，尚未改动包）', inspection.plan.autoFix, '#2b7cb9')}
    ${sec('发现的问题', inspection.issues, lv.warn)}
  </div>`;
}
