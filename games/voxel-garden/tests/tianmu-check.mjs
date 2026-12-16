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
ok(st.videoPlaying, '天幕视频播放中');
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

/* 歌词同步：按音乐进度等第一句/第二句（无头环境取数有延迟，第一句只断言已是真歌词而非歌名） */
await page.waitForFunction(() => window.__vg.tianmu.audio.currentTime >= 0.6, null, { timeout: 15000 });
const lyric1 = await page.evaluate(() => document.getElementById('tianmu-lyric').textContent);
ok(lyric1.includes('歌词'), `歌词已逐句上屏（${lyric1}）`);
await page.waitForFunction(() => window.__vg.tianmu.audio.currentTime >= 1.6, null, { timeout: 15000 });
await page.waitForTimeout(300);
const lyric2 = await page.evaluate(() => document.getElementById('tianmu-lyric').textContent);
ok(lyric2.includes('第二句'), `歌词第二句切换（${lyric2}）`);

/* 音画对齐：视频进度应跟随音乐（采样3次取最小差，容忍无头取数抖动） */
let best = Infinity, bestInfo = '';
for (let i = 0; i < 3; i++) {
  const r = await page.evaluate(() => {
    const t = window.__vg.tianmu;
    const a = t.audio.currentTime, v = t.video.currentTime, vd = t.video.duration;
    return { a, v, vd, diff: Math.abs((a % vd) - v) };
  });
  if (r.diff < best) { best = r.diff; bestInfo = `音乐${r.a.toFixed(2)}s / 视频${r.v.toFixed(2)}s / 差${r.diff.toFixed(3)}`; }
  if (best < 0.6) break;
  await page.waitForTimeout(500);
}
ok(best < 0.6, `音画对齐（${bestInfo}）`);

/* 暂停音乐 → 天幕视频自由循环标记 */
await page.click('#tianmu-toggle');
await page.waitForTimeout(400);
const paused = await page.evaluate(() => window.__vg.tianmu.audio.paused);
ok(paused, '播放键可暂停音乐');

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
