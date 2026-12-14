// 圣诞页（/christmas/ 和 /zh/christmas/ 共用）：整屏的三维画面 + “给朋友送一份礼物”的链接。
// 场景：星夜的雪地，天边一道雪山，两侧一片披雪的光点松林、树梢间拉着彩灯；中间一棵由上万个光点拼成的圣诞树（树顶是公司标志里的那颗四角星），
//       树下三个包好的礼物、几根拐杖糖、几个玻璃挂球，雪一直在下，偶尔划过一颗流星。
// 玩法：
//   点“点亮圣诞树”（或者点画面）→ 满天的光点聚成树、灯亮起来、音乐响起、礼物掉下来；
//   点礼物 → 盒盖弹飞、一道光柱、一圈光波、一蓬彩纸，三个礼物各放一种特效：
//            红的放烟花（圆的、环形、心形、星形、垂柳），绿的出极光和风雪、整棵树变成冰蓝色，金的喷金色火星、光点拼出“圣诞快乐”再变回树；
//   点树 → 从点的地方荡开一圈光波，响一声铃（点得越高音越高）；点树顶的星 → 整棵树换一种灯光颜色；
//   手指（鼠标）划过树 → 那里的光点被拨开、变亮，指尖拖出一串星尘；左右拖 → 转树，转得快树会拧起来；
//   按住屏幕 → 光点散成星河，松手聚回来；摇一摇手机 → 一阵大雪和雪橇铃。
// 送礼：写上朋友和自己的名字、选一句预设的祝福，生成一个链接（名字放在 # 后面，不会发到服务器）。
//   朋友点开先看到一个没拆的礼物和“某某送了你一份礼物”，拆开以后光点先拼出他的名字，再变成树、放烟花、亮出祝福。
// 页面上的字全写在网页里（#xText、#xWishes），这个文件里没有要翻译的字。
// 背景音乐是公司自己做的一首圣诞曲（xmas-music.mp3，E 大调）；把 MUSIC_FILE 清空就改用现算的八音盒（三首老圣诞歌）。
// 音效全是现算的，用的是同一个调的音，怎么点都合得上。
// 画不出来（没有 WebGL2 或者没有显卡加速）时只剩文字和按钮，送礼和拆礼物照常能用。
import * as THREE from '../vendor/three.module.js';

const $ = (s) => document.querySelector(s);
const doc = document.documentElement;
const canvas = $('#xmas');
const rnd = Math.random;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const approach = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));

// ---------- 文字和链接 ----------
const TXT = {};
document.querySelectorAll('#xText [data-k]').forEach((e) => { TXT[e.dataset.k] = e.textContent; });
const WISHES = [...document.querySelectorAll('#xWishes li')].map((e) => e.textContent);
const fill = (s, v) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
// 名字：去掉控制字符和尖括号，最多 16 个字；显示时一律当纯文字写进页面
const cleanName = (s) => Array.from(String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 16).join('');
function readGift() {
  const h = location.hash.replace(/^#/, '');
  if (!h) return null;
  let p; try { p = new URLSearchParams(h); } catch (e) { return null; }
  if (!p.has('w') && !p.has('to')) return null;
  const w = clamp((parseInt(p.get('w'), 10) || 1) - 1, 0, Math.max(0, WISHES.length - 1));
  return { to: cleanName(p.get('to')), from: cleanName(p.get('from')), w };
}
function makeLink(to, from, w) {
  const p = new URLSearchParams();
  if (to) p.set('to', to);
  if (from) p.set('from', from);
  p.set('w', String(w + 1));
  return location.origin + location.pathname + '#' + p.toString();
}
const gift = readGift();
// 中文页的宋体只带了页面上原有的字；名字里有它没带的字时，那一行整行改用系统自带的宋体，免得一行字里两种字形
const ZH = /^zh/i.test(doc.lang || ''), COVER = new Set(doc.textContent);
const covered = (s) => Array.from(String(s || '')).every((ch) => ch.charCodeAt(0) < 0x7f || COVER.has(ch));
const setName = (e, text, name) => { e.textContent = text; e.classList.toggle('x-sys', ZH && !covered(name)); };

// ---------- 声音 ----------
// 音效全是现算的（铃音、噪声、滑音），带一点大厅的混响。第一次碰屏幕以后才会有声音（浏览器的规矩）。
// 背景音乐有两种：MUSIC_FILE 填了文件名就放那个文件；空着就用现算的八音盒，轮着奏三首老圣诞歌
// （We Wish You a Merry Christmas、Jingle Bells、Silent Night，都是早就没有版权的曲子），也是 E 大调。
const MUSIC_FILE = 'xmas-music.mp3', MUSIC_VOL = 0.62;
let ac = null, master = null, sfxBus = null, musicBus = null, musicEl = null, musicOn = false, muted = false;
try { muted = localStorage.getItem('xmas_mute') === '1'; } catch (e) { /* ignore */ }
function audio() {
  if (muted) return null;
  if (!ac) {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return null;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';   // 新一些的 iPhone：静音键开着也出声
      ac = new A(); master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = 0.5; sfxBus.connect(master);
      const len = Math.floor(ac.sampleRate * 2.6), ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      const verb = ac.createConvolver(), wet = ac.createGain(); verb.buffer = ir; wet.gain.value = 0.34;
      sfxBus.connect(verb); verb.connect(wet); wet.connect(master);
      musicBus = ac.createGain(); musicBus.gain.value = 0.9; musicBus.connect(master);
      const send = ac.createGain(); send.gain.value = 0.55; musicBus.connect(send); send.connect(verb);
    } catch (e) { ac = null; return null; }
  }
  if (ac.state === 'suspended') ac.resume().catch(() => { /* ignore */ });
  return ac;
}
// 音乐要在手指点下去的那一下里开始放（手机浏览器的规矩），所以由各个按钮和点击直接调用
function startMusic() {
  if (musicOn || muted) return;
  if (!MUSIC_FILE) { if (audio()) { musicOn = true; boxPlay(true); } return; }
  if (!musicEl) { musicEl = new Audio(new URL('./' + MUSIC_FILE, import.meta.url).href); musicEl.loop = true; musicEl.preload = 'auto'; }
  musicOn = true;
  try { musicEl.volume = 0; } catch (e) { /* ignore */ }
  const p = musicEl.play();
  if (!p || !p.then) return;
  p.then(() => {
    const t0 = performance.now();
    const step = () => { const k = Math.min(1, (performance.now() - t0) / 2600); try { musicEl.volume = MUSIC_VOL * k; } catch (e) { /* ignore */ } if (k < 1 && musicOn) requestAnimationFrame(step); };
    step();
  }).catch(() => { musicOn = false; });
}
function pauseMusic() { if (musicEl) musicEl.pause(); clearInterval(boxTimer); boxTimer = 0; }
function stopMusic() { pauseMusic(); musicOn = false; }
document.addEventListener('visibilitychange', () => {
  if (!musicOn) return;
  if (document.hidden) pauseMusic(); else if (!muted) { if (musicEl) musicEl.play().catch(() => { /* ignore */ }); else boxPlay(false); }
});

// 八音盒：谱子按 C 调写（音名:几拍），奏的时候整体升四个半音就是 E 调。每个音是几个正弦波叠起来的一声“叮”。
const SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const hz = (n, shift = 4) => 440 * Math.pow(2, (SEMI[n[0]] + 12 * (Number(n[1]) + 1) + shift - 69) / 12);
const VOICE = { C: ['c3', 'e4', 'g4'], F: ['f2', 'f4', 'a4'], G: ['g2', 'b3', 'g4'], Am: ['a2', 'c4', 'e4'], Dm: ['d3', 'f4', 'a4'] };   // 每个和弦：低音、两个中音
const TUNES = [
  { beat: 0.44, meter: 3, pickup: 1, up: 0, gap: 1.3,   // We Wish You a Merry Christmas
    mel: 'g4:1 c5:1 c5:.5 d5:.5 c5:.5 b4:.5 a4:1 a4:1 a4:1 d5:1 d5:.5 e5:.5 d5:.5 c5:.5 b4:1 g4:1 g4:1 e5:1 e5:.5 f5:.5 e5:.5 d5:.5 c5:1 a4:1 g4:.5 g4:.5 a4:1 d5:1 b4:1 c5:2 g4:1 c5:1 c5:1 c5:1 b4:2 b4:1 c5:1 b4:1 a4:1 g4:2 d5:1 e5:1 d5:1 c5:1 g5:1 g4:1 g4:.5 g4:.5 a4:1 d5:1 b4:1 c5:3',
    chords: 'C F Dm G C Am G C C G Am G C C G C' },
  { beat: 0.4, meter: 4, pickup: 0, up: 0, gap: 1.6,    // Jingle Bells
    mel: 'e5:1 e5:1 e5:2 e5:1 e5:1 e5:2 e5:1 g5:1 c5:1.5 d5:.5 e5:4 f5:1 f5:1 f5:1.5 f5:.5 f5:1 e5:1 e5:1 e5:.5 e5:.5 e5:1 d5:1 d5:1 e5:1 d5:2 g5:2 e5:1 e5:1 e5:2 e5:1 e5:1 e5:2 e5:1 g5:1 c5:1.5 d5:.5 e5:4 f5:1 f5:1 f5:1.5 f5:.5 f5:1 e5:1 e5:1 e5:.5 e5:.5 g5:1 g5:1 f5:1 d5:1 c5:4',
    chords: 'C C C C F C Dm G C C C C F C G C' },
  { beat: 0.62, meter: 3, pickup: 0, up: 12, gap: 2.2, soft: true,   // Silent Night
    mel: 'g4:1.5 a4:.5 g4:1 e4:3 g4:1.5 a4:.5 g4:1 e4:3 d5:2 d5:1 b4:3 c5:2 c5:1 g4:3 a4:2 a4:1 c5:1.5 b4:.5 a4:1 g4:1.5 a4:.5 g4:1 e4:3 a4:2 a4:1 c5:1.5 b4:.5 a4:1 g4:1.5 a4:.5 g4:1 e4:3 d5:2 d5:1 f5:1.5 d5:.5 b4:1 c5:3 e5:3 c5:1 g4:1 e4:1 g4:1.5 f4:.5 d4:1 c4:3 r:3',
    chords: 'C C C C G G C C F F C C F F C C G G C C C G C C' },
];
let score = null, boxTimer = 0, boxI = 0, boxBase = 0;
function buildScore() {
  const ev = []; let T = 0;                                   // 每条：[第几秒, 频率, 音量, 余音多长, 是不是低音]
  for (const tu of TUNES) {
    let t = T;
    for (const tok of tu.mel.split(' ')) {
      const [n, d] = tok.split(':');
      if (n !== 'r') { ev.push([t, hz(n, 4 + tu.up), tu.soft ? 0.085 : 0.1, tu.soft ? 2.6 : 1.7, 0]); ev.push([t, hz(n, 16 + tu.up), 0.02, 1.2, 0]); }
      t += Number(d) * tu.beat;
    }
    tu.chords.split(' ').forEach((c, i) => {
      const t0 = T + (tu.pickup + i * tu.meter) * tu.beat, v = VOICE[c];
      ev.push([t0, hz(v[0]), 0.085, tu.beat * tu.meter * 0.95, 1]);
      for (let b = 1; b < tu.meter; b++) {
        const tb = t0 + b * tu.beat;
        if (tu.soft) ev.push([tb, hz(v[b]), 0.034, 1.8, 0]);                                    // 慢歌：一拍一个音，分解开
        else if (tu.meter === 4 && b === 2) ev.push([tb, hz(v[0]), 0.05, tu.beat * 1.6, 1]);
        else { ev.push([tb, hz(v[1]), 0.028, 1.1, 0]); ev.push([tb, hz(v[2]), 0.028, 1.1, 0]); }  // 嘭、嚓、嚓
      }
    });
    T = t + tu.gap;
  }
  ev.sort((p, q) => p[0] - q[0]);
  return { ev, len: T };
}
function boxNote(f, t, vol, dur, bass) {
  for (const [m, g] of bass ? [[1, 1], [2, 0.25]] : [[1, 1], [2, 0.3], [3, 0.12], [4.02, 0.05]]) {
    const o = ac.createOscillator(), gn = ac.createGain(), d = dur / (0.55 + m * 0.45);
    o.type = 'sine'; o.frequency.value = f * m;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol * g, t + (bass ? 0.02 : 0.005)); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(gn); gn.connect(musicBus); o.start(t); o.stop(t + d + 0.05);
  }
}
// 提前半秒多把要响的音排好；从头开始时先等一等，让点亮的那串铃音先响完
function boxPlay(fromStart) {
  if (!ac || !musicBus) return;
  if (!score) score = buildScore();
  if (fromStart) { boxI = 0; boxBase = ac.currentTime + 1.5; } else boxBase = ac.currentTime + 0.3 - score.ev[boxI][0];
  clearInterval(boxTimer);
  const tick = () => {
    if (!musicOn || !ac) return;
    const horizon = ac.currentTime + 0.7;
    while (boxBase + score.ev[boxI][0] < horizon) {
      const e = score.ev[boxI];
      boxNote(e[1], Math.max(ac.currentTime + 0.01, boxBase + e[0]), e[2], e[3], e[4]);
      if (++boxI >= score.ev.length) { boxI = 0; boxBase += score.len; }
    }
  };
  tick(); boxTimer = setInterval(tick, 120);
}
function bell(freq, when = 0, vol = 0.12, dur = 1.5) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + when;
  for (const [m, g] of [[1, 1], [2, 0.4], [2.76, 0.25], [5.4, 0.1]]) {
    const o = a.createOscillator(), gn = a.createGain(), d = dur / (0.5 + m * 0.5);
    if (freq * m > 15000) continue;
    o.type = 'sine'; o.frequency.value = freq * m;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol * g, t + 0.006); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(gn); gn.connect(sfxBus); o.start(t); o.stop(t + d + 0.05);
  }
}
function tone(type, f0, f1, when, dur, vol) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + when, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.05);
}
function noise(when, dur, f0, f1, vol, type = 'lowpass', attack = 0.004) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + when, n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t);
}
// E 大调的五声音阶，从低到高（和背景音乐同一个调，怎么点都不会跑调）
const SCALE = [493.88, 554.37, 659.25, 739.99, 830.61, 987.77, 1108.73, 1318.51, 1479.98, 1661.22, 1975.53, 2217.46, 2637.02];
const sfx = {
  rustle() { for (let i = 0; i < 4; i++) noise(i * 0.07 + rnd() * 0.02, 0.07, 2600 + rnd() * 1500, 5200, 0.07, 'bandpass'); },                       // 抖包装纸
  pop() { tone('sine', 520, 110, 0, 0.18, 0.22); noise(0, 0.22, 1800, 420, 0.12, 'bandpass'); [5, 7, 8, 10].forEach((n, i) => bell(SCALE[n], 0.03 + i * 0.08, 0.11)); this.glitter(0.2); },
  glitter(when = 0) { for (let i = 0; i < 12; i++) bell(SCALE[7 + Math.floor(rnd() * 6)] * 2, when + i * 0.045 + rnd() * 0.03, 0.02, 0.5); },              // 一串细碎的亮音
  whistle() { tone('sine', 620 + rnd() * 200, 1700 + rnd() * 500, 0, 0.5, 0.026); },                                                                  // 烟花升空
  boom() { noise(0, 0.75, 420, 50, 0.3); tone('sine', 115, 42, 0, 0.42, 0.2); for (let i = 0; i < 9; i++) noise(0.14 + rnd() * 0.6, 0.03, 5200, 7600, 0.02 + rnd() * 0.03, 'highpass'); },
  wind() { noise(0, 6, 380, 820, 0.085, 'bandpass', 1.4); noise(0.6, 5, 900, 520, 0.05, 'bandpass', 1.8); },                                           // 起风雪
  shimmer() { for (let i = 0; i < 14; i++) bell(SCALE[6 + ((i * 3) % 7)], i * 0.17 + rnd() * 0.05, 0.05, 1.3); },
  rise() { for (let i = 0; i < 9; i++) bell(SCALE[i + 2], i * 0.085, 0.085); },                                                                        // 一串往上的铃音
  fall() { for (let i = 0; i < 9; i++) bell(SCALE[11 - i], i * 0.075, 0.07); },
  tick() { bell(SCALE[5 + Math.floor(rnd() * 6)], 0, 0.045, 0.7); },
  note(h) { bell(SCALE[clamp(Math.round(h * (SCALE.length - 1)), 0, SCALE.length - 1)], 0, 0.11, 1.6); },                                              // 点树：越高音越高
  whoosh() { noise(0, 0.8, 260, 2400, 0.05, 'bandpass', 0.25); },
  theme() { bell(SCALE[5], 0, 0.09); bell(SCALE[7], 0.11, 0.09); bell(SCALE[10], 0.22, 0.08); this.glitter(0.25); },
  sleigh() { for (let i = 0; i < 8; i++) { noise(i * 0.11, 0.06, 6400, 9000, 0.05, 'highpass'); bell(3520 + rnd() * 900, i * 0.11, 0.018, 0.16); } }, // 雪橇铃
  sleighOne() { const n = 4 + Math.floor(rnd() * 6); bell(SCALE[n], 0, 0.09, 1.1); bell(SCALE[Math.min(12, n + 2)], 0.07, 0.06, 1.1); for (let i = 0; i < 3; i++) { noise(i * 0.06, 0.05, 6400, 9000, 0.035, 'highpass'); bell(3520 + rnd() * 900, i * 0.06, 0.014, 0.16); } },   // 碰到挂件：两声铃加一串小铃铛
  thud() { tone('sine', 150, 70, 0, 0.16, 0.16); bell(SCALE[Math.floor(rnd() * 5)], 0, 0.04, 0.5); },                                                  // 礼物落地
  lightUp() { tone('sine', 82.41, 82.41, 0, 3, 0.07); tone('sine', 123.47, 123.47, 0.1, 3, 0.05); for (let i = 0; i < 13; i++) bell(SCALE[i], 0.25 + i * 0.075, 0.075); this.glitter(1.3); },
};

// ---------- 三维画面 ----------
// 没有显卡加速的机器（浏览器用处理器硬算）一帧要零点几秒：不画，只留文字和按钮
function accelerated() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    let name = String(gl.getParameter(gl.RENDERER) || '');
    if (/^webkit webgl$/i.test(name)) { const info = gl.getExtension('WEBGL_debug_renderer_info'); if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || ''); }
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch (e) { return false; }
}

