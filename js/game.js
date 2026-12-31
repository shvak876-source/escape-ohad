'use strict';
{
const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, rand = Math.random, pick = a => a[rand() * a.length | 0];
const T = 2.6, H = 3.1, EYE = 1.62;                         // גודל משבצת, גובה קיר, גובה עיניים
const WALK = 3, RUN = 5.2;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOUCH = matchMedia('(pointer: coarse)').matches;

/* ארבעה עולמות, שלושה שלבים בכל אחד. הקושי עולה ברציפות מהשלב הראשון עד האחרון */
const PER_WORLD = 3;
const WORLDS = [
  { letter: 'א', name: 'זה פה שם', wall: 'brick', a: '#5b3a2e', b: '#1d1310', floor: '#3b3530', fog: '#080504', lamp: '#ffb066' },
  { letter: 'ב', name: 'מסיים כמה דברים', wall: 'tile', a: '#6f7a5c', b: '#23271c', floor: '#46443a', fog: '#050703', lamp: '#d9ffb0' },
  { letter: 'ג', name: 'תשפצו פה', wall: 'house', a: '#7d7350', b: '#b3a78c', floor: '#4a3220', fog: '#070605', lamp: '#ffc98a' },
  { letter: 'ד', name: 'מה איתך אח', wall: 'flesh', a: '#7a2b2b', b: '#2a0508', floor: '#4a1717', fog: '#0a0102', lamp: '#ff5040' },
];
/* size = חדרים לכל צד. chase = מהירות המרדף (השחקן: הליכה 3, ריצה 5.2). sight = מרחק ראייה במטרים. tier = קושי 0 עד 4 */
const LEVELS = WORLDS.flatMap((w, i) => Array.from({ length: PER_WORLD }, (_, j) => {
  const k = (i * PER_WORLD + j) / (WORLDS.length * PER_WORLD - 1);
  return { ...w, world: i, part: j, size: 6 + Math.round(k * 4), keys: 3 + Math.round(k * 3), patrol: lerp(1.7, 2.5, k), chase: lerp(3.2, 4.2, k), sight: lerp(11, 14, k), tier: k * 4 };
}));
const GRAFFITI = ['אוהד היה כאן', 'אל תסתכל אחורה', 'הוא שומע אותך רץ', 'תכבה את הפנס', 'רוץ', 'הוא רואה אותך'];
const DEATHS = ['אוהד רק רצה חיבוק. חיבוק חזק מאוד.', 'הוא אומר שזה היה תיקו.'];

// ---------- שמירה במכשיר
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ohad-' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ohad-' + k, JSON.stringify(v)); } catch { /* מצב פרטי */ } },
};
let done = clamp(store.get('done', 0), 0, LEVELS.length);   // כמה שלבים הושלמו ברצף
let player = '';                                          // ריק = דילגו על השם
let sens = store.get('sens', 1), volume = store.get('volume', .8); Sound.volume(volume);

// ---------- תצוגה
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: !TOUCH, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = !TOUCH; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2('#000', .06); scene.background = new THREE.Color('#000');
const cam = new THREE.PerspectiveCamera(74, 1, .05, 70); cam.rotation.order = 'YXZ'; scene.add(cam);
const amb = new THREE.HemisphereLight('#8899bb', '#221108', .35); scene.add(amb);
const torch = new THREE.SpotLight('#fff0d2', 40, 32, .62, .75, 1);
torch.castShadow = !TOUCH; torch.shadow.mapSize.set(1024, 1024); torch.shadow.camera.near = .2; torch.shadow.bias = -.003;
torch.position.set(.22, -.2, 0); torch.target.position.set(0, -.1, -6); cam.add(torch, torch.target);
const LAMPS = TOUCH ? 2 : 4;                                // כמה מנורות באמת מאירות בבת אחת
const lampLights = [0, 1, 2, 3].map(i => { const l = new THREE.PointLight('#fff', 0, 9, 1.8); if (i < LAMPS) scene.add(l); return l; });
const doorLight = new THREE.PointLight('#f00', 0, 8, 1.7); scene.add(doorLight);
const faceLight = new THREE.PointLight('#ff6a4a', 0, 5, 1.6); scene.add(faceLight);

let sharp = 1;                                              // חדות התמונה. יורדת לבד במכשיר שלא עומד בקצב
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * sharp); renderer.setSize(w, h, false);
  cam.aspect = w / h; cam.fov = w < h ? 86 : 74; cam.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
const pace = { state: '', sum: 0, n: 0, before: 0, settled: false };
function keepPace(ms, now) {
  if (now !== pace.state) Object.assign(pace, { state: now, sum: 0, n: -25, before: 0, settled: false });    // מדלגים על הפריימים הראשונים, שבהם עוד נטענים דברים
  if (pace.settled || ms > 400) return; if (++pace.n <= 0) return; pace.sum += ms; if (pace.n < 40) return;
  const avg = pace.sum / pace.n; pace.sum = pace.n = 0;
  if (pace.before && avg > pace.before * .93) { sharp /= .8; pace.settled = true; return resize(); }        // לא עזר, אז הבעיה לא בחדות
  if (avg < 21 || sharp < .55) { pace.settled = sharp < .55; pace.before = 0; return; }
  pace.before = avg; sharp *= .8; resize();
}

const ohad = buildOhad(); scene.add(ohad.root);

// ---------- טקסטורות
function wallTexture(L) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const b = document.createElement('canvas'); b.width = b.height = S; const q = b.getContext('2d');
  g.fillStyle = L.b; g.fillRect(0, 0, S, S); q.fillStyle = '#222'; q.fillRect(0, 0, S, S);
  const base = new THREE.Color(L.a), hsl = {}; base.getHSL(hsl, THREE.SRGBColorSpace);
  const shade = k => `hsl(${hsl.h * 360 + rand() * 8 - 4},${hsl.s * 100}%,${hsl.l * 100 * k}%)`;
  const block = (x, y, w, h, gap) => {
    g.fillStyle = shade(.72 + rand() * .5); const v = 150 + rand() * 90 | 0; q.fillStyle = `rgb(${v},${v},${v})`;
    for (const k of [g, q]) { k.beginPath(); k.roundRect(x + gap, y + gap, w - gap * 2, h - gap * 2, gap * 1.6); k.fill(); }
  };
  if (L.wall === 'brick') for (let r = 0; r < 12; r++) for (let i = -1; i < 6; i++) block(i * 102.4 + (r % 2) * 51, r * S / 12, 102.4, S / 12, 3);
  if (L.wall === 'tile') for (let r = 0; r < 10; r++) for (let i = 0; i < 8; i++) if (rand() > .05) block(i * 64, r * S / 10, 64, S / 10, 1.6);
  if (L.wall === 'house') houseWall(g, q, S, shade, L.b);
  if (L.wall === 'flesh') fleshWall(g, q, S, shade);
  if (L.wall === 'tile') { g.fillStyle = 'rgba(12,34,26,.62)'; g.fillRect(0, S * .6, S, S * .4); g.fillStyle = '#3a1512'; g.fillRect(0, S * .6 - 6, S, 9); }
  for (let i = 0; i < 9000; i++) { g.fillStyle = rand() < .7 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.05)'; g.fillRect(rand() * S, rand() * S, 1 + rand() * 3, 1 + rand() * 3); }
  for (let i = 0; i < 26; i++) { // נזילות ולכלוך
    const x = rand() * S, y = rand() * 200, h = 60 + rand() * 260, gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, 'rgba(10,6,4,.55)'); gr.addColorStop(1, 'transparent'); g.fillStyle = gr; g.fillRect(x, y, 4 + rand() * 22, h);
  }
  const dirt = g.createLinearGradient(0, 330, 0, S); dirt.addColorStop(0, 'transparent'); dirt.addColorStop(1, 'rgba(0,0,0,.75)'); g.fillStyle = dirt; g.fillRect(0, 0, S, S);
  const top = g.createLinearGradient(0, 0, 0, 120); top.addColorStop(0, 'rgba(0,0,0,.45)'); top.addColorStop(1, 'transparent'); g.fillStyle = top; g.fillRect(0, 0, S, 120);
  return [c, b];
}
/* עולם ד: סיבי שריר, ורידים מסתעפים ויבלות. מצייר גם מעבר לשוליים, כדי שלא ייראה תפר בין קיר לקיר */
function fleshWall(g, q, S, shade) {
  const wrap = (x, w, fn) => { for (const d of [-S, 0, S]) if (x + d > -w && x + d < S + w) { for (const k of [g, q]) { k.save(); k.translate(d, 0); } fn(); g.restore(); q.restore(); } };
  g.lineCap = q.lineCap = 'round';
  for (let i = 0; i < 40; i++) {
    const x = i * 197 % S + rand() * 8, w = 20 + rand() * 34, sway = 10 + rand() * 22, f = rand() * 6, p = new Path2D(); for (let y = -20; y <= S + 20; y += 28) p.lineTo(x + Math.sin(y / S * 6.283 + f) * sway, y);
    const deep = shade(.26 + rand() * .18), mid = shade(.62 + rand() * .3), lit = shade(1.05 + rand() * .35);
    wrap(x, 60, () => { for (const [k, cols] of [[g, [deep, mid, lit]], [q, ['#161616', '#777', '#ddd']]]) cols.forEach((col, n) => { k.strokeStyle = col; k.lineWidth = w * [1, .66, .2][n]; k.stroke(p); }); });
  }
  const vein = (x, y, a, w) => { while (w > 1.2) { const nx = x + Math.cos(a) * 17, ny = y + Math.sin(a) * 17; for (const [k, col] of [[g, '#2a0a1c'], [q, '#fff']]) { k.strokeStyle = col; k.lineWidth = w; k.beginPath(); k.moveTo(x, y); k.lineTo(nx, ny); k.stroke(); } x = nx; y = ny; a += rand() * .9 - .45; if (rand() < .16) vein(x, y, a + (rand() < .5 ? .8 : -.8), w * .6); w *= .95; } };
  for (let i = 0; i < 5; i++) vein(60 + rand() * (S - 120), rand() * S, rand() * 6.283, 7);
  for (let i = 0; i < 13; i++) { const x = rand() * S, y = rand() * S, r = 9 + rand() * 20; wrap(x, r, () => { for (const [k, a, b] of [[g, '#d98a6a', 'rgba(70,8,14,0)'], [q, '#fff', 'rgba(255,255,255,0)']]) { const t = k.createRadialGradient(x - r * .2, y - r * .25, 0, x, y, r); t.addColorStop(0, a); t.addColorStop(1, b); k.fillStyle = t; k.fillRect(x - r, y - r, r * 2, r * 2); } }); }
}
/* בית נטוש: טפט מתקלף, טיח שבור עם קרשים חשופים, וחיפוי עץ למטה */
function houseWall(g, q, S, shade, plaster) {
  const base = S * .7;
  for (let x = 0; x < S; x += 32) { g.fillStyle = shade(x % 64 ? .82 : 1); g.fillRect(x, 0, 32, base); }
  q.fillStyle = '#aaa'; q.fillRect(0, 0, S, base);
  g.strokeStyle = 'rgba(50,20,15,.5)'; g.lineWidth = 2;
  for (let y = 22, row = 0; y < base; y += 44, row++) for (let x = row % 2 ? 16 : 48; x < S; x += 64) { g.beginPath(); g.ellipse(x, y, 6, 13, 0, 0, 7); g.moveTo(x - 12, y); g.quadraticCurveTo(x, y + 17, x + 12, y); g.stroke(); }
  const blob = (x, y, rx, ry) => { const p = new Path2D(); for (let i = 0; i <= 26; i++) { const a = i / 26 * 6.283, k = .72 + rand() * .5; p.lineTo(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k); } p.closePath(); return p; };
  for (let i = 0; i < 4; i++) {
    const x = rand() * S, y = 30 + rand() * base * .7, rx = 35 + rand() * 60, ry = 45 + rand() * 75, torn = blob(x, y, rx, ry);
    g.save(); g.shadowColor = '#000'; g.shadowBlur = 12; g.fillStyle = plaster; g.fill(torn); g.restore();
    g.strokeStyle = 'rgba(230,220,190,.55)'; g.lineWidth = 3; g.stroke(torn); q.fillStyle = '#777'; q.fill(torn);
    if (i < 2) {                                             // הטיח נפל ורואים קרשים
      const hole = blob(x, y, rx * .62, ry * .62);
      for (const [k, dark, wood] of [[g, '#0c0705', () => `hsl(27,32%,${17 + rand() * 9}%)`], [q, '#000', () => '#666']]) {
        k.save(); k.clip(hole); k.fillStyle = dark; k.fillRect(0, 0, S, S); for (let b = y - ry; b < y + ry; b += 19) { k.fillStyle = wood(); k.fillRect(0, b, S, 13); } k.restore();
      }
    }
  }
  for (let x = 0; x < S; x += 64) {
    g.fillStyle = `hsl(24,34%,${11 + rand() * 6}%)`; g.fillRect(x, base, 64, S - base); g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(x, base, 3, S);
    q.fillStyle = '#999'; q.fillRect(x + 3, base, 61, S);
  }
  for (const [y, h] of [[base - 6, 13], [S - 30, 30]]) { g.fillStyle = '#3a2517'; g.fillRect(0, y, S, h); q.fillStyle = '#eee'; q.fillRect(0, y, S, h); }
}
function woodTexture(col) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 8; i++) {
    const x = i * 64; g.fillStyle = `rgba(${rand() < .6 ? '0,0,0' : '255,220,170'},${rand() * .28})`; g.fillRect(x, 0, 64, S);
    for (let k = 0; k < 16; k++) { g.fillStyle = `rgba(0,0,0,${rand() * .3})`; g.fillRect(x + rand() * 62, rand() * S * .6, 1 + rand() * 2, S * rand()); }
    g.fillStyle = '#080402'; g.fillRect(x, 0, 4, S); g.fillRect(x, rand() * S, 64, 4);
    if (rand() < .3) { const y = rand() * 400; g.beginPath(); g.moveTo(x + 4, y); g.lineTo(x + 62, y + 12); g.lineTo(x + 40, y + 50 + rand() * 40); g.lineTo(x + 8, y + 40); g.fill(); }
  }
  return c;
}
function floorTexture(col, kind) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, S, S);
  if (kind === 'tile') for (let i = 0; i < 16; i++) { g.fillStyle = (i + (i >> 2)) % 2 ? 'rgba(8,14,10,.62)' : `rgba(200,200,170,${.05 + rand() * .12})`; g.fillRect(i % 4 * 128, (i >> 2) * 128, 126, 126); }
  for (let i = 0; i < 16000; i++) { g.fillStyle = `rgba(${rand() < .6 ? '0,0,0' : '255,255,255'},${rand() * .11})`; g.fillRect(rand() * S, rand() * S, 1 + rand() * 4, 1 + rand() * 4); }
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; if (kind === 'flesh') for (let i = 0; i < 60; i++) { const x = 40 + rand() * 432, y = 40 + rand() * 432, r = 12 + rand() * 26, t = g.createRadialGradient(x, y - r * .3, 0, x, y, r); t.addColorStop(0, 'rgba(190,70,60,.5)'); t.addColorStop(.75, 'rgba(60,8,12,.55)'); t.addColorStop(1, 'transparent'); g.fillStyle = t; g.fillRect(x - r, y - r, r * 2, r * 2); }
  else for (const p of [0, 256]) { g.strokeRect(p, -9, 256, 600); g.strokeRect(-9, p, 600, 256); }
  for (let i = 0; i < 9; i++) { let x = rand() * S, y = rand() * S; g.lineWidth = 1 + rand(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += rand() * 50 - 25, y += rand() * 50 - 25); g.stroke(); }
  return c;
}
const tex = (c, srgb, rx = 1, ry = 1) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t; };
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, 'rgba(255,220,120,.9)'); q.addColorStop(.3, 'rgba(255,180,50,.3)'); q.addColorStop(1, 'transparent'); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

