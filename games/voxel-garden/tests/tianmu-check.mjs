/* 天幕影音专项自检：面板/音乐/视频天幕/歌词（node tests/tianmu-check.mjs [base]） */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8978';
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log(`  ✓ ${n}`); } else { fail++; console.error(`  ✗ ${n}`); } };

const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${base}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(800);

/* 打开设置 → 天幕影音面板 */
await page.click('#btn-settings');
await page.waitForTimeout(300);
await page.click('#btn-tianmu-open');
await page.waitForTimeout(300);
ok(await page.isVisible('#tianmu-panel'), '天幕影音面板能打开');

/* 上传音乐（WAV）+ 视频（MP4）+ LRC */
await page.setInputFiles('#tianmu-audio-files', '/tmp/tianmu/test.wav');
await page.setInputFiles('#tianmu-video-file', '/tmp/tianmu/test.webm');
await page.setInputFiles('#tianmu-lrc-file', { name: 'test.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:00.50]测试歌词第一句\n[00:01.50]测试歌词第二句\n') });
await page.waitForTimeout(2500);

const st = await page.evaluate(() => {
  const t = window.__vg.tianmu;
  return {
    tracks: t.tracks.length,
    audioPlaying: !t.audio.paused,
    hasDome: !!t.dome,
    domeInScene: t.dome ? window.__vg.scene.children.includes(t.dome) : false,
    videoPlaying: t.video ? !t.video.paused : false,
    videoMuted: t.video ? t.video.muted : null,
    lrcLines: t.lrc.length,
    nowText: document.getElementById('tianmu-now').textContent,
  };
});
ok(st.tracks === 1, '音乐文件已载入');
ok(st.audioPlaying, '音乐自动播放');
ok(st.hasDome && st.domeInScene, '视频天幕已挂进场景');
let vp = st.videoPlaying;
for (let i = 0; i < 5 && !vp; i++) { await page.waitForTimeout(400); vp = await page.evaluate(() => { const v = window.__vg.tianmu.video; return v ? !v.paused : false; }); }
ok(vp, '天幕视频播放中');
ok(st.videoMuted === true, '天幕视频静音');
ok(st.lrcLines === 2, 'LRC 解析出 2 行');
ok(st.nowText.includes('test'), '正在播放显示歌名');
const vs1 = await page.evaluate(() => ({
  inDom: !!document.querySelector('video'),
  status: document.getElementById('tianmu-video-status').textContent,
}));
ok(vs1.inDom, '视频元素已挂进页面（真机解码前提）');
ok(vs1.status.includes('天幕'), `视频状态有反馈（${vs1.status}）`);

/* 编码不支持路径：H.264 MP4 在无专有解码的内核里应报错并给出人话提示 */
await page.setInputFiles('#tianmu-video-file', '/tmp/tianmu/black.mp4');
await page.waitForTimeout(1200);
const vs2 = await page.evaluate(() => document.getElementById('tianmu-video-status').textContent);
ok(vs2.includes('编码') || vs2.includes('H.264'), `编码不支持有人话提示（${vs2}）`);
// 恢复可用视频
await page.setInputFiles('#tianmu-video-file', '/tmp/tianmu/test.webm');
await page.waitForTimeout(1500);

/* 歌词同步：默认前方悬浮模式，3D精灵在场景里 */
await page.waitForFunction(() => window.__vg.tianmu.audio.currentTime >= 0.6, null, { timeout: 15000 });
const ly1 = await page.evaluate(() => window.__vg.tianmu.lyricText);
ok(ly1.includes('歌词'), `3D歌词已上屏（${ly1}）`);
ok(await page.evaluate(() => window.__vg.tianmu.lyricSpriteInScene), '歌词精灵已挂进3D场景');
await page.waitForFunction(() => window.__vg.tianmu.audio.currentTime >= 1.6, null, { timeout: 15000 });
await page.waitForTimeout(300);
const ly2 = await page.evaluate(() => window.__vg.tianmu.lyricText);
ok(ly2.includes('第二句'), `歌词第二句切换（${ly2}）`);

/* 歌词显示模式：前方悬浮(3D)→天幕飘字(3D)→屏幕字幕(DOM) 循环切换 */
ok(await page.isVisible('#tianmu-lyric-mode'), '歌词模式按钮存在');
await page.waitForFunction(() => window.__vg.tianmu.lyricText, null, { timeout: 10000 });
await page.click('#tianmu-lyric-mode'); // 天幕飘字
await page.waitForTimeout(300);
ok(await page.evaluate(() => window.__vg.tianmu.lyricSpriteInScene), '天幕飘字：歌词精灵在3D场景里');
await page.click('#tianmu-lyric-mode'); // 屏幕字幕
await page.waitForTimeout(300);
ok(await page.evaluate(() => window.__vg.tianmu.lyricVisible), '屏幕字幕：字幕条显示');
ok(!(await page.evaluate(() => window.__vg.tianmu.lyricSpriteInScene)), '屏幕字幕模式无3D精灵');
await page.click('#tianmu-lyric-mode'); // 切回前方悬浮
await page.waitForTimeout(300);
ok(await page.evaluate(() => window.__vg.tianmu.lyricSpriteInScene), '切回前方悬浮：精灵回归3D场景');