function boot(hooks, sealed, sealedText) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) throw new Error('no webgl2');
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // 颜色转换放在最后一步自己做
  renderer.toneMapping = THREE.NoToneMapping;
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const texType = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const phone = Math.min(innerWidth, innerHeight) < 700;

  const FOV = 34, TAN = Math.tan((FOV * Math.PI) / 360);
  const scene = new THREE.Scene(), fxScene = new THREE.Scene();   // fxScene：特效光点单独画，好拖出尾巴
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
  const view = { halfW: 2, top: 6, dist: 0, lookY: 1.9, cx: 0, distTo: 12, lookTo: 1.9, cxTo: 0, wide: false, zoomMax: 2 };
  const fsTri = new THREE.BufferGeometry();
  fsTri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const C = (hex) => new THREE.Color(hex);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const ROT = 'mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }';
  const HASH = 'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }';

  // 画面的状态：每个数都朝它的目标慢慢靠过去
  const S = {
    sealed: true, started: sealed, hold: false, fxScatter: false, scatter: 1, lit: 0, litTo: 0, shape: 0, shapeTo: 0,
    aurora: 0, auroraTo: 0, boost: 0, flash: 0, snow: 1, snowTo: 1, fall: 0, swirl: 0, spin: 0, spinVel: 0.14, twist: 0,
    theme: 0, fxTheme: -1, themeMix: 0, touch: 0, ripT: -1, shake: 0, props: 0, propsTo: 0,
    sweep: 0, sweepRate: 0, sweepOn: false, star: 0, starTo: 0, punch: 0, wave: -1, zoom: 1, zoomTo: 1, focusY: 2.1, focusTo: 2.1,
  };
  let clock = 0;
  const Q = [], EM = [], ROCKETS = [];
  const after = (sec, fn) => Q.push({ t: clock + sec, fn });
  const emitFor = (dur, fn) => EM.push({ t: 0, dur, fn });

  // ---------- 天空：墨蓝的夜、星星、流星、极光；天边一道远远的雪山，近处的雪地微微隆起，一直铺到跟前 ----------
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uAspect: { value: 1 }, uAurora: { value: 0 }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 0.8, 0.5) }, uGlow: { value: 0 },
      uC: { value: new THREE.Vector2(0.5, 0.5) }, uStar: { value: new THREE.Vector2(0.5, 0.7) }, uHorizon: { value: 0.5 },
      uShoot: { value: new THREE.Vector4(0, 0, 0, 0) }, uGlowCol: { value: new THREE.Color(0.06, 0.038, 0.018) },
      uWave: { value: -1 }, uWaveCol: { value: new THREE.Color(1, 0.84, 0.56) }, uGalaxy: { value: 0 }, uGalR: { value: 0.3 }, uGalRoll: { value: 0.3 }, uGalFlat: { value: 0.8 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `uniform float uTime, uAspect, uAurora, uFlash, uGlow, uHorizon, uWave, uGalaxy, uGalR, uGalRoll, uGalFlat; uniform vec3 uFlashCol, uGlowCol, uWaveCol; uniform vec2 uC, uStar; uniform vec4 uShoot; varying vec2 vUv;
      ${HASH}
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
      vec3 curtain(float x, float y, float base, float seed, float t){
        float n = fbm(vec2(x * 0.9 + seed, t * 0.12)) * 2.0 - 1.0 + 0.3 * sin(x * 2.3 + t * 0.4 + seed);
        float d = y - (base + 0.07 * n);
        float band = exp(-d * d * (d > 0.0 ? 22.0 : 420.0));                         // 下边缘利落，往上拖得很长
        float rays = 0.45 + 0.55 * fbm(vec2(x * 22.0 + seed * 5.0 + n * 2.0, t * 0.5));
        vec3 col = mix(vec3(0.1, 1.0, 0.55), vec3(0.55, 0.25, 1.0), smoothstep(0.0, 0.3, d));
        return col * band * rays;
      }
      void main(){
        vec2 uv = vUv; float x = (uv.x - 0.5) * uAspect, hz = uHorizon, sy = max(0.0, uv.y - hz);
        // 夜空：头顶近乎墨色，越靠近地平线越蓝、越亮
        vec3 c = mix(vec3(0.02, 0.046, 0.14), vec3(0.009, 0.022, 0.085), smoothstep(0.0, 0.22, sy));
        c = mix(c, vec3(0.003, 0.007, 0.03), smoothstep(0.14, 0.66, sy));
        float skyMask = smoothstep(0.03, 0.18, sy);
        c += vec3(0.014, 0.01, 0.04) * smoothstep(0.42, 0.85, fbm(vec2(x * 1.2 + 4.0 + uTime * 0.004, uv.y * 1.5))) * skyMask;      // 一抹淡淡的紫色星云
        vec2 sp = vec2(x, uv.y) * 95.0, cell = floor(sp); float h = hash(cell);                                     // 细密的小星
        if (h > 0.93) {
          vec2 f = fract(sp) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6;
          float tw = 0.55 + 0.45 * sin(uTime * (1.0 + fract(h * 91.7) * 2.5) + h * 600.0);
          c += vec3(0.78, 0.86, 1.0) * smoothstep(0.2, 0.0, length(f)) * tw * (0.12 + 0.6 * fract(h * 53.3)) * skyMask;
        }
        sp = vec2(x, uv.y) * 24.0 + 11.3; cell = floor(sp); h = hash(cell);                                         // 稀疏的大星，带一点十字芒
        if (h > 0.9) {
          vec2 f = fract(sp) - 0.5 - (vec2(hash(cell + 1.7), hash(cell + 5.3)) - 0.5) * 0.7, a2 = abs(f);
          float tw = 0.55 + 0.45 * sin(uTime * (0.8 + fract(h * 31.7) * 1.6) + h * 300.0);
          float core = smoothstep(0.075, 0.0, length(f)), glint = exp(-a2.y * 60.0) * exp(-a2.x * 11.0) + exp(-a2.x * 60.0) * exp(-a2.y * 11.0);
          c += mix(vec3(0.8, 0.88, 1.0), vec3(1.0, 0.9, 0.72), fract(h * 7.3)) * (core * 1.2 + glint * 0.32) * tw * skyMask;
        }
        if (uShoot.w > 0.5) {                                                                                       // 流星
          vec2 dir = normalize(vec2(-0.82, -0.4)), rel = vec2(x, uv.y) - (uShoot.xy + dir * uShoot.z * 0.5);
          float along = dot(rel, -dir), perp = length(rel + dir * along);
          c += vec3(1.0, 0.95, 0.85) * exp(-perp * perp * 170000.0) * clamp(1.0 - along / 0.14, 0.0, 1.0) * step(0.0, along) * sin(3.1416 * uShoot.z) * 2.2;
        }
        if (uAurora > 0.002) c += (curtain(x * 1.1, uv.y, hz + 0.19, 0.0, uTime) * 0.75 + curtain(x * 1.6, uv.y, hz + 0.3, 2.3, uTime * 1.2) * 0.45) * uAurora;
        vec2 qs = vec2((uv.x - uStar.x) * uAspect, uv.y - uStar.y); float ang = atan(qs.y, qs.x);                   // 树顶那颗星往外散的几道光
        c += uGlowCol * 1.25 * (pow(abs(sin(ang * 4.0 + uTime * 0.07)), 26.0) + 0.6 * pow(abs(sin(ang * 7.0 - uTime * 0.05 + 1.0)), 36.0)) * exp(-length(qs) * 9.0) * uGlow;
        if (uWave >= 0.0) { float wv = length(qs) - uWave, wf = 1.0 - smoothstep(0.1, 1.5, uWave);                    // 星点亮的那一下：一圈光从树顶荡开，扫过的星星跟着亮一下
          c += uWaveCol * exp(-wv * wv * 900.0) * 0.24 * wf * (0.3 + 0.7 * skyMask); }
        float gx = (uv.x - uC.x) * uAspect; vec3 aur = vec3(0.01, 0.045, 0.03) * uAurora;
        c += vec3(0.08, 0.24, 0.5) * exp(-sy * 7.0) * 0.075;                                                        // 天边一带发亮的蓝
        c += vec3(1.0, 0.5, 0.2) * exp(-gx * gx * 2.4) * exp(-sy * 9.0) * 0.045 * uGlow;                            // 树后面的天被映暖一点
        float r2 = hz + 0.058 + 0.034 * sin(x * 0.95 + 1.9) + 0.017 * sin(x * 2.3 + 0.5) + 0.006 * sin(x * 5.1 + 2.0);   // 远远的雪山：山脊亮，往下落进蓝色的影子里
        vec3 hill = mix(vec3(0.012, 0.027, 0.09), vec3(0.03, 0.06, 0.17), smoothstep(r2 - 0.1, r2, uv.y)) * (0.88 + 0.24 * fbm(vec2(x * 3.0 + 2.0, uv.y * 10.0)));
        hill += vec3(0.018, 0.036, 0.085) * exp(-max(0.0, r2 - uv.y) * 200.0);
        c = mix(c, hill + aur, smoothstep(r2 + 0.002, r2 - 0.002, uv.y));
        float r1 = hz + 0.02 + 0.024 * sin(x * 1.5 + 3.9) + 0.011 * sin(x * 3.4 + 1.2) + 0.004 * sin(x * 7.3);     // 近处的雪地：远端微微隆起，越往跟前越暗
        float t = max(0.0, r1 - uv.y), d = max(0.0, hz - uv.y), gz = 1.0 / (d + 0.03);
        float haze = (uv.y - r1 - 0.006) / 0.032; c += vec3(0.02, 0.042, 0.105) * exp(-haze * haze) * 0.7;                // 山脚一层薄雾
        vec3 snowc = mix(vec3(0.046, 0.088, 0.235), vec3(0.026, 0.05, 0.152), smoothstep(0.0, 0.1, t));
        snowc = mix(snowc, vec3(0.008, 0.016, 0.06), smoothstep(0.08, max(0.2, r1 * 0.95), t));
        snowc *= mix(1.0, 0.72 + 0.56 * fbm(vec2(x * gz * 0.22, gz * 0.5)), smoothstep(0.0, 0.07, d));                // 一道道缓缓起伏的雪垄
        vec2 sg = vec2(x, uv.y) * 150.0, sc = floor(sg); float sh = hash(sc + 9.0);                                  // 雪面上零星的反光
        snowc += vec3(0.6, 0.75, 1.0) * step(0.986, sh) * smoothstep(0.4, 0.0, length(fract(sg) - 0.5)) * (0.5 + 0.5 * sin(uTime * (1.5 + fract(sh * 17.0) * 3.0) + sh * 90.0)) * 0.4 * smoothstep(0.0, 0.05, t);
        c = mix(c, snowc + aur, smoothstep(r1 + 0.004, r1 - 0.004, uv.y));
        vec2 q = vec2((uv.x - uC.x) * uAspect, uv.y - uC.y);
        c += uGlowCol * exp(-dot(q, q) * 15.0) * 0.8 * uGlow;                                                       // 树后面一团暖光
        if (uGalaxy > 0.01) {                                                                                       // 星河：中间一团暖金色的核，外面一圈淡蓝的晕
          float cg = cos(uGalRoll), sg2 = sin(uGalRoll); vec2 g = vec2(q.x * cg + q.y * sg2, (-q.x * sg2 + q.y * cg) / uGalFlat) / uGalR; float gd = dot(g, g);
          c += (vec3(1.0, 0.66, 0.34) * exp(-gd * 34.0) * 0.36 + vec3(0.9, 0.6, 0.4) * exp(-gd * 7.0) * 0.06 + vec3(0.1, 0.2, 0.55) * exp(-gd * 1.6) * 0.11) * uGalaxy;
        }
        c += uFlashCol * uFlash * (0.25 + 0.75 * uv.y) * 0.1;
        gl_FragColor = vec4(c, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const sky = new THREE.Mesh(fsTri, skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  // ---------- 雪地：树下一片被照暖的雪，微微起伏，零星几点反光 ----------
  const groundMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGlow: { value: 0 }, uGlowCol: { value: new THREE.Color(0.55, 0.36, 0.14) } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime, uGlow; uniform vec3 uGlowCol; varying vec2 vP;
      ${HASH}
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main(){
        float r = length(vP), n = vnoise(vP * 1.2 + 3.0) * 0.65 + vnoise(vP * 3.3 + 9.0) * 0.35;
        vec3 c = vec3(0.03, 0.056, 0.16) * (0.7 + 0.6 * n);                                         // 夜色里的雪是蓝的
        c += uGlowCol * (exp(-r * r * 0.3) * 0.8 + exp(-r * r * 2.0) * 0.5) * (0.75 + 0.5 * n) * uGlow;   // 靠近树的一圈被照成暖金色
        vec2 g = vP * 30.0, cell = floor(g); float h = hash(cell);
        float tw = step(0.955, h) * (0.5 + 0.5 * sin(uTime * (1.5 + h * 4.0) + h * 80.0));
        c += mix(vec3(0.8, 0.9, 1.0), vec3(1.0, 0.9, 0.7), uGlow * exp(-r * 0.5)) * tw * smoothstep(0.3, 0.0, length(fract(g) - 0.5)) * exp(-r * 0.35);
        gl_FragColor = vec4(c, smoothstep(5.8, 2.6, r));
      }`,
    transparent: true, depthWrite: false,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(6, 64), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.renderOrder = 1; scene.add(ground);

  // ---------- 圣诞树：针叶、枝头的积雪、彩灯、挂球、两条盘上去的光带，全是光点 ----------
  const TREE_H = 3.75, TREE_R = 1.46, TREE_Y = 0.28, TIERS = 6, GAL_Y = TREE_Y + TREE_H * 0.52;
  // 一层一层的枝：每层底下最宽，往上收一点，到下一层又放出去
  const radiusAt = (h) => TREE_R * (1 - h) * (1 - 0.3 * ((h * TIERS) % 1)) + 0.02;
  const NEEDLE = phone ? 9000 : 14000, CAP = 560, LIGHT = 380, RIB = 1500, ORN = 48, TRUNK = 140, FINE = phone ? 9000 : 20000, TN = NEEDLE + CAP + LIGHT + RIB + ORN + TRUNK + FINE;
  const tp = new Float32Array(TN * 3), ts = new Float32Array(TN * 3), tshape = new Float32Array(TN * 3), tc = new Float32Array(TN * 3), tseed = new Float32Array(TN * 4);
  let tn = 0;
  const put = (x, y, z, col, size, phase, kind) => {
    // 散开时待的位置：一座慢慢转的旋涡星河（中间一团亮核、三条旋臂、外面一圈稀疏的星）。这里是平放着的，着色器里再把它朝镜头掀起来
    const i = tn * 3, g1 = rnd(); let gr, ga, gy;
    if (g1 < 0.15) { gr = 0.8 * Math.pow(rnd(), 0.75); ga = rnd() * 6.2832; gy = (rnd() + rnd() - 1) * 0.4 * (1 - gr * 0.6); }
    else if (g1 > 0.9) { gr = 0.8 + rnd() * 5.2; ga = rnd() * 6.2832; gy = (rnd() + rnd() - 1) * 1.3; }
    else { gr = 0.5 + 4.5 * Math.pow(rnd(), 0.85); ga = Math.floor(rnd() * 3) * 2.0944 + gr * 0.92 + (rnd() + rnd() + rnd() - 1.5) * (0.3 + 0.05 * gr); gy = (rnd() + rnd() - 1) * 0.15 * (1 + gr * 0.12); }
    tp[i] = x; tp[i + 1] = y; tp[i + 2] = z;
    ts[i] = Math.cos(ga) * gr; ts[i + 1] = gy; ts[i + 2] = Math.sin(ga) * gr;
    tc[i] = col.r; tc[i + 1] = col.g; tc[i + 2] = col.b;
    tseed[tn * 4] = size; tseed[tn * 4 + 1] = phase; tseed[tn * 4 + 2] = rnd(); tseed[tn * 4 + 3] = kind;
    tn++;
  };
  {
    const gA = C(0x06522c), gB = C(0x14b55c), gC = C(0x7dffb4), tmp = new THREE.Color();
    for (let i = 0; i < NEEDLE; i++) {
      const h = 1 - Math.sqrt(1 - rnd()), edge = Math.pow(rnd(), 0.45), rr = radiusAt(h) * edge, a = rnd() * 6.2832;
      tmp.lerpColors(gA, gB, edge * 0.8 + rnd() * 0.2); if (rnd() < 0.12) tmp.lerp(gC, 0.7);
      put(Math.cos(a) * rr, TREE_Y + h * TREE_H - 0.12 * edge * (1 - h), Math.sin(a) * rr, tmp, 0.03 + rnd() * 0.028, rnd() * 6.2832, 0);
    }
    const frost = new THREE.Color(0.3, 0.38, 0.5);
    for (let i = 0; i < CAP; i++) {                                                               // 每层枝头上落着一点雪
      const tier = Math.floor(rnd() * TIERS), h = (tier + 0.02 + rnd() * 0.16) / TIERS, rr = radiusAt(h) * (0.72 + rnd() * 0.3), a = rnd() * 6.2832;
      put(Math.cos(a) * rr, TREE_Y + h * TREE_H - 0.06 * (1 - h), Math.sin(a) * rr, frost, 0.034 + rnd() * 0.02, rnd() * 6.2832, 0);
    }
    const lights = [0xffd68a, 0xffd68a, 0xffd68a, 0xffd68a, 0xffd68a, 0xff4a3d, 0xff4a3d, 0xeaf4ff, 0xeaf4ff, 0x58b6ff].map(C);
    for (let i = 0; i < LIGHT; i++) {
      const h = 1 - Math.sqrt(1 - rnd() * 0.97), rr = radiusAt(h) * (0.9 + rnd() * 0.12), a = rnd() * 6.2832;
      put(Math.cos(a) * rr, TREE_Y + h * TREE_H - 0.1 * (1 - h), Math.sin(a) * rr, lights[Math.floor(rnd() * lights.length)], 0.06 + rnd() * 0.045, rnd() * 6.2832, 1);
    }
    const ribbonCol = C(0xffe3a6);
    for (let i = 0; i < RIB; i++) {
      const arm = i % 2, s = (i >> 1) / (RIB / 2), a = s * 5.5 * 6.2832 + arm * Math.PI, rr = TREE_R * (1 - s) * 1.02 + 0.07;
      put(Math.cos(a) * rr, TREE_Y + s * TREE_H + (rnd() - 0.5) * 0.02, Math.sin(a) * rr, ribbonCol, 0.036 + rnd() * 0.018, s * 46, 2);
    }
    const balls = [0xff2b2b, 0xffc64a, 0xff2b2b, 0xe9eefc].map(C);
    for (let i = 0; i < ORN; i++) {
      const tier = i % TIERS, per = ORN / TIERS, h = (tier + 0.07) / TIERS, a = (Math.floor(i / TIERS) / per) * 6.2832 + tier * 0.9 + (rnd() - 0.5) * 0.25, rr = radiusAt(h) * 0.97;
      put(Math.cos(a) * rr, TREE_Y + h * TREE_H - 0.16 * (1 - h), Math.sin(a) * rr, balls[i % balls.length], 0.13 + rnd() * 0.03, rnd() * 6.2832, 3);
    }
    for (let i = 0; i < FINE; i++) {                                                              // 放大以后才看得见的细枝：贴着树的表面多长一层
      const h = 1 - Math.sqrt(1 - rnd()), edge = 0.55 + 0.47 * Math.pow(rnd(), 0.6), rr = radiusAt(h) * edge, a = rnd() * 6.2832;
      tmp.lerpColors(gA, gB, edge * 0.7 + rnd() * 0.3); if (rnd() < 0.1) tmp.lerp(gC, 0.6);
      put(Math.cos(a) * rr, TREE_Y + h * TREE_H - 0.12 * edge * (1 - h), Math.sin(a) * rr, tmp, 0.028 + rnd() * 0.026, rnd() * 6.2832, 4);
    }
    const bark = C(0x6b3d1e);
    for (let i = 0; i < TRUNK; i++) { const a = rnd() * 6.2832, rr = 0.03 + rnd() * 0.07; put(Math.cos(a) * rr, rnd() * 0.42, Math.sin(a) * rr, bark, 0.05, rnd() * 6.2832, 0); }
  }
  const treeGeo = new THREE.BufferGeometry(), shapeAttr = new THREE.BufferAttribute(tshape, 3);
  treeGeo.setAttribute('position', new THREE.BufferAttribute(tp, 3));
  treeGeo.setAttribute('aScatter', new THREE.BufferAttribute(ts, 3));
  treeGeo.setAttribute('aShape', shapeAttr);
  treeGeo.setAttribute('aCol', new THREE.BufferAttribute(tc, 3));
  treeGeo.setAttribute('aSeed', new THREE.BufferAttribute(tseed, 4));
  const SPRITE = 'vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float a = exp(-r * r * 9.0) + (1.0 - r) * (1.0 - r) * 0.16;';
  const treeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uScatter: { value: 1 }, uShape: { value: 0 }, uSpin: { value: 0 }, uTwist: { value: 0 }, uPx: { value: 1000 }, uBoost: { value: 0 }, uLit: { value: 0 }, uAspect: { value: 1 },
      uThemeMix: { value: 0 }, uNeedle: { value: new THREE.Vector3(1, 1, 1) }, uLight: { value: new THREE.Vector3(1, 1, 1) }, uBall: { value: new THREE.Vector3(1, 1, 1) },
      uTouch: { value: new THREE.Vector2(9, 9) }, uTouchAmt: { value: 0 }, uRipO: { value: new THREE.Vector3() }, uRipT: { value: -1 }, uShake: { value: 0 },
      uTilt: { value: 0.9 }, uRoll: { value: 0.3 }, uGal: { value: 1 }, uSweep: { value: 0 }, uZoom: { value: 1 }, uDetail: { value: 0 },
    },
    vertexShader: `attribute vec3 aScatter, aShape, aCol; attribute vec4 aSeed; // aSeed：大小、相位、先后、种类（0 针叶 1 彩灯 2 光带 3 挂球）
      uniform float uTime, uScatter, uShape, uSpin, uTwist, uPx, uBoost, uLit, uAspect, uThemeMix, uTouchAmt, uRipT, uShake, uTilt, uRoll, uGal, uSweep, uZoom, uDetail;
      uniform vec3 uNeedle, uLight, uBall, uRipO; uniform vec2 uTouch;
      varying vec3 vCol; varying float vKind, vTw, vScat, vPx, vAng, vDet;
      ${ROT}
      void main(){
        float fine = step(3.5, aSeed.w), kind = aSeed.w * (1.0 - fine);                              // 种类 4 是放大才出现的细枝，别的都按针叶算
        float k = clamp(uScatter * 1.5 - aSeed.z * 0.5, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);    // 散成星河：每个光点先后错开一点
        float sh = clamp(uShape * 1.4 - aSeed.z * 0.4, 0.0, 1.0); sh = sh * sh * (3.0 - 2.0 * sh);  // 拼成字
        vec3 home = position;
        float h01 = clamp((home.y - ${TREE_Y.toFixed(2)}) / ${TREE_H.toFixed(2)}, 0.0, 1.0);
        home.xz = rot(uSpin + uTwist * (h01 - 0.35)) * home.xz;                                     // 转得快的时候整棵树拧起来、往外甩
        home.xz *= 1.0 + 0.012 * sin(uTime * 1.3 + home.y * 3.0) + abs(uTwist) * 0.14 * (1.0 - h01);
        float wave = 0.0;
        if (uRipT >= 0.0) {                                                                         // 点在树上：一圈光波荡开
          float d = distance(home, uRipO) - uRipT * 2.6; wave = exp(-d * d * 22.0) * exp(-uRipT * 1.3);
          home.xz += normalize(home.xz + vec2(1e-4)) * wave * 0.07;
        }
        home.xz += vec2(sin(uTime * 37.0 + aSeed.y * 9.0), cos(uTime * 31.0 + aSeed.y * 7.0)) * uShake * 0.05;
        vec3 dest = mix(home, aShape, sh);
        vec3 sc = aScatter * uGal; float gr = length(aScatter.xz);                                   // 星河：在自己的盘面里转，再朝镜头掀起来、歪一点
        sc.xz = rot(uTime * 0.06 + uSpin * 0.5) * sc.xz; sc.y += 0.04 * sin(uTime * 0.7 + aSeed.y);
        float ct = cos(uTilt), st = sin(uTilt), cr = cos(uRoll), sr = sin(uRoll);
        sc = vec3(sc.x, sc.y * ct - sc.z * st, sc.y * st + sc.z * ct); sc = vec3(sc.x * cr - sc.y * sr, sc.x * sr + sc.y * cr, sc.z); sc.y += ${GAL_Y.toFixed(2)};
        vec3 p = mix(dest, sc, k);
        float sw = k * (1.0 - k) * 4.0 + sh * (1.0 - sh) * 2.0;                                     // 半路上打个旋
        p.xz = rot(sw * 1.5 * (0.5 + aSeed.z)) * p.xz; p.y += sw * 0.38 * sin(aSeed.y);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec4 cp = projectionMatrix * mv;
        vec2 nd = cp.xy / cp.w - uTouch; nd.x *= uAspect;                                           // 手指划过：拨开、变亮
        float tf = exp(-dot(nd, nd) * 26.0) * uTouchAmt * (1.0 - k);
        cp.xy += normalize(nd + vec2(1e-4)) * vec2(1.0 / uAspect, 1.0) * tf * 0.05 * cp.w;
        gl_Position = cp;
        float tw = 0.5 + 0.5 * sin(uTime * (kind > 1.5 && kind < 2.5 ? 2.6 : 1.6 + aSeed.z * 2.0) - aSeed.y);
        float lit = kind < 0.5 ? 0.62 + 0.3 * tw : (kind < 1.5 ? 0.9 + 1.9 * tw : (kind < 2.5 ? 0.35 + 1.7 * tw * tw * tw : 0.85 + 0.25 * tw));
        float word = sh * (1.0 - k);
        float ahead = uSweep - h01 * 0.94, on = uSweep > 1.25 ? 1.0 : smoothstep(0.0, 0.09, ahead);   // 点亮：灯从树脚一层层亮到树顶，最前面一道亮边
        float front = uSweep > 1.25 ? 0.0 : exp(-(ahead - 0.03) * (ahead - 0.03) * 150.0);
        float inten = mix(lit * uLit * mix(kind < 0.5 ? 0.2 : 0.04, 1.0, on) + front * (kind < 0.5 ? 0.9 : 2.2) * uLit, (0.3 + 0.5 * tw) * (kind > 0.5 ? 1.5 : 1.0), k);   // 散开以后是一片星星
        inten = mix(inten, 0.15 + 0.25 * tw, word);                                                   // 拼字时挤得密，每个光点暗一些
        inten *= 1.0 + uBoost + wave * 3.2 + tf * 2.6;
        inten *= smoothstep(1.2, 3.6, -mv.z);                                                       // 飘到镜头跟前的不要糊一脸
        vec3 c = aCol; float m = max(c.r, max(c.g, c.b));
        vec3 tint = kind < 0.5 ? uNeedle : (kind > 2.5 ? uBall : uLight);
        c = mix(c, tint * m, uThemeMix * (kind < 0.5 ? 1.0 : 0.82));                                // 换一种灯光颜色
        c = mix(c, vec3(1.0, 0.84, 0.52) * max(m, 0.55), word * 0.85);                              // 拼字的时候是暖金色
        vec3 gal = mix(vec3(1.0, 0.7, 0.34), vec3(0.3, 0.52, 1.0), smoothstep(0.3, 2.9, gr));         // 星河的颜色：核心暖金，旋臂偏蓝，零星几点玫红
        gal = mix(gal, vec3(1.0, 0.36, 0.52), step(0.94, fract(aSeed.y * 7.31)));
        c = mix(c, gal * (0.2 + 0.5 * aSeed.z * aSeed.z) * mix(1.0, 0.55, smoothstep(2.5, 5.5, gr)), k * (kind > 0.5 && kind < 1.5 ? 0.55 : 0.9));
        vCol = c * inten; vKind = kind; vTw = tw; vScat = max(k, word);
        float big = kind > 2.5 ? 1.0 : (kind > 0.5 && kind < 1.5 ? 2.4 : 1.0);
        float size = aSeed.x * mix(big, kind > 2.5 ? 0.4 : 1.0, word) * mix(1.0, kind > 2.5 ? 0.36 : (kind > 0.5 && kind < 1.5 ? 0.7 : 1.0), k);
        // 放大的时候不能把光点放成一团团光斑：针叶换成一簇细松针（画得大一些、线很细），彩灯和光带收成清楚的小灯珠，星河里的星星保持细小
        float det = uDetail * (1.0 - k) * (1.0 - sh);
        vDet = kind < 0.5 ? det : uDetail;
        if (kind < 0.5) size *= mix(pow(uZoom, -0.55), 2.3, det); else if (kind < 2.5) size *= pow(uZoom, kind < 1.5 ? -0.3 : -0.5);
        size *= mix(1.0, det, fine);
        vec3 ow = normalize(vec3(home.x, -0.5 * length(home.xz) - 0.04, home.z));                     // 松针朝外、稍微往下垂；每一簇再各自偏一点，慢慢地摆
        vec2 os = (modelViewMatrix * vec4(ow, 0.0)).xy;
        vAng = atan(os.y, os.x + 1e-5) + (aSeed.z - 0.5) * 1.7 + sin(uTime * 0.9 + aSeed.y) * 0.06;
        gl_PointSize = min(size * uPx / max(0.1, -mv.z) * (1.0 + 0.6 * sw), 220.0); vPx = gl_PointSize;
        if (kind < 0.5) { float face = normalize((modelViewMatrix * vec4(home.x, 0.0, home.z, 0.0)).xyz + vec3(0.0, 0.0, 1e-4)).z; vCol *= mix(1.0, (0.16 + 0.84 * smoothstep(-0.3, 0.6, face)) * (0.45 + 0.9 * aSeed.z * aSeed.z), det); }
        if (fine > 0.5 && det < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        #ifdef BALLS
          if (kind < 2.5 || vScat >= 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);                     // 这一遍只画挂球（实心的，挡得住后面的松针）
        #else
          if (kind > 2.5 && vScat < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        #endif
      }`,
    fragmentShader: `varying vec3 vCol; varying float vKind, vTw, vScat, vPx, vAng, vDet;
      // 一根松针：v 是从这一簇的根上量过来的位置，d 是这根针的方向，hw 是半个光点有几个像素。根上粗一点，尖上细
      float needle(vec2 v, vec2 d, float hw) { float t = dot(v, d), u = clamp(t / 1.4, 0.0, 1.0), w = (v.x * d.y - v.y * d.x) * hw / mix(1.25, 0.6, u); return exp(-w * w * 0.8) * smoothstep(0.0, 0.07, t) * smoothstep(1.42, 0.95, t) * mix(0.4, 1.3, u); }
      void main(){
        vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard;
        if (vKind > 2.5 && vScat < 0.5) {                                                                          // 挂球：算出一个小球的明暗、高光和边上的反光
          float z = sqrt(max(0.0, 1.0 - r * r)); vec3 n = vec3(q.x * 2.0, -q.y * 2.0, z);
          float dl = max(0.0, dot(n, normalize(vec3(-0.45, 0.6, 0.66)))), sp = pow(max(0.0, dot(n, normalize(vec3(-0.35, 0.55, 0.76)))), 48.0);
          float sp2 = pow(max(0.0, dot(n, normalize(vec3(0.5, -0.25, 0.83)))), 16.0) * 0.3, fres = pow(1.0 - z, 2.5);
          vec3 bc = vCol * (0.16 + 0.9 * dl + fres * 0.9) + vec3(1.0, 0.95, 0.85) * sp * 2.4 + vec3(1.0, 0.75, 0.4) * sp2;
          #ifdef BALLS
            float ba = smoothstep(1.0, 1.0 - 4.0 / max(vPx, 8.0), r); if (ba < 0.02) discard; gl_FragColor = vec4(bc, ba); return;
          #else
            gl_FragColor = vec4(bc * smoothstep(1.0, 0.88, r), 1.0); return;
          #endif
        }
        if (vKind > 0.5 && vKind < 1.5) {                                                           // 彩灯：一个亮点加十字星芒，跟着一闪一闪
          float rr = r * 2.4, core = exp(-rr * rr * 9.0) + max(0.0, 1.0 - rr) * max(0.0, 1.0 - rr) * 0.16;
          if (vDet > 0.01) { float aa = 3.0 / max(vPx, 8.0), bulb = smoothstep(0.2, 0.2 - aa, r); core = mix(core, bulb * (0.75 + 0.5 * exp(-r * r * 60.0)) + exp(-r * r * 20.0) * 0.22, vDet); }   // 放大：一颗边缘清楚的小灯泡，外面一圈淡淡的光
          vec2 a2 = abs(q) * 2.0; float glint = (exp(-a2.y * 46.0) * exp(-a2.x * 5.0) + exp(-a2.x * 46.0) * exp(-a2.y * 5.0)) * (0.2 + 0.8 * vTw) * (1.0 - r);
          gl_FragColor = vec4(vCol * (core + glint * 0.5), 1.0); return;
        }
        float a = exp(-r * r * 9.0) + (1.0 - r) * (1.0 - r) * 0.16;
        if (vDet > 0.01) {
          if (vKind < 0.5) {                                                                        // 针叶放大：一簇四根细松针，从一个根上岔开
            vec2 p = vec2(q.x, -q.y) * 2.0, d0 = vec2(cos(vAng), sin(vAng)), v = p + d0 * 0.55; float hw = vPx * 0.5;
            float fan = needle(v, vec2(d0.x * 0.808 + d0.y * 0.589, -d0.x * 0.589 + d0.y * 0.808), hw) * 0.8 + needle(v, vec2(d0.x * 0.978 + d0.y * 0.208, -d0.x * 0.208 + d0.y * 0.978), hw)
                      + needle(v, vec2(d0.x * 0.978 - d0.y * 0.208, d0.x * 0.208 + d0.y * 0.978), hw) + needle(v, vec2(d0.x * 0.808 - d0.y * 0.589, d0.x * 0.589 + d0.y * 0.808), hw) * 0.8;
            a = mix(a, min(fan, 1.6) * 0.5, vDet);
          } else { float aa = 3.0 / max(vPx, 6.0); a = mix(a, smoothstep(0.42, 0.42 - aa, r) * (0.7 + 0.5 * exp(-r * r * 26.0)) + exp(-r * r * 7.0) * 0.12, vDet); }   // 光带放大：一颗颗清楚的小灯珠
        }
        gl_FragColor = vec4(vCol * a, 1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const tree = new THREE.Points(treeGeo, treeMat); tree.frustumCulled = false; tree.renderOrder = 4; scene.add(tree);
  // 挂球单独画一遍：实心、记深度，后面的松针透不过来（放大了也是一颗清清楚楚的玻璃球）
  const ballMat = new THREE.ShaderMaterial({ uniforms: treeMat.uniforms, vertexShader: treeMat.vertexShader, fragmentShader: treeMat.fragmentShader, defines: { BALLS: 1 }, alphaToCoverage: true });
  const balls3 = new THREE.Points(treeGeo, ballMat); balls3.frustumCulled = false; balls3.renderOrder = 3.5; scene.add(balls3);
  const coreProfile = [];
  for (let i = 0; i <= 24; i++) { const h = i / 24; coreProfile.push(new THREE.Vector2(Math.max(0.001, TREE_R * (1 - h) * 0.72), TREE_Y + 0.02 + h * (TREE_H - 0.06))); }
  const coreMat = new THREE.ShaderMaterial({
    uniforms: { uA: { value: 0 } },
    vertexShader: 'varying vec3 vN, vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uA; varying vec3 vN, vV; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(0.003, 0.014, 0.01, smoothstep(0.02, 0.6, f) * uA); }',
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const core = new THREE.Mesh(new THREE.LatheGeometry(coreProfile, 40), coreMat); core.renderOrder = 2.5; core.visible = false; scene.add(core);

  // ---------- 远处的林子：一棵棵同样用光点拼的小松树，披着雪，亮着几盏暖灯，越远越淡进夜雾里 ----------
  // 每棵：[在主树那一层上看过去的左右位置, 往后退多远, 高]；窄屏只看得到靠中间的几棵
  const PINES = [
    [-2.0, 2.4, 2.1], [2.12, 3.0, 2.4], [-2.75, 4.2, 2.9], [2.95, 5.4, 3.1], [-1.46, 6.5, 2.6], [1.52, 7.8, 2.8], [-3.3, 7.5, 3.4], [3.6, 8.5, 2.7],
    [-2.2, 10, 3.0], [2.4, 11.5, 3.2], [-1.2, 13, 3.3], [1.15, 14, 3.4], [-4.3, 5.0, 2.4], [4.6, 4.4, 2.2], [-5.2, 9, 3.2], [5.6, 10, 3.3],
    [-6.5, 6, 2.6], [6.8, 7, 2.8], [-3.6, 13, 3.0], [4.0, 14, 3.1], [-8.2, 10, 3.2], [8.6, 11, 3.0],
  ].slice(0, phone ? 12 : 22);
  const pinePts = [], pineCol = [], pineSeed = [];
  {
    const n1 = C(0x0a5a44), n2 = C(0x1fa074), frost = new THREE.Color(0.5, 0.64, 0.95), lamp = [C(0xffcf80), C(0xffcf80), C(0xffe9c0), C(0xff5a44)], tmp = new THREE.Color();
    const add = (x, y, z, col, size, kind, far) => { pinePts.push(x, y, z); pineCol.push(col.r, col.g, col.b); pineSeed.push(size, rnd() * 6.2832, kind, far); };
    for (const [px, back, th] of PINES) {
      const x0 = px * (1 + back / 12), z0 = -back, R = th * 0.33, tiers = 5, far = clamp((back - 2) / 12, 0, 1);
      const rad = (h) => R * (1 - h) * (1 - 0.3 * ((h * tiers) % 1)) + 0.015;
      const body = Math.round((phone ? 0.6 : 1) * (back < 5 ? 1500 : back < 9 ? 950 : 560) * (th / 3));
      for (let i = 0; i < body; i++) {
        const h = 1 - Math.sqrt(1 - rnd()), edge = Math.pow(rnd(), 0.5), rr = rad(h) * edge, a = rnd() * 6.2832;
        tmp.lerpColors(n1, n2, edge * 0.6 + rnd() * 0.4);
        add(x0 + Math.cos(a) * rr, h * th - 0.1 * edge * (1 - h), z0 + Math.sin(a) * rr, tmp, 0.06 + rnd() * 0.05, 0, far);
      }
      for (let i = 0; i < body * 0.55; i++) {                                                      // 每层枝上压着的雪
        const tier = Math.floor(rnd() * tiers), h = (tier + 0.03 + rnd() * rnd() * 0.5) / tiers, rr = rad(h) * (0.35 + rnd() * 0.68), a = rnd() * 6.2832;
        add(x0 + Math.cos(a) * rr, h * th + 0.02, z0 + Math.sin(a) * rr, frost, 0.034 + rnd() * 0.024, 2, far);
      }
      for (let i = 0; i < Math.round(12 + th * 6); i++) {                                          // 几盏小灯
        const h = 1 - Math.sqrt(1 - rnd() * 0.95), rr = rad(h) * (0.9 + rnd() * 0.1), a = rnd() * 6.2832;
        add(x0 + Math.cos(a) * rr, h * th - 0.08 * (1 - h), z0 + Math.sin(a) * rr, lamp[Math.floor(rnd() * lamp.length)], 0.055 + rnd() * 0.035, 1, far);
      }
    }
    const tops = PINES.map(([px, back, th]) => [px * (1 + back / 12), th * 0.93, -back, clamp((back - 2) / 12, 0, 1)]);
    const bulbs = [C(0xffd28a), C(0xffd28a), C(0xffe9c0), C(0xff4a3a), C(0xffd28a), C(0x46e07a)];
    for (const [ia, ib, sag] of [[0, 1, 0.6], [2, 3, 0.8], [0, 2, 0.32], [1, 3, 0.34], [4, 5, 0.55], [6, 7, 0.9], [2, 6, 0.3], [3, 7, 0.3]]) {
      const A = tops[ia], B = tops[ib]; if (!A || !B) continue;
      const n = Math.max(6, Math.round(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 0.17));
      for (let i = 1; i < n; i++) {
        const u = i / n;
        add(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - sag * 4 * u * (1 - u), A[2] + (B[2] - A[2]) * u, bulbs[i % bulbs.length], 0.058, 1, A[3] + (B[3] - A[3]) * u);
      }
    }
  }
  const pineGeo = new THREE.BufferGeometry();
  pineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pinePts, 3)); pineGeo.setAttribute('aCol', new THREE.Float32BufferAttribute(pineCol, 3)); pineGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(pineSeed, 4));
  const pineMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: 1000 }, uLit: { value: 0 }, uDim: { value: 1 } },
    vertexShader: `attribute vec3 aCol; attribute vec4 aSeed; // aSeed：大小、相位、种类（0 树身 1 小灯 2 雪）、远近（0 近 1 远）
      uniform float uTime, uPx, uLit, uDim; varying vec3 vCol; varying float vKind, vTw;
      void main(){
        vec3 p = position; p.x += 0.006 * sin(uTime * 0.9 + p.y * 2.2 + aSeed.y) * p.y;             // 风里轻轻晃
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float far = aSeed.w, tw = 0.5 + 0.5 * sin(uTime * (1.1 + fract(aSeed.y * 3.7) * 2.2) + aSeed.y * 6.0);
        float lampK = step(0.5, aSeed.z) * step(aSeed.z, 1.5);
        float inten = aSeed.z < 0.5 ? 0.5 + 0.1 * tw : (aSeed.z > 1.5 ? 0.66 + 0.2 * tw : (0.3 + 1.7 * tw) * smoothstep(far * 0.6, far * 0.6 + 0.4, uLit));   // 主树亮了，林子里的灯由近到远一盏盏跟着亮
        vec3 hazed = mix(aCol, vec3(0.1, 0.19, 0.42) * (lampK > 0.5 ? 2.2 : (aSeed.z > 1.5 ? 1.5 : 1.0)), far * 0.74);    // 越远越融进蓝色的夜雾
        vCol = hazed * inten * (1.0 - 0.4 * far) * uDim; vKind = lampK; vTw = tw;
        gl_PointSize = min(aSeed.x * (lampK > 0.5 ? 2.3 : 1.0) * uPx / max(0.1, -mv.z), 48.0);
      }`,
    fragmentShader: `varying vec3 vCol; varying float vKind, vTw;
      void main(){
        vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard;
        if (vKind > 0.5) {
          float rr = r * 2.3, core = exp(-rr * rr * 9.0) + max(0.0, 1.0 - rr) * max(0.0, 1.0 - rr) * 0.16;
          vec2 a2 = abs(q) * 2.0; float glint = (exp(-a2.y * 46.0) * exp(-a2.x * 5.0) + exp(-a2.x * 46.0) * exp(-a2.y * 5.0)) * (0.2 + 0.8 * vTw) * (1.0 - r);
          gl_FragColor = vec4(vCol * (core + glint * 0.45), 1.0); return;
        }
        gl_FragColor = vec4(vCol * (exp(-r * r * 9.0) + (1.0 - r) * (1.0 - r) * 0.16), 1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const pineForest = new THREE.Points(pineGeo, pineMat); pineForest.frustumCulled = false; pineForest.renderOrder = 2; scene.add(pineForest);

  // 几种灯光颜色（点树顶的星换）：经典、冰蓝、玫瑰金、金色、紫青
  const THEMES = [
    { mix: 0, needle: [1, 1, 1], light: [1, 1, 1], ball: [1, 1, 1], glow: [0.55, 0.36, 0.14] },
    { mix: 1, needle: [0.04, 0.26, 0.8], light: [0.62, 0.84, 1.0], ball: [0.6, 0.8, 1.0], glow: [0.18, 0.36, 0.6] },
    { mix: 1, needle: [0.75, 0.08, 0.26], light: [1.0, 0.78, 0.7], ball: [1.0, 0.5, 0.66], glow: [0.6, 0.24, 0.3] },
    { mix: 1, needle: [0.72, 0.36, 0.04], light: [1.0, 0.92, 0.62], ball: [1.0, 0.76, 0.3], glow: [0.62, 0.4, 0.12] },
    { mix: 1, needle: [0.34, 0.14, 0.8], light: [0.55, 0.95, 1.0], ball: [0.8, 0.62, 1.0], glow: [0.34, 0.26, 0.62] },
  ];
  const tintNow = { needle: V3(1, 1, 1), light: V3(1, 1, 1), ball: V3(1, 1, 1), glow: V3(0.55, 0.36, 0.14) };
  const tintTo = V3(0, 0, 0);

  // 把一行字变成光点要去的位置（朋友的名字、“圣诞快乐”）：在一张小画布上写字，取有墨的像素
  const tcv = document.createElement('canvas'); tcv.width = 640; tcv.height = 320;
  const tctx = tcv.getContext('2d', { willReadFrequently: true });
  function setText(str) {
    const s = String(str || '').trim().toUpperCase(); if (!s || !tctx) return false;
    let lines = [s];
    if (s.length > 9 && s.includes(' ')) {                                                          // 长的英文在最靠中间的空格处折成两行
      let best = -1; for (let i = 0; i < s.length; i++) if (s[i] === ' ' && (best < 0 || Math.abs(i - s.length / 2) < Math.abs(best - s.length / 2))) best = i;
      lines = [s.slice(0, best), s.slice(best + 1)];
    }
    const cjk = /[\u2e80-\u9fff\uf900-\ufaff]/.test(s);                                           // 汉字用最粗的宋体，英文用标题那款窄体
    const font = (px) => (cjk ? `900 ${px}px ${covered(s) ? '"LE Song", ' : ''}"Songti SC", "Noto Serif SC", "Noto Serif CJK SC", "Source Han Serif SC", "STZhongsong", "SimSun", serif` : `700 ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`);
    let px = lines.length > 1 ? 136 : 176;
    tctx.clearRect(0, 0, 640, 320); tctx.fillStyle = '#fff'; tctx.textAlign = 'center'; tctx.textBaseline = 'middle'; tctx.font = font(px);
    const maxW = Math.max(...lines.map((l) => tctx.measureText(l).width)); if (maxW > 600) { px *= 600 / maxW; tctx.font = font(px); }
    lines.forEach((l, i) => tctx.fillText(l, 320, 160 + (i - (lines.length - 1) / 2) * px * 0.98));
    const img = tctx.getImageData(0, 0, 640, 320).data, pts = [];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let y = 0; y < 320; y += 2) for (let x = 0; x < 640; x += 2) if (img[(y * 640 + x) * 4 + 3] > 110) { pts.push(x, y); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const n = pts.length / 2; if (!n) return false;
    const cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0);
    const worldW = Math.min(view.wide ? Math.min(view.halfW * 0.95, 5) : view.halfW * 1.6, (cw / ch) * 2.4), sc = worldW / cw, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (let i = 0; i < TN; i++) {
      const j = Math.floor(rnd() * n) * 2;
      tshape[i * 3] = (pts[j] - cx + rnd() * 2 - 1) * sc; tshape[i * 3 + 1] = 2.25 - (pts[j + 1] - cy + rnd() * 2 - 1) * sc; tshape[i * 3 + 2] = 0.9 + (rnd() - 0.5) * 0.12;
    }
    shapeAttr.needsUpdate = true; return true;
  }

  // 树顶的星：公司标志里的那颗四角星，用着色器算出星芒
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLit: { value: 0 }, uCol: { value: new THREE.Color(1, 0.82, 0.5) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime, uLit; uniform vec3 uCol; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float d = length(p), pulse = 0.85 + 0.15 * sin(uTime * 2.3);
        float core = exp(-d * d * 60.0) * 5.0;
        float rays = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 3.2) + exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 3.2);
        vec2 e = vec2(p.x + p.y, p.x - p.y) * 0.7071;
        float rays2 = (exp(-abs(e.x) * 34.0) * exp(-abs(e.y) * 6.0) + exp(-abs(e.y) * 34.0) * exp(-abs(e.x) * 6.0)) * 0.35;
        gl_FragColor = vec4(uCol * (core + (rays * 2.2 + rays2) * pulse + exp(-d * 4.0) * 0.5) * smoothstep(1.0, 0.7, d) * uLit, 1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const STAR_Y = TREE_Y + TREE_H + 0.1;
  const star = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), starMat);
  star.position.set(0, STAR_Y, 0); star.renderOrder = 5; scene.add(star);

  // ---------- 雪：远的是小点，飘到跟前的是六角雪花 ----------
  const SNOW = phone ? 760 : 1200;
  const sp0 = new Float32Array(SNOW * 3), sseed = new Float32Array(SNOW * 3);
  for (let i = 0; i < SNOW; i++) {
    sp0[i * 3] = (rnd() - 0.5) * 13; sp0[i * 3 + 1] = rnd() * 9; sp0[i * 3 + 2] = (rnd() - 0.5) * 11 + 1;
    sseed[i * 3] = 0.035 + rnd() * rnd() * 0.085; sseed[i * 3 + 1] = rnd(); sseed[i * 3 + 2] = rnd();
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(sp0, 3));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(sseed, 3));
  const snowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFall: { value: 0 }, uSwirl: { value: 0 }, uPx: { value: 1000 }, uAmt: { value: 1 } },
    vertexShader: `attribute vec3 aSeed; uniform float uTime, uFall, uSwirl, uPx, uAmt; varying float vA, vBig, vRot;
      ${ROT}
      void main(){
        vec3 p = position;
        p.y = mod(p.y - uFall * (0.5 + aSeed.y), 9.0) - 0.3;
        p.x += 0.35 * sin(uTime * 0.5 + aSeed.z * 6.2832 + p.y);
        p.xz = rot(uSwirl * (1.3 - 0.08 * length(p.xz))) * p.xz;                                    // 起风雪时绕着树转
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = min(aSeed.x * uPx / max(0.1, -mv.z), 46.0);
        vA = (0.35 + 0.5 * aSeed.z) * smoothstep(1.0, 3.0, -mv.z) * smoothstep(-0.3, 0.4, p.y) * uAmt;
        vBig = smoothstep(9.0, 20.0, size); vRot = uTime * (aSeed.y - 0.5) * 1.6 + aSeed.z * 6.2832;
        gl_PointSize = size;
      }`,
    fragmentShader: `varying float vA, vBig, vRot;
      void main(){
        vec2 q = (gl_PointCoord - 0.5) * 2.0; float r = length(q); if (r > 1.0) discard;
        float dot0 = (1.0 - r) * (1.0 - r), a6 = atan(q.y, q.x) + vRot, arm = abs(cos(a6 * 3.0));
        float t = (r - 0.58) / 0.08;
        float flake = pow(arm, 26.0) * (1.0 - r) * 1.7 + exp(-r * r * 40.0) * 1.1 + pow(arm, 5.0) * exp(-t * t) * 0.55;   // 六根枝，枝头略宽
        gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * mix(dot0, flake, vBig) * vA, 1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const snow = new THREE.Points(snowGeo, snowMat); snow.frustumCulled = false; snow.renderOrder = 3; scene.add(snow);

  // ---------- 镜头前几团虚化的光斑，慢慢飘（梦幻感） ----------
  const BOKEH = phone ? 10 : 18;
  const bkP = new Float32Array(BOKEH * 3), bkC = new Float32Array(BOKEH * 3), bkS = new Float32Array(BOKEH * 2);
  {
    const cols = [[1, 0.7, 0.3], [1, 0.34, 0.24], [1, 0.84, 0.56], [1, 0.6, 0.26]];
    for (let i = 0; i < BOKEH; i++) {
      const side = i % 2 ? 1 : -1, c = cols[i % cols.length];
      bkP[i * 3] = side * (0.3 + rnd() * (phone ? 1.0 : 2.8)); bkP[i * 3 + 1] = rnd() < 0.8 ? 0.05 + rnd() * 0.85 : 4.4 + rnd() * 0.8; bkP[i * 3 + 2] = 4.2 + rnd() * 3.8;
      bkC[i * 3] = c[0]; bkC[i * 3 + 1] = c[1]; bkC[i * 3 + 2] = c[2];
      bkS[i * 2] = 0.1 + rnd() * 0.2; bkS[i * 2 + 1] = rnd() * 6.2832;
    }
  }
  const bokehGeo = new THREE.BufferGeometry();
  bokehGeo.setAttribute('position', new THREE.BufferAttribute(bkP, 3)); bokehGeo.setAttribute('aCol', new THREE.BufferAttribute(bkC, 3)); bokehGeo.setAttribute('aSeed', new THREE.BufferAttribute(bkS, 2));
  const bokehMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: 1000 }, uAmt: { value: 0 } },
    vertexShader: `attribute vec3 aCol; attribute vec2 aSeed; uniform float uTime, uPx, uAmt; varying vec3 vCol;
      void main(){
        vec3 p = position + vec3(sin(uTime * 0.11 + aSeed.y) * 0.5, sin(uTime * 0.085 + aSeed.y * 1.7) * 0.45, 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vCol = aCol * uAmt * (0.6 + 0.4 * sin(uTime * 0.5 + aSeed.y * 3.0));
        gl_PointSize = min(aSeed.x * uPx / max(0.5, -mv.z), 150.0);
      }`,
    fragmentShader: 'varying vec3 vCol; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vCol * smoothstep(1.0, 0.35, r), 1.0); }',
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true,
  });
  const bokeh = new THREE.Points(bokehGeo, bokehMat); bokeh.frustumCulled = false; bokeh.renderOrder = 8; scene.add(bokeh);

  // ---------- 特效用的光点池（烟花、喷泉、星尘都从这里拿）。它们单独画到一张会慢慢变暗的图上，所以每个光点都拖着一条尾巴 ----------
  const MAXP = phone ? 4200 : 7000;
  const bp = new Float32Array(MAXP * 3), bc = new Float32Array(MAXP * 3), bs = new Float32Array(MAXP);
  const bv = new Float32Array(MAXP * 3), bk = new Float32Array(MAXP * 3), bl = new Float32Array(MAXP), bt = new Float32Array(MAXP), bz = new Float32Array(MAXP), bd = new Float32Array(MAXP), bg = new Float32Array(MAXP);
  let bi = 0;
  function emit(x, y, z, vx, vy, vz, ttl, size, col, inten, drag, grav) {
    const i = bi, j = i * 3; bi = (bi + 1) % MAXP;
    bp[j] = x; bp[j + 1] = y; bp[j + 2] = z; bv[j] = vx; bv[j + 1] = vy; bv[j + 2] = vz;
    bk[j] = col.r * inten; bk[j + 1] = col.g * inten; bk[j + 2] = col.b * inten;
    bl[i] = ttl; bt[i] = ttl; bz[i] = size; bd[i] = drag; bg[i] = grav;
  }
  const burstGeo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(bp, 3), aCol = new THREE.BufferAttribute(bc, 3), aSize = new THREE.BufferAttribute(bs, 1);
  for (const a of [aPos, aCol, aSize]) a.setUsage(THREE.DynamicDrawUsage);
  burstGeo.setAttribute('position', aPos); burstGeo.setAttribute('aCol', aCol); burstGeo.setAttribute('aSize', aSize);
  const burstMat = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: 1000 } },
    vertexShader: 'attribute vec3 aCol; attribute float aSize; uniform float uPx; varying vec3 vCol; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vCol = aCol * smoothstep(0.8, 2.6, -mv.z); gl_PointSize = min(aSize * uPx / max(0.1, -mv.z), 64.0); }',
    fragmentShader: `varying vec3 vCol; void main(){ ${SPRITE} gl_FragColor = vec4(vCol * a, 1.0); }`,
    // 取较亮的那个，不叠加：停着不动的光点不会在那张图上越积越亮
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthWrite: false, depthTest: false, transparent: true,
  });
  const bursts = new THREE.Points(burstGeo, burstMat); bursts.frustumCulled = false; fxScene.add(bursts);
  function updateBursts(dt) {
    for (let i = 0; i < MAXP; i++) {
      if (bl[i] <= 0) { if (bs[i] !== 0) bs[i] = 0; continue; }
      bl[i] -= dt;
      const j = i * 3, k = Math.exp(-bd[i] * dt);
      bv[j] *= k; bv[j + 1] = bv[j + 1] * k + bg[i] * dt; bv[j + 2] *= k;
      bp[j] += bv[j] * dt; bp[j + 1] += bv[j + 1] * dt; bp[j + 2] += bv[j + 2] * dt;
      const f = Math.max(0, bl[i] / bt[i]);
      let fade = f < 0.7 ? f / 0.7 : 1;
      if (f < 0.45) fade *= 0.55 + 0.45 * Math.sin(clock * 50 + i * 12.9898);                     // 快灭的时候一闪一闪
      bc[j] = bk[j] * fade; bc[j + 1] = bk[j + 1] * fade; bc[j + 2] = bk[j + 2] * fade;
      bs[i] = bz[i] * (0.5 + 0.5 * f);
    }
    aPos.needsUpdate = true; aCol.needsUpdate = true; aSize.needsUpdate = true;
  }
  const GOLD = C(0xffcf7a), WHITE = C(0xfff4e0), EMBER = C(0xff7a2e), ICE = C(0xa8e4ff);
  const COMETS = [{ k: 0.1, ph: 0, col: GOLD }, { k: 0.6, ph: Math.PI, col: ICE }];
  const PAIRS = [[0xffcf7a, 0xfff4e0], [0xff3b3b, 0xffcf7a], [0x4fd8ff, 0xffffff], [0xff5ac8, 0xffd1ee], [0x5dff9a, 0xffcf7a], [0xff7a2e, 0xffe2a8], [0x9a7bff, 0xdcd0ff]].map((p) => p.map(C));
  function sparkle(x, y, z, n, speed, col, size = 0.07) {
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, a = rnd() * 6.2832, s = Math.sqrt(1 - u * u), v = speed * (0.3 + rnd() * 0.7);
      emit(x, y, z, Math.cos(a) * s * v, u * v + speed * 0.3, Math.sin(a) * s * v, 0.5 + rnd() * 0.7, size * (0.7 + rnd() * 0.6), rnd() < 0.3 ? WHITE : col, 3, 2.2, -1.6);
    }
  }
  // 烟花的几种花型：圆球、圆环、心形、五角星、垂柳
  const heartAt = (t) => { const s = Math.sin(t); return [(16 * s * s * s) / 17, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 + 0.15]; };
  const starAt = (t) => { const seg = (t / 6.2832) * 10, i = Math.floor(seg), f = seg - i, r0 = i % 2 ? 0.42 : 1, r1 = i % 2 ? 1 : 0.42, a0 = (i / 10) * 6.2832 + 1.5708, a1 = ((i + 1) / 10) * 6.2832 + 1.5708; return [Math.cos(a0) * r0 * (1 - f) + Math.cos(a1) * r1 * f, Math.sin(a0) * r0 * (1 - f) + Math.sin(a1) * r1 * f]; };
  function firework(x, y, z, pal, kind) {
    const n = phone ? 150 : 230;
    if (kind === 'willow') {
      for (let i = 0; i < n; i++) { const u = rnd() * 2 - 1, a = rnd() * 6.2832, s = Math.sqrt(1 - u * u), v = 2.1 * (0.6 + rnd() * 0.4); emit(x, y, z, Math.cos(a) * s * v, u * v + 0.5, Math.sin(a) * s * v, 2.2 + rnd() * 1.1, 0.07 + rnd() * 0.04, rnd() < 0.8 ? GOLD : WHITE, 3.2, 1.3, -1.7); }
    } else if (kind === 'heart' || kind === 'star' || kind === 'ring') {
      const m = Math.floor(n * 0.62), sp = 2.5, tilt = (rnd() - 0.5) * 0.5;
      for (let i = 0; i < m; i++) {
        const t = (i / m) * 6.2832, p = kind === 'heart' ? heartAt(t) : kind === 'star' ? starAt(t) : [Math.cos(t), Math.sin(t)], j = 0.96 + rnd() * 0.08;
        emit(x, y, z, p[0] * sp * j, p[1] * sp * j, p[0] * sp * tilt, 1.5 + rnd() * 0.6, 0.09 + rnd() * 0.04, rnd() < 0.85 ? pal[0] : pal[1], 3.8, 1.9, -0.55);
      }
      for (let i = 0; i < n - m; i++) { const u = rnd() * 2 - 1, a = rnd() * 6.2832, s = Math.sqrt(1 - u * u), v = 1.0 * (0.5 + rnd() * 0.5); emit(x, y, z, Math.cos(a) * s * v, u * v, Math.sin(a) * s * v, 0.9 + rnd() * 0.6, 0.06, pal[1], 2.8, 2, -0.6); }
    } else {
      const speed = 2.2 + rnd() * 0.9;
      for (let i = 0; i < n; i++) { const u = rnd() * 2 - 1, a = rnd() * 6.2832, s = Math.sqrt(1 - u * u), v = speed * (0.82 + rnd() * 0.18); emit(x, y, z, Math.cos(a) * s * v, u * v, Math.sin(a) * s * v, 1.3 + rnd() * 0.9, 0.085 + rnd() * 0.05, rnd() < 0.7 ? pal[0] : pal[1], 3.6, 1.9, -0.9); }
    }
    sparkle(x, y, z, 26, 1.2, WHITE, 0.1);
    S.flash = 1; skyMat.uniforms.uFlashCol.value.copy(pal[0]); S.boost = Math.max(S.boost, 0.55);
    sfx.boom();
  }
  function rocket(x, y, z, i, kind = 'ball') {
    const top = Math.max(4.6, view.top - 0.9), ty = 3.9 + rnd() * Math.max(0.3, top - 3.9), tx = (rnd() * 2 - 1) * (view.wide ? Math.min(view.halfW * 0.5, 3) : view.halfW * 0.7);
    ROCKETS.push({ t: 0, d: 0.5 + rnd() * 0.15, x0: x, y0: y, z0: z, x1: tx, y1: ty, z1: -0.6 - rnd() * 1.2, pal: PAIRS[i % PAIRS.length], kind });
    sfx.whistle();
  }
  function fountain(x, y, z, dur, per, spread = 1.1, power = 1) {
    emitFor(dur, () => {
      for (let j = 0; j < per; j++) {
        const a = rnd() * 6.2832, l = rnd() * spread, pick = rnd();
        emit(x, y, z, Math.cos(a) * l, (3.6 + rnd() * 2.6) * power, Math.sin(a) * l * 0.6 + 0.3, 1.5 + rnd() * 0.8, 0.07 + rnd() * 0.06, pick < 0.55 ? GOLD : pick < 0.85 ? EMBER : WHITE, 3, 0.5, -4.6);
      }
    });
  }
  // 两股光点绕着树盘上去
  function helix(dur, col) {
    emitFor(dur, (dt, k) => {
      for (let arm = 0; arm < 2; arm++) {
        const a = k * 5 * 6.2832 + arm * Math.PI, rr = TREE_R * (1 - k) + 0.2, y = TREE_Y + k * TREE_H;
        for (let j = 0; j < 3; j++) emit(Math.cos(a) * rr + (rnd() - 0.5) * 0.1, y + (rnd() - 0.5) * 0.1, Math.sin(a) * rr + (rnd() - 0.5) * 0.1, -Math.sin(a) * 0.5, 0.25, Math.cos(a) * 0.5, 1.2 + rnd(), 0.06 + rnd() * 0.05, rnd() < 0.3 ? WHITE : col, 3, 1.2, 0.15);
      }
    });
  }

  // ---------- 彩纸：一小片一小片的纸，翻着往下飘 ----------
  const CONF = phone ? 150 : 240;
  const confMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.075, 0.115), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONF);
  confMesh.frustumCulled = false; confMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(confMesh);
  const conf = [], CONF_COLS = [0xd8182f, 0xf2c35b, 0x13a05a, 0xfff1dc, 0xff7fb0, 0x4fb8ff].map(C), cm = new THREE.Matrix4(), cq = new THREE.Quaternion(), ce = new THREE.Euler(), cs = V3(1, 1, 1), cpos = V3(0, 0, 0), ccol = new THREE.Color();
  cm.makeScale(0, 0, 0);
  for (let i = 0; i < CONF; i++) { conf.push({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, ph: 0, col: CONF_COLS[0] }); confMesh.setMatrixAt(i, cm); confMesh.setColorAt(i, CONF_COLS[0]); }
  let ci = 0, confLive = 0;
  function confetti(x, y, z, n) {
    for (let k = 0; k < n; k++) {
      const c = conf[ci]; ci = (ci + 1) % CONF;
      const a = rnd() * 6.2832, l = 0.5 + rnd() * 1.5;
      c.life = 3 + rnd() * 1.6; c.x = x; c.y = y; c.z = z; c.vx = Math.cos(a) * l; c.vy = 3.4 + rnd() * 2.6; c.vz = Math.sin(a) * l * 0.7 + 0.3;
      c.rx = rnd() * 6; c.ry = rnd() * 6; c.rz = rnd() * 6; c.wx = (rnd() - 0.5) * 16; c.wy = (rnd() - 0.5) * 10; c.ph = rnd() * 6; c.col = CONF_COLS[Math.floor(rnd() * CONF_COLS.length)];
    }
    confLive = 6;
  }
  function updateConfetti(dt) {
    if (confLive <= 0) return;
    confLive -= dt;
    for (let i = 0; i < CONF; i++) {
      const c = conf[i]; if (c.life <= 0) continue;
      c.life -= dt;
      const k = Math.exp(-1.6 * dt);
      c.vx = c.vx * k + Math.sin(clock * 3 + c.ph) * 0.9 * dt; c.vy = c.vy * k - 3.2 * dt; c.vz *= k;      // 空气阻力大，左右晃着往下落
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.wx * dt; c.ry += c.wy * dt;
      if (c.y < 0.02) { c.y = 0.02; c.vx *= 0.8; c.vy = 0; c.wx *= 0.9; c.wy *= 0.9; }
      const s = c.life <= 0 ? 0 : Math.min(1, c.life / 0.5);
      ce.set(c.rx, c.ry, c.rz); cq.setFromEuler(ce); cpos.set(c.x, c.y, c.z); cs.setScalar(s); cm.compose(cpos, cq, cs); confMesh.setMatrixAt(i, cm);
      ccol.copy(c.col).multiplyScalar(0.5 + 0.6 * Math.abs(Math.cos(c.rx)));                               // 翻到正对着光的时候亮一下
      confMesh.setColorAt(i, ccol);
    }
    confMesh.instanceMatrix.needsUpdate = true; if (confMesh.instanceColor) confMesh.instanceColor.needsUpdate = true;
  }

  // ---------- 拆礼物时的一道光柱和地上一圈光波 ----------
  const beamGeo = new THREE.CylinderGeometry(0.62, 0.3, 7, 28, 1, true); beamGeo.translate(0, 3.5, 0);
  const ringGeo = new THREE.PlaneGeometry(1, 1);
  const FXS = [0, 1, 2].map(() => {
    const beam = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 }, uCol: { value: new THREE.Color(1, 0.8, 0.45) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uA; uniform vec3 uCol; varying vec2 vUv; varying vec3 vN; void main(){ float rim = pow(abs(normalize(vN).z), 2.0), v = 1.0 - vUv.y; gl_FragColor = vec4(uCol * rim * v * v * uA * 1.6, 1.0); }',
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    }));
    const ring = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({
      uniforms: { uR: { value: 0 }, uCol: { value: new THREE.Color(1, 0.8, 0.45) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uR; uniform vec3 uCol; varying vec2 vUv; void main(){ float d = length(vUv * 2.0 - 1.0), t = (d - uR) / 0.05; gl_FragColor = vec4(uCol * exp(-t * t) * (1.0 - uR) * 2.4, 1.0); }',
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    }));
    ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(6.5); beam.visible = ring.visible = false; beam.renderOrder = ring.renderOrder = 5; scene.add(beam, ring);
    return { beam, ring, t: 9 };
  });
  let fxi = 0;
  function lightBurst(x, z, col, beam = true) {
    const F = FXS[fxi]; fxi = (fxi + 1) % FXS.length;
    F.t = 0; F.beam.position.set(x, 0, z); F.ring.position.set(x, 0.03, z); F.beam.material.uniforms.uCol.value.copy(col); F.ring.material.uniforms.uCol.value.copy(col); F.beam.visible = beam; F.ring.visible = true;
  }

  // ---------- 礼物盒：圆角的盒子、带花纹的包装纸、金属光泽的缎带、扎好的蝴蝶结、一张小卡片 ----------
  // 周围环境的一张小图：盒子和缎带上的反光从这里来（正面偏上的暖光、背后的树、左边的月光、脚下雪地的反光）
  {
    const pm = new THREE.PMREMGenerator(renderer), env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP; void main(){ vec3 d = normalize(vP);
        vec3 c = mix(vec3(0.05, 0.07, 0.16), vec3(0.012, 0.018, 0.045), smoothstep(-0.2, 0.9, d.y)) + vec3(0.22, 0.27, 0.4) * smoothstep(-0.05, -0.6, d.y);
        c += vec3(3.4, 2.6, 1.6) * pow(max(0.0, dot(d, normalize(vec3(0.3, 0.5, 0.8)))), 22.0);
        c += vec3(1.7, 1.05, 0.5) * pow(max(0.0, dot(d, normalize(vec3(0.0, 0.45, -0.9)))), 6.0);
        c += vec3(0.8, 1.0, 1.7) * pow(max(0.0, dot(d, normalize(vec3(-0.85, 0.4, 0.2)))), 14.0);
        gl_FragColor = vec4(c, 1.0); }`,
    })));
    scene.environment = pm.fromScene(env, 0.03).texture; pm.dispose();
  }
  scene.add(new THREE.AmbientLight(0x9fb4ff, 0.25));
  const keyLight = new THREE.PointLight(0xffe2bd, 44, 30, 2); keyLight.position.set(0.8, 2.6, 5.2); scene.add(keyLight);
  const treeLight = new THREE.PointLight(0xffb062, 0, 9, 2); treeLight.position.set(0, 1.5, 0.9); scene.add(treeLight);
  const moonLight = new THREE.DirectionalLight(0xaec4ff, 1.2); moonLight.position.set(-3, 5, 4); scene.add(moonLight);
  // 圆角盒子：把一个圆角长方形拉高，上下棱也倒圆
  const rbox = (w, h, d, r) => {
    const b = r * 0.5, rc = r * 0.5, x0 = -(w / 2 - b), y0 = -(d / 2 - b), W2 = w - 2 * b, D2 = d - 2 * b, s = new THREE.Shape();
    s.moveTo(x0 + rc, y0); s.lineTo(x0 + W2 - rc, y0); s.quadraticCurveTo(x0 + W2, y0, x0 + W2, y0 + rc); s.lineTo(x0 + W2, y0 + D2 - rc); s.quadraticCurveTo(x0 + W2, y0 + D2, x0 + W2 - rc, y0 + D2);
    s.lineTo(x0 + rc, y0 + D2); s.quadraticCurveTo(x0, y0 + D2, x0, y0 + D2 - rc); s.lineTo(x0, y0 + rc); s.quadraticCurveTo(x0, y0, x0 + rc, y0);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.002, h - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 5 });
    g.rotateX(-Math.PI / 2); g.translate(0, b, 0); return g;
  };
  // 一条缎带：沿着一条中线，每个截面三个点（两边和中间），拼成一张两面都能看的曲面；notch 把末端中间那一点收回去，剪成燕尾
  function ribbon(n, at, notch) {
    const pos = new Float32Array((n + 1) * 9), idx = [];
    for (let i = 0; i <= n; i++) {
      const s = at(i / n), j = i * 9;
      for (let k = 0; k < 3; k++) { pos[j + k * 3] = s[0] + s[3] * (k - 1); pos[j + k * 3 + 1] = s[1] + s[4] * (k - 1); pos[j + k * 3 + 2] = s[2] + s[5] * (k - 1); }
      if (i < n) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
    }
    if (notch) { const j = n * 9 + 3; pos[j] += notch[0]; pos[j + 1] += notch[1]; pos[j + 2] += notch[2]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  // 画在小画布上的花纹（包装纸、卡片、拐杖糖的条纹），能无缝拼接
  function paper(base, draw, rx, ry = rx) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = base; x.fillRect(0, 0, 256, 256); draw(x);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.repeat.set(rx, ry); return t;
  }
  const grid = (fn) => { for (let iy = 0; iy < 4; iy++) for (let ix = -1; ix < 5; ix++) fn((ix + (iy % 2) * 0.5) * 64 + 16, iy * 64 + 32, ix + iy); };
  const star4 = (x, cx, cy, r) => { x.beginPath(); x.moveTo(cx, cy - r); x.quadraticCurveTo(cx + r * 0.18, cy - r * 0.18, cx + r, cy); x.quadraticCurveTo(cx + r * 0.18, cy + r * 0.18, cx, cy + r); x.quadraticCurveTo(cx - r * 0.18, cy + r * 0.18, cx - r, cy); x.quadraticCurveTo(cx - r * 0.18, cy - r * 0.18, cx, cy - r); x.fill(); };
  const PAPERS = {
    flakes: paper('#b10f1c', (x) => { x.strokeStyle = 'rgba(255,244,230,0.95)'; x.lineCap = 'round'; grid((cx, cy, k) => { const r = k % 2 ? 9 : 15; x.lineWidth = k % 2 ? 2.2 : 3; for (let a = 0; a < 3; a++) { const t = (a * Math.PI) / 3; x.beginPath(); x.moveTo(cx - Math.cos(t) * r, cy - Math.sin(t) * r); x.lineTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r); x.stroke(); } }); }, 2.6),
    tartan: paper('#0c6a41', (x) => { x.fillStyle = 'rgba(3,40,24,0.55)'; for (let i = 0; i < 2; i++) { x.fillRect(i * 128 + 20, 0, 44, 256); x.fillRect(0, i * 128 + 20, 256, 44); } x.fillStyle = 'rgba(244,206,110,0.95)'; for (let i = 0; i < 2; i++) { x.fillRect(i * 128 + 92, 0, 5, 256); x.fillRect(0, i * 128 + 92, 256, 5); } x.fillStyle = 'rgba(200,22,40,0.9)'; for (let i = 0; i < 2; i++) { x.fillRect(i * 128 + 108, 0, 3, 256); x.fillRect(0, i * 128 + 108, 256, 3); } }, 2.2),
    stars: paper('#d7a33a', (x) => { x.fillStyle = 'rgba(255,250,236,0.96)'; grid((cx, cy, k) => star4(x, cx, cy, k % 2 ? 9 : 16)); }, 2.4),
    royal: paper('#a50d1d', (x) => { x.fillStyle = 'rgba(248,208,112,0.98)'; grid((cx, cy, k) => star4(x, cx, cy, k % 2 ? 8 : 17)); x.fillStyle = 'rgba(248,208,112,0.8)'; grid((cx, cy) => { x.beginPath(); x.arc(cx + 32, cy + 32, 2.4, 0, 6.2832); x.fill(); }); }, 2.0),
  };
  const wrap = (map) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.46, metalness: 0.02, clearcoat: 0.6, clearcoatRoughness: 0.26, envMapIntensity: 0.9, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 });
  const RIBBONS = {
    gold: () => new THREE.MeshPhysicalMaterial({ color: 0xf0c25a, metalness: 0.85, roughness: 0.27, envMapIntensity: 1.35, emissive: 0x6b4a10, emissiveIntensity: 0.4, side: THREE.DoubleSide }),
    cream: () => new THREE.MeshPhysicalMaterial({ color: 0xf7eedb, metalness: 0.12, roughness: 0.36, sheen: 1, sheenColor: 0xffffff, sheenRoughness: 0.4, envMapIntensity: 1.1, emissive: 0x554c3c, emissiveIntensity: 0.3, side: THREE.DoubleSide }),
    red: () => new THREE.MeshPhysicalMaterial({ color: 0xc8122a, metalness: 0.3, roughness: 0.3, sheen: 1, sheenColor: 0xff8a8a, sheenRoughness: 0.4, envMapIntensity: 1.2, emissive: 0x4a040b, emissiveIntensity: 0.45, side: THREE.DoubleSide }),
  };
  // 蝴蝶结：左右两个大环、上面两个小环、中间一个结、两条搭过盒盖前沿垂下来的燕尾飘带
  function makeBow(L, mat, front, drop) {
    const bow = new THREE.Group(), wr = L * 0.62, top = -0.1 * wr;                               // top：盒盖顶面在这一组里的高度
    const loop = (len, depth, w) => ribbon(34, (t) => { const a = Math.sin(Math.PI * t); return [len * a, 0.1 * len * a * a, depth * 0.5 * Math.sin(2 * Math.PI * t), 0.06 * len * a, w * (0.2 + 0.8 * Math.sin(a * 2.05)) * 0.5, 0]; });
    const big = loop(L * 1.12, L * 0.7, wr * 1.15);
    const addLoop = (geo, ry, rz) => { const m = new THREE.Mesh(geo, mat); m.rotation.set(0, ry, rz); bow.add(m); };
    addLoop(big, 0.16, 0.24); addLoop(big, Math.PI - 0.16, 0.24);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.2 * L, 16, 12), mat); knot.scale.set(0.9, 1.25, 1.0); knot.position.y = 0.05 * L; bow.add(knot);
    for (const sx of [-1, 1]) {
      const hw = wr * 0.36, xa = sx * L * 0.1, xb = sx * L * 0.62, xc = sx * L * 0.95;
      bow.add(new THREE.Mesh(ribbon(16, (t) => {
        if (t < 0.5) { const u = t / 0.5; return [xa + (xb - xa) * u, top + 0.006 + 0.03 * L * Math.sin(Math.PI * u), 0.08 * L + (front - 0.08 * L) * u, hw, 0, 0]; }
        const u = (t - 0.5) / 0.5; return [xb + (xc - xb) * u, top + 0.006 - drop * u, front + 0.006 + 0.012 * Math.sin(Math.PI * u), hw, 0, 0];
      }, [0, hw * 1.1, 0]), mat));
    }
    bow.userData.lift = 0.1 * wr;
    return bow;
  }
  const tagMat = new THREE.MeshStandardMaterial({ map: paper('#fff3dc', (x) => { x.strokeStyle = '#c99a3a'; x.lineWidth = 10; x.strokeRect(16, 16, 224, 224); x.fillStyle = '#c99a3a'; x.save(); x.translate(128, 128); x.scale(0.62, 1); star4(x, 0, 0, 64); x.restore(); }, 1), roughness: 0.7, metalness: 0, emissive: 0x3a3226, emissiveIntensity: 0.5 });
  const innerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 1.1) });   // 拆开以后盒子里透出来的光
  const shadowGeo = new THREE.CircleGeometry(1, 28);
  const SHADOW_VS = 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const SHADOW_FS = 'uniform float uA; varying vec2 vP; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.01, smoothstep(1.0, 0.25, length(vP)) * 0.62 * uA); }';
  function makeGift(o) {
    const g = new THREE.Group(), base = new THREE.Group(), lid = new THREE.Group();
    const mBox = wrap(PAPERS[o.paper]), mRib = RIBBONS[o.rib]();
    const e = 0.008, r = 0.028, rw = Math.min(o.w, o.d) * 0.19, lh = o.h * 0.22, lw = o.w * 1.07, ld = o.d * 1.07;
    const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
    add(base, rbox(o.w, o.h, o.d, r), mBox);
    add(base, rbox(rw, o.h + e, o.d + e * 2, r + e), mRib);
    add(base, rbox(o.w + e * 2, o.h + e, rw, r + e), mRib);
    const tag = add(base, new THREE.BoxGeometry(o.w * 0.26, o.w * 0.17, 0.006), tagMat, o.w * 0.27, o.h * 0.34, o.d / 2 + 0.012); tag.rotation.z = -0.18;   // 挂在正面的一张小卡片
    const inner = add(base, new THREE.PlaneGeometry(o.w * 0.86, o.d * 0.86), innerMat, 0, o.h + e + 0.003, 0); inner.rotation.x = -Math.PI / 2; inner.visible = false;
    add(lid, rbox(lw, lh, ld, r), mBox, 0, -lh / 2, 0);
    add(lid, rbox(rw, lh + e, ld + e * 2, r + e), mRib, 0, -lh / 2, 0);
    add(lid, rbox(lw + e * 2, lh + e, rw, r + e), mRib, 0, -lh / 2, 0);
    const bow = makeBow(Math.min(o.w, o.d) * 0.4, mRib, ld / 2 + e, o.h * 0.42); bow.position.y = lh / 2 + e + bow.userData.lift; lid.add(bow);
    lid.position.y = o.h - lh * 0.2;                                                           // 盒盖套在盒身上，只高出一点
    g.add(base, lid); g.position.set(o.x, 0, o.z); g.rotation.y = o.ry; g.scale.setScalar(o.s); g.visible = false; scene.add(g);
    const shadow = new THREE.Mesh(shadowGeo, new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false, vertexShader: SHADOW_VS, fragmentShader: SHADOW_FS }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(o.x, 0.006, o.z); shadow.scale.setScalar(Math.max(o.w, o.d) * o.s * 0.98); shadow.renderOrder = 2; scene.add(shadow);
    return { ...o, g, base, lid, inner, shadow, lidY: lid.position.y, rad: Math.max(o.w, o.d, o.h) * 0.85, state: 'gone', t: 0, back: Infinity, popped: false, landed: false, lv: V3(0, 0, 0), la: V3(0, 0, 0), phase: rnd() * 6 };
  }
  const gifts = [
    makeGift({ kind: 'fire', paper: 'flakes', rib: 'gold', glow: GOLD, w: 0.62, h: 0.52, d: 0.62, x: -0.98, z: 1.24, ry: 0.35, s: 1 }),
    makeGift({ kind: 'aurora', paper: 'tartan', rib: 'cream', glow: ICE, w: 0.5, h: 0.7, d: 0.5, x: 0.12, z: 1.8, ry: -0.25, s: 1 }),
    makeGift({ kind: 'gold', paper: 'stars', rib: 'red', glow: GOLD, w: 0.72, h: 0.42, d: 0.58, x: 1.02, z: 1.18, ry: -0.5, s: 1 }),
  ];
  const mainGift = makeGift({ kind: 'main', paper: 'royal', rib: 'gold', glow: GOLD, w: 0.82, h: 0.66, d: 0.82, x: 0, z: 1.7, ry: 0.4, s: 1.4 });
  const allGifts = [...gifts, mainGift];
  const bounce = (k) => { const n = 7.5625, d = 2.75; if (k < 1 / d) return n * k * k; if (k < 2 / d) { k -= 1.5 / d; return n * k * k + 0.75; } if (k < 2.5 / d) { k -= 2.25 / d; return n * k * k + 0.9375; } k -= 2.625 / d; return n * k * k + 0.984375; };
  function resetGift(G) { G.lid.position.set(0, G.lidY, 0); G.lid.rotation.set(0, 0, 0); G.lid.scale.setScalar(1); G.base.scale.setScalar(1); G.g.scale.setScalar(G.s); G.g.rotation.z = 0; G.inner.visible = false; G.popped = false; G.landed = false; }
  function dropGift(G, delay = 0) { G.state = 'gone'; G.back = clock + delay; }
  function standGift(G) { resetGift(G); G.g.visible = true; G.g.position.y = 0; G.state = 'idle'; G.t = 0; }
  function openGift(G) { if (G.state !== 'idle') return false; G.state = 'open'; G.t = 0; G.popped = false; sfx.rustle(); return true; }

  // ---------- 礼物旁边的小摆设：拐杖糖和玻璃挂球（树亮了以后和礼物一起出现） ----------
  const SHARED = {};
  const props = new THREE.Group(); props.visible = false; scene.add(props);
  const propShadow = new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false, vertexShader: SHADOW_VS, fragmentShader: SHADOW_FS });
  const addProp = (obj, x, z, sr) => {
    obj.position.set(x, 0, z); props.add(obj);
    const sh = new THREE.Mesh(shadowGeo, propShadow); sh.rotation.x = -Math.PI / 2; sh.position.set(x, 0.005, z); sh.scale.setScalar(sr); sh.renderOrder = 2; scene.add(sh);
  };
  {
    const stripes = paper('#fbf6ee', (x) => { x.fillStyle = '#cf1226'; x.beginPath(); x.moveTo(0, 0); x.lineTo(110, 0); x.lineTo(256, 146); x.lineTo(256, 256); x.fill(); x.beginPath(); x.moveTo(0, 146); x.lineTo(110, 256); x.lineTo(0, 256); x.fill(); }, 9, 1);
    const caneMat = new THREE.MeshPhysicalMaterial({ map: stripes, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1, emissive: 0xffffff, emissiveMap: stripes, emissiveIntensity: 0.14 });
    SHARED.caneH = 0.5; SHARED.caneR = 0.085;
    const H = 0.5, R = 0.085, path = new THREE.CatmullRomCurve3([[0, -0.05], [0, H * 0.5], [0, H], [R * 0.3, H + R * 0.72], [R, H + R], [R * 1.7, H + R * 0.72], [R * 2, H], [R * 2, H - R * 0.6]].map((p) => V3(p[0], p[1], 0)));
    const caneGeo = new THREE.TubeGeometry(path, 56, 0.03, 10, false), tip = new THREE.SphereGeometry(0.03, 10, 8);
    SHARED.caneGeo = caneGeo; SHARED.caneTip = tip; SHARED.caneMat = caneMat;
    const cane = (x, z, ry, lean) => { const g = new THREE.Group(); g.add(new THREE.Mesh(caneGeo, caneMat)); const t = new THREE.Mesh(tip, caneMat); t.position.set(R * 2, H - R * 0.6, 0); g.add(t); g.rotation.set(0, ry, lean); addProp(g, x, z, 0.09); };
    cane(-1.46, 0.78, 0.2, 0.16); cane(0.52, 2.22, 2.7, 0.2);
    const capMat = new THREE.MeshPhysicalMaterial({ color: 0xe9c46a, metalness: 1, roughness: 0.3, envMapIntensity: 1.3, emissive: 0x5a4212, emissiveIntensity: 0.4 });
    SHARED.gold = capMat;
    const ballGeo = new THREE.SphereGeometry(1, 28, 20), capGeo = new THREE.CylinderGeometry(0.2, 0.24, 0.2, 14), loopGeo = new THREE.TorusGeometry(0.11, 0.028, 8, 16);
    const bauble = (x, z, r, color, tilt) => {
      const g = new THREE.Group(), b = new THREE.Group();
      const col = new THREE.Color(color);
      b.add(new THREE.Mesh(ballGeo, new THREE.MeshPhysicalMaterial({ color, metalness: 0.92, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.7, emissive: col, emissiveIntensity: 0.22 })));
      const cap = new THREE.Mesh(capGeo, capMat); cap.position.y = 1.02; b.add(cap);
      const lp = new THREE.Mesh(loopGeo, capMat); lp.position.y = 1.2; b.add(lp);
      b.scale.setScalar(r); b.position.y = r; b.rotation.set(tilt * 0.6, 0, tilt); g.add(b); addProp(g, x, z, r * 1.25);
    };
    bauble(-0.44, 2.12, 0.115, 0xc8102e, 0.5); bauble(0.8, 1.84, 0.1, 0xf2b632, -0.45); bauble(-1.28, 1.74, 0.09, 0xdfe6f2, 0.3); bauble(1.3, 1.72, 0.11, 0x0f7a4a, -0.6);
  }

  // ---------- 挂在树上的小挂件：圣诞帽、红鼻子麋鹿、拐杖糖。跟着树转，轻轻晃；星河散开时收起来，树聚回来再冒出来 ----------
  // 把几块零件拼成一个模型（每块可以挪位置、上颜色），一个挂件只画两三次
  function fuse(parts) {
    const pos = [], nor = [], col = [], m3 = new THREE.Matrix3(), v = V3(0, 0, 0);
    for (const [geo, m4, color] of parts) {
      const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal; m3.getNormalMatrix(m4);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m4); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i).applyMatrix3(m3).normalize(); nor.push(v.x, v.y, v.z);
        col.push(color.r, color.g, color.b);
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  }
  const TM = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));
  // 绒毛：把表面顺着法线推出一点点高低不平
  const fluff = (geo, amt) => {
    const P = geo.attributes.position, N = geo.attributes.normal;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), d = amt * (Math.sin(x * 37 + y * 19) * Math.sin(z * 31 + x * 13) + 0.6 * Math.sin(y * 53 + z * 41)); P.setXYZ(i, x + N.getX(i) * d, y + N.getY(i) * d, z + N.getZ(i) * d); }
    geo.computeVertexNormals(); return geo;
  };
  // 沿着一条线拉出一根粗细会变的管子（帽身、鹿角）
  const taper = (pts, rad, seg = 36, sides = 20) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => V3(p[0], p[1], p[2] || 0))), fr = curve.computeFrenetFrames(seg, false), pos = [], idx = [], p = V3(0, 0, 0);
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, c = curve.getPointAt(t), r = rad(t), n = fr.normals[i], b = fr.binormals[i];
      for (let j = 0; j <= sides; j++) { const a = (j / sides) * 6.2832; p.copy(c).addScaledVector(n, Math.cos(a) * r).addScaledVector(b, Math.sin(a) * r); pos.push(p.x, p.y, p.z); }
      if (i < seg) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j, d = a + sides + 1; idx.push(a, d, a + 1, a + 1, d, d + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const ORNS = [], ornTmp = V3(0, 0, 0);
  {
    const I4 = new THREE.Matrix4(), red = C(0xd4102a), white = C(0xf4f4f8), brown = C(0x8a5122), cream = C(0xe6c592), pink = C(0xf0a595), black = C(0x0b0806), gold = C(0xffffff);
    // 绒面的料子自己算明暗（不吃场景里的灯：挂件离树里那盏灯太近，会被照得发白）：一盏偏左上的主光、一点补光、边缘一圈绒光和树上映过来的暖光
    const cloth = new THREE.ShaderMaterial({
      uniforms: { uGlowCol: { value: new THREE.Color(1, 0.72, 0.42) } },
      vertexShader: 'attribute vec3 color; varying vec3 vC, vN, vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; vC = color; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform vec3 uGlowCol; varying vec3 vC, vN, vV;
        void main(){
          vec3 n = normalize(vN), v = normalize(vV);
          float key = max(dot(n, normalize(vec3(-0.35, 0.62, 0.7))), 0.0), fill = max(dot(n, normalize(vec3(0.65, -0.15, 0.5))), 0.0);
          float rim = pow(1.0 - max(dot(n, v), 0.0), 2.4), lum = dot(vC, vec3(0.3, 0.5, 0.2));
          vec3 c = vC * (0.16 + 0.78 * key + 0.2 * fill) * 0.92;
          c += mix(vC, vec3(1.0), 0.35) * rim * (0.12 + 0.3 * lum);
          c += uGlowCol * rim * 0.22;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    SHARED.cloth = cloth;
    const noseMat = new THREE.MeshPhysicalMaterial({ color: 0xe1102a, roughness: 0.1, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.6, emissive: new THREE.Color(1, 0.05, 0.09), emissiveIntensity: 0.7 });
    const loop = new THREE.TorusGeometry(0.075, 0.018, 8, 20);
    // 圣诞帽：红绒的帽身弯向一边、帽尖垂下来，一圈白毛边，尖上一个毛球
    const tipAt = [0.78, 0.5];
    const hatGeo = fuse([
      [taper([[0, 0], [0, 0.42], [0.1, 0.82], [0.36, 1.06], [0.62, 0.98], [0.76, 0.72], tipAt], (t) => 0.47 * Math.pow(1 - t, 0.9) + 0.05), I4, red],
      [fluff(new THREE.TorusGeometry(0.47, 0.155, 16, 40), 0.022), TM(0, 0.03, 0, 1, 1, 0.92, Math.PI / 2), white],
      [fluff(new THREE.SphereGeometry(0.16, 20, 16), 0.02), TM(tipAt[0], tipAt[1] - 0.06, 0), white],
    ]);
    hatGeo.translate(-0.36, -1.14, 0);
    const hatLoop = fuse([[loop, TM(0, 0.05, 0, 1.3), gold]]);
    // 麋鹿：圆脑袋、浅色的嘴、会发光的红鼻子、黑眼睛、两只耳朵、一对金色的角，脖子上一圈红围脖，挂着一个小铃铛
    const antler = (sx) => [
      [taper([[sx * 0.16, 0.38], [sx * 0.27, 0.66], [sx * 0.43, 0.9, 0.02], [sx * 0.5, 1.2, 0.03]], (t) => 0.058 - 0.022 * t, 16, 10), I4, gold],
      [taper([[sx * 0.27, 0.66], [sx * 0.13, 0.86, 0.03], [sx * 0.1, 1.04, 0.04]], (t) => 0.046 - 0.016 * t, 10, 10), I4, gold],
      [taper([[sx * 0.42, 0.88], [sx * 0.64, 0.98, 0.02], [sx * 0.76, 1.14, 0.03]], (t) => 0.044 - 0.014 * t, 10, 10), I4, gold],
      [new THREE.SphereGeometry(0.036, 10, 8), TM(sx * 0.5, 1.2, 0.03), gold], [new THREE.SphereGeometry(0.03, 10, 8), TM(sx * 0.1, 1.04, 0.04), gold], [new THREE.SphereGeometry(0.03, 10, 8), TM(sx * 0.76, 1.14, 0.03), gold],
    ];
    const sph = new THREE.SphereGeometry(1, 32, 24), sphS = new THREE.SphereGeometry(1, 16, 12);
    const deerGeo = fuse([
      [sph, TM(0, 0, 0, 0.5, 0.47, 0.45), brown],
      [sph, TM(0, -0.15, 0.3, 0.31, 0.25, 0.3), cream],
      [sphS, TM(-0.19, 0.1, 0.385, 0.07, 0.085, 0.06), black], [sphS, TM(0.19, 0.1, 0.385, 0.07, 0.085, 0.06), black],
      [sphS, TM(-0.17, 0.135, 0.435, 0.024), white], [sphS, TM(0.21, 0.135, 0.435, 0.024), white],
      [sphS, TM(-0.47, 0.27, -0.02, 0.2, 0.11, 0.06, 0, 0, 0.62), brown], [sphS, TM(0.47, 0.27, -0.02, 0.2, 0.11, 0.06, 0, 0, -0.62), brown],
      [sphS, TM(-0.47, 0.27, 0.025, 0.13, 0.06, 0.03, 0, 0, 0.62), pink], [sphS, TM(0.47, 0.27, 0.025, 0.13, 0.06, 0.03, 0, 0, -0.62), pink],
      [sphS, TM(-0.29, -0.1, 0.33, 0.085, 0.06, 0.03, 0, -0.5, 0), pink], [sphS, TM(0.29, -0.1, 0.33, 0.085, 0.06, 0.03, 0, 0.5, 0), pink],
      [new THREE.TorusGeometry(0.33, 0.085, 12, 32), TM(0, -0.4, 0.02, 1, 1, 1, Math.PI / 2), red],
    ]);
    const deerGold = fuse([...antler(-1), ...antler(1), [sphS, TM(0, -0.56, 0.3, 0.1), gold], [loop, TM(0, 0.52, 0, 1.3), gold]]);
    const noseGeo = new THREE.SphereGeometry(0.135, 20, 16); noseGeo.translate(0, -0.1, 0.6);
    for (const g of [deerGeo, deerGold, noseGeo]) g.translate(0, -0.62, 0);
    const caneGeo2 = fuse([[SHARED.caneGeo, I4, white], [SHARED.caneTip, TM(SHARED.caneR * 2, SHARED.caneH - SHARED.caneR * 0.6, 0), white]]);
    { const U = [], g0 = SHARED.caneGeo.toNonIndexed().attributes.uv, g1 = SHARED.caneTip.toNonIndexed().attributes.uv; for (let i = 0; i < g0.count; i++) U.push(g0.getX(i), g0.getY(i)); for (let i = 0; i < g1.count; i++) U.push(g1.getX(i), g1.getY(i)); caneGeo2.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); caneGeo2.deleteAttribute('color'); }
    caneGeo2.translate(-SHARED.caneR, -(SHARED.caneH + SHARED.caneR), 0);
    const make = { hat: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(hatGeo, cloth), new THREE.Mesh(hatLoop, SHARED.gold)); return [g, 0.27, 0.16]; },
      deer: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(deerGeo, cloth), new THREE.Mesh(deerGold, SHARED.gold), new THREE.Mesh(noseGeo, noseMat)); return [g, 0.235, 0.15]; },
      cane: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(caneGeo2, SHARED.caneMat)); return [g, 0.82, 0.22]; } };
    // 每层枝头挂几个，插在挂球之间，三种轮着来
    const SLOTS = [[0, 0.5], [0, 2.5], [0, 4.5], [0, 6.5], [1, 1.5], [1, 3.5], [1, 5.5], [1, 7.5], [2, 0.5], [2, 3.5], [2, 6.5], [3, 1.5], [3, 4.5], [3, 7.5], [4, 2.5], [4, 6.5]], KINDS = ['hat', 'deer', 'cane'];
    SLOTS.forEach(([tier, k], i) => {
      const kind = KINDS[(i + tier) % 3], [g, sc, mid] = make[kind](), h = (tier + 0.1) / TIERS, sw = new THREE.Group();
      sw.add(g); sw.scale.setScalar(0.0001); sw.visible = false; scene.add(sw);
      ORNS.push({ sw, kind, h, a0: (k / 8) * 6.2832 + tier * 0.9, rr: radiusAt(h) * 0.99 + 0.04, y: TREE_Y + h * TREE_H - 0.07 - (1 - h) * 0.1, sc, mid: mid * (kind === 'cane' ? 1 : 1), t0: Infinity, said: true, kick: 0, ph: rnd() * 6.2832, x: 0, z: 0, vis: 0 });
    });
  }
  // 挂件一个个冒出来（从树脚到树顶），每个“叮”一声、闪一下
  function hangAll(delay) { ORNS.forEach((o, i) => { o.t0 = clock + delay + i * 0.085; o.said = false; }); }
  function updateOrns(dt) {
    const show = clamp(1.45 - Math.max(S.scatter, S.shape) * 3.2, 0, 1);
    for (let i = 0; i < ORNS.length; i++) {
      const o = ORNS[i], k = clamp((clock - o.t0) / 0.5, 0, 1);
      if (k <= 0 || show <= 0) { if (o.sw.visible) o.sw.visible = false; o.vis = 0; continue; }
      const ang = o.a0 - S.spin - S.twist * (o.h - 0.35), rr = o.rr * (1 + Math.abs(S.twist) * 0.14 * (1 - o.h));
      o.x = Math.cos(ang) * rr; o.z = Math.sin(ang) * rr;
      if (!o.said) { o.said = true; o.kick = 1; sparkle(o.x, o.y - o.mid, o.z, 9, 0.8, WHITE, 0.05); bell(SCALE[3 + ((i * 2) % 9)], 0, 0.04, 0.9); }
      o.kick = approach(o.kick, 0, 2.4, dt);
      const back = 1 + 2.2 * Math.pow(1 - k, 2) * Math.sin(k * 9.4);                                // 冒出来的时候弹两下
      const front = clamp((o.z / rr + 0.42) / 0.3, 0, 1) * show;
      if (front <= 0) { if (o.sw.visible) o.sw.visible = false; o.vis = 0; continue; }
      o.vis = front; o.sw.visible = true; o.sw.position.set(o.x, o.y, o.z); o.sw.scale.setScalar(Math.max(0.0001, o.sc * k * back * front));
      o.sw.rotation.set(-S.twist * 0.55 + Math.sin(clock * 1.3 + o.ph) * 0.045, Math.PI / 2 - ang, Math.sin(clock * 1.7 + o.ph * 1.7) * 0.07 + o.kick * 0.55 * Math.sin(clock * 15 + o.ph), 'YXZ');
    }
  }
  // 手指点到哪个挂件：它晃一晃、响一声铃
  function pokeOrn() {
    let best = null, bd = 1e9;
    for (const o of ORNS) { if (o.vis < 0.9) continue; ornTmp.set(o.x, o.y - o.mid, o.z); const d2 = ray.ray.distanceSqToPoint(ornTmp), dz = ornTmp.distanceToSquared(ray.ray.origin); if (d2 < 0.035 && dz < bd) { bd = dz; best = o; } }
    if (!best) return false;
    best.kick = 1; sparkle(best.x, best.y - best.mid, best.z, 16, 1.1, best.kind === 'deer' ? C(0xff5a4a) : GOLD, 0.055); sfx.sleighOne(); S.boost = Math.max(S.boost, 0.15);
    return true;
  }

  // 三种礼物各自的特效，返回值是多少秒以后盒子再掉回来
  function fxFire(x, y, z) {
    const show = [[0, 'ball'], [0.45, 'ring'], [0.9, 'ball'], [1.5, 'heart'], [2.1, 'star'], [2.7, 'willow'], [3.5, 'ball'], [3.62, 'ring'], [3.75, 'willow'], [3.9, 'ball']], k0 = Math.floor(rnd() * 7);
    show.forEach(([d, kind], i) => after(d, () => rocket(x, y, z, k0 + i, kind)));
    after(3.3, () => { for (const gx of [-1.5, -0.75, 0, 0.75, 1.5]) fountain(gx * (view.wide ? 1 : Math.min(1, view.halfW / 1.9)), 0.05, 0.35, 1.5, 2, 0.35, 0.62); sfx.whoosh(); });   // 收尾：树前一排小喷泉
    return 6.6;
  }
  function fxAurora() {
    S.auroraTo = 1; S.fxTheme = 1; S.snowTo = 3.6; sfx.shimmer(); sfx.wind();
    after(6.4, () => { S.auroraTo = 0; S.fxTheme = -1; S.snowTo = 1; });
    helix(3.2, ICE);
    after(3.2, () => { sparkle(0, STAR_Y, 0, 70, 2.4, ICE, 0.09); S.boost = Math.max(S.boost, 0.8); sfx.glitter(); });
    return 7.4;
  }
  function fxGold(x, y, z) {
    fountain(x, y, z, 2.2, phone ? 4 : 6); sfx.rise();
    after(0.3, () => { S.fxScatter = true; sfx.whoosh(); });
    after(1.5, () => { if (setText(TXT.merry)) { S.shape = S.shapeTo = 1; } S.fxScatter = false; sfx.fall(); });   // 星河聚成“圣诞快乐”
    after(4.7, () => { S.shapeTo = 0; sfx.whoosh(); });                                                              // 再变回树
    after(5.7, () => { sparkle(0, STAR_Y, 0, 60, 2.2, GOLD, 0.09); S.boost = Math.max(S.boost, 0.9); sfx.glitter(); });
    return 7.2;
  }
  // 朋友拆开那份礼物：喷金 → 满天的光点先拼出他的名字 → 亮出祝福 → 名字变成树 → 烟花 → 三个小礼物掉下来
  function fxReveal(x, y, z) {
    fountain(x, y, z, 1.25, phone ? 5 : 7);   // 喷泉早点收，好让光点拼出的名字看得清
    after(0.45, () => { S.sealed = false; S.litTo = 1; sfx.whoosh(); sfx.rise(); });
    after(1.5, () => hooks.reveal());
    after(3.6, () => { S.shapeTo = 0; sfx.whoosh(); sweepUp(0.35, 1.1); });
    [[2.4, 'ball'], [2.9, 'heart'], [3.5, 'ring'], [4.3, 'star'], [4.9, 'willow'], [5.4, 'ball'], [5.5, 'heart']].forEach(([d, kind], i) => after(d, () => rocket((rnd() - 0.5) * 1.6, 0.4, 1.2, i, kind)));
    after(6.0, () => { S.propsTo = 1; });
    gifts.forEach((G, i) => after(6.2 + i * 0.3, () => dropGift(G)));
  }
  function pop(G) {
    const x = G.g.position.x, y = G.s * (G.h + 0.05), z = G.g.position.z;
    G.lv.set((rnd() - 0.5) * 2.8, 5.4 + rnd(), 0.6 + rnd() * 0.8); G.la.set((rnd() - 0.5) * 12, (rnd() - 0.5) * 6, (rnd() - 0.5) * 12);
    G.inner.visible = true;
    sparkle(x, y, z, 80, 2.8, GOLD, 0.08); confetti(x, y, z, phone ? 46 : 70); lightBurst(x, z, G.glow);
    S.boost = Math.max(S.boost, 0.5); sfx.pop();
    if (G.kind === 'main') { fxReveal(x, y, z); G.back = Infinity; return; }
    G.back = clock + (G.kind === 'fire' ? fxFire(x, y, z) : G.kind === 'aurora' ? fxAurora() : fxGold(x, y, z));
  }
  function updateGift(G, dt) {
    G.t += dt;
    const t = G.t;
    if (G.state === 'idle') {
      const hop = Math.pow(Math.max(0, Math.sin((clock + G.phase) * 1.1)), 24);                   // 隔几秒蹦一下，招人点
      G.g.position.y = hop * 0.12 * G.s; G.g.rotation.z = Math.sin(clock * 2.1 + G.phase) * 0.02 + hop * 0.07 * Math.sin(clock * 34);
      G.shadow.material.uniforms.uA.value = 1 - hop * 0.4;
      if (rnd() < dt * 0.9) emit(G.g.position.x + (rnd() - 0.5) * G.w * G.s, G.s * (G.h * (0.75 + rnd() * 0.6)), G.g.position.z + (rnd() - 0.2) * G.d * G.s * 0.6, 0, 0.08, 0, 0.45 + rnd() * 0.3, 0.07, WHITE, 2.4, 0, 0);   // 盒子上偶尔闪一下
    } else if (G.state === 'open') {
      if (t < 0.34) {
        const k = t / 0.34;
        G.g.rotation.z = Math.sin(t * 70) * 0.09 * k; G.g.scale.set(G.s * (1 + 0.08 * k), G.s * (1 - 0.1 * k), G.s * (1 + 0.08 * k)); G.g.position.y = 0;
      } else {
        if (!G.popped) { G.popped = true; G.g.rotation.z = 0; G.g.scale.setScalar(G.s); pop(G); }
        const u = t - 0.34, sc = u < 0.25 ? 1 + 0.18 * Math.sin((u / 0.25) * Math.PI) : u < 1 ? 1 : Math.max(0, 1 - (u - 1) / 0.45);
        G.base.scale.setScalar(Math.max(0.0001, sc));
        G.lv.y -= 9.5 * dt; G.lid.position.addScaledVector(G.lv, dt);
        G.lid.rotation.x += G.la.x * dt; G.lid.rotation.y += G.la.y * dt; G.lid.rotation.z += G.la.z * dt;
        G.lid.scale.setScalar(Math.max(0.0001, u < 1.1 ? 1 : 1 - (u - 1.1) / 0.4));
        G.shadow.material.uniforms.uA.value = Math.min(1, sc);
        if (u > 1.6) { G.state = 'gone'; G.g.visible = false; G.shadow.material.uniforms.uA.value = 0; }
      }
    } else if (G.state === 'gone') {
      if (clock >= G.back) { resetGift(G); G.g.visible = true; G.state = 'drop'; G.t = 0; G.g.position.y = 5; }
    } else if (G.state === 'drop') {
      const k = Math.min(1, t / 0.75), b = bounce(k);
      G.g.position.y = 4.6 * (1 - b);
      G.shadow.material.uniforms.uA.value = b;
      if (!G.landed && k > 0.36) { G.landed = true; sparkle(G.g.position.x, 0.05, G.g.position.z, 18, 0.9, WHITE, 0.05); sfx.thud(); }
      if (k >= 1) { G.state = 'idle'; G.t = 0; }
    }
  }

  // ---------- 树的几种反应 ----------
  // 灯从树脚亮到树顶（delay 秒以后开始，用 dur 秒），到顶的那一下点亮树顶的星
  function sweepUp(delay, dur) { S.starTo = 0; S.sweep = 0; S.sweepOn = false; after(delay, () => { S.sweep = 0; S.sweepRate = 1.3 / dur; S.sweepOn = true; helix(dur, GOLD); }); }
  function igniteStar() {
    S.starTo = 1; S.punch = 1; S.wave = 0; skyMat.uniforms.uWaveCol.value.setRGB(1, 0.84, 0.56);
    sparkle(0, STAR_Y, 0, 110, 2.8, GOLD, 0.09); S.boost = Math.max(S.boost, 1); lightBurst(0, 0, GOLD, false); sfx.glitter(); bell(SCALE[9], 0, 0.1, 2.4); bell(SCALE[12], 0.06, 0.07, 2.4);
    hangAll(0.12);
    hooks.star();
  }
  // 点亮：星河收拢成树，灯从树脚一层层亮上去，两股金光跟着盘到树顶，树顶的星“叮”地亮起来、一圈光荡开，挂件一个个冒出来，放几朵烟花，礼物掉下来
  function light() {
    if (S.started) return false;
    S.started = true; S.sealed = false; S.litTo = 1; sfx.lightUp();
    sweepUp(0.55, 1.35);
    after(2.15, () => rocket(-0.6, 0.4, 1.2, 0, 'star')); after(2.5, () => rocket(0.6, 0.4, 1.2, 3, 'heart')); after(2.9, () => rocket(0, 0.4, 1.2, 1, 'ring'));
    after(2.1, () => { S.propsTo = 1; });
    gifts.forEach((G, i) => dropGift(G, 2.3 + i * 0.3));
    hooks.lit();
    return true;
  }
  function ripple(p, h) { treeMat.uniforms.uRipO.value.copy(p); S.ripT = 0; sparkle(p.x, p.y, p.z + 0.1, 14, 1.1, GOLD, 0.055); sfx.note(h); S.boost = Math.max(S.boost, 0.2); }
  function nextTheme() {
    S.theme = (S.theme + 1) % THEMES.length; sparkle(0, STAR_Y, 0, 90, 2.8, WHITE, 0.09); S.boost = Math.max(S.boost, 1.1); S.punch = 0.8; lightBurst(0, 0, WHITE); sfx.theme();
    const L = THEMES[S.theme].light; S.wave = 0; skyMat.uniforms.uWaveCol.value.setRGB(0.5 + 0.5 * L[0], 0.5 + 0.5 * L[1], 0.5 + 0.5 * L[2]);
  }
  function shake() { if (S.sealed) return; S.shake = 1; S.snowTo = 4; S.boost = Math.max(S.boost, 0.6); sfx.sleigh(); after(2.2, () => { if (S.auroraTo < 0.5) S.snowTo = 1; }); }

  // ---------- 后期：亮部提取 → 四级模糊 → 合成（和首页是同一套），外加特效光点那张带尾巴的图 ----------
  const rtScene = new THREE.WebGLRenderTarget(4, 4, { type: texType, samples: 4 });
  let trailA = new THREE.WebGLRenderTarget(4, 4, { type: texType, depthBuffer: false }), trailB = new THREE.WebGLRenderTarget(4, 4, { type: texType, depthBuffer: false });
  const levels = [0, 1, 2, 3].map(() => ({ a: new THREE.WebGLRenderTarget(4, 4, { type: texType, depthBuffer: false }), b: new THREE.WebGLRenderTarget(4, 4, { type: texType, depthBuffer: false }), w: 4, h: 4 }));
  const fsMesh = new THREE.Mesh(fsTri, null); fsMesh.frustumCulled = false;
  const fsScene = new THREE.Scene(); fsScene.add(fsMesh);
  const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const mk = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false });
  const mBright = mk({ t: { value: null }, f: { value: null }, uT: { value: hdr ? 0.9 : 0.7 } }, 'uniform sampler2D t, f; uniform float uT; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb + texture2D(f, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(min(c, vec3(12.0)) * smoothstep(uT, uT + 0.8, l), 1.0); }');
  const mCopy = mk({ t: { value: null } }, 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }');
  const mDecay = mk({ t: { value: null }, uK: { value: 0.9 } }, 'uniform sampler2D t; uniform float uK; varying vec2 vUv; void main(){ gl_FragColor = vec4(max(texture2D(t, vUv).rgb * uK - 0.004, 0.0), 1.0); }');
  const mBlur = mk({ t: { value: null }, uDir: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 uDir; varying vec2 vUv;
    void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227027;
      c += (texture2D(t, vUv + uDir * 1.384615).rgb + texture2D(t, vUv - uDir * 1.384615).rgb) * 0.316216;
      c += (texture2D(t, vUv + uDir * 3.230769).rgb + texture2D(t, vUv - uDir * 3.230769).rgb) * 0.070270;
      gl_FragColor = vec4(c, 1.0); }`);
  const mFinal = mk({ t: { value: null }, f: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null }, x1: { value: new THREE.Vector2() }, x2: { value: new THREE.Vector2() }, x3: { value: new THREE.Vector2() }, uBloom: { value: hdr ? 0.125 : 0.28 } }, `uniform sampler2D t, f, b0, b1, b2, b3; uniform vec2 x1, x2, x3; uniform float uBloom; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    vec3 soft(sampler2D s, vec2 px){ return (texture2D(s, vUv + px * vec2(-0.5, -0.5)).rgb + texture2D(s, vUv + px * vec2(0.5, -0.5)).rgb + texture2D(s, vUv + px * vec2(-0.5, 0.5)).rgb + texture2D(s, vUv + px * vec2(0.5, 0.5)).rgb) * 0.25; }
    void main(){ vec3 c = texture2D(t, vUv).rgb + texture2D(f, vUv).rgb;
      c += (texture2D(b0, vUv).rgb * 0.7 + soft(b1, x1) * 0.9 + soft(b2, x2) + soft(b3, x3) * 0.95) * uBloom;
      c *= mix(1.0, 0.5, smoothstep(0.35, 0.98, distance(vUv, vec2(0.5))));
      c = pow(aces(c), vec3(1.0 / 2.2));
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      gl_FragColor = vec4(c, 1.0); }`);
  const bloom0 = mFinal.uniforms.uBloom.value;
  const pass = (mat, target) => { fsMesh.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); };

  // ---------- 布局 ----------
  let W = 0, H = 0, quality = 1;
  function resize() {
    W = innerWidth; H = innerHeight; if (!W || !H) return;
    const pr = Math.min(devicePixelRatio || 1, phone ? 1.5 : 1.75) * quality, aspect = W / H;
    renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
    let w = Math.floor(W * pr), h = Math.floor(H * pr); rtScene.setSize(w, h); trailA.setSize(w, h); trailB.setSize(w, h);
    const px = (h / 2) / TAN; treeMat.uniforms.uPx.value = px; snowMat.uniforms.uPx.value = px; burstMat.uniforms.uPx.value = px; bokehMat.uniforms.uPx.value = px; pineMat.uniforms.uPx.value = px;
    for (const L of levels) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); L.a.setSize(w, h); L.b.setSize(w, h); L.w = w; L.h = h; }
    mFinal.uniforms.x1.value.set(1 / levels[1].w, 1 / levels[1].h); mFinal.uniforms.x2.value.set(1 / levels[2].w, 1 / levels[2].h); mFinal.uniforms.x3.value.set(1 / levels[3].w, 1 / levels[3].h);
    camera.aspect = aspect; camera.updateProjectionMatrix();
    skyMat.uniforms.uAspect.value = aspect; treeMat.uniforms.uAspect.value = aspect;
    fit();
  }
  // 镜头摆在哪：窄屏上树和礼物放进“标题下面、按钮上面”那一段；宽屏上字在左、树在右，树用整个高度
  const heroEl = $('.x-hero'), actionsEl = $('.x-actions'), wideMq = matchMedia('(min-width: 900px) and (min-aspect-ratio: 23/20)');
  function fit() {
    if (!W || !H) return;
    const wide = wideMq.matches;
    const full = wide && S.immersive;                                                             // 手势模式：字都收起来，树放在正中
    const top = full ? H * 0.09 : wide ? H * 0.045 : heroEl.getBoundingClientRect().bottom - 4, bottom = full ? H * 0.9 : wide ? H * 0.975 : actionsEl.getBoundingClientRect().top;
    const band = Math.max(180, bottom - top), sceneH = TREE_H + 0.98, sceneW = wide ? 4.3 : 3.35, usableW = full ? W * 0.8 : wide ? W * 0.5 : W;
    view.distTo = Math.max((sceneH * H) / (2 * TAN * band), (sceneW * H) / (2 * TAN * usableW));
    const ppu = H / (2 * view.distTo * TAN);
    view.lookTo = TREE_Y + TREE_H * 0.46 - (H / 2 - (top + bottom) / 2) / ppu;
    view.cxTo = full ? 0 : wide ? -(W * 0.22) / ppu : 0;
    view.wide = wide; view.zoomMax = clamp(view.distTo / 4.4, 1.3, 2.8);
    treeMat.uniforms.uGal.value = clamp((view.distTo * TAN * (W / H)) / 3.1, 0.56, 1.1); S.tilt0 = wide ? 0.72 : 0.95; treeMat.uniforms.uRoll.value = full ? 0.12 : wide ? 0.2 : 0.42;
    if (!view.dist) { view.dist = view.distTo; view.lookY = view.lookTo; view.cx = view.cxTo; view.halfW = view.dist * TAN * (W / H); }
  }

  // ---------- 手指和鼠标 ----------
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, nx: 9, ny: 9, on: false, down: false, id: -1, sx: 0, sy: 0, lx: 0, ly: 0, moved: false, timer: 0 };
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = V3(0, 0, 0), hit = V3(0, 0, 0);
  const aim = (cx, cy) => { v2.set((cx / W) * 2 - 1, -(cy / H) * 2 + 1); ray.setFromCamera(v2, camera); };
  function pick(cx, cy) {
    aim(cx, cy);
    let best = null, bd2 = 1e9;
    for (const G of allGifts) {
      if (G.state !== 'idle') continue;
      v3.set(G.g.position.x, G.s * G.h * 0.6, G.g.position.z);
      const r = G.s * G.rad, d2 = ray.ray.distanceSqToPoint(v3);
      if (d2 < r * r && d2 < bd2) { bd2 = d2; best = G; }
    }
    return best;
  }
  // 这一下点在树上的什么地方：沿着视线走，找离树的中轴最近的那一点
  function treeHit() {
    const o = ray.ray.origin, d = ray.ray.direction, den = d.x * d.x + d.z * d.z; if (den < 1e-6) return null;
    const t = -(o.x * d.x + o.z * d.z) / den; if (t <= 0) return null;
    hit.set(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
    const h = (hit.y - TREE_Y) / TREE_H, rr = Math.hypot(hit.x, hit.z);
    if (h < -0.02 || h > 1.12) return null;
    if (h > 0.97) return rr < 0.36 ? { star: true } : null;
    if (rr > TREE_R * (1 - h) + 0.14) return null;
    const back = Math.sqrt(Math.max(0, Math.pow(TREE_R * (1 - h), 2) - rr * rr));                 // 往镜头这边退到树的表面
    hit.addScaledVector(d, -back);
    return { h: clamp(h, 0, 1) };
  }
  function tap(cx, cy) {
    if (!S.started) { startMusic(); light(); return; }
    const G = pick(cx, cy);
    if (G) { if (openGift(G) && G.kind === 'main') { startMusic(); hooks.opened(); } return; }
    if (!S.sealed && S.scatter < 0.3 && S.shape < 0.3) {
      if (pokeOrn()) return;
      const T = treeHit();
      if (T && T.star) { nextTheme(); return; }
      if (T) { ripple(hit, T.h); return; }
    }
    const o = ray.ray.origin, d = ray.ray.direction, k = (1.2 - o.z) / d.z;                       // 点在空白处：那里冒一小撮星光
    if (k > 0) { sparkle(o.x + d.x * k, o.y + d.y * k, 1.2, 22, 1.3, GOLD, 0.06); sfx.tick(); S.boost = Math.max(S.boost, 0.25); }
  }
  const focusAt = (cy) => { aim(W / 2, cy); const o = ray.ray.origin, d = ray.ray.direction, k = -o.z / d.z; S.focusTo = clamp(o.y + d.y * k, 0.4, STAR_Y); };
  const fingers = new Map(); let pinch = null;
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('wheel', (e) => {
    if (!S.started || S.sealed) return;
    e.preventDefault(); if (S.zoomTo <= 1.001) focusAt(e.clientY);
    S.zoomTo = clamp(S.zoomTo * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0014)), 1, view.zoomMax);
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2 && S.started && !S.sealed) {                                           // 第二根手指落下：改成放大缩小，不算点、不算按住
        pinch = { d0: Math.max(30, spread()), z0: S.zoomTo }; ptr.moved = true; S.hold = false; clearTimeout(ptr.timer);
        const [a, b] = [...fingers.values()]; if (S.zoomTo <= 1.001) focusAt((a.y + b.y) / 2);
      }
    }
    if (ptr.down) return;
    ptr.down = true; ptr.id = e.pointerId; ptr.sx = ptr.lx = e.clientX; ptr.sy = ptr.ly = e.clientY; ptr.moved = false;
    ptr.nx = (e.clientX / W) * 2 - 1; ptr.ny = -(e.clientY / H) * 2 + 1; ptr.on = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    audio();
    clearTimeout(ptr.timer);
    ptr.timer = setTimeout(() => { if (ptr.down && !ptr.moved && !S.sealed && S.started) { S.hold = true; sfx.whoosh(); } }, 260);
  });
  addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) { const p = fingers.get(e.pointerId); p.x = e.clientX; p.y = e.clientY; if (pinch && fingers.size === 2) { S.zoomTo = clamp(pinch.z0 * spread() / pinch.d0, 1, view.zoomMax); return; } }
    if (e.pointerType === 'mouse' && S.zoomTo > 1.001 && !ptr.down) focusAt(e.clientY);
    if (e.pointerType === 'mouse') { ptr.tx = (e.clientX / W) * 2 - 1; ptr.ty = (e.clientY / H) * 2 - 1; }
    if (e.pointerType === 'mouse' || (ptr.down && e.pointerId === ptr.id)) { ptr.nx = (e.clientX / W) * 2 - 1; ptr.ny = -(e.clientY / H) * 2 + 1; ptr.on = true; }
    if (!ptr.down || e.pointerId !== ptr.id) return;
    const dx = e.clientX - ptr.lx, dy = e.clientY - ptr.ly;
    if (!ptr.moved && Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy) > 9) { ptr.moved = true; if (!S.hold) clearTimeout(ptr.timer); }
    if (ptr.moved) {
      S.spin += dx * 0.008; S.spinVel = S.spinVel * 0.6 + ((dx * 0.008) / 0.016) * 0.4;
      if (S.started && Math.hypot(dx, dy) > 3) {                                                  // 指尖拖出一串星尘
        aim(e.clientX, e.clientY); const o = ray.ray.origin, d = ray.ray.direction, k = (1.9 - o.z) / d.z;
        if (k > 0) for (let j = 0; j < 2; j++) emit(o.x + d.x * k + (rnd() - 0.5) * 0.06, o.y + d.y * k + (rnd() - 0.5) * 0.06, 1.9, (rnd() - 0.5) * 0.5, 0.1 + rnd() * 0.4, (rnd() - 0.5) * 0.3, 0.6 + rnd() * 0.5, 0.05 + rnd() * 0.04, rnd() < 0.4 ? WHITE : GOLD, 2.6, 1.6, -0.9);
      }
    }
    ptr.lx = e.clientX; ptr.ly = e.clientY;
  }, { passive: true });
  const release = (e, cancelled) => {
    fingers.delete(e.pointerId); if (fingers.size < 2) pinch = null;
    if (!ptr.down || e.pointerId !== ptr.id) return;
    ptr.down = false; clearTimeout(ptr.timer);
    if (e.pointerType !== 'mouse') ptr.on = false;
    if (S.hold) S.hold = false; else if (!ptr.moved && !cancelled) tap(e.clientX, e.clientY);
  };
  addEventListener('pointerup', (e) => release(e, false));
  addEventListener('pointercancel', (e) => release(e, true));
  document.addEventListener('pointerleave', () => { ptr.on = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('deviceorientation', (e) => { if (e.gamma == null || e.beta == null) return; ptr.tx = clamp(e.gamma / 28, -1, 1); ptr.ty = clamp((e.beta - 45) / 35, -1, 1); }, { passive: true });
  let lastAcc = null, lastShake = -9;
  addEventListener('devicemotion', (e) => {                                                       // 摇一摇：一阵大雪
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    if (lastAcc && Math.abs(a.x - lastAcc.x) + Math.abs(a.y - lastAcc.y) + Math.abs(a.z - lastAcc.z) > 28 && clock - lastShake > 1.4) { lastShake = clock; shake(); }
    lastAcc = { x: a.x, y: a.y, z: a.z };
  }, { passive: true });

  // ---------- 手势（电脑摄像头，xmas-hand.js 把手上 21 个关节的位置送过来）----------
  // 画面里不显示摄像头拍到的东西，只画一只光点连成的“星座手”：关节是亮点，骨头是一串小点，指尖拖着星尘。
  //   伸出食指：指到哪，哪里的光点被拨开、变亮；手往哪边挥，树往哪边转
  //   捏合（拇指和食指碰在一起）：等于点一下——拆礼物、敲挂件、换灯光；捏住了左右拖，转树
  //   张开手掌：整棵树散成星河，星河跟着手掌倾斜；握拳：星河聚回圣诞树
  //   握拳再猛地张开：从手心放出一朵烟花；来回挥手：一阵大雪
  //   两只手一起伸出来：拉开是放大，合拢是缩小
  const HB = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
  const HZ = 2.5, HSEG = HB.length * 2 + 1, HJ = 42;                                             // 两只手的骨头，加上两手之间的一条线；两只手的关节
  const lp = new Float32Array(HSEG * 12), luv = new Float32Array(HSEG * 8), la = new Float32Array(HSEG * 4), lidx = [];
  for (let i = 0; i < HSEG; i++) { luv.set([-1, 0, 1, 0, -1, 1, 1, 1], i * 8); const b = i * 4; lidx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
  const lineGeo = new THREE.BufferGeometry(), lPos = new THREE.BufferAttribute(lp, 3), lA = new THREE.BufferAttribute(la, 1);
  lPos.setUsage(THREE.DynamicDrawUsage); lA.setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute('position', lPos); lineGeo.setAttribute('aUv', new THREE.BufferAttribute(luv, 2)); lineGeo.setAttribute('aA', lA); lineGeo.setIndex(lidx);
  const lineMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 } },
    vertexShader: 'attribute vec2 aUv; attribute float aA; varying vec2 vUv; varying float vA; void main(){ vUv = aUv; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT; varying vec2 vUv; varying float vA;
      void main(){
        float x = vUv.x, core = exp(-x * x * 16.0), halo = exp(-x * x * 2.4) * 0.2;
        vec3 c = vA > 0.0 ? mix(vec3(0.3, 0.78, 1.0), vec3(1.0), core * 0.6) * (core * 1.7 + halo) * (0.7 + 0.3 * sin(vUv.y * 9.0 - uT * 7.0))     // 骨头：冰蓝的光线，里面有光在流
                          : vec3(1.0, 0.8, 0.45) * (core * 1.6 + halo) * step(0.42, fract(vUv.y * 16.0 - uT * 1.5));                               // 两手之间：一条金色的虚线
        gl_FragColor = vec4(c * abs(vA), 1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, side: THREE.DoubleSide,
  });
  const handLines = new THREE.Mesh(lineGeo, lineMat); handLines.frustumCulled = false; handLines.renderOrder = 8; handLines.visible = false; scene.add(handLines);
  const jp = new Float32Array(HJ * 3), jc = new Float32Array(HJ * 4), js = new Float32Array(HJ);
  const jointGeo = new THREE.BufferGeometry(), jPos = new THREE.BufferAttribute(jp, 3), jCol = new THREE.BufferAttribute(jc, 4), jSize = new THREE.BufferAttribute(js, 1);
  for (const a of [jPos, jCol, jSize]) a.setUsage(THREE.DynamicDrawUsage);
  jointGeo.setAttribute('position', jPos); jointGeo.setAttribute('aCol', jCol); jointGeo.setAttribute('aSize', jSize);
  const jointMat = new THREE.ShaderMaterial({
    uniforms: { uPx: burstMat.uniforms.uPx },
    vertexShader: 'attribute vec4 aCol; attribute float aSize; uniform float uPx; varying vec4 vCol; varying float vPx; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vCol = aCol; gl_PointSize = aSize * uPx / max(0.1, -mv.z); vPx = gl_PointSize; }',
    fragmentShader: `varying vec4 vCol; varying float vPx;
      void main(){
        float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
        float aa = 3.0 / max(vPx, 6.0), dot1 = smoothstep(0.34, 0.34 - aa, r), t = (r - 0.78) / 0.07, ring = exp(-t * t) * vCol.a;   // 关节：一颗清楚的光点；指尖外面多一圈细环
        gl_FragColor = vec4(vCol.rgb * (dot1 * 1.5 + ring * 1.1 + exp(-r * r * 6.0) * 0.2), 1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true,
  });
  const handPts = new THREE.Points(jointGeo, jointMat); handPts.frustumCulled = false; handPts.renderOrder = 8.5; handPts.visible = false; scene.add(handPts);
  // 光标：一圈会转的细环，外面一圈刻度；捏合的时候收紧、变亮
  const reticleMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uP: { value: 0 }, uA: { value: 0 }, uCol: { value: new THREE.Color(0.55, 0.85, 1) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT, uP, uA; uniform vec3 uCol; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float d = length(p), a = atan(p.y, p.x), R = mix(0.6, 0.3, uP);
        float t1 = (d - R) / 0.03, ring = exp(-t1 * t1) * smoothstep(0.25, 0.4, abs(sin(a * 2.0 + uT * 1.5)));
        float t2 = (d - 0.9) / 0.016, dash = exp(-t2 * t2) * step(0.5, fract((a - uT * 0.5) / 6.2832 * 24.0));
        float tick = (exp(-abs(p.x) * 70.0) * step(0.7, abs(p.y)) + exp(-abs(p.y) * 70.0) * step(0.7, abs(p.x))) * step(d, 0.86);
        vec3 c = mix(uCol, vec3(1.0, 0.86, 0.55), uP) * (ring * (1.6 + uP * 1.6) + dash * 0.55 + tick * 0.5 + exp(-d * d * 300.0) * 1.6);
        gl_FragColor = vec4(c * uA, 1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true,
  });
  const reticle = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), reticleMat); reticle.renderOrder = 9; reticle.visible = false; scene.add(reticle);
  const holoMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uPulse: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uT, uA, uPulse; varying vec2 vUv;
      float ringL(float d, float r, float w) { float t = (d - r) / w; return exp(-t * t); }
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float d = length(p), a = atan(p.y, p.x), w = max(0.0032, fwidth(d) * 0.9), m = 0.0;
        float da = length(vec2(fwidth(p.x), fwidth(p.y))) / max(d, 0.05) / 6.2832, ta = a / 6.2832 + uT * 0.012;      // 一个像素在圆周上占多少（刻度线不能比一个像素还细）
        m += ringL(d, 0.36, w) * 0.8 + ringL(d, 0.9, w) * 0.9;
        m += ringL(d, 0.6, w) * 0.7 * step(0.3, fract(a / 6.2832 * 4.0 - uT * 0.05));
        m += smoothstep(max(0.06, da * 65.0), 0.0, abs(fract(ta * 72.0) - 0.5)) * step(0.85, d) * step(d, 0.9) * 0.35;
        m += smoothstep(max(0.014, da * 11.0), 0.0, abs(fract(ta * 12.0) - 0.5)) * step(0.77, d) * step(d, 0.9) * 0.6;
        m += pow(fract((a + uT * 0.5) / 6.2832), 8.0) * 0.2 * step(0.36, d) * step(d, 0.9);
        m += ringL(d, uPulse * 0.98, max(0.014, w * 2.0)) * 1.5 * (1.0 - uPulse);
        gl_FragColor = vec4(vec3(0.3, 0.72, 1.0) * m * uA * smoothstep(1.0, 0.92, d), 1.0);
      }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), holoMat); holo.rotation.x = -Math.PI / 2; holo.position.y = 0.035; holo.scale.setScalar(6.6); holo.renderOrder = 2; holo.visible = false; scene.add(holo);
  S.holo = 0; S.holoPulse = 1;
  const mkHand = () => ({ ok: false, lm: new Float32Array(63), g: 'free', pin: 0, cx: 0.5, cy: 0.5, px: 0.5, py: 0.5 });
  const HN = { hx: new Float32Array(21), hy: new Float32Array(21), on: false, stamp: -9, t: 0, n: 0, h: [mkHand(), mkHand()], g: 'none', cur: { x: 0, y: 0, ok: false }, vx: 0, pinch: false, grabX: 0, moved: false, openT: 0, notOpen: 9, seenAt: -9, fistAt: -9, castAt: -9, casts: 0, hold: false, two: null, dir: 0, revs: [], snowAt: -9, alpha: 0, hud: 0, fps: 0, fpsN: 0, fpsT: 0 };
  const HD = (L, a, b, asp) => Math.hypot((L[a * 3] - L[b * 3]) * asp, L[a * 3 + 1] - L[b * 3 + 1]);
  // 一只手：先把抖动滤掉一点，再看它是什么手势
  function readHand(Hh, src, asp) {
    const L = Hh.lm, k = Hh.ok ? 0.62 : 1;
    for (let j = 0; j < 21; j++) { const p = src[j], x = 1 - p.x; L[j * 3] += (x - L[j * 3]) * k; L[j * 3 + 1] += (p.y - L[j * 3 + 1]) * k; L[j * 3 + 2] += ((p.z || 0) - L[j * 3 + 2]) * k; }   // 左右翻过来，像照镜子
    const size = Math.max(1e-4, HD(L, 0, 9, asp)), far = (tip, mcp) => HD(L, tip, 0, asp) / Math.max(1e-4, HD(L, mcp, 0, asp));
    const ri = far(8, 5), rm = far(12, 9), rr = far(16, 13), rp = far(20, 17), pd = HD(L, 4, 8, asp) / size;       // 四根手指各伸出去多远；拇指尖和食指尖隔多远
    const out = (ri > 1.5) + (rm > 1.5) + (rr > 1.5) + (rp > 1.45), fist = ri < 1.18 && rm < 1.25 && rr < 1.25 && rp < 1.3;
    const pin = !fist && pd < (Hh.g === 'pinch' ? 0.46 : 0.3);
    Hh.g = fist ? 'fist' : pin ? 'pinch' : out === 4 && HD(L, 8, 20, asp) / size > 0.7 ? 'open' : ri > 1.5 && rm < 1.4 && rr < 1.4 ? 'point' : 'free';
    Hh.pin = Hh.g === 'pinch' ? 1 : clamp(1 - (pd - 0.3) / 0.6, 0, 0.7);
    Hh.px = (L[0] + L[15] + L[27] + L[39] + L[51]) / 5; Hh.py = (L[1] + L[16] + L[28] + L[40] + L[52]) / 5;       // 手心
    const cw = 0.5 * clamp(1 - (pd - 0.3) / 0.9, 0, 1); Hh.cx = L[24] + (L[12] - L[24]) * cw; Hh.cy = L[25] + (L[13] - L[25]) * cw;   // 光标：拇指离得远就在食指尖上，捏起来就在两个指尖中间
    Hh.ok = true;
  }
  const toScreen = (x, y) => [((x - 0.5) * 1.4 + 0.5) * W, ((y - 0.5) * 1.4 + 0.5) * H];             // 手不用伸到镜头边上就能够到屏幕边
  const onPlane = (sx, sy, out) => { aim(sx, sy); const o = ray.ray.origin, d = ray.ray.direction, k = (HZ - o.z) / d.z; return out.set(o.x + d.x * k, o.y + d.y * k, HZ); };
  function hand(fr) {
    if (!HN.on || !fr || !fr.hands) return;
    const asp = fr.aspect || 1.333, list = fr.hands.slice(0, 2), n = list.length, A = HN.h[0], B = HN.h[1];
    HN.fpsN++;
    if (!n) { HN.n = 0; return; }
    // 模型每一帧给的顺序不一定一样：谁离上一帧的哪只手近，就还是哪只手
    const near = (Hh, src) => (Hh.ok ? Math.hypot(1 - src[9].x - Hh.lm[27], src[9].y - Hh.lm[28]) : 0.5);
    if (n === 2 ? near(A, list[0]) + near(B, list[1]) > near(A, list[1]) + near(B, list[0]) : B.ok && near(B, list[0]) < near(A, list[0])) { HN.h[0] = B; HN.h[1] = A; }
    const P = HN.h[0], Q = HN.h[1];
    readHand(P, list[0], asp); if (n === 2) readHand(Q, list[1], asp); else Q.ok = false;
    const dtc = clamp((fr.t - HN.t) / 1000, 0.008, 0.2); HN.t = fr.t; HN.n = n; HN.stamp = clock;
    const [sx, sy] = toScreen(P.cx, P.cy), tx = clamp(sx, 0, W), ty = clamp(sy, 0, H);
    if (!HN.cur.ok) { HN.cur.x = tx; HN.cur.y = ty; HN.cur.ok = true; HN.vx = 0; S.holoPulse = 0; if (clock - HN.seenAt > 1.5) sfx.tick(); HN.seenAt = clock; }   // 手一进画面：树脚下的光环荡开一圈
    const k = 1 - Math.exp(-18 * dtc), ox = HN.cur.x; HN.cur.x += (tx - HN.cur.x) * k; HN.cur.y += (ty - HN.cur.y) * k;
    const dx = HN.cur.x - ox; HN.vx += (dx / W / dtc - HN.vx) * 0.4;
    if (!S.started || S.sealed) { HN.g = P.g; return; }
    if (n === 2) {                                                                                 // 两只手：拉开放大，合拢缩小
      const d = Math.hypot((P.px - Q.px) * asp, P.py - Q.py);
      if (!HN.two) { HN.two = { d0: Math.max(0.1, d), z0: S.zoomTo }; if (S.zoomTo <= 1.001) focusAt(toScreen(0.5, (P.py + Q.py) / 2)[1]); sfx.tick(); }
      S.zoomTo = clamp(HN.two.z0 * Math.pow(d / HN.two.d0, 1.35), 1, view.zoomMax);
      HN.g = 'two'; HN.pinch = false; HN.openT = 0; HN.hold = false; return;
    }
    HN.two = null; HN.g = P.g;
    if (P.g === 'pinch' && !HN.pinch) { HN.pinch = true; HN.grabX = HN.cur.x; HN.moved = false; S.holoPulse = 0; tap(HN.cur.x, HN.cur.y); }
    else if (P.g !== 'pinch') HN.pinch = false;
    if (HN.pinch) { if (Math.abs(HN.cur.x - HN.grabX) > 16) HN.moved = true; if (HN.moved) { S.spin += dx * 0.007; S.spinVel = S.spinVel * 0.6 + ((dx * 0.007) / dtc) * 0.4; } }
    if (P.g === 'open') {
      if (HN.openT === 0 && clock - HN.fistAt < 0.55 && clock - HN.castAt > 0.9 && !HN.hold) {       // 握拳再猛地张开：手心放出一朵烟花
        HN.castAt = clock; onPlane(HN.cur.x, HN.cur.y, v3); rocket(v3.x, v3.y, 1.4, HN.casts, ['ball', 'heart', 'ring', 'star', 'willow'][HN.casts++ % 5]); sparkle(v3.x, v3.y, v3.z, 20, 1.4, GOLD, 0.06); HN.openT = -0.8;   // 放完烟花，手还张着，再过一会儿才散成星河
      }
      HN.openT += dtc; HN.notOpen = 0;
      if (HN.openT > 0.34 && !HN.hold) { HN.hold = true; sfx.whoosh(); }
    } else {
      HN.notOpen += dtc;
      if (HN.notOpen > 0.28) { HN.openT = 0; if (HN.hold) { HN.hold = false; if (P.g === 'fist') { S.boost = Math.max(S.boost, 0.8); after(0.7, () => { S.punch = Math.max(S.punch, 0.7); S.wave = 0; skyMat.uniforms.uWaveCol.value.setRGB(1, 0.84, 0.56); sparkle(0, STAR_Y, 0, 50, 2.2, GOLD, 0.08); sfx.glitter(); }); sfx.fall(); } } }
    }
    if (P.g === 'fist') HN.fistAt = clock;
    const dir = HN.vx > 1.1 ? 1 : HN.vx < -1.1 ? -1 : 0;                                            // 来回挥手：一阵大雪
    if (dir && dir !== HN.dir) { HN.dir = dir; HN.revs.push(clock); while (HN.revs.length && clock - HN.revs[0] > 1.1) HN.revs.shift(); if (HN.revs.length >= 4 && clock - HN.snowAt > 3 && !HN.pinch) { HN.snowAt = clock; HN.revs.length = 0; shake(); } }
  }
  function handMode(on) {
    HN.on = on; S.immersive = on; HN.stamp = -9; HN.n = 0; HN.cur.ok = false; HN.pinch = false; HN.hold = false; HN.two = null; HN.openT = 0; HN.g = 'none'; HN.h[0].ok = HN.h[1].ok = false;
    if (!on) { handPts.visible = handLines.visible = false; reticle.visible = false; ptr.on = false; ptr.tx = ptr.ty = 0; }
    fit();
  }
  const hv = V3(0, 0, 0), hw = V3(0, 0, 0), HTIPS = [4, 8, 12, 16, 20];
  function updateHand(dt) {
    const live = HN.n > 0 && clock - HN.stamp < 0.45;
    HN.alpha = approach(HN.alpha, live ? 1 : 0, live ? 10 : 5, dt);
    if (!live && HN.cur.ok) { HN.cur.ok = false; HN.pinch = false; HN.hold = false; HN.two = null; HN.openT = 0; HN.g = 'none'; HN.n = 0; HN.h[0].ok = HN.h[1].ok = false; ptr.on = false; ptr.tx = ptr.ty = 0; }
    clock - HN.fpsT > 1 && (HN.fps = Math.round(HN.fpsN / (clock - HN.fpsT)), HN.fpsN = 0, HN.fpsT = clock);
    if (clock - HN.hud > 0.1) { HN.hud = clock; hooks.hand({ n: live ? HN.n : 0, g: live ? HN.g : 'none', zoom: S.zoom, fps: HN.fps, hold: HN.hold }); }
    if (HN.alpha < 0.01) { handPts.visible = handLines.visible = false; reticle.visible = false; return; }
    const camD = camera.position.z - HZ, unit = camD * 0.0052, hx = HN.hx, hy = HN.hy;
    let ns = 0, nj = 0;
    const seg = (ax, ay, bx, by, hw, al) => {                                                       // 一段光线：从 a 到 b 的一条细长方块
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, px = (-dy / L) * hw, py = (dx / L) * hw, j = ns * 12, q = ns * 4;
      lp[j] = ax - px; lp[j + 1] = ay - py; lp[j + 3] = ax + px; lp[j + 4] = ay + py; lp[j + 6] = bx - px; lp[j + 7] = by - py; lp[j + 9] = bx + px; lp[j + 10] = by + py; lp[j + 2] = lp[j + 5] = lp[j + 8] = lp[j + 11] = HZ;
      la[q] = la[q + 1] = la[q + 2] = la[q + 3] = al; ns++;
    };
    for (const Hh of HN.h) {
      if (!Hh.ok) continue;
      const L = Hh.lm, glow = HN.alpha * (Hh.g === 'pinch' ? 1.5 : 1);
      for (let j = 0; j < 21; j++) { const [sx, sy] = toScreen(L[j * 3], L[j * 3 + 1]); onPlane(sx, sy, hv); hx[j] = hv.x; hy[j] = hv.y; }
      for (const [a, b] of HB) seg(hx[a], hy[a], hx[b], hy[b], unit * 0.62, glow);
      for (let j = 0; j < 21; j++) {
        const tip = j && j % 4 === 0, col = tip ? WHITE : j === 0 ? GOLD : ICE, kk = (tip ? 2.6 : 1.7) * glow * (0.85 + 0.15 * Math.sin(clock * 6 + j));
        jp[nj * 3] = hx[j]; jp[nj * 3 + 1] = hy[j]; jp[nj * 3 + 2] = HZ; jc[nj * 4] = col.r * kk; jc[nj * 4 + 1] = col.g * kk; jc[nj * 4 + 2] = col.b * kk; jc[nj * 4 + 3] = tip ? 1 : 0; js[nj] = unit * (tip ? 5.2 : j === 0 ? 3.6 : 2.6); nj++;
        if (tip && S.started && rnd() < (Hh.g === 'open' ? 0.5 : j === 8 ? 0.45 : 0.12)) emit(hx[j], hy[j], HZ, (rnd() - 0.5) * 0.3, 0.05 + rnd() * 0.25, (rnd() - 0.5) * 0.2, 0.5 + rnd() * 0.6, unit * (3 + rnd() * 3), rnd() < 0.35 ? WHITE : j === 8 ? GOLD : ICE, 2.2 * HN.alpha, 1.4, -0.5);
      }
    }
    if (HN.two && HN.h[0].ok && HN.h[1].ok) {                                                      // 两只手之间拉一条金色的虚线
      const [ax, ay] = toScreen(HN.h[0].px, HN.h[0].py), [bx, by] = toScreen(HN.h[1].px, HN.h[1].py); onPlane(ax, ay, hv); onPlane(bx, by, hw);
      seg(hv.x, hv.y, hw.x, hw.y, unit * 0.7, -HN.alpha);
    }
    for (let i = ns * 4; i < HSEG * 4; i++) la[i] = 0;
    for (let i = nj; i < HJ; i++) js[i] = 0;
    lPos.needsUpdate = lA.needsUpdate = jPos.needsUpdate = jCol.needsUpdate = jSize.needsUpdate = true; lineMat.uniforms.uT.value = clock; handPts.visible = handLines.visible = true;
    if (HN.cur.ok) {
      ptr.nx = (HN.cur.x / W) * 2 - 1; ptr.ny = -(HN.cur.y / H) * 2 + 1; ptr.on = !HN.hold; ptr.tx = ptr.nx * 0.8; ptr.ty = -ptr.ny * 0.7;
      if (!HN.pinch && !HN.two) S.spinVel = approach(S.spinVel, 0.14 + clamp(HN.vx, -1.6, 1.6) * 2.2, 3.5, dt);
      onPlane(HN.cur.x, HN.cur.y, reticle.position); reticle.quaternion.copy(camera.quaternion); reticle.scale.setScalar(camD * 0.12);
      reticleMat.uniforms.uT.value = clock; reticleMat.uniforms.uP.value = approach(reticleMat.uniforms.uP.value, HN.h[0].pin, 16, dt); reticleMat.uniforms.uA.value = HN.alpha * (HN.two || HN.hold ? 0.25 : 1); reticle.visible = true;
    }
  }

  // ---------- 每一帧 ----------
  let last = performance.now(), raf = 0, running = false, shown = false, slow = 0, frames = 0, nextShoot = 5, shootT = -1;
  const proj = V3(0, 0, 0);
  function frame(now) {
    const raw = Math.min(0.1, (now - last) / 1000); last = now;
    const dt = Math.min(raw, 0.05); clock += dt;
    for (let i = Q.length - 1; i >= 0; i--) if (Q[i].t <= clock) { const f = Q[i].fn; Q.splice(i, 1); f(); }
    for (let i = EM.length - 1; i >= 0; i--) { const E = EM[i]; E.t += dt; E.fn(dt, Math.min(1, E.t / E.dur)); if (E.t >= E.dur) EM.splice(i, 1); }
    for (let i = ROCKETS.length - 1; i >= 0; i--) {
      const R = ROCKETS[i]; R.t += dt;
      const k = Math.min(1, R.t / R.d), e = 1 - (1 - k) * (1 - k), x = R.x0 + (R.x1 - R.x0) * e, y = R.y0 + (R.y1 - R.y0) * e, z = R.z0 + (R.z1 - R.z0) * e;
      for (let j = 0; j < 2; j++) emit(x + (rnd() - 0.5) * 0.05, y, z + (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.4, -0.6, (rnd() - 0.5) * 0.4, 0.3 + rnd() * 0.2, 0.06, GOLD, 2.6, 2, -1);
      if (k >= 1) { ROCKETS.splice(i, 1); firework(R.x1, R.y1, R.z1, R.pal, R.kind); }
    }

    if (HN.on) updateHand(dt);
    S.holo = approach(S.holo, HN.on ? 1 : 0, 2.5, dt); S.holoPulse = Math.min(1, S.holoPulse + dt / 1.1);
    if (S.holo > 0.01) { holo.visible = true; holoMat.uniforms.uT.value = clock; holoMat.uniforms.uA.value = S.holo * (1 - 0.75 * S.scatter); holoMat.uniforms.uPulse.value = S.holoPulse; } else if (holo.visible) holo.visible = false;
    const scTo = S.sealed || S.hold || S.fxScatter || HN.hold ? 1 : 0;
    S.scatter = approach(S.scatter, scTo, scTo ? 3.2 : 2.1, dt);
    S.shape = approach(S.shape, S.shapeTo, 1.9, dt);
    S.lit = approach(S.lit, S.litTo, 1.6, dt);
    S.aurora = approach(S.aurora, S.auroraTo, 1.1, dt);
    S.snow = approach(S.snow, S.snowTo, 1.2, dt);
    S.props = approach(S.props, S.propsTo, 3, dt);
    S.boost = approach(S.boost, 0, 2.2, dt); S.flash = approach(S.flash, 0, 4.5, dt); S.shake = approach(S.shake, 0, 2.5, dt);
    if (S.sweepOn) { S.sweep += dt * S.sweepRate; if (S.sweep >= 1.3) { S.sweep = 1.3; S.sweepOn = false; igniteStar(); } }
    S.star = approach(S.star, S.starTo, 7, dt); S.punch = approach(S.punch, 0, 3.2, dt);
    if (S.wave >= 0) { S.wave += dt * 0.85; if (S.wave > 1.6) S.wave = -1; }
    S.zoomTo = clamp(S.zoomTo, 1, view.zoomMax); S.zoom = approach(S.zoom, S.zoomTo, 5, dt); S.focusY = approach(S.focusY, S.focusTo, 4, dt);
    S.fall += dt * 0.42 * S.snow; S.swirl += dt * (S.snow - 1) * 0.55;
    if (S.freeze) S.spinVel = 0; else if (ptr.down) S.spinVel = approach(S.spinVel, 0, 5, dt); else if (HN.on && HN.pinch) S.spinVel = approach(S.spinVel, 0, 2.5, dt); else { S.spin += S.spinVel * dt; S.spinVel = approach(S.spinVel, reduce ? 0 : 0.14, 1.6, dt); }
    S.twist = approach(S.twist, clamp((S.spinVel - (ptr.down ? 0 : 0.14)) * 0.11, -0.9, 0.9), 5, dt);
    S.touch = approach(S.touch, ptr.on ? 1 : 0, 6, dt);
    if (S.ripT >= 0) { S.ripT += dt; if (S.ripT > 3) S.ripT = -1; }
    ptr.x = approach(ptr.x, ptr.tx, 3, dt); ptr.y = approach(ptr.y, ptr.ty, 3, dt);
    // 换灯光颜色：色调和浓淡都慢慢过去
    const TH = THEMES[S.fxTheme >= 0 ? S.fxTheme : S.theme];
    if (TH.mix > 0) for (const key of ['needle', 'light', 'ball']) { tintTo.fromArray(TH[key]); if (S.themeMix < 0.03) tintNow[key].copy(tintTo); else tintNow[key].lerp(tintTo, 1 - Math.exp(-3 * dt)); }
    tintTo.fromArray(TH.glow); tintNow.glow.lerp(tintTo, 1 - Math.exp(-2.5 * dt));
    S.themeMix = approach(S.themeMix, TH.mix, 2.4, dt);

    const glow = S.lit * (1 - 0.8 * S.scatter) * clamp(S.sweep * 1.1, 0.12, 1), u1 = treeMat.uniforms, gl3 = tintNow.glow;
    u1.uTime.value = clock; u1.uScatter.value = S.scatter; u1.uShape.value = S.shape; u1.uSpin.value = S.spin; u1.uTwist.value = S.twist;
    u1.uBoost.value = S.boost; u1.uLit.value = S.lit; u1.uThemeMix.value = S.themeMix; u1.uNeedle.value.copy(tintNow.needle); u1.uLight.value.copy(tintNow.light); u1.uBall.value.copy(tintNow.ball);
    S.tilt = approach(S.tilt || 0, HN.hold && HN.cur.ok ? (0.5 - HN.cur.y / H) * 0.9 : 0, 4, dt); u1.uTilt.value = S.tilt0 + S.tilt;   // 手掌张开时，星河跟着手掌上下倾斜
    if (Math.abs(S.zoomTo - 1) > 0.12 !== S.zoomed) { S.zoomed = !S.zoomed; hooks.zoom(S.zoomed); }
    u1.uTouch.value.set(ptr.nx, ptr.ny); u1.uTouchAmt.value = S.touch; u1.uRipT.value = S.ripT; u1.uShake.value = S.shake; u1.uSweep.value = S.sweep; u1.uZoom.value = S.zoom; u1.uDetail.value = clamp((S.zoom - 1.12) / 0.55, 0, 1);
    mFinal.uniforms.uBloom.value = bloom0 * (1 - 0.4 * u1.uDetail.value);                               // 放大以后光晕收一点，画面更利落
    starMat.uniforms.uTime.value = clock; starMat.uniforms.uLit.value = S.lit * S.star * (1 - S.scatter) * (1 - S.shape) * (1 + S.boost + S.punch); star.scale.setScalar(1 + 0.4 * S.punch);
    starMat.uniforms.uCol.value.setRGB(1, 0.82, 0.5).lerp(ccol.setRGB(tintNow.light.x, tintNow.light.y, tintNow.light.z), S.themeMix * 0.8);
    snowMat.uniforms.uTime.value = clock; snowMat.uniforms.uFall.value = S.fall; snowMat.uniforms.uSwirl.value = S.swirl; snowMat.uniforms.uAmt.value = 0.8 + 0.25 * (S.snow - 1);
    const solid = (1 - S.scatter) * (1 - S.shape); coreMat.uniforms.uA.value = clamp(solid * 1.6 - 0.6, 0, 1) * 0.8; core.visible = coreMat.uniforms.uA.value > 0.01;
    pineMat.uniforms.uTime.value = clock; pineMat.uniforms.uLit.value = S.lit; pineMat.uniforms.uDim.value = 1 - 0.55 * Math.max(S.scatter, S.shape);
    bokehMat.uniforms.uTime.value = clock; bokehMat.uniforms.uAmt.value = 0.02 + 0.1 * S.lit;
    groundMat.uniforms.uTime.value = clock; groundMat.uniforms.uGlow.value = glow * (1 + S.boost); groundMat.uniforms.uGlowCol.value.setRGB(gl3.x, gl3.y, gl3.z);
    const su = skyMat.uniforms;
    su.uTime.value = clock; su.uAurora.value = S.aurora; su.uFlash.value = S.flash; su.uWave.value = S.wave; su.uGlow.value = glow;
    su.uGalaxy.value = S.scatter; su.uGalR.value = (u1.uGal.value * 4.4) / (2 * (view.dist / S.zoom) * TAN); su.uGalRoll.value = u1.uRoll.value; su.uGalFlat.value = Math.sin(u1.uTilt.value); su.uGlowCol.value.setRGB(gl3.x * 0.11, gl3.y * 0.11, gl3.z * 0.12);
    treeLight.intensity = 14 * glow * (1 + S.boost); treeLight.color.setRGB(gl3.x * 1.8, gl3.y * 1.8, gl3.z * 1.8);
    // 流星：隔一阵划过一颗
    if (shootT < 0 && clock > nextShoot) { shootT = 0; su.uShoot.value.set(rnd() * camera.aspect * 0.45, 0.8 + rnd() * 0.17, 0, 1); }
    if (shootT >= 0) { shootT += dt / 0.9; su.uShoot.value.z = shootT; if (shootT >= 1) { shootT = -1; su.uShoot.value.w = 0; nextShoot = clock + 6 + rnd() * 8; } }
    // 树亮着的时候，不停有细碎的金粉从枝头飘下来
    if (S.lit > 0.8 && S.scatter < 0.1 && S.shape < 0.1 && rnd() < 0.55) {
      const h = rnd(), a = rnd() * 6.2832, rr = radiusAt(h) * 1.04;
      emit(Math.cos(a) * rr, TREE_Y + h * TREE_H, Math.sin(a) * rr, (rnd() - 0.5) * 0.15, -0.05, (rnd() - 0.5) * 0.15, 1.4 + rnd() * 1.2, 0.035 + rnd() * 0.03, rnd() < 0.3 ? WHITE : GOLD, 1.7, 0.8, -0.28);
    }
    // 两颗小流星一圈圈绕着树盘上去，到了树顶“叮”地碎成一小撮星光
    if (S.star > 0.9 && S.scatter < 0.1 && S.shape < 0.1) for (const cm of COMETS) {
      cm.k += dt / 6.4;
      if (cm.k >= 1) { cm.k -= 1; sparkle(0, STAR_Y, 0, 16, 1.3, cm.col, 0.06); S.punch = Math.max(S.punch, 0.35); }
      const a = cm.k * 4.5 * 6.2832 + cm.ph, rr = TREE_R * (1 - cm.k) * 1.06 + 0.2, y = TREE_Y + 0.1 + cm.k * (TREE_H - 0.1), x = Math.cos(a) * rr, z = Math.sin(a) * rr, dim = z < 0 ? 0.3 : 1;
      emit(x, y, z, 0, 0, 0, 0.32, 0.07, WHITE, 2.8 * dim, 0, 0);
      if (rnd() < 0.5) emit(x + (rnd() - 0.5) * 0.07, y + (rnd() - 0.5) * 0.07, z + (rnd() - 0.5) * 0.07, (rnd() - 0.5) * 0.12, -0.02, (rnd() - 0.5) * 0.12, 0.45 + rnd() * 0.5, 0.03 + rnd() * 0.03, cm.col, 2 * dim, 1.5, -0.1);
    }
    // 还没拆的那份礼物周围，一粒一粒金光往上飘
    if (mainGift.state === 'idle' && rnd() < 0.3) { const a = rnd() * 6.2832, rr = 0.5 + rnd() * 0.5; emit(mainGift.g.position.x + Math.cos(a) * rr, 0.1 + rnd() * 0.5, mainGift.g.position.z + Math.sin(a) * rr * 0.6, 0, 0.35 + rnd() * 0.4, 0, 1.2 + rnd(), 0.04 + rnd() * 0.035, rnd() < 0.3 ? WHITE : GOLD, 2.2, 0.3, 0.1); }
    for (const F of FXS) {
      if (F.t > 1.6) { if (F.beam.visible || F.ring.visible) F.beam.visible = F.ring.visible = false; continue; }
      F.t += dt;
      F.beam.material.uniforms.uA.value = Math.min(1, F.t / 0.08) * Math.exp(-F.t * 2.6); F.beam.scale.set(1 + F.t * 0.5, 1, 1 + F.t * 0.5);
      F.ring.material.uniforms.uR.value = Math.min(1, 0.06 + F.t / 0.95);
    }
    for (const G of allGifts) updateGift(G, dt);
    updateOrns(dt);
    props.visible = S.props > 0.004; propShadow.uniforms.uA.value = S.props;
    if (props.visible) { const k = Math.max(0.0001, S.props * (1 + 0.22 * Math.sin(Math.PI * S.props))); for (const o of props.children) o.scale.setScalar(k); }
    updateBursts(dt); updateConfetti(dt);

    view.dist = approach(view.dist, view.distTo, 2.4, dt); view.lookY = approach(view.lookY, view.lookTo, 2.4, dt); view.cx = approach(view.cx, view.cxTo, 2.4, dt);
    view.halfW = view.dist * TAN * camera.aspect; view.top = view.lookY + view.dist * TAN;
    const drift = reduce ? 0 : 1;
    // 放大：镜头往前推，对着手指（或手）所在的那一段树
    const zm = S.zoom, camX = view.cx / zm, lookY = view.lookY + (S.focusY - view.lookY) * (1 - 1 / zm);
    camera.position.set(camX + (ptr.x * 0.7 + Math.sin(clock * 0.23) * 0.14 * drift) / zm, lookY - (0.52 + ptr.y * 0.35) / zm + Math.sin(clock * 0.31) * 0.05 * drift, view.dist / zm); camera.lookAt(camX, lookY, 0);
    camera.updateMatrixWorld();
    star.quaternion.copy(camera.quaternion);
    proj.set(0, GAL_Y, 0).project(camera); su.uC.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
    proj.set(0, STAR_Y, 0).project(camera); su.uStar.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
    proj.set(camera.position.x, 0, -300).project(camera); su.uHorizon.value = proj.y * 0.5 + 0.5;

    // 特效光点：上一帧的图先变暗一点，再把这一帧的光点画上去（取较亮的），于是每个光点后面都拖着一条尾巴
    mDecay.uniforms.t.value = trailB.texture; mDecay.uniforms.uK.value = Math.exp(-dt * 6.5); pass(mDecay, trailA);
    renderer.autoClear = false; renderer.setRenderTarget(trailA); renderer.render(fxScene, camera); renderer.autoClear = true;
    renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
    mBright.uniforms.t.value = rtScene.texture; mBright.uniforms.f.value = trailA.texture; pass(mBright, levels[0].a);
    levels.forEach((L, i) => {
      if (i) { mCopy.uniforms.t.value = levels[i - 1].a.texture; pass(mCopy, L.a); }
      mBlur.uniforms.t.value = L.a.texture; mBlur.uniforms.uDir.value.set(1 / L.w, 0); pass(mBlur, L.b);
      mBlur.uniforms.t.value = L.b.texture; mBlur.uniforms.uDir.value.set(0, 1 / L.h); pass(mBlur, L.a);
    });
    const u = mFinal.uniforms; u.t.value = rtScene.texture; u.f.value = trailA.texture; u.b0.value = levels[0].a.texture; u.b1.value = levels[1].a.texture; u.b2.value = levels[2].a.texture; u.b3.value = levels[3].a.texture;
    pass(mFinal, null);
    const sw = trailA; trailA = trailB; trailB = sw;
    if (!shown) { shown = true; canvas.classList.add('ready'); }

    // 机器真的带不动（连续很多帧都慢）才把清晰度降一档，最多降两档
    if (running && raw > 0.03 && raw < 0.1) slow++;
    if (++frames >= 120) { if (slow > 90 && quality > 0.75) { quality *= 0.86; resize(); } slow = 0; frames = 0; }
  }
  function loop(now) { frame(now); raf = requestAnimationFrame(loop); }
  function play(on) { if (on === running) return; running = on; cancelAnimationFrame(raf); if (on) { last = performance.now(); slow = 0; frames = 0; raf = requestAnimationFrame(loop); } }
  addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', () => play(!document.hidden));
  resize();

  // 开场：自己打开的先是一片星河，等他点亮；朋友点开的是一个没拆的礼物，光点已经悄悄排好了他的名字
  if (sealed) { standGift(mainGift); if (setText(sealedText)) S.shape = S.shapeTo = 1; }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fit(); if (sealed && S.sealed) setText(sealedText); }).catch(() => { /* ignore */ });
  frame(performance.now());
  play(!document.hidden);

  const api = { openMain: () => openGift(mainGift), light, shake, fit, S, gifts, mainGift, view, orns: ORNS, hand, handMode, zoomOut: () => { S.zoomTo = 1; } };
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__xmas = api;
  return api;
}