/* מה שרואים כשהדלת נפתחת: לילה, ירח, שער ושביל הביתה */
const nightTex = (() => {
  const w = 420, h = 744, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), hz = h * .6;
  const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#050a1c'); sky.addColorStop(.6, '#14305c'); sky.addColorStop(1, '#4c7196'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 130; i++) { g.fillStyle = `rgba(230,240,255,${rand() * .9})`; const q = .6 + rand() * 1.5; g.fillRect(rand() * w, rand() * hz * .8, q, q); }
  const mx = w * .64, my = h * .2, glow = g.createRadialGradient(mx, my, 30, mx, my, 260); glow.addColorStop(0, 'rgba(210,228,255,.65)'); glow.addColorStop(1, 'transparent'); g.fillStyle = glow; g.fillRect(0, 0, w, hz);
  g.fillStyle = '#eef3fb'; g.beginPath(); g.arc(mx, my, 44, 0, 7); g.fill(); g.fillStyle = 'rgba(150,170,200,.35)'; for (const [x, y, r] of [[-14, -10, 11], [12, 8, 15], [-8, 20, 7], [20, -18, 6]]) { g.beginPath(); g.arc(mx + x, my + y, r, 0, 7); g.fill(); }
  for (let i = 0; i < 9; i++) { const y = my + 20 + i * 24 + rand() * 20, x = rand() * w; g.fillStyle = `rgba(20,34,66,${.12 + rand() * .16})`; g.beginPath(); g.ellipse(x, y, 90 + rand() * 90, 7 + rand() * 9, 0, 0, 7); g.fill(); }
  g.fillStyle = '#1b3049'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 10) g.lineTo(x, hz - 26 - Math.sin(x / 60) * 16 - Math.sin(x / 23) * 5); g.lineTo(w, h); g.fill();
  const pine = (x, y, s, col) => { g.fillStyle = col; g.fillRect(x - s * .03, y - s * .1, s * .06, s * .12); for (let k = 0; k < 7; k++) { const t = y - s * .08 - k * s * .125, q = s * .26 * (1 - k / 7.6); g.beginPath(); g.moveTo(x - q, t + rand() * 5); g.lineTo(x, t - s * .24); g.lineTo(x + q, t + rand() * 5); g.fill(); } };
  for (let i = 0; i < 15; i++) pine(i * 31 + rand() * 14 - 8, hz + 12, 105 + rand() * 60, '#0f2036');
  const land = g.createLinearGradient(0, hz, 0, h); land.addColorStop(0, '#213c4c'); land.addColorStop(1, '#0a1419'); g.fillStyle = land; g.fillRect(0, hz, w, h - hz);
  const path = g.createLinearGradient(0, hz, 0, h); path.addColorStop(0, '#a9bccb'); path.addColorStop(1, '#4c5c68'); g.fillStyle = path; g.beginPath(); g.moveTo(w * .47, hz + 4); g.bezierCurveTo(w * .7, hz + 70, w * .2, hz + 120, w * .12, h); g.lineTo(w * .88, h); g.bezierCurveTo(w * .62, hz + 130, w * .84, hz + 70, w * .53, hz + 4); g.fill();
  for (let i = 0; i < 520; i++) { const t = rand() ** .7, y = hz + 8 + t * (h - hz), x = rand() * w; g.strokeStyle = `rgba(${rand() < .5 ? '8,18,20' : '120,160,170'},${.2 + rand() * .3})`; g.lineWidth = .6 + t; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand() * 5 - 2.5, y - 4 - t * 13); g.stroke(); }
  pine(24, hz + 74, 330, '#050c14'); pine(w - 14, hz + 90, 380, '#050c14');
  g.strokeStyle = '#04080d'; g.lineWidth = 5;                // שער ברזל פתוח
  for (const [x, d] of [[w * .27, -1], [w * .75, 1]]) { g.fillStyle = '#0a121a'; g.fillRect(x - 11, hz - 74, 22, 116); g.fillRect(x - 15, hz - 82, 30, 11); for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(x + d * k * 15, hz + 36 + k * 3); g.lineTo(x + d * k * 15, hz - 58 - k * 3); g.stroke(); } g.beginPath(); g.moveTo(x, hz - 42); g.lineTo(x + d * 80, hz - 56); g.moveTo(x, hz + 22); g.lineTo(x + d * 80, hz + 36); g.stroke(); }
  const mist = g.createLinearGradient(0, hz - 40, 0, hz + 70); mist.addColorStop(0, 'transparent'); mist.addColorStop(.5, 'rgba(150,185,215,.33)'); mist.addColorStop(1, 'transparent'); g.fillStyle = mist; g.fillRect(0, hz - 40, w, 110);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

// ---------- מבוך
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function makeMaze(n) {
  const N = n * 2 + 1, g = Array.from({ length: N }, () => new Uint8Array(N).fill(1)), stack = [[1, 1]]; g[1][1] = 0;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1], o = DIRS.filter(([a, b]) => g[y + b * 2]?.[x + a * 2] === 1);
    if (!o.length) { stack.pop(); continue; }
    const [a, b] = pick(o); g[y + b][x + a] = 0; g[y + b * 2][x + a * 2] = 0; stack.push([x + a * 2, y + b * 2]);
  }
  // פותחים כמעט כל מבוי סתום, כדי שתמיד יהיה לאן לברוח
  for (let y = 1; y < N; y += 2) for (let x = 1; x < N; x += 2) {
    const walls = DIRS.filter(([a, b]) => g[y + b][x + a]);
    if (walls.length === 3 && rand() < .85) { const w = walls.filter(([a, b]) => x + a > 0 && y + b > 0 && x + a < N - 1 && y + b < N - 1); if (w.length) { const [a, b] = pick(w); g[y + b][x + a] = 0; } }
  }
  for (let i = 0; i < n / 3; i++) { // כמה חדרים פתוחים
    const x = 1 + 2 * (rand() * (n - 1) | 0), y = 1 + 2 * (rand() * (n - 1) | 0);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) g[y + b][x + a] = 0;
  }
  return g;
}
const tile = v => Math.floor(v / T), mid = i => (i + .5) * T;
const wallAt = (x, y) => !W.g[y] || W.g[y][x] !== 0;
function distances(tx, ty) {
  const D = W.g.map(r => new Int16Array(r.length).fill(-1)), q = [[tx, ty]]; D[ty][tx] = 0;
  for (let i = 0; i < q.length; i++) { const [x, y] = q[i]; for (const [a, b] of DIRS) if (!wallAt(x + a, y + b) && D[y + b][x + a] < 0) { D[y + b][x + a] = D[y][x] + 1; q.push([x + a, y + b]); } }
  return D;
}
function sees(x0, z0, x1, z1) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .2);
  for (let i = 1; i < n; i++) if (wallAt(tile(lerp(x0, x1, i / n)), tile(lerp(z0, z1, i / n)))) return false;
  return true;
}

