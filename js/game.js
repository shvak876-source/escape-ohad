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
const GRAFFITI = ['אוהד היה כאן', 'אל תסתכל אחורה', 'הוא שומע אותך רץ', 'הראש לא עובר בדלת', 'תכבה את הפנס', 'למה הוא כזה גדול', 'רוץ', 'הוא רואה אותך'];
const DEATHS = ['הדבר האחרון שראית היה מצח.', 'אוהד רק רצה חיבוק. חיבוק חזק מאוד.', 'רצת יפה. הראש שלו הגיע לפניו.', 'הוא אומר שזה היה תיקו.'];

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
  if (L.wall === 'flesh') for (let i = 0; i < 230; i++) {
    const x = rand() * S, y = rand() * S, r = 14 + rand() * 44;
    for (const [k, col] of [[g, shade(.5 + rand() * .8)], [q, `rgba(255,255,255,${.1 + rand() * .3})`]]) { k.lineWidth = 5 + rand() * 9; k.strokeStyle = col; k.beginPath(); k.arc(x, y, r, rand() * 6, rand() * 6 + 3); k.stroke(); }
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = rand() < .7 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.05)'; g.fillRect(rand() * S, rand() * S, 1 + rand() * 3, 1 + rand() * 3); }
  for (let i = 0; i < 26; i++) { // נזילות ולכלוך
    const x = rand() * S, y = rand() * 200, h = 60 + rand() * 260, gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, 'rgba(10,6,4,.55)'); gr.addColorStop(1, 'transparent'); g.fillStyle = gr; g.fillRect(x, y, 4 + rand() * 22, h);
  }
  const dirt = g.createLinearGradient(0, 330, 0, S); dirt.addColorStop(0, 'transparent'); dirt.addColorStop(1, 'rgba(0,0,0,.75)'); g.fillStyle = dirt; g.fillRect(0, 0, S, S);
  return [c, b];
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
function floorTexture(col) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 16000; i++) { g.fillStyle = `rgba(${rand() < .6 ? '0,0,0' : '255,255,255'},${rand() * .11})`; g.fillRect(rand() * S, rand() * S, 1 + rand() * 4, 1 + rand() * 4); }
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; for (const p of [0, 256]) { g.strokeRect(p, -9, 256, 600); g.strokeRect(-9, p, 600, 256); }
  for (let i = 0; i < 9; i++) { let x = rand() * S, y = rand() * S; g.lineWidth = 1 + rand(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += rand() * 50 - 25, y += rand() * 50 - 25); g.stroke(); }
  return c;
}
const tex = (c, srgb, rx = 1, ry = 1) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t; };
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, 'rgba(255,220,120,.9)'); q.addColorStop(.3, 'rgba(255,180,50,.3)'); q.addColorStop(1, 'transparent'); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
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
  W.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [].concat(o.material || [])) { for (const k of ['map', 'bumpMap']) if (m[k] && m[k] !== glowTex) m[k].dispose(); m.dispose(); } });
  W = null;
}
function buildWorld(L, grid) {
  clearWorld();
  const g = grid || makeMaze(L.size), N = g.length, M = g[0].length, group = new THREE.Group(); scene.add(group);
  W = { L, g, N, M, group, walls: [], near: '', keys: [], lamps: [], got: 0, seen: g.map(r => new Uint8Array(r.length)), door: null, open: false };
  scene.fog.color.set(L.fog); scene.background.set(L.fog);

  const house = L.wall === 'house', kinds = house ? 3 : 1;
  const spots = []; g.forEach((r, y) => r.forEach((v, x) => { if (v && DIRS.some(([a, b]) => g[y + b]?.[x + a] === 0)) spots.push([x, y]); }));
  for (let k = 0; k < kinds; k++) {                         // בבית הנטוש יש כמה סוגי קירות, כדי שלא יחזור אותו קרע
    const part = spots.filter(([x, y]) => (x * 7 + y * 5) % kinds === k); if (!part.length) continue;
    const [wc, wb] = wallTexture(L), wallM = new THREE.MeshStandardMaterial({ map: tex(wc, 1), bumpMap: tex(wb), bumpScale: 5, roughness: L.wall === 'flesh' ? .35 : .82 });
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(T, H, T), wallM, part.length);
    walls.castShadow = walls.receiveShadow = true; walls.frustumCulled = false; group.add(walls); W.walls.push([walls, part]);
  }
  const plane = (fc, y, rot, k, rough) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(M * T, N * T), new THREE.MeshStandardMaterial({ map: tex(fc, 1, M, N), bumpMap: tex(fc, 0, M, N), bumpScale: 2, color: k, roughness: rough }));
    p.rotation.x = rot; p.position.set(M * T / 2, y, N * T / 2); p.receiveShadow = true; group.add(p);
  };
  const fc = house ? woodTexture(L.floor) : floorTexture(L.floor);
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
  if (house && !grid) furnish(group, faces, hang, g);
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
  const wood = M('#4b3220'), old = M('#2c1c12'), glass = M('#0a1018', { emissive: '#1d3048', emissiveIntensity: .7, roughness: .2 }), paper = M('#8b7c5a'), knob = M('#8a6a2a', { metalness: .6, roughness: .4 });
  return {
    glass,
    window() {
      const o = new THREE.Group(); box(o, 1.3, 1.3, .04, glass, 0, 0, .02); for (const s of [-1, 1]) { box(o, .11, 1.5, .1, old, s * .68, 0, .04); box(o, 1.47, .11, .1, old, 0, s * .7, .04); } box(o, .05, 1.3, .06, old, 0, 0, .04);
      for (let k = 0; k < 3; k++) box(o, 1.75, .2, .04, wood, (rand() - .5) * .1, .42 - k * .42, .1 + k * .012, (rand() - .5) * .45); return o;
    },
    picture() { const o = new THREE.Group(); o.rotation.order = 'YXZ'; box(o, .62, .8, .05, old, 0, 0, .025); box(o, .48, .66, .02, paper, 0, 0, .055); return o; },
    dresser() {
      const o = new THREE.Group(); box(o, 1.15, .95, .26, wood, 0, .475, .13); box(o, 1.25, .06, .3, old, 0, .98, .15);
      for (let k = 0; k < 3; k++) { const open = rand() < .35 ? .07 : 0; box(o, 1, .24, .03, old, 0, .2 + k * .28, .27 + open, open ? .06 : 0); for (const s of [-1, 1]) box(o, .05, .05, .03, knob, s * .28, .2 + k * .28, .3 + open); } return o;
    },
    rubble(p, x, z) { for (let k = 0; k < 3; k++) box(p, .5 + rand() * .7, .035, .11, wood, x + (rand() - .5) * 1.5, .02 + k * .012, z + (rand() - .5) * 1.5).rotation.set(0, rand() * 6, 0); },
  };
}
function furnish(group, faces, hang, g) {                   // חלונות מסומרים, תמונות עקומות, שידות ושברי עץ
  const F = furniture();
  const n = Math.min(faces.length, Math.round(faces.length * .3));
  for (let i = 0; i < n; i++) {
    const f = faces.splice(rand() * faces.length | 0, 1)[0], kind = i % 3;
    if (kind === 0) hang(F.window(), f, 1.75, 0);
    else if (kind === 1) { const o = F.picture(); hang(o, f, 1.75, 0); o.rotation.z = (rand() - .5) * .7; }
    else hang(F.dresser(), f, 0, 0);
  }
  g.forEach((r, y) => r.forEach((v, x) => { if (!v && rand() < .22) F.rubble(group, mid(x), mid(y)); }));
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
  box(1.6, 2.5, .1, frame, 0, 1.25, .02); const beyond = new THREE.MeshBasicMaterial({ color: '#000', fog: false }); box(1.3, 2.3, .02, beyond, 0, 1.15, .07);
  const leaf = new THREE.Group(); leaf.position.set(-.65, 0, .1); door.add(leaf);
  lump(leaf, 1.3, 2.3, .08, steel, .65, 1.15, 0); for (const h of [.5, 1.15, 1.8]) lump(leaf, 1.2, .07, .03, frame, .65, h, .05);
  lump(leaf, .08, .25, .1, new THREE.MeshStandardMaterial({ color: '#c9a23a', metalness: .8, roughness: .3 }), 1.15, 1.1, .08);
  const sign = box(.8, .16, .1, new THREE.MeshStandardMaterial({ color: '#000', emissive: '#f00', emissiveIntensity: 2 }), 0, 2.68, .08);
  door.position.set(px, 0, pz); door.rotation.y = Math.atan2(a, b); door.userData.live = true; W.group.add(door);
  W.door = { x: px + a * .5, z: pz + b * .5, px, pz, a, b, sign, leaf, beyond, tx: x + a, ty: y + b, seen: false };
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
  const px = tile(P.x), pz = tile(P.z), S = W.seen; S[pz][px] = 1;
  for (const [a, b] of DIRS) for (let i = 1; i < 6; i++) { const x = px + a * i, y = pz + b * i; if (!S[y]) break; S[y][x] = 1; const p = S[y + a] && S[y + a][x + b] !== undefined, q = S[y - a] && S[y - a][x - b] !== undefined; if (p) S[y + a][x + b] = 1; if (q) S[y - a][x - b] = 1; if (wallAt(x, y)) break; }
  for (const k of W.keys) if (S[k.ty][k.tx]) k.seen = true;
  if (S[W.door.ty][W.door.tx]) W.door.seen = true;
}

