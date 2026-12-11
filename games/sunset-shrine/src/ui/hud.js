// HUD：核心血量、波次进度、资源、技能冷却、建造栏、结算与重开
import { CONFIG } from '../data/config.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor({ onStart, onRestart, onSkill, onBuildToggle, onBuildKind, onPlace }) {
    this.coreBar = $('coreBar'); this.coreNum = $('coreNum');
    this.waveEl = $('waveLabel'); this.resEl = $('resNum');
    this.skillFill = $('skillFill'); this.skillBtn = $('skillBtn');
    this.buildBar = $('buildBar'); this.buildBtn = $('buildBtn');
    this.result = $('result'); this.resultTitle = $('resultTitle'); this.resultDesc = $('resultDesc');
    this.hint = $('hud');

    $('battleBtn').addEventListener('click', onStart);
    $('restartBtn').addEventListener('click', onRestart);
    this.skillBtn.addEventListener('click', onSkill);
    this.buildBtn.addEventListener('click', onBuildToggle);
    $('placeBtn').addEventListener('click', onPlace);
    $('cancelBuildBtn').addEventListener('click', onBuildToggle);
    for (const b of document.querySelectorAll('[data-kind]')) {
      b.addEventListener('click', () => onBuildKind(b.dataset.kind));
    }
  }

  update(b) {
    const s = b.state();
    this.coreBar.style.width = (s.coreHp / CONFIG.core.maxHp * 100) + '%';
    this.coreNum.textContent = s.coreHp;
    this.resEl.textContent = s.resources;
    if (s.mode === 'explore') {
      this.waveEl.textContent = '守卫战未开始';
    } else if (s.mode === 'battle') {
      this.waveEl.textContent = s.waveLabel ? `${s.waveLabel} · 残敌 ${s.enemies}` : '准备中…';
    } else {
      this.waveEl.textContent = s.mode === 'victory' ? '守卫成功！' : '核心陷落…';
    }
    // 技能冷却
    const cd = s.skillCd, total = CONFIG.hero.skill.cooldown;
    this.skillFill.style.height = (cd / total * 100) + '%';
    this.skillBtn.classList.toggle('ready', cd <= 0 && s.mode === 'battle');
    // 模式可见性
    $('battleBtn').style.display = s.mode === 'explore' ? '' : 'none';
    this.result.style.display = (s.mode === 'victory' || s.mode === 'defeat') ? 'flex' : 'none';
    if (s.mode === 'victory') { this.resultTitle.textContent = '守 卫 成 功'; this.resultDesc.textContent = '神殿核心安然无恙，落日仍在燃烧。'; }
    if (s.mode === 'defeat') { this.resultTitle.textContent = '核 心 陷 落'; this.resultDesc.textContent = '沙潮漫过神殿大门。重整旗鼓，再守一次。'; }
  }

  build(b) {
    const on = b.enabled;
    this.buildBar.style.display = on ? 'flex' : 'none';
    this.buildBtn.classList.toggle('active', on);
    if (on) {
      for (const el of document.querySelectorAll('[data-kind]')) {
        el.classList.toggle('sel', el.dataset.kind === b.kind);
        el.classList.toggle('poor', !b.battle.canAfford(el.dataset.kind));
      }
      $('buildValid').textContent = b.valid ? '✔ 可放置' : '✘ 不可放置（占地/通路/资源）';
      $('buildValid').style.color = b.valid ? '#9fe8a0' : '#ff9a8a';
    }
  }

  hint(text) { this.hint.textContent = text; }
}