// ---------- בניית שלב
let W = null;                                               // העולם הנוכחי
function clearWorld() {
  if (!W) return;
  scene.remove(W.group);
  W.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [].concat(o.material || [])) { for (const k of ['map', 'bumpMap']) if (m[k] && m[k] !== glowTex && m[k] !== nightTex) m[k].dispose(); m.dispose(); } });
  W = null;
}
function buildWorld(L, grid) {
  clearWorld();
  const g = grid || makeMaze(L.size), N = g.length, M = g[0].length, group = new THREE.Group(); scene.add(group);
  W = { L, g, N, M, group, arches: [], walls: [], near: '', keys: [], lamps: [], got: 0, seen: g.map(r => new Uint8Array(r.length)), been: g.map(r => new Uint8Array(r.length)), door: null, open: false };
  scene.fog.color.set(L.fog); scene.background.set(L.fog);

  const house = L.wall === 'house', kinds = grid || house ? 3 : 2;
  const spots = []; g.forEach((r, y) => r.forEach((v, x) => { if (v && DIRS.some(([a, b]) => g[y + b]?.[x + a] === 0)) spots.push([x, y]); }));
  for (let k = 0; k < kinds; k++) {                         // בבית הנטוש יש כמה סוגי קירות, כדי שלא יחזור אותו קרע
    const part = spots.filter(([x, y]) => (x * 7 + y * 5) % kinds === k); if (!part.length) continue;
    const [wc, wb] = wallTexture(L), wallM = new THREE.MeshStandardMaterial({ map: tex(wc, 1), bumpMap: tex(wb), bumpScale: L.wall === 'flesh' ? 2.6 : 5, roughness: L.wall === 'flesh' ? .52 : .82 });
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(T, H, T), wallM, part.length);
    walls.castShadow = walls.receiveShadow = true; walls.frustumCulled = false; group.add(walls); W.walls.push([walls, part]);
  }
  const plane = (fc, y, rot, k, rough) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(M * T, N * T), new THREE.MeshStandardMaterial({ map: tex(fc, 1, M, N), bumpMap: tex(fc, 0, M, N), bumpScale: 2, color: k, roughness: rough }));
    p.rotation.x = rot; p.position.set(M * T / 2, y, N * T / 2); p.receiveShadow = true; group.add(p);
  };
  const fc = house ? woodTexture(L.floor) : floorTexture(L.floor, L.wall);
  plane(fc, 0, -Math.PI / 2, '#fff', .7); plane(house ? floorTexture('#6b6250') : fc, H, Math.PI / 2, '#777', 1);

  // מנורות תקרה מהבהבות
  g.forEach((r, y) => r.forEach((v, x) => {
    if (grid || v || x % 2 === 0 || y % 2 === 0 || (x + y * 3) % 6 !== 4) return;
    const m = new THREE.Mesh(house ? new THREE.SphereGeometry(.09, 14, 10) : new THREE.BoxGeometry(.9, .06, .22), new THREE.MeshStandardMaterial({ color: '#222', emissive: L.lamp, emissiveIntensity: 1 }));
    m.position.set(mid(x), house ? H - .6 : H - .04, mid(y)); m.userData.live = true; group.add(m);
    if (house) { const cord = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .5, 6), new THREE.MeshStandardMaterial({ color: '#111' })); cord.position.set(mid(x), H - .25, mid(y)); group.add(cord); } W.lamps.push({ m, x: mid(x), z: mid(y), seed: rand() * 99, bad: rand() < .45 });
  }));
  // כתובות על הקירות
  const faces = []; spots.forEach(([x, y]) => DIRS.forEach(([a, b]) => { if (g[y + b]?.[x + a] === 0) faces.push([x, y, a, b]); }));
  W.decor = {};                                             // מה תלוי על כל קיר, כדי לפנות מקום לדלת
  const hang = (o, [x, y, a, b], h, out) => { o.position.set(mid(x) + a * (T / 2 + out), h, mid(y) + b * (T / 2 + out)); o.rotation.y = Math.atan2(a, b); group.add(o); W.decor[[x, y, a, b]] = o; };
  if (!grid) for (const text of GRAFFITI) {
    const face = faces.splice(rand() * faces.length | 0, 1)[0];
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const q = c.getContext('2d');
    q.direction = 'rtl'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = '#8d0b10';
    let s = 110; do q.font = `${s -= 4}px "Wet Paint",sans-serif`; while (q.measureText(text).width > 490);
    q.fillText(text, 256, 120);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.15), new THREE.MeshStandardMaterial({ map: tex(c, 1), transparent: true, roughness: .3, polygonOffset: true, polygonOffsetFactor: -2 }));
    hang(p, face, 1.65, .012);
  }
  if (!grid) { furnish(L.wall, group, faces, hang, g); shadeEdges(group, g); }
  return W;
}
/* מציירים קודם את הקירות הקרובים, כדי שלא נצבע לחינם מה שמוסתר מאחוריהם. מתעדכן רק כשעוברים משבצת */
const m4 = new THREE.Matrix4();
function sortWalls(x, z) {
  const tx = tile(x), tz = tile(z), key = tx + ',' + tz; if (W.near === key) return; W.near = key;
  for (const [mesh, part] of W.walls) {
    const list = part.map(([a, b]) => [a, b, (a - tx) ** 2 + (b - tz) ** 2]).filter(q => q[2] < 200).sort((p, q) => p[2] - q[2]);
    list.forEach(([a, b], i) => mesh.setMatrixAt(i, m4.makeTranslation(mid(a), H / 2, mid(b)))); mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true;
  }
}
/* מאחד את כל החפצים שלא זזים לגוף אחד לכל חומר. מאות ציורים בפריים הופכים לכמה בודדים */
function bake(group) {
  const by = new Map(), done = []; group.updateMatrixWorld(true);
  (function walk(o) { for (const c of o.children) { if (c.userData.live) continue; if (c.isMesh && !c.isInstancedMesh) { if (!by.has(c.material)) by.set(c.material, []); by.get(c.material).push(c); } if (c.visible) walk(c); else c.traverse(q => q.isMesh && done.push(q)); } })(group);
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const [mat, all] of by) {
    const list = all.filter(o => !done.includes(o)); if (list.length < 2) continue;
    const P = [], N = [], U = [], I = [];
    for (const o of list) {
      const { position: p, normal: n, uv } = o.geometry.attributes, base = P.length / 3, ix = o.geometry.index; nm.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); U.push(uv.getX(i), uv.getY(i)); }
      if (ix) for (let i = 0; i < ix.count; i++) I.push(base + ix.getX(i)); else for (let i = 0; i < p.count; i++) I.push(base + i);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    const one = new THREE.Mesh(g, mat); one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow; group.add(one);
    list.forEach(o => { o.geometry.dispose(); o.removeFromParent(); });
  }
}
const lump = (p, w, h, d, m, x, y, z, rot = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.z = rot; o.castShadow = o.receiveShadow = true; p.add(o); return o; };
function furniture() {                                      // הרהיטים של הבית הנטוש. כל פונקציה מחזירה פריט אחד
  const M = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .9, ...o }), box = lump;
  const wood = M('#4b3220'), old = M('#2c1c12'), glass = M('#0a1018', { emissive: '#1d3048', emissiveIntensity: .7, roughness: .2 }), portrait = M('#fff', { map: tex(portraitCanvas(), 1) }), knob = M('#8a6a2a', { metalness: .6, roughness: .4 });
  return {
    glass,
    window() {
      const o = new THREE.Group(); box(o, 1.3, 1.3, .04, glass, 0, 0, .02); for (const s of [-1, 1]) { box(o, .11, 1.5, .1, old, s * .68, 0, .04); box(o, 1.47, .11, .1, old, 0, s * .7, .04); } box(o, .05, 1.3, .06, old, 0, 0, .04);
      for (let k = 0; k < 3; k++) box(o, 1.75, .2, .04, wood, (rand() - .5) * .1, .42 - k * .42, .1 + k * .012, (rand() - .5) * .45); return o;
    },
    picture() { const o = new THREE.Group(); o.rotation.order = 'YXZ'; box(o, .62, .8, .05, old, 0, 0, .025); const f = new THREE.Mesh(new THREE.PlaneGeometry(.48, .66), portrait); f.position.z = .056; o.add(f); return o; },
    dresser() {
      const o = new THREE.Group(); box(o, 1.15, .95, .26, wood, 0, .475, .13); box(o, 1.25, .06, .3, old, 0, .98, .15);
      for (let k = 0; k < 3; k++) { const open = rand() < .35 ? .07 : 0; box(o, 1, .24, .03, old, 0, .2 + k * .28, .27 + open, open ? .06 : 0); for (const s of [-1, 1]) box(o, .05, .05, .03, knob, s * .28, .2 + k * .28, .3 + open); } return o;
    },
    rubble(p, x, z) { for (let k = 0; k < 3; k++) box(p, .5 + rand() * .7, .035, .11, wood, x + (rand() - .5) * 1.5, .02 + k * .012, z + (rand() - .5) * 1.5).rotation.set(0, rand() * 6, 0); },
  };
}
/* דיוקן ישן: צללית של מישהו עם ראש גדול */
function portraitCanvas() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 132; const g = c.getContext('2d'), b = g.createRadialGradient(48, 52, 8, 48, 66, 80); b.addColorStop(0, '#a08c5e'); b.addColorStop(1, '#2c2212'); g.fillStyle = b; g.fillRect(0, 0, 96, 132);
  g.fillStyle = '#150f0a'; g.beginPath(); g.ellipse(48, 128, 34, 26, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(48, 62, 25, 38, 0, 0, 7); g.fill(); for (const s of [-1, 1]) { g.beginPath(); g.ellipse(48 + s * 26, 64, 5, 9, 0, 0, 7); g.fill(); }
  g.fillStyle = '#d8cba0'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(48 + s * 10, 58, 4.5, 2.6, 0, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(230,215,170,.35)'; g.beginPath(); g.moveTo(8, 0); g.lineTo(40, 74); g.lineTo(30, 132); g.stroke(); return c;
}
/* כתם עם שוליים לא סדירים, לשלוליות ולכלוך */
const splatTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff';
  g.beginPath(); for (let i = 0; i <= 80; i++) { const a = i / 80 * 6.283, r = 72 + 20 * Math.sin(a * 3 + 1) + 13 * Math.sin(a * 5) + 7 * Math.sin(a * 11 + 2); g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.fill();
  for (let i = 0; i < 34; i++) { const a = rand() * 6.283, d = 92 + rand() * 30, r = 1 + rand() * 7; g.beginPath(); g.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r, 0, 7); g.fill(); }
  return new THREE.CanvasTexture(c);
})();
/* החפצים של שלושת העולמות האחרים. ציר z יוצא מהקיר, x לאורכו */
function props(kind) {
  const M = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o }), box = lump, G = () => new THREE.Group();
  const put = (p, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const cyl = (r, h, n = 12, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n), ring = (r, w, n = 18) => new THREE.TorusGeometry(r, w, 7, n);
  const dark = M('#0a0908');
  if (kind === 'brick') {
    const wood = M('#6a4727'), slat = M('#3c2614'), rust = M('#6d3a20', { metalness: .4, roughness: .6 }), iron = M('#34383b', { metalness: .5, roughness: .5 }), red = M('#8c1c14', { metalness: .3, roughness: .5 }), bulb = M('#300', { emissive: '#ff2010', emissiveIntensity: 2.2 }), jar = [M('#5d7a3a', { roughness: .15, emissive: '#1c2a0c' }), M('#8a5a1c', { roughness: .15, emissive: '#2c1804' })];
    const crate = (o, s, x, y, r) => { const c = G(); c.position.set(x, y + s / 2, .17); c.rotation.y = r; o.add(c); box(c, s, s, .3, wood, 0, 0, 0); for (const k of [-1, 1]) { box(c, s + .03, .07, .33, slat, 0, k * (s / 2 - .035), 0); box(c, .07, s, .33, slat, k * (s / 2 - .035), 0, 0); } box(c, s * 1.2, .06, .32, slat, 0, 0, 0, .78); };
    return {
      hung: [
        () => { const o = G(); crate(o, .62, -.33, 0, .06); crate(o, .5, .3, 0, -.12); crate(o, .46, -.24, .63, -.1); return o; },
        () => { const o = G(); for (const x of [-.32, .24]) { put(o, cyl(.23, .78, 16), x < 0 ? rust : iron, x, .39, .1); for (const y of [.06, .27, .51, .74]) put(o, ring(.235, .014, 20), dark, x, y, .1, Math.PI / 2); } return o; },
        () => { const o = G(); box(o, .5, .72, .14, iron, 0, 1.5, .07); box(o, .42, .62, .02, M('#454a4c', { metalness: .5 }), .03, 1.5, .15); put(o, new THREE.SphereGeometry(.035, 10, 8), bulb, -.14, 1.74, .17); put(o, cyl(.025, 1.2, 8), dark, 0, 2.46, .04); put(o, cyl(.025, 1.14, 8), dark, .13, .57, .04); return o; },
        () => { const o = G(); put(o, cyl(.07, H, 12), rust, 0, H / 2, .12); for (const y of [.5, 1.9]) put(o, cyl(.1, .08, 12), iron, 0, y, .12); put(o, ring(.15, .02), red, 0, 1.25, .26); for (const r of [0, 1.05, 2.1]) box(o, .3, .025, .02, red, 0, 1.25, .26, r); put(o, cyl(.02, .16, 8), iron, 0, 1.25, .2, Math.PI / 2); return o; },
        () => { const o = G(); for (const y of [.95, 1.5]) { box(o, 1.3, .04, .24, slat, 0, y, .12); for (const x of [-.5, .5]) box(o, .04, .16, .2, iron, x, y - .1, .1); for (let k = 0; k < 5; k++) if (rand() < .75) { const h = .14 + rand() * .12, x = -.5 + k * .25; put(o, cyl(.055, h, 10), jar[k % 2], x, y + .02 + h / 2, .12); put(o, cyl(.058, .025, 10), iron, x, y + .03 + h, .12); } } return o; },
      ],
      along(p) { put(p, cyl(.075, T, 10), rust, 0, H - .22, .14, 0, 0, Math.PI / 2); put(p, cyl(.035, T, 8), iron, 0, H - .42, .09, 0, 0, Math.PI / 2); put(p, cyl(.1, .07, 12), iron, 0, H - .22, .14, 0, 0, Math.PI / 2); },
      arch(p) { for (const s of [-1, 1]) { box(p, .16, H, .2, slat, s * (T / 2 - .08), H / 2, 0); box(p, .09, .62, .12, slat, s * (T / 2 - .32), H - .42, 0, s * .8); } box(p, T, .2, .22, slat, 0, H - .1, 0); },
      puddle: M('#0b0d10', { roughness: .04, metalness: .2 }),
    };
  }
  if (kind === 'tile') {
    const steel = M('#56665f', { metalness: .35, roughness: .5 }), steel2 = M('#42524c', { metalness: .35, roughness: .5 }), china = M('#b9bfae', { roughness: .25 }), glass = M('#26332f', { metalness: .6, roughness: .08, emissive: '#0c1512' }), cork = M('#5a4326'), pages = [M('#b9b08c'), M('#a59a74'), M('#c4bda0')], chrome = M('#7d8583', { metalness: .7, roughness: .3 }), blood = M('#4d080a', { roughness: .3 });
    return {
      hung: [
        () => { const o = G(); for (let k = 0; k < 3; k++) { const x = (k - 1) * .42, open = rand() < .3; box(o, .41, 1.95, .24, open ? dark : k % 2 ? steel : steel2, x, .975, .12); const d = G(); d.position.set(x - .2, .975, .25); d.rotation.y = open ? -.7 : 0; o.add(d); box(d, .39, 1.9, .02, k % 2 ? steel2 : steel, .2, 0, 0); for (let v = 0; v < 4; v++) box(d, .2, .018, .01, dark, .2, .72 - v * .05, .014); box(d, .03, .12, .03, chrome, .34, 0, .02); } return o; },
        () => { const o = G(); box(o, .62, .16, .3, china, 0, .84, .15); box(o, .48, .02, .2, dark, 0, .925, .16); put(o, cyl(.035, .8, 8), chrome, 0, .4, .1); put(o, cyl(.015, .16, 8), chrome, 0, 1.02, .08); put(o, cyl(.013, .12, 8), chrome, 0, 1.09, .13, Math.PI / 2); box(o, .64, .8, .03, chrome, 0, 1.68, .015); box(o, .58, .74, .02, glass, 0, 1.68, .026); for (const [l, r, x, y] of [[.4, .7, -.05, 1.7], [.3, -.4, .1, 1.78], [.25, 1.6, .02, 1.55]]) box(o, l, .006, .004, china, x, y, .038, r); box(o, .05, .3, .01, blood, .2, .78, .302); return o; },
        () => { const o = G(); for (let k = 0; k < 9; k++) box(o, .075, .62, .1, china, (k - 4) * .095, .48, .1); for (const y of [.24, .72]) put(o, cyl(.022, .95, 8), chrome, 0, y, .1, 0, 0, Math.PI / 2); return o; },
        () => { const o = G(); box(o, 1.25, .82, .04, cork, 0, 1.6, .02); for (const [w, h, x, y] of [[1.31, .05, 0, 2.02], [1.31, .05, 0, 1.18]]) box(o, w, h, .06, steel2, x, y, .03); for (const x of [-.64, .64]) box(o, .05, .86, .06, steel2, x, 1.6, .03); for (let k = 0; k < 6; k++) box(o, .2 + rand() * .08, .26, .006, pages[k % 3], -.44 + k % 3 * .42 + rand() * .1, 1.42 + (k / 3 | 0) * .38, .045 + k * .002, rand() * .5 - .25); return o; },
      ],
      along(p) { box(p, T, .05, .22, steel2, 0, H - .3, .13); box(p, T, .1, .02, steel2, 0, H - .26, .24); for (const [r, z] of [[.028, .1], [.02, .16]]) put(p, cyl(r, T, 7), dark, 0, H - .24, z, 0, 0, Math.PI / 2); if (rand() < .35) for (let k = 0; k < 3; k++) { const h = .3 + rand() * .7; put(p, cyl(.009, h, 5), dark, rand() * .3, H - .3 - h / 2, .22, rand() * .1, 0, rand() * .24 - .12); } },
      arch(p) { for (const s of [-1, 1]) box(p, .09, H, .24, steel2, s * (T / 2 - .045), H / 2, 0); box(p, T, .28, .24, steel2, 0, H - .14, 0); },
      puddle: M('#0a1410', { roughness: .03, metalness: .25 }),
    };
  }
  const bone = M('#b8a884', { roughness: .6 }), meat = M('#7d1d1f', { roughness: .3 }), lip = M('#a03234', { roughness: .25 }), gut = M('#4d1016', { roughness: .3 });
  const cord = (pts, r, m) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), 14, r, 7), m);
  const e = document.createElement('canvas'); e.width = e.height = 128; { const g = e.getContext('2d'); g.fillStyle = '#d9cfae'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#a31c1c'; for (let i = 0; i < 26; i++) { g.beginPath(); g.moveTo(rand() * 128, rand() * 128); g.lineTo(rand() * 128, rand() * 128); g.globalAlpha = .4; g.stroke(); } g.globalAlpha = 1; for (const [r, col] of [[24, '#3a1206'], [21, '#d08a10'], [10, '#050202']]) { g.fillStyle = col; g.beginPath(); g.ellipse(32, 64, r / 2, r, 0, 0, 7); g.fill(); } }   // u=.25 הוא הכיוון של z
  const eyeM = M('#fff', { map: tex(e, 1), roughness: .08, emissive: '#fff', emissiveIntensity: .12 }); eyeM.emissiveMap = eyeM.map;
  return {
    hung: [
      () => { const o = G(); for (const [x, y, r] of [[-.28, 1.75, .2], [.22, 1.52, .15], [.12, 1.98, .11]]) { const b = put(o, new THREE.SphereGeometry(r, 20, 14), eyeM, x, y, .02); b.userData.live = true; b.userData.eye = true; put(o, ring(r * 1.02, r * .3, 20), lip, x, y, .03); } return o; },
      () => { const o = G(); put(o, new THREE.SphereGeometry(1, 18, 12), dark, 0, 1.4, -.02).scale.set(.46, .3, .1); const l = put(o, ring(1, .16, 26), lip, 0, 1.4, .03); l.scale.set(.47, .31, .5); for (let k = 0; k < 9; k++) for (const s of [-1, 1]) { const x = (k - 4) * .092, h = .13 + rand() * .06; put(o, new THREE.ConeGeometry(.036, h, 6), bone, x, 1.4 + s * (.29 * Math.sqrt(1 - (x / .46) ** 2) - h / 2), .07, 0, 0, s > 0 ? Math.PI : 0); } return o; },
      () => { const o = G(); for (let k = 0; k < 4; k++) { const x = -.6 + k * .4; o.add(cord([[x, 0, .02], [x + rand() * .3 - .15, .8, .1 + rand() * .06], [x + rand() * .4 - .2, 1.7, .05], [x + rand() * .3, 2.4, .13], [x, H, .02]], .045 + rand() * .035, k % 2 ? meat : gut)); } return o; },
      () => { const o = G(); for (let k = 0; k < 7; k++) { const r = .1 + rand() * .15; put(o, new THREE.SphereGeometry(r, 14, 10), k % 2 ? meat : gut, rand() * 1.1 - .55, r * .7 + rand() * .5, .02); } return o; },
    ],
    along(p) { for (let k = 0; k < 3; k++) { const h = .2 + rand() * .55; put(p, new THREE.ConeGeometry(.05, h, 7), k % 2 ? meat : gut, rand() * T - T / 2, H - h / 2, .15 + rand() * .5, Math.PI); } },
    arch(p) { for (const s of [-1, 1]) { const o = cord([[s * T / 2, .1, 0], [s * (T / 2 - .1), 1.2, .02], [s * (T / 2 - .2), 2.1, 0], [s * .72, 2.8, 0], [0, H - .06, 0]], .07, bone); o.castShadow = true; p.add(o); } },
    puddle: M('#3d0305', { roughness: .05 }),
  };
}
/* מפזר חפצים על הקירות, צינורות לאורך התקרה, קורות במסדרונות ושלוליות */
function furnish(kind, group, faces, hang, g) {
  const house = kind === 'house', F = house ? furniture() : props(kind), n = Math.round(faces.length * .3);
  if (house) {                                              // קורות עץ גם בבית
    const beam = new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: .9 }); F.puddle = new THREE.MeshStandardMaterial({ color: '#1a120a', roughness: .15 });
    F.arch = p => { lump(p, T, .2, .2, beam, 0, H - .1, 0); for (const s of [-1, 1]) lump(p, .08, H, .16, beam, s * (T / 2 - .04), H / 2, 0); };
  }
  if (F.along) for (const [x, y, a, b] of faces) if (a > 0 || b > 0) { const p = new THREE.Group(); p.position.set(mid(x) + a * T / 2, 0, mid(y) + b * T / 2); p.rotation.y = Math.atan2(a, b); group.add(p); F.along(p); }
  for (let i = 0; i < n; i++) {
    const f = faces.splice(rand() * faces.length | 0, 1)[0], kind = i % 3;
    if (!house) hang(F.hung[i % F.hung.length](), f, 0, 0);
    else if (kind === 0) hang(F.window(), f, 1.75, 0);
    else if (kind === 1) { const o = F.picture(); hang(o, f, 1.75, 0); o.rotation.z = (rand() - .5) * .7; }
    else hang(F.dresser(), f, 0, 0);
  }
  Object.assign(F.puddle, { transparent: true, depthWrite: false, alphaMap: splatTex, polygonOffset: true, polygonOffsetFactor: -2 });
  g.forEach((r, y) => r.forEach((v, x) => {
    if (v) return; if (house && rand() < .22) F.rubble(group, mid(x), mid(y));
    if (rand() < .13) { const s = .8 + rand() * 1.3, p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), F.puddle); p.rotation.set(-Math.PI / 2, 0, rand() * 6); p.position.set(mid(x) + rand() * .6 - .3, .006, mid(y) + rand() * .6 - .3); p.receiveShadow = true; group.add(p); }
    const across = wallAt(x - 1, y) && wallAt(x + 1, y) && wallAt(x - 1, y + 1) && wallAt(x + 1, y + 1) && !wallAt(x, y + 1), down = wallAt(x, y - 1) && wallAt(x, y + 1) && wallAt(x + 1, y - 1) && wallAt(x + 1, y + 1) && !wallAt(x + 1, y);
    if ((across || down) && rand() < .42) { const p = new THREE.Group(); p.position.set(mid(x) + (down ? T / 2 : 0), 0, mid(y) + (across ? T / 2 : 0)); p.rotation.y = down ? Math.PI / 2 : 0; group.add(p); F.arch(p); W.arches.push(p); }
  }));
  W.eyes = []; group.traverse(o => { if (o.userData.eye) W.eyes.push(o); });
}
/* צל רך איפה שהרצפה והתקרה פוגשות קיר */
function shadeEdges(group, g) {
  const s = 24, c = document.createElement('canvas'); c.width = W.M * s; c.height = W.N * s; const q = c.getContext('2d');
  g.forEach((r, y) => r.forEach((v, x) => {
    if (v) { q.fillStyle = 'rgba(0,0,0,.8)'; q.fillRect(x * s, y * s, s, s); return; }
    for (const [a, b] of DIRS) if (wallAt(x + a, y + b)) { const x0 = (x + .5 + a / 2) * s, y0 = (y + .5 + b / 2) * s, t = q.createLinearGradient(x0, y0, x0 - a * s * .4, y0 - b * s * .4); t.addColorStop(0, 'rgba(0,0,0,.62)'); t.addColorStop(.4, 'rgba(0,0,0,.2)'); t.addColorStop(1, 'transparent'); q.fillStyle = t; q.fillRect(x * s, y * s, s, s); }
  }));
  const m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const [h, rot] of [[.004, -Math.PI / 2], [H - .004, Math.PI / 2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(W.M * T, W.N * T), m); p.rotation.x = rot; p.position.set(W.M * T / 2, h, W.N * T / 2); p.userData.live = true; p.renderOrder = -1; if (rot > 0) { p.geometry.attributes.uv.array.forEach((_, i, a) => { if (i % 2) a[i] = 1 - a[i]; }); } group.add(p); }
}
function addKey(x, y) {
  const k = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#e0a526', metalness: .7, roughness: .3, emissive: '#c07a08', emissiveIntensity: .8 });
  const add = (geo, px, py) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, 0); k.add(o); };
  add(new THREE.TorusGeometry(.1, .03, 10, 24), 0, .17); add(new THREE.CylinderGeometry(.024, .024, .3, 10), 0, -.08);
  add(new THREE.BoxGeometry(.1, .035, .03), .06, -.2); add(new THREE.BoxGeometry(.07, .035, .03), .05, -.13);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); glow.scale.setScalar(1.5); k.add(glow);
  k.userData.live = true; k.position.set(mid(x), 1.1, mid(y)); W.group.add(k); W.keys.push({ o: k, x: k.position.x, z: k.position.z, tx: x, ty: y, seen: false });
}
function addDoor(x, y, a, b) {                              // משבצת הקיר והכיוון שאליו הדלת פונה
  const hung = W.decor[[x, y, a, b]]; if (hung) hung.visible = false;
  const door = new THREE.Group(), px = mid(x) + a * T / 2, pz = mid(y) + b * T / 2;
  const steel = new THREE.MeshStandardMaterial({ color: '#35322e', metalness: .3, roughness: .55 }), frame = new THREE.MeshStandardMaterial({ color: '#15110f' });
  const box = (w, h, d, m, bx, by, bz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(bx, by, bz); door.add(o); return o; };
  box(1.6, 2.5, .1, frame, 0, 1.25, .02); const beyond = new THREE.MeshBasicMaterial({ color: '#000', fog: false, map: nightTex }), out = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.3), beyond); out.position.set(0, 1.15, .081); door.add(out);
  const ray = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 2.5), new THREE.MeshBasicMaterial({ color: '#7fa8e0', transparent: true, opacity: 0, map: softTex(32, 64, (u, v) => Math.sin(u * Math.PI) ** .7 * (1 - v) ** 1.4), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); ray.rotation.x = -Math.PI / 2; ray.position.set(0, .02, 1.36); door.add(ray);
  const leaf = new THREE.Group(); leaf.position.set(-.65, 0, .1); door.add(leaf);
  lump(leaf, 1.3, 2.3, .08, steel, .65, 1.15, 0); for (const h of [.5, 1.15, 1.8]) lump(leaf, 1.2, .07, .03, frame, .65, h, .05);
  lump(leaf, .08, .25, .1, new THREE.MeshStandardMaterial({ color: '#c9a23a', metalness: .8, roughness: .3 }), 1.15, 1.1, .08);
  const sign = box(.8, .16, .1, new THREE.MeshStandardMaterial({ color: '#000', emissive: '#f00', emissiveIntensity: 2 }), 0, 2.68, .08);
  for (const p of W.arches) if (Math.hypot(p.position.x - px, p.position.z - pz) < 2.6) p.visible = false;     // לא חוסמים את הדלת הנפתחת
  door.position.set(px, 0, pz); door.rotation.y = Math.atan2(a, b); door.userData.live = true; W.group.add(door);
  W.door = { ray, x: px + a * .5, z: pz + b * .5, px, pz, a, b, sign, leaf, beyond, tx: x + a, ty: y + b, seen: false };
  doorLight.position.set(px + a * .8, 2.5, pz + b * .8); doorLight.color.set('#f00'); doorLight.intensity = 5;
}