// ---------- 页面上的字、按钮和送礼的那张表 ----------
const el = { kicker: $('#xKicker'), title: $('#xTitle'), sub: $('#xSub'), wish: $('#xWish'), wishText: $('#xWishText'), wishFrom: $('#xWishFrom'), open: $('#xOpen'), lightBtn: $('#xLight'), send: $('#xSend'), sheet: $('#xSheet'), toast: $('#xToast'), sound: $('#xSound') };
let opened = false, G = null;
function reveal() {
  doc.dataset.mode = 'revealed';
  setName(el.kicker, gift.to ? fill(TXT.merryName, { to: gift.to }) : TXT.merry, gift.to);
  el.wishText.textContent = WISHES[gift.w] || '';
  setName(el.wishFrom, gift.from ? fill(TXT.sign, { from: gift.from }) : '', gift.from);
  el.send.textContent = TXT.sendBack;
  if (G) G.fit();
}
const hud = { box: $('#xHud'), state: $('#xHudState'), zoom: $('#xHudZoom'), hands: $('#xHudHands'), fps: $('#xHudFps'), keys: [...document.querySelectorAll('#xHudKeys li')], g: '', n: -1 };
const hooks = {
  star() { doc.classList.add('starlit'); },
  zoom(on) { doc.classList.toggle('zoomed', on); },
  hand(i) {                                                                                       // 手势面板上的几个读数，和现在是哪个手势
    if (!hud.box) return;
    hud.zoom.textContent = '×' + i.zoom.toFixed(2); hud.fps.textContent = i.fps || '–';
    if (i.n !== hud.n) { hud.n = i.n; hud.hands.textContent = i.n; hud.state.textContent = i.n ? TXT.handLive : TXT.handShow; doc.classList.toggle('handseen', i.n > 0); }
    const g = i.hold && i.g !== 'fist' ? 'open' : i.g;
    if (g !== hud.g) { hud.g = g; for (const li of hud.keys) li.classList.toggle('on', li.dataset.g === g); }
  },
  opened() { opened = true; doc.dataset.mode = 'opening'; }, reveal, lit() { doc.dataset.mode = 'play'; if (G) { G.fit(); setTimeout(() => G.fit(), 80); } } };