let mapAt = 0;
const mapCtx = $('map').getContext('2d');
function drawMap() {
  const s = 300 / W.N, c = mapCtx; c.clearRect(0, 0, 300, 300);
  W.seen.forEach((r, y) => r.forEach((v, x) => { if (v) { c.fillStyle = W.g[y][x] ? '#5a3a1c66' : '#24130acc'; c.fillRect(x * s, y * s, s + .5, s + .5); } }));
  const dot = (x, z, col, r) => { c.fillStyle = col; c.beginPath(); c.arc(x / T * s, z / T * s, r, 0, 7); c.fill(); };
  for (const k of W.keys) if (k.seen && !k.got) dot(k.x, k.z, '#ffc23a', 7);
  if (W.door.seen) dot(W.door.x, W.door.z, W.open ? '#3f7' : '#e22', 9);
  c.save(); c.translate(P.x / T * s, P.z / T * s); c.rotate(-P.yaw); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -12); c.lineTo(8, 9); c.lineTo(-8, 9); c.fill(); c.restore();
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
  const rows = TOUCH ? [['אגודל שמאל', 'הליכה ופנייה, בכל מקום בצד שמאל'], ['אגודל ימין', 'גוררים כדי להסתכל מסביב'], ['ריצה', 'הכפתור, או דחיפה חזקה של האגודל השמאלי. מהר, אבל רועש ומעייף'], ['פנס', 'בלי אור קשה לו לראות אותך']]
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
    l.m.material.emissiveIntensity = k * 2.2; if (i < LAMPS) { const q = lampLights[i]; q.position.set(l.x, H - .35, l.z); q.color.set(W.L.lamp); q.intensity = k * 11 * clamp((Math.min(15, near[LAMPS]?.[1] ?? 15) - near[i][1]) / 2.5, 0, 1); }
  });
  for (let i = near.length; i < 4; i++) lampLights[i].intensity = 0;
}
function draw(dt) {
  if (state === 'intro') return drawIntro();
  if (state === 'won') return drawWon(dt);
  if (state === 'dead') return drawDead(dt);
  if (state === 'title') return drawTitle(dt);
  for (const k of W.keys) { k.o.rotation.y += dt * 1.8; k.o.position.y = 1.1 + Math.sin(clock * 2 + k.x) * .07; }
  if (state === 'die') return drawDeath(dt);
  const b = P.bob * Math.PI, m = CALM ? 0 : P.moving; shake = Math.max(0, shake - dt * .5); const j = () => (rand() - .5) * shake * .25;
  cam.position.set(P.x + Math.cos(P.yaw) * Math.cos(b) * .03 * m + j(), EYE - Math.abs(Math.cos(b)) * .055 * m + j(), P.z - Math.sin(P.yaw) * Math.cos(b) * .03 * m);
  cam.rotation.set(P.pitch, P.yaw, Math.cos(b) * .005 * m);
  torch.intensity = P.torch ? 40 * clamp(Math.hypot(O.x - P.x, O.z - P.z) / 8, .2, 1) * (rand() < .012 && !CALM ? .4 : 1) : 0; torch.color.set('#fff0d2'); torch.angle = .62; amb.intensity = P.torch ? 1.3 : 1.7;
  ohad.root.position.set(O.x, 0, O.z); ohad.root.rotation.y = O.yaw; ohad.animate(dt, O.speed, O.rage);
  ohad.root.visible = (O.x - P.x) * -Math.sin(P.yaw) + (O.z - P.z) * -Math.cos(P.yaw) > -1.5;      // מאחורי הגב לא מציירים אותו
  faceLight.position.set(O.x + Math.sin(O.yaw) * .9, 1.35, O.z + Math.cos(O.yaw) * .9); faceLight.intensity = .5 + O.rage * 1.6;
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
  D.leaf.rotation.y = -k * 1.9; D.beyond.color.setRGB(k * 1.6, k * 1.45, k * 1.1); doorLight.color.set('#ffe6b0'); doorLight.position.set(D.px + D.a * .7, 1.5, D.pz + D.b * .7); doorLight.intensity = k * 26;
  D.sign.material.emissive.set('#0f4'); ohad.root.visible = false; faceLight.intensity = 0; torch.intensity = 5; amb.intensity = 1.4; lampLights.forEach(l => { l.intensity = 0; });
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
  if (clock > mapAt) { mapAt = clock + .08; drawMap(); }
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