// ---------- מצב משחק
const P = { x: 0, z: 0, yaw: 0, pitch: 0, stamina: 1, tired: false, torch: true, bob: 0, moving: 0, running: false };
const O = { x: 0, z: 0, node: null, mode: 'patrol', D: null, goal: null, lost: 0, wait: 0, yaw: 0, speed: 0, rage: 0, stepAt: 0, lastX: 0, lastZ: 0, look: 0 };
let wonT = 0, state = 'title', level = 0, clock = 0, spent = 0, dieT = 0, shake = 0, creakAt = 9, lockedMsgAt = 0, msgTimer = 0;
const keysDown = new Set(), stick = { x: 0, y: 0, id: null, cx: 0, cy: 0, run: false }; let touchRun = false;

function say(t, ms = 2600) { $('msg').textContent = t; $('msg').style.opacity = 1; clearTimeout(msgTimer); msgTimer = setTimeout(() => $('msg').style.opacity = 0, ms); }
function show(id) { if (state !== 'play') $('msg').style.opacity = 0; for (const s of ['title', 'name', 'worlds', 'board', 'card']) $(s).hidden = s !== id; $('hud').hidden = ['title', 'die', 'won', 'dead', 'intro'].includes(state); $('touch').hidden = !(TOUCH && state === 'play'); }
const showKeys = () => {
  const k = $('keys'); k.setAttribute('aria-label', `מפתחות: ${W.got} מתוך ${W.keys.length}`); k.replaceChildren(...W.keys.map((_, i) => { const e = document.createElement('i'); if (i < W.got) e.className = 'got'; return e; }));
  if (W.open) { const b = document.createElement('b'); b.textContent = 'לדלת!'; k.append(b); }
};