if (gift) {
  doc.dataset.mode = 'sealed';
  el.kicker.textContent = TXT.waiting;
  setName(el.title, gift.to ? fill(TXT.forName, { to: gift.to }) : TXT.forYou, gift.to);
  setName(el.sub, gift.from ? fill(TXT.fromName, { from: gift.from }) : TXT.fromSomeone, gift.from);
} else doc.dataset.mode = 'intro';

if (canvas && accelerated()) { try { G = boot(hooks, !!gift, gift ? (gift.to || TXT.merry) : ''); } catch (e) { G = null; if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) console.error(e); } }
if (!G) doc.classList.add('nogl');
doc.classList.add('on');

// 手势感应：电脑宽屏、有摄像头才给按钮；点了才去加载识别程序和模型，再问浏览器要摄像头
let handCtl = null, handBusy = false;
const handBtn = $('#xHand');
if (G && handBtn && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof WebAssembly === 'object') doc.classList.add('canhand');
function handOff() {
  if (handCtl) handCtl.stop(); handCtl = null; handBusy = false;
  delete doc.dataset.hand; doc.classList.remove('handseen'); if (G) { G.zoomOut(); G.handMode(false); }
}
async function handOn() {
  if (handCtl || handBusy || !G) return;
  handBusy = true; doc.dataset.hand = 'loading'; hud.state.textContent = TXT.handLoading; hud.n = -1; audio(); sfx.rise(); G.zoomOut(); G.handMode(true);
  try {
    const mod = await import('./xmas-hand.js?v=1');
    const ctl = await mod.startHand({ onFrame: (fr) => G.hand(fr) });
    if (!handBusy) { ctl.stop(); return; }                                                        // 还没准备好他就点了退出
    handCtl = ctl; handBusy = false; doc.dataset.hand = 'on'; hud.state.textContent = TXT.handShow; sfx.theme();
  } catch (e) {
    handOff();
    toast(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? TXT.handDenied : e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError' || e.name === 'NotReadableError') ? TXT.handNone : TXT.handFail);
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) console.error(e);
  }
}
if (handBtn) handBtn.addEventListener('click', handOn);
if ($('#xHandOff')) $('#xHandOff').addEventListener('click', () => { sfx.tick(); handOff(); });
if ($('#xZoomOut')) $('#xZoomOut').addEventListener('click', () => { sfx.tick(); if (G) G.zoomOut(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && doc.dataset.hand && el.sheet.hidden) handOff(); });
addEventListener('pagehide', () => { if (handCtl) handCtl.stop(); });