/* 位置预设：近低→近高→远低→远高 循环 */
ok(await page.isVisible('#tianmu-lyric-pos'), '位置按钮存在');
const posSeen = new Set();
for (let i = 0; i < 4; i++) { await page.click('#tianmu-lyric-pos'); posSeen.add(await page.evaluate(() => window.__vg.tianmu.posIdx)); }
ok(posSeen.size === 4, `位置预设循环（${posSeen.size}）`);

/* 歌词样式：循环4套动效+字体组合，卡拉OK逐字点亮 */
ok(await page.isVisible('#tianmu-lyric-style'), '歌词样式按钮存在');
const seenStyles = new Set();
let karaokeSeen = false;
for (let i = 0; i < 4; i++) {
  await page.click('#tianmu-lyric-style');
  const idx = await page.evaluate(() => window.__vg.tianmu.styleIdx);
  seenStyles.add(idx);
  if (idx === 2) { // 卡拉OK·像素
    karaokeSeen = true;
    await page.waitForFunction(() => window.__vg.tianmu.lyricChars > 0, null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(700); // 等逐字点亮推进
    const k = await page.evaluate(() => ({ total: window.__vg.tianmu.lyricChars, on: window.__vg.tianmu.lyricLit }));
    ok(k.total > 0 && k.on > 0, `卡拉OK逐字点亮（${k.on}/${k.total}字已亮）`);
  }
}
ok(seenStyles.size === 4, `4套样式互不重复（实际${seenStyles.size}）`);
ok(karaokeSeen, '循环中包含卡拉OK样式');
await page.click('#tianmu-lyric-style'); // 切回默认样式，避免影响后续断言
await page.waitForTimeout(200);

/* 音画对齐：视频进度应跟随音乐（轮询采样取最小差，容忍无头取数与音乐循环衔接抖动） */
let best = Infinity, bestInfo = '';
for (let i = 0; i < 12; i++) {
  const r = await page.evaluate(() => {
    const t = window.__vg.tianmu;
    const a = t.audio.currentTime, v = t.video.currentTime, vd = t.video.duration;
    return { a, v, vd, diff: Math.abs((a % vd) - v) };
  });
  if (r.diff < best) { best = r.diff; bestInfo = `音乐${r.a.toFixed(2)}s / 视频${r.v.toFixed(2)}s / 差${r.diff.toFixed(3)}`; }
  if (best < 0.6) break;
  await page.waitForTimeout(400);
}
ok(best < 0.6, `音画对齐（${bestInfo}）`);

/* 暂停音乐 → 天幕视频自由循环标记 */
await page.click('#tianmu-toggle');
await page.waitForTimeout(400);
const paused = await page.evaluate(() => window.__vg.tianmu.audio.paused);
ok(paused, '播放键可暂停音乐');

/* 内置示例：不选文件，一键加载自带音乐+歌词并播放 */
ok(await page.isVisible('#tianmu-demo'), '内置示例按钮存在');
await page.click('#tianmu-demo');
await page.waitForTimeout(1800);
const demo = await page.evaluate(() => {
  const t = window.__vg.tianmu;
  return { tracks: t.tracks.length, name: t.tracks[0] && t.tracks[0].name, playing: !t.audio.paused, lrc: t.lrc.length };
});
ok(demo.tracks === 1 && demo.name === '天幕示例曲', '示例音乐已载入');
ok(demo.playing, '示例音乐自动播放');
ok(demo.lrc >= 10, `示例歌词已解析（${demo.lrc}行）`);
await page.waitForFunction(() => window.__vg.tianmu.lyricText.length > 0, null, { timeout: 8000 }).catch(() => {});
const demoLyric = await page.evaluate(() => window.__vg.tianmu.lyricText);
ok(demoLyric.length > 0, `示例歌词正在显示（${demoLyric.slice(0, 12)}）`);

/* 关面板无报错，游戏可正常开局 */
await page.click('#btn-tianmu-back');
await page.waitForTimeout(200);
await page.click('#btn-start');
await page.waitForTimeout(600);
await page.click('#tutorial-skip');
await page.waitForTimeout(800);
const gameState = await page.evaluate(() => window.__vg.game.state);
ok(gameState === 'playing', '上传素材后游戏正常开局');

ok(errors.length === 0, `零报错（${errors.length}）`);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await page.screenshot({ path: 'review/tianmu-check.png' });
await browser.close();
console.log(`\n${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