function startLevel(i) {
  level = i; const L = LEVELS[i]; buildWorld(L);
  const free = []; W.g.forEach((r, y) => r.forEach((v, x) => { if (!v && x % 2 && y % 2) free.push([x, y]); }));
  const [sx, sy] = pick(free), D = distances(sx, sy);
  const far = [...free].sort((a, b) => D[b[1]][b[0]] - D[a[1]][a[0]]);
  // הדלת בקיר החיצוני, רחוק מההתחלה
  const N = W.N, edge = ([x, y]) => DIRS.find(([a, b]) => x + a === 0 || y + b === 0 || x + a === N - 1 || y + b === N - 1), [dx, dy] = far.find(edge), [ea, eb] = edge([dx, dy]);
  addDoor(dx + ea, dy + eb, -ea, -eb);
  bake(W.group);
  // מפתחות מפוזרים רחוק זה מזה
  const fields = [D, distances(dx, dy)];
  for (let k = 0; k < L.keys; k++) {
    let best, bs = -1; for (const [x, y] of free) { const s = Math.min(...fields.map(f => f[y][x])) + rand() * 1.5; if (s > bs) { bs = s; best = [x, y]; } }
    addKey(...best); fields.push(distances(...best));
  }
  const open = DIRS.find(([a, b]) => !wallAt(sx + a, sy + b));
  Object.assign(P, { x: mid(sx), z: mid(sy), yaw: Math.atan2(-open[0], -open[1]), pitch: 0, stamina: 1, tired: false, torch: true, bob: 0, moving: 0 });
  const [ox, oy] = far[rand() * 4 | 0];
  Object.assign(O, { x: mid(ox), z: mid(oy), node: null, mode: 'patrol', D: null, goal: null, lost: 0, wait: 4, speed: 0, rage: 0 });
  spent = 0; shake = 0; ohad.root.visible = true; amb.intensity = 1.3; faceLight.intensity = 0;
  $('danger').style.opacity = $('flash').style.opacity = 0; showKeys(); draw(0);
}

function setGoal(x, y) { O.goal = [x, y]; O.D = distances(x, y); O.node = null; }
function patrolGoal() {                                     // מסתובב באזור של השחקן, לא ישר אליו
  const D = distances(tile(P.x), tile(P.z)), c = [], want = 9 - W.L.tier;
  D.forEach((r, y) => r.forEach((d, x) => { if (d >= 2 && Math.abs(d - want) < 5) c.push([x, y]); }));
  setGoal(...(pick(c) || [tile(P.x), tile(P.z)]));
}
function spot() {
  if (O.mode !== 'chase') { O.mode = 'chase'; O.goal = null; O.node = null; Sound.spotted(); shake = CALM ? 0 : .25; say(pick(['הוא ראה אותך', 'רוץ!', 'אוהד בא']), 1500); }
  O.lost = 0;
}

function updateOhad(dt) {
  const L = W.L, dx = P.x - O.x, dz = P.z - O.z, dist = Math.hypot(dx, dz), los = dist < 24 && sees(O.x, O.z, P.x, P.z);
  O.wait -= dt;
  const front = (dx * Math.sin(O.yaw) + dz * Math.cos(O.yaw)) / (dist || 1);
  if (los && spent > 4) {
    if (O.mode === 'chase' ? dist < 20 : dist < 2.2 || (front > .35 && dist < (P.torch ? L.sight : L.sight * .5))) spot();
  }
  const ptx = tile(P.x), pty = tile(P.z);
  if (O.mode === 'chase') {
    if (!los) O.lost += dt;
    if (O.lost < 1.6) { O.lastX = ptx; O.lastZ = pty; }
    if (!O.goal || O.goal[0] !== O.lastX || O.goal[1] !== O.lastZ) { const keep = O.node; setGoal(O.lastX, O.lastZ); O.node = keep; }
    if (O.lost > 5.5) { O.mode = 'search'; O.look = 3; O.goal = null; say('איבד אותך. בינתיים.', 1800); }
  } else if (P.running && spent > 4 && O.mode === 'patrol') {   // שומע ריצה
    const D = distances(ptx, pty), d = D[tile(O.z)][tile(O.x)];
    if (d >= 0 && d * T < 11 + L.tier * 2.5) { O.mode = 'search'; O.look = 2; setGoal(ptx, pty); O.wait = 0; }
  }
  const tx = tile(O.x), ty = tile(O.z);
  if (O.mode !== 'chase') {
    if (!O.goal) { if (O.wait <= 0) { if (O.mode === 'search' && O.look-- <= 0) O.mode = 'patrol'; patrolGoal(); } }
    else if (tx === O.goal[0] && ty === O.goal[1]) { O.goal = null; O.wait = 1 + rand() * 1.5; if (O.mode === 'search' && O.look-- <= 0) O.mode = 'patrol'; }
  }
  // תנועה
  let vx = 0, vz = 0; const chase = O.mode === 'chase';
  let sp = chase ? L.chase * (W.open ? 1.07 : 1) : O.mode === 'search' ? L.patrol * 1.35 : L.patrol;
  if (chase && los && dist < T * 1.1) { vx = dx; vz = dz; O.node = null; }
  else if (O.goal && O.D) {
    if (!O.node || Math.hypot(mid(O.node[0]) - O.x, mid(O.node[1]) - O.z) < .12) {
      let best = [tx, ty], bd = O.D[ty][tx];
      for (const [a, b] of DIRS) { const d = O.D[ty + b]?.[tx + a] ?? -1; if (d >= 0 && d < bd) { bd = d; best = [tx + a, ty + b]; } }
      O.node = best;
    }
    vx = mid(O.node[0]) - O.x; vz = mid(O.node[1]) - O.z;
  }
  const l = Math.hypot(vx, vz); if (l < .02) sp = 0;
  O.speed = lerp(O.speed, sp, Math.min(1, dt * 5));
  if (l > .02) {
    const s = Math.min(l, O.speed * dt); O.x += vx / l * s; O.z += vz / l * s;
    let da = Math.atan2(vx, vz) - O.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); O.yaw += da * Math.min(1, dt * 8);
  } else O.yaw += Math.sin(clock * 1.4) * dt * 1.2;
  O.rage = lerp(O.rage, chase ? 1 : 0, Math.min(1, dt * 4));
  O.stepAt -= O.speed * dt; if (O.stepAt < 0) { O.stepAt = 1.25; Sound.ohadStep(); if (dist < 5 && !CALM) shake = Math.max(shake, .05); }
  if (dist < .95 && los) die();
  return dist;
}