el.lightBtn.addEventListener('click', () => { audio(); startMusic(); if (G) G.light(); else { sfx.lightUp(); hooks.lit(); } });
el.open.addEventListener('click', () => {
  if (opened) return;
  audio(); startMusic();
  if (G && G.openMain()) { hooks.opened(); return; }
  hooks.opened(); sfx.pop(); setTimeout(reveal, 500);                                             // 画不出三维画面的机器：直接亮出祝福
});

let toastTimer = 0;
function toast(msg) { el.toast.textContent = msg; el.toast.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.toast.classList.remove('on'), msg.length > 14 ? 4200 : 2200); }

const form = $('#xForm'), result = $('#xResult'), inTo = $('#xTo'), inFrom = $('#xFrom'), linkBox = $('#xLink');
let sheetTimer = 0, link = '';
function sheet(on) {
  clearTimeout(sheetTimer);
  if (on) { form.hidden = false; result.hidden = true; el.sheet.hidden = false; requestAnimationFrame(() => el.sheet.classList.add('on')); }
  else { el.sheet.classList.remove('on'); sheetTimer = setTimeout(() => { el.sheet.hidden = true; }, 320); }
}
el.send.addEventListener('click', () => { audio(); sfx.tick(); sheet(true); });
$('#xClose').addEventListener('click', () => sheet(false));
el.sheet.addEventListener('click', (e) => { if (e.target === el.sheet) sheet(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.sheet.hidden) sheet(false); });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const to = cleanName(inTo.value), from = cleanName(inFrom.value), picked = form.querySelector('input[name="w"]:checked');
  if (!to) { toast(TXT.needName); inTo.focus(); return; }
  link = makeLink(to, from, picked ? Number(picked.value) : 0);
  linkBox.value = link;
  $('#xReady').textContent = fill(TXT.ready, { to });
  $('#xPreview').href = link;
  $('#xShare').hidden = !navigator.share;
  form.hidden = true; result.hidden = false; sfx.rise();
});
async function copy() {
  try { await navigator.clipboard.writeText(link); }
  catch (e) { linkBox.focus(); linkBox.select(); try { document.execCommand('copy'); } catch (err) { return; } }
  toast(TXT.copied);
}
$('#xCopy').addEventListener('click', copy);
$('#xShare').addEventListener('click', async () => {
  try { await navigator.share({ title: TXT.shareTitle, text: fill(TXT.shareText, { to: cleanName(inTo.value) }), url: link }); }
  catch (e) { if (e && e.name !== 'AbortError') copy(); }
});
$('#xAgain').addEventListener('click', () => { form.hidden = false; result.hidden = true; });
addEventListener('hashchange', () => location.reload());                                         // 点“看看对方打开的样子”：换成收礼的那一面

const syncSound = () => { el.sound.setAttribute('aria-pressed', String(!muted)); el.sound.classList.toggle('off', muted); };
el.sound.addEventListener('click', () => {
  muted = !muted;
  try { localStorage.setItem('xmas_mute', muted ? '1' : '0'); } catch (e) { /* ignore */ }
  if (master) master.gain.value = muted ? 0 : 1;
  if (muted) stopMusic();
  else { sfx.tick(); if (doc.dataset.mode !== 'intro' && doc.dataset.mode !== 'sealed') startMusic(); }
  syncSound();
});
syncSound();