function updatePlayer(dt) {
  let f = (keysDown.has('KeyW') || keysDown.has('ArrowUp')) - (keysDown.has('KeyS') || keysDown.has('ArrowDown')) - stick.y;
  let s = (keysDown.has('KeyD') || keysDown.has('ArrowRight')) - (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) + stick.x * .55;
  if (stick.id !== null && lookId === null) P.yaw -= stick.x * Math.abs(stick.x) * 1.9 * sens * dt;   // בטלפון הטיה הצידה גם מסובבת, אז אפשר לשחק ביד אחת
  const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } const mag = Math.min(1, l);
  P.running = mag > .3 && !P.tired && (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') || touchRun || stick.run);
  P.stamina = clamp(P.stamina + dt * (P.running ? -1 / 5.5 : mag > .1 ? 1 / 9 : 1 / 6), 0, 1);
  if (P.stamina === 0) P.tired = true; if (P.stamina > .3) P.tired = false;
  const v = P.running ? RUN : WALK, sn = Math.sin(P.yaw), cs = Math.cos(P.yaw);
  const mx = (-sn * f + cs * s) * v * dt, mz = (-cs * f - sn * s) * v * dt, R = .34;
  const hit = (x, z) => wallAt(tile(x - R), tile(z - R)) || wallAt(tile(x + R), tile(z - R)) || wallAt(tile(x - R), tile(z + R)) || wallAt(tile(x + R), tile(z + R));
  if (!hit(P.x + mx, P.z)) P.x += mx; if (!hit(P.x, P.z + mz)) P.z += mz;
  P.moving = lerp(P.moving, mag, Math.min(1, dt * 8));
  const before = Math.floor(P.bob); P.bob += mag * v * dt / 1.5; if (Math.floor(P.bob) !== before) Sound.step(P.running);

  for (const k of W.keys) if (!k.got && Math.hypot(k.x - P.x, k.z - P.z) < 1) {
    k.got = true; k.o.visible = false; W.got++; Sound.key();
    if (W.got === W.keys.length) {
      W.open = true; W.door.sign.material.emissive.set('#0f4'); doorLight.color.set('#2f6'); doorLight.intensity = 16; W.door.seen = true;
      Sound.open(); say('הדלת נפתחה. היא מסומנת במפה. רוץ!', 4000);
    } else say(W.keys.length - W.got === 1 ? 'נשאר מפתח אחד' : `נשארו ${W.keys.length - W.got} מפתחות`);
    showKeys(); if (O.mode !== 'chase') { O.mode = 'search'; O.look = 2; O.wait = 0; setGoal(k.tx, k.ty); }   // הצלצול מושך אותו
  }
  if (Math.hypot(W.door.x - P.x, W.door.z - P.z) < 1.1) {
    if (W.open) return winLevel();
    if (clock > lockedMsgAt) { lockedMsgAt = clock + 3; Sound.locked(); const n = W.keys.length - W.got; say(n === 1 ? 'נעול. חסר מפתח אחד' : `נעול. חסרים ${n} מפתחות`); }
  }
  // מה שרואים נכנס למפה
  const px = tile(P.x), pz = tile(P.z), S = W.seen; S[pz][px] = W.been[pz][px] = 1;
  for (const [a, b] of DIRS) for (let i = 1; i < 6; i++) { const x = px + a * i, y = pz + b * i; if (!S[y]) break; S[y][x] = 1; const p = S[y + a] && S[y + a][x + b] !== undefined, q = S[y - a] && S[y - a][x - b] !== undefined; if (p) S[y + a][x + b] = 1; if (q) S[y - a][x - b] = 1; if (wallAt(x, y)) break; }
  for (const k of W.keys) if (S[k.ty][k.tx]) k.seen = true;
  if (S[W.door.ty][W.door.tx]) W.door.seen = true;
}

let mapAt = 0;
const mapCtx = $('map').getContext('2d');
/* מפה שמסתובבת עם השחקן: למעלה זה תמיד קדימה. מה שהתגלה ונמצא מחוץ למפה מסומן בחץ על השוליים */
function drawMap() {
  const c = mapCtx, s = 30, cx = 150, cy = 172, px = P.x / T, pz = P.z / T, sn = Math.sin(P.yaw), cs = Math.cos(P.yaw), G = W.seen, open = (x, y) => G[y]?.[x] && !W.g[y][x];
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 300, 300);
  c.translate(cx, cy); c.rotate(P.yaw); c.scale(s, s); c.translate(-px, -pz);
  const floor = new Path2D(), been = new Path2D(), ink = new Path2D(), x0 = Math.floor(px) - 8, y0 = Math.floor(pz) - 8;
  for (let y = y0; y < y0 + 17; y++) for (let x = x0; x < x0 + 17; x++) if (open(x, y)) {
    (W.been[y][x] ? been : floor).rect(x - .01, y - .01, 1.02, 1.02);
    for (const [a, b] of DIRS) if (wallAt(x + a, y + b)) { const u = x + .5 + a / 2, v = y + .5 + b / 2; ink.moveTo(u - b / 2, v - a / 2); ink.lineTo(u + b / 2, v + a / 2); }
  }
  c.fillStyle = 'rgba(255,246,214,.5)'; c.fill(floor); c.fillStyle = 'rgba(122,72,28,.42)'; c.fill(been);
  c.lineCap = 'round'; c.strokeStyle = '#2a1408'; c.lineWidth = .17; c.stroke(ink);
  c.setTransform(1, 0, 0, 1, 0, 0);
  const cone = c.createRadialGradient(cx, cy, 8, cx, cy, 105); cone.addColorStop(0, P.torch ? 'rgba(255,214,110,.75)' : 'transparent'); cone.addColorStop(1, 'transparent'); c.fillStyle = cone; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, 105, -Math.PI / 2 - .5, -Math.PI / 2 + .5); c.fill();
  const fade = c.createRadialGradient(150, 150, 118, 150, 150, 168); fade.addColorStop(0, '#000'); fade.addColorStop(1, 'transparent'); c.globalCompositeOperation = 'destination-in'; c.fillStyle = fade; c.fillRect(0, 0, 300, 300); c.globalCompositeOperation = 'source-over';
  const mark = (x, z, col, draw) => {
    const dx = (x / T - px) * s, dz = (z / T - pz) * s, u = dx * cs - dz * sn, v = dx * sn + dz * cs, k = Math.min(1, 122 / Math.abs(u || 1), (v < 0 ? cy - 26 : 274 - cy) / Math.abs(v || 1));
    c.save(); c.translate(cx + u * k, cy + v * k); c.lineJoin = 'round';
    if (k < 1) { c.save(); c.rotate(Math.atan2(v, u)); c.fillStyle = col; c.strokeStyle = '#1c0c04'; c.lineWidth = 3; c.beginPath(); c.moveTo(27, 0); c.lineTo(16, -9); c.lineTo(16, 9); c.closePath(); c.stroke(); c.fill(); c.restore(); c.scale(.8, .8); }
    draw(); c.restore();
  };
  for (const k of W.keys) if (k.seen && !k.got) mark(k.x, k.z, '#ffbe2e', () => {
    for (const [col, w] of [['#1c0c04', 10], ['#ffbe2e', 5]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(0, -7, 6, 0, 7); c.moveTo(0, 0); c.lineTo(0, 15); c.moveTo(0, 13); c.lineTo(6, 13); c.moveTo(0, 7); c.lineTo(5, 7); c.stroke(); }
  });
  if (W.door.seen) { const col = W.open ? '#25c552' : '#c8201c'; mark(W.door.x, W.door.z, col, () => {
    if (W.open && !CALM) { c.strokeStyle = col; c.lineWidth = 3; c.globalAlpha = 1 - clock % 1; c.beginPath(); c.arc(0, 0, 14 + clock % 1 * 16, 0, 7); c.stroke(); c.globalAlpha = 1; }
    c.fillStyle = col; c.strokeStyle = '#1c0c04'; c.lineWidth = 4; c.beginPath(); c.rect(-9, -14, 18, 28); c.stroke(); c.fill(); c.fillStyle = '#fff2c4'; c.beginPath(); c.arc(4, 1, 2.6, 0, 7); c.fill();
  }); }
  c.save(); c.translate(cx, cy); c.lineJoin = 'round'; c.fillStyle = '#fff'; c.strokeStyle = '#1c0c04'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, -15); c.lineTo(11, 11); c.lineTo(0, 5); c.lineTo(-11, 11); c.closePath(); c.stroke(); c.fill(); c.restore();
}

function die() {
  if (state !== 'play') return; state = 'die'; dieT = 0; keysDown.clear(); touchRun = false; $('tRun').classList.remove('on'); dropStick(); lookId = null; Sound.quiet(); Sound.scream(); show(null); document.exitPointerLock?.();
}
function winLevel() {
  state = 'won'; wonT = 0; Sound.quiet(); Sound.win(); keysDown.clear(); touchRun = false; $('tRun').classList.remove('on'); dropStick(); lookId = null; document.exitPointerLock?.();
  const L = LEVELS[level], last = level === LEVELS.length - 1, next = WORLDS[L.world + 1];
  if (done < level + 1) store.set('done', done = level + 1);
  saveTime(level, spent);
  if (last) card('ברחת מאוהד', `סיימת את כל העולמות. ובסוף התברר שהוא רדף אחריך רק כדי שתחזיר לו את המטען.`, 'לתפריט הראשי', toTitle, false, null, 'side');
  else if (L.part === PER_WORLD - 1) card(`סיימת את עולם ${L.letter}`, `זמן: ${clockText(spent)}. עולם ${next.letter} פתוח: ${next.name}.`, `לעולם ${next.letter}`, () => intro(level + 1), true, null, 'side');
  else card('ברחת!', `זמן: ${clockText(spent)}`, 'לשלב הבא', () => intro(level + 1), true, null, 'side');
}

// ---------- טבלת מובילים: מי שסיים יותר שלבים מוביל, ובתיקו קובע סך הזמנים הטובים
const clockText = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function saveTime(i, t) {
  if (!player) return;
  const all = store.get('board', []); let me = all.find(e => e.name === player); if (!me) all.push(me = { name: player, times: {} });
  me.times[i] = Math.min(me.times[i] ?? Infinity, t); store.set('board', all); sendScores();
}
/* הטבלה משותפת לכולם. התוצאות נשמרות קודם במכשיר, ומה שלא הצליח להישלח נשלח בפעם הבאה */
const API = location.hostname === 'localhost' ? '/api/board' : 'https://escape-ohad.vercel.app/api/board';
const ask = async (o = {}) => { const r = await fetch(API, { ...o, signal: AbortSignal.timeout(12000) }); if (!r.ok && !(o.method && r.status === 400)) throw new Error(r.status); return r.json(); };
let sending = Promise.resolve();
const sendScores = () => sending = sending.then(async () => {
  for (const e of store.get('board', [])) {
    const sent = store.get('sent', {}), sig = JSON.stringify(e.times); if (sent[e.name] === sig) continue;
    await ask({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e) }); store.set('sent', { ...sent, [e.name]: sig });
  }
}).catch(() => {});                                          // אין חיבור: ננסה שוב אחר כך
async function openBoard() {
  show('board'); $('boardTable').hidden = true; $('boardEmpty').hidden = false; $('boardEmpty').textContent = 'טוען...'; $('boardNote').hidden = true;
  await sendScores();
  try { drawBoard(await ask()); } catch { drawBoard(store.get('board', [])); $('boardNote').hidden = false; }
}
function drawBoard(list) {
  $('boardEmpty').textContent = 'עדיין אין תוצאות.';
  const rows = list.map(e => { const t = Object.values(e.times); return { name: e.name, n: t.length, sum: t.reduce((a, b) => a + b, 0) }; }).sort((a, b) => b.n - a.n || a.sum - b.sum).slice(0, 10);
  $('boardEmpty').hidden = rows.length > 0; $('boardTable').hidden = !rows.length;
  $('boardRows').replaceChildren(...rows.map((e, i) => { const tr = document.createElement('tr'); for (const v of [i + 1, e.name, e.n, clockText(e.sum)]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); } return tr; }));
}
function drawWorlds() {
  $('worldList').replaceChildren(...WORLDS.map((w, i) => {
    const first = i * PER_WORLD, n = clamp(done - first, 0, PER_WORLD), b = document.createElement('button'), t = document.createElement('b'), s = document.createElement('span');
    const locked = done < first; b.className = `w${i + 1}` + (locked ? ' locked' : '');
    t.textContent = `עולם ${w.letter}: ${w.name}`; s.textContent = locked ? `נעול. צריך לסיים את עולם ${WORLDS[i - 1].letter}` : n === PER_WORLD ? 'הושלם' : `שלב ${n + 1} מתוך ${PER_WORLD}`;
    b.append(t, s); if (locked) b.setAttribute('aria-label', `${t.textContent}. ${s.textContent}`);
    b.onclick = () => {
      Sound.init();
      if (locked) {                                          // המנעול רועד, ורק עכשיו כתוב שהעולם נעול
        for (const o of $('worldList').children) o.classList.remove('told'); void b.offsetWidth; b.classList.add('told'); Sound.locked(); return;
      }
      Sound.ambience(true); intro(first + (n === PER_WORLD ? 0 : n));
    }; return b;
  }));
}

// ---------- מסכים
let cardAct = null;
function card(title, text, go, act, back = true, body, kind = 'sheet') {   // sheet = דף נייר באמצע, side = טקסט בצד והסצנה גלויה
  $('card').className = 'screen ' + kind; $('cardTitle').textContent = title; $('cardText').textContent = text; $('cardGo').textContent = go; cardAct = act; $('cardBack').hidden = !back;
  $('cardBody').replaceChildren(...(body ? [body] : [])); show('card'); $('cardGo').focus({ preventScroll: true });
}
$('cardGo').onclick = () => { Sound.init(); Sound.click(); cardAct(); }; $('cardBack').onclick = () => toTitle();
const photo = w => { const d = document.createElement('div'); d.className = `photo w${w + 1}`; return d; };
function intro(i) { const L = LEVELS[i]; state = 'intro'; startLevel(i); card(`עולם ${L.letter}: ${L.name}`, `שלב ${L.part + 1} מתוך ${PER_WORLD}`, 'להיכנס', enter, true, photo(L.world)); $('hud').hidden = true; }
function enter() {
  state = 'play'; show(null); Sound.init(); Sound.ambience(true); lockMouse();
  if (spent === 0) say(`צריך למצוא ${W.keys.length} מפתחות ולברוח דרך הדלת`, 4500);
}
function controlsList() {
  const rows = TOUCH ? [['אגודל שמאל', 'הליכה ופנייה, בכל מקום בצד שמאל'], ['אגודל ימין', 'גוררים כדי להסתכל מסביב'], ['ריצה', 'הכפתור, או דחיפה חזקה עם אגודל שמאל'], ['פנס', 'בלי אור קשה לו לראות אותך']]
    : [['WASD או חצים', 'הליכה'], ['עכבר', 'להסתכל מסביב'], ['Shift', 'ריצה: מהר, אבל רועש ומעייף'], ['F', 'פנס: בלי אור קשה לו לראות אותך'], ['Esc', 'עצירה']];
  const dl = document.createElement('dl'); for (const [a, b] of rows) { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; dl.append(t, d); } return dl;
}
function pause() {
  if (state !== 'play') return; state = 'pause'; Sound.quiet(); keysDown.clear(); touchRun = false; $('tRun').classList.remove('on'); dropStick(); lookId = null; document.exitPointerLock?.();
  const box = document.createElement('div');
  const slider = (label, min, max, val, fn) => { const l = document.createElement('label'), i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.step = .05; i.value = val; i.oninput = () => fn(+i.value); l.append(label, i); box.append(l); };
  slider('רגישות', .3, 2.5, sens, v => store.set('sens', sens = v)); slider('עוצמה', 0, 1, volume, v => { store.set('volume', volume = v); Sound.volume(v); });
  card('עצירה', 'אוהד מחכה. הוא טוב בזה.', 'להמשיך', enter, true, box);
}

// ---------- החדר של התפריטים
const ROOM = ['#######', '#.....#', '#.....#', '#.....#', '#######'].map(r => Uint8Array.from(r, c => c === '#' ? 1 : 0));
const SPOT = { x: 8.1, z: 5.1 };                            // איפה אוהד עומד
/* מיקום המצלמה בכל מסך: x, y, z, סיבוב. השורה השנייה למסך עומד */
const VIEWS = {
  title: [[9.35, 1.62, 7.5, 0], [8.1, 1.12, 8.05, 0]], name: [[9.85, 1.72, 7.0, .1], [8.85, 1.45, 7.5, .06]], worlds: [[10.6, 1.65, 8.4, -.42], [10.4, 1.6, 8.4, -.3]],
  board: [[11.6, 1.7, 7.1, -.3], [11.4, 1.7, 7.6, -.2]], card: [[9.85, 1.72, 7.0, .1], [8.85, 1.45, 7.5, .06]],
};
let view = null, stage = null;
const softTex = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = 255 * fn(x / w, y / h); } g.putImageData(im, 0, 0); return new THREE.CanvasTexture(c); };
function buildStage() {
  buildWorld({ ...LEVELS[6], fog: '#05060a' }, ROOM); const g = W.group, F = furniture(), put = (o, x, y, z, ry, rz = 0) => { o.position.set(x, y, z); o.rotation.y = ry; o.rotation.z = rz; g.add(o); return o; }, back = T;
  put(F.window(), 5.5, 1.8, back, 0); put(F.window(), 12.2, 1.8, back, 0); put(F.picture(), 9.9, 1.95, back, 0, .22); put(F.picture(), 14, 1.7, back, 0, -.16); put(F.dresser(), 9.9, 0, back, 0);
  put(F.dresser(), 15.6, 0, 4.6, -Math.PI / 2); put(F.picture(), 15.6, 1.8, 6.6, -Math.PI / 2, .3); F.glass.emissive.set('#5f86c8'); F.glass.emissiveIntensity = 1.5;
  for (const [x, z] of [[6, 4], [9.8, 4.3], [11.6, 5], [13.5, 6.2], [7, 6.4]]) F.rubble(g, x, z);
  bake(g);
  const beam = (geo, col, op, map) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); g.add(m); return m; };
  const shaft = () => softTex(64, 64, (u, v) => Math.sin(u * Math.PI) ** 1.5 * (.6 + .4 * Math.sin(u * 23)) * (1 - v) * Math.min(1, v * 12));
  for (const x of [5.5, 12.2]) for (let i = 0; i < 3; i++) { const m = beam(new THREE.PlaneGeometry(1.1, 3.6), '#6f97dc', .11, shaft()); m.position.set(x + (i - 1) * .25, 1.0, back + 1.35 + i * .12); m.rotation.set(-.85, 0, (i - 1) * .07); }
  // נורה מתנדנדת עם אלומת אור
  const lamp = new THREE.Group(); lamp.position.set(9.3, H, 4.1); g.add(lamp);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .42, 6), new THREE.MeshStandardMaterial({ color: '#111' })); cord.position.y = -.21;
  const shade = new THREE.Mesh(new THREE.ConeGeometry(.26, .17, 28, 1, true), new THREE.MeshStandardMaterial({ color: '#3a4038', metalness: .5, roughness: .5, side: THREE.DoubleSide })); shade.position.y = -.47;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.07, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe2ac', fog: false })); bulb.position.y = -.54; lamp.add(cord, shade, bulb);
  const cone = beam(new THREE.CylinderGeometry(.2, 1.05, 2.5, 40, 1, true), '#ffc983', .16, softTex(4, 64, (u, v) => (1 - v) ** 1.6)); cone.position.y = -1.8; lamp.add(cone);
  // אבק באוויר
  const n = 260, dp = new Float32Array(n * 3); for (let i = 0; i < n; i++) dp.set([4 + rand() * 10, rand() * H, 3 + rand() * 4.6], i * 3);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#ffe0b0', size: .022, map: glowTex, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending })); g.add(dust);
  stage = { lamp, bulb, cone, dust };
}
function toTitle() {
  state = 'title'; clearTimeout(msgTimer); Sound.quiet(); keysDown.clear(); buildStage(); view = null; $('danger').style.opacity = $('flash').style.opacity = 0;
  show('title');
}
const nameIn = $('nameIn'), toWorlds = () => { nameIn.blur(); drawWorlds(); show('worlds'); };
nameIn.oninput = () => { $('nameGo').disabled = !nameIn.value.trim(); };
$('play').onclick = () => { nameIn.value = store.get('name', ''); nameIn.oninput(); show('name'); nameIn.focus(); };
$('name').firstElementChild.onsubmit = e => { e.preventDefault(); player = nameIn.value.trim(); if (!player) return; store.set('name', player); toWorlds(); };
$('nameSkip').onclick = () => { player = ''; toWorlds(); };
$('boardBtn').onclick = openBoard;
$('boardBack').onclick = $('worldsBack').onclick = () => show('title');
$('helpBtn').onclick = () => card('איך משחקים', 'אוספים את כל המפתחות הזוהרים, מוצאים את הדלת ובורחים. אם אוהד תופס אותך, מתחילים את השלב מחדש.', 'הבנתי', () => show('title'), false, controlsList());

// ---------- קלט
let wasLocked = false;
function lockMouse() { if (TOUCH) return; try { $('view').requestPointerLock()?.catch?.(() => { /* הדפדפן סירב: מסתכלים בגרירה */ }); } catch { /* כנ"ל */ } }
document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === $('view'); if (!on && wasLocked) pause(); wasLocked = on; });
const turn = (dx, dy, k) => { P.yaw -= dx * k * sens; P.pitch = clamp(P.pitch - dy * k * sens, -1.35, 1.35); };
addEventListener('mousemove', e => { if (state === 'play' && !TOUCH && (wasLocked || e.buttons)) turn(e.movementX, e.movementY, wasLocked ? .0022 : .005); });
$('view').addEventListener('mousedown', () => { if (state === 'play' && !wasLocked) lockMouse(); });
const toggleTorch = () => { P.torch = !P.torch; Sound.click(); };
addEventListener('keydown', e => {
  if (state !== 'play') return;
  if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
  keysDown.add(e.code); if (e.repeat) return;
  if (e.code === 'KeyF') toggleTorch(); if (e.code === 'Escape' || e.code === 'KeyP') pause();
});
addEventListener('keyup', e => keysDown.delete(e.code));
addEventListener('blur', () => pause()); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('contextmenu', e => e.preventDefault());

/* מגע: הג'ויסטיק נולד איפה שהאגודל נוגע, בכל החצי השמאלי. דחיפה מעבר לקצה שלו = ריצה.
   גרירה בכל מקום אחר מסתכלת מסביב, גם אם היא מתחילה על כפתור */
let lookId = null, lx = 0, ly = 0; const R0 = 58;
function moveStick(t) {
  let dx = t.clientX - stick.cx, dy = t.clientY - stick.cy; const l = Math.hypot(dx, dy);
  if (l > R0 * 1.7) { const k = 1 - R0 * 1.7 / l; stick.cx += dx * k; stick.cy += dy * k; dx -= dx * k; dy -= dy * k; placeStick(); }   // נגרר אחרי האגודל
  const far = Math.min(1, R0 / (l || 1)), dead = l < 7 ? 0 : 1; stick.x = dx / R0 * far * dead; stick.y = dy / R0 * far * dead; stick.run = l > R0 * 1.3;
  $('stick').classList.toggle('run', stick.run); $('stick').firstElementChild.style.transform = `translate(${dx * far}px,${dy * far}px)`;
}
function placeStick() { Object.assign($('stick').style, { left: stick.cx - 62 + 'px', top: stick.cy - 62 + 'px', bottom: 'auto' }); }
function dropStick() { stick.id = null; stick.x = stick.y = 0; stick.run = false; $('stick').classList.remove('run'); $('stick').firstElementChild.style.transform = ''; $('stick').removeAttribute('style'); }
const lookStart = t => { if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; } };
$('view').addEventListener('touchstart', e => {
  e.preventDefault(); if (state !== 'play') return;
  for (const t of e.changedTouches) if (t.clientX < innerWidth / 2 && stick.id === null) { stick.id = t.identifier; stick.cx = Math.max(70, t.clientX); stick.cy = Math.min(innerHeight - 70, t.clientY); placeStick(); moveStick(t); } else lookStart(t);
}, { passive: false });
for (const b of ['tRun', 'tLight']) $(b).addEventListener('touchstart', e => { for (const t of e.changedTouches) lookStart(t); }, { passive: true });
addEventListener('touchmove', e => {
  if (state !== 'play') return; e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === stick.id) moveStick(t);
    else if (t.identifier === lookId) { const dx = t.clientX - lx, dy = t.clientY - ly; turn(dx * (1 + Math.min(1, Math.abs(dx) / 22)), dy * .6, .0085); lx = t.clientX; ly = t.clientY; }   // תנועה מהירה מסובבת יותר
  }
}, { passive: false });
for (const n of ['touchend', 'touchcancel']) addEventListener(n, e => { for (const t of e.changedTouches) { if (t.identifier === stick.id) dropStick(); if (t.identifier === lookId) lookId = null; } });
$('tRun').addEventListener('pointerdown', () => { touchRun = !touchRun; $('tRun').classList.toggle('on', touchRun); });
$('tLight').addEventListener('pointerdown', toggleTorch); $('tPause').addEventListener('click', pause);

// ---------- לולאה
function lights() {
  const near = W.lamps.map(l => [l, Math.hypot(l.x - cam.position.x, l.z - cam.position.z)]).sort((a, b) => a[1] - b[1]);
  near.forEach(([l], i) => {
    const s = clock + l.seed; let k = l.bad && !CALM ? (Math.sin(s * 23) + Math.sin(s * 7.3) + Math.sin(s * 1.9) > -.3 ? 1 : .08) : .9 + Math.sin(s * 9) * .06;
    if (O.mode === 'chase' && Math.hypot(l.x - O.x, l.z - O.z) < 6) k *= CALM ? .4 : rand() < .5 ? .1 : .7;
    l.m.material.emissiveIntensity = k * 2.2; if (i < LAMPS) { const q = lampLights[i]; q.position.set(l.x, H - .35, l.z); q.color.set(W.L.lamp); q.intensity = k * 11 * clamp((Math.min(15, near[LAMPS]?.[1] ?? 15) - near[i][1]) / 1.2, 0, 1); }
  });
  for (let i = near.length; i < 4; i++) lampLights[i].intensity = 0;
}
/* אבק שמרחף באלומת הפנס */
const tmp = new THREE.Vector3(), motes = (() => {
  const n = 420, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) p.set([rand() * 18 - 9, rand() * H, rand() * 18 - 9], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: '#cdbb98', size: .02, map: glowTex, transparent: true, opacity: .4, depthWrite: false, blending: THREE.AdditiveBlending })); m.frustumCulled = false; m.visible = false; scene.add(m); return m;
})();
function draw(dt) {
  if (state !== 'play') motes.visible = false;
  if (state === 'intro') return drawIntro();
  if (state === 'won') return drawWon(dt);
  if (state === 'dead') return drawDead(dt);
  if (state === 'title') return drawTitle(dt);
  for (const k of W.keys) { k.o.rotation.y += dt * 1.8; k.o.position.y = 1.1 + Math.sin(clock * 2 + k.x) * .07; }
  if (state === 'die') return drawDeath(dt);
  const b = P.bob * Math.PI, m = CALM ? 0 : P.moving; shake = Math.max(0, shake - dt * .5); const j = () => (rand() - .5) * shake * .25;
  cam.position.set(P.x + Math.cos(P.yaw) * Math.cos(b) * .03 * m + j(), EYE - Math.abs(Math.cos(b)) * .055 * m + j(), P.z - Math.sin(P.yaw) * Math.cos(b) * .03 * m);
  cam.rotation.set(P.pitch, P.yaw, Math.cos(b) * .005 * m);
  torch.intensity = P.torch ? 40 * clamp(Math.hypot(O.x - P.x, O.z - P.z) / 8, .2, 1) * (rand() < .012 && !CALM ? .4 : 1) : 0; torch.color.set('#fff0d2'); torch.angle = .62; amb.intensity = P.torch ? 1.9 : 2.1;
  ohad.root.position.set(O.x, 0, O.z); ohad.root.rotation.y = O.yaw; ohad.animate(dt, O.speed, O.rage);
  ohad.root.visible = (O.x - P.x) * -Math.sin(P.yaw) + (O.z - P.z) * -Math.cos(P.yaw) > -1.5;      // מאחורי הגב לא מציירים אותו
  faceLight.position.set(O.x + Math.sin(O.yaw) * .9, 1.35, O.z + Math.cos(O.yaw) * .9); faceLight.intensity = .5 + O.rage * 1.6;
  if (W.eyes) for (const e of W.eyes) if (Math.hypot(e.getWorldPosition(tmp).x - P.x, tmp.z - P.z) < 12) { e.lookAt(cam.position); e.rotation.x = clamp(e.rotation.x, -.5, .5); e.rotation.y = clamp(e.rotation.y, -.9, .9); }     // העיניים בקירות עוקבות אחריך
  motes.visible = P.torch; motes.position.set(Math.round(P.x / 6) * 6, 0, Math.round(P.z / 6) * 6); motes.position.y = Math.sin(clock * .3) * .12; motes.rotation.y = Math.sin(clock * .07) * .05;
  lights();
}
const mouse = { x: 0, y: 0 }; addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.x = e.clientX / innerWidth - .5; mouse.y = e.clientY / innerHeight - .5; } });
function drawTitle(dt) {
  const tall = innerWidth < innerHeight, now = ['title', 'name', 'worlds', 'board', 'card'].find(s => !$(s).hidden), to = VIEWS[now][+tall];
  if (!view || CALM) view = [...to]; else view.forEach((v, i) => { view[i] = lerp(v, to[i], 1 - Math.exp(-dt * 3.2)); });    // המצלמה גולשת ממסך למסך
  const a = clock * .25, k = CALM ? 0 : 1;
  cam.position.set(view[0] + k * (Math.sin(a) * .05 + mouse.x * .22), view[1] - k * mouse.y * .1, view[2]); cam.rotation.set(tall ? -.02 : .05, view[3] - k * mouse.x * .05, k * Math.sin(a * 1.3) * .01);
  const { x, z } = SPOT, face = Math.atan2(cam.position.x - x, cam.position.z - z);
  ohad.root.visible = true; ohad.root.position.set(x, 0, z); ohad.root.rotation.y = face * .75 + Math.sin(clock * .5) * .08;  // הוא עוקב אחרי המצלמה
  ohad.animate(dt, 0, .2 + .35 * Math.max(0, Math.sin(clock * .7)));
  const off = !CALM && Math.sin(clock * 1.3) + Math.sin(clock * 3.7) > 1.78, swing = k * Math.sin(clock * 1.25) * .16, S = stage, on = off ? .06 : 1;
  S.lamp.rotation.z = swing; S.bulb.material.color.set(off ? '#4a2c14' : '#ffe2ac'); S.cone.material.opacity = .16 * on; S.dust.position.set(Math.sin(clock * .13) * .3, Math.sin(clock * .19) * .15, 0);
  amb.intensity = .55; torch.intensity = 3.2 * on; torch.color.set('#ffd9b0'); torch.angle = .9;
  lampLights[0].color.set('#ffb76a'); lampLights[0].position.set(9.2 + Math.sin(swing) * .6, H - .62, 5.5); lampLights[0].intensity = 13 * on;
  lampLights[1].color.set('#6f9cff'); lampLights[1].position.set(5.9, 1.9, 3.5); lampLights[1].intensity = 9;
  lampLights[2].color.set('#6f9cff'); lampLights[2].position.set(12.2, 1.8, 3.5); lampLights[2].intensity = 7; lampLights[3].intensity = 0; doorLight.intensity = 0;
  faceLight.position.set(x + .3, .9, z + 1.3); faceLight.intensity = off ? 2.6 : 1.1;
}
function drawIntro() {
  const y = P.yaw + (CALM ? 0 : Math.sin(clock * .3) * .12); cam.position.set(P.x, EYE, P.z); cam.rotation.set(0, y, 0); ohad.root.position.set(O.x, 0, O.z); torch.intensity = 26; torch.angle = .62; amb.intensity = 1.3; lights();
}
function drawWon(dt) {                                      // הדלת נפתחת והאור נכנס
  wonT += dt; const D = W.door, tall = innerWidth < innerHeight, k = THREE.MathUtils.smoothstep(wonT, .1, 1.5), out = 2.35 - k * .35, side = tall ? 0 : .72;
  cam.position.set(D.px + D.a * out + D.b * side, tall ? 1.05 : 1.45, D.pz + D.b * out - D.a * side); cam.rotation.set(tall ? -.05 : 0, Math.atan2(D.a, D.b), 0);
  D.leaf.rotation.y = -k * 2.8; D.beyond.color.setScalar(k * 1.5); D.ray.material.opacity = k * .5; doorLight.color.set('#9dc2ff');
  const zoom = .92 - k * .1; nightTex.repeat.set(zoom, zoom); nightTex.offset.set((1 - zoom) / 2 + (CALM ? 0 : Math.sin(wonT * .5) * .012), (1 - zoom) / 2); doorLight.position.set(D.px + D.a * .7, 1.5, D.pz + D.b * .7); doorLight.intensity = k * 13;
  D.sign.material.emissive.set('#0f4'); ohad.root.visible = false; faceLight.intensity = 0; torch.intensity = 9; amb.intensity = 2; lampLights.forEach(l => { l.intensity = 0; });
}
function drawDead(dt) {                                     // אחרי התפיסה הוא נשאר ומסתכל
  const tall = innerWidth < innerHeight, to = [tall ? 0 : .8, tall ? 1.02 : 1.5, tall ? 3.1 : 2.25]; dieT += dt; const k = 1 - Math.exp(-(dieT - 1.9) * 2.5);
  cam.position.set(P.x + to[0] * k, lerp(EYE - .25, to[1], k), P.z + lerp(1.9, to[2], k)); cam.rotation.set(0, 0, CALM ? 0 : Math.sin(clock * .7) * .012);
  ohad.root.rotation.y = tall ? 0 : .3; ohad.animate(dt, 0, .25 + .2 * Math.sin(clock * .9)); faceLight.position.set(P.x + .4, .8, P.z + 1.5); faceLight.intensity = 3.4 + Math.sin(clock * 5) * .3; amb.intensity = .35; $('danger').style.opacity = .6; $('flash').style.opacity = 0;
}
function drawDeath(dt) {
  dieT += dt; const k = Math.min(1, dieT / .16), tall = innerWidth < innerHeight, dist = lerp(3, tall ? 2.1 : 2.05, k) - Math.min(.16, dieT * .1), j = CALM ? .004 : .035;
  ohad.root.position.set(P.x, -.4, P.z); ohad.root.rotation.y = 0; ohad.animate(dt, 0, 1, .85);
  cam.position.set(P.x + (rand() - .5) * j, EYE - (tall ? .2 : .3) + (rand() - .5) * j, P.z + dist); cam.rotation.set(.06, 0, CALM ? 0 : Math.sin(dieT * 41) * .06);
  torch.intensity = 0; amb.intensity = 1; lampLights.forEach(l => l.intensity = 0); doorLight.intensity = 0; faceLight.position.set(P.x + .35, 1.05, P.z + dist + .1); faceLight.intensity = 5;
  W.group.visible = false; $('flash').style.opacity = CALM ? .15 : Math.max(0, .5 - dieT * 1.5); $('danger').style.opacity = 1;
  if (dieT > 1.9) { state = 'dead'; card('אוהד תפס אותך', pick(DEATHS), 'לנסות שוב', () => { startLevel(level); enter(); }, true, null, 'side'); }
}

function update(dt) {
  clock += dt; if (state !== 'play') return;
  spent += dt; updatePlayer(dt); if (state !== 'play') return;
  const d = updateOhad(dt); if (state !== 'play') return;
  Sound.frame(cam.position, P.yaw, O, d, O.mode === 'chase');
  creakAt -= dt; if (creakAt < 0) { creakAt = 7 + rand() * 14; Sound.creak(); }
  $('danger').style.opacity = clamp(1 - d / 9, 0, 1) * (O.mode === 'chase' ? .95 : .4);
  $('stamina').style.opacity = P.stamina < .99 ? 1 : 0; $('stamina').className = P.tired ? 'low' : ''; $('stamina').firstElementChild.style.width = P.stamina * 100 + '%';
  if (clock > mapAt) { mapAt = clock + .03; drawMap(); }
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame); const ms = now - last, dt = Math.min(.05, ms / 1000); last = now; keepPace(ms, state);
  if (state !== 'pause') { update(dt); draw(dt); }
  if (W) sortWalls(cam.position.x, cam.position.z);
  renderer.render(scene, cam);
}

toTitle();
document.fonts?.load('80px "Wet Paint"', 'א').catch(() => {});  // הגופן נדרש גם לכתובות על הקירות
requestAnimationFrame(frame);
$('play').textContent = 'התחלה'; for (const b of ['play', 'boardBtn', 'helpBtn']) $(b).disabled = false;
window.OHAD_DEBUG = { P, O, keysDown, LEVELS, update, draw, intro, enter, die, sees, distances, world: () => W, state: () => state };
}
