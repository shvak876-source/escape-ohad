/* מייצר את התמונות של התפריטים (img/*.webp): נייר, שלטי עץ, דם, וצילומים של ארבעת העולמות מתוך המשחק.
   שימוש: node tools/make-art.js   (דורש playwright) */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
function paint() {
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, r = (a, b) => a + R() * (b - a);
  const make = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c.toDataURL('image/webp', .86); };
  const speck = (g, w, h, n, cols, a, s) => { for (let i = 0; i < n; i++) { g.globalAlpha = R() * a; g.fillStyle = cols[R() * cols.length | 0]; g.fillRect(R() * w, R() * h, 1 + R() * s, 1 + R() * s); } g.globalAlpha = 1; };
  const stain = (g, x, y, q, col, a) => { const t = g.createRadialGradient(x, y, 0, x, y, q); t.addColorStop(0, col); t.addColorStop(1, 'transparent'); g.globalAlpha = a; g.fillStyle = t; g.fillRect(x - q, y - q, q * 2, q * 2); g.globalAlpha = 1; };
  const edge = (w, h, m, j, step) => { const p = new Path2D(), pt = []; for (let x = m; x < w - m; x += step) pt.push([x, m + r(-j, j)]); for (let y = m; y < h - m; y += step) pt.push([w - m + r(-j, j), y]); for (let x = w - m; x > m; x -= step) pt.push([x, h - m + r(-j, j)]); for (let y = h - m; y > m; y -= step) pt.push([m + r(-j, j), y]); pt.forEach(q => p.lineTo(...q)); p.closePath(); return p; };
  const splat = (g, x, y, s, col) => {
    g.fillStyle = col; g.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * 6.283, k = s * (.75 + .25 * Math.sin(a * 3 + x) * Math.sin(a * 7 + y) + R() * .1); g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } g.fill();
    for (let i = 0; i < 46; i++) { const a = R() * 6.283, d = s * (1 + R() ** 2 * 2.4), q = s * .13 * (1 - d / s / 4) * (R() + .2); g.beginPath(); g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, q * r(1, 3), q, a, 0, 7); g.fill(); }
  };
  const out = {};
  out.paper = make(900, 1000, (g, w, h) => {
    const e = edge(w, h, 26, 5, 9); g.save(); g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 22; g.shadowOffsetY = 6; g.fillStyle = '#f0e6cb'; g.fill(e); g.restore();
    g.save(); g.clip(e); const b = g.createLinearGradient(0, 0, w, h); b.addColorStop(0, '#dccba0'); b.addColorStop(.5, '#d2be8f'); b.addColorStop(1, '#b89e6c'); g.fillStyle = b; g.translate(3, 3); g.fill(e); g.translate(-3, -3);
    for (let i = 0; i < 26; i++) stain(g, R() * w, R() * h, r(60, 260), '#6b4a1e', r(.02, .07));
    for (let i = 0; i < 70; i++) { const t = R() * 6.283; stain(g, w / 2 + Math.cos(t) * w * .53, h / 2 + Math.sin(t) * h * .53, r(60, 150), '#3f270d', r(.08, .2)); }
    speck(g, w, h, 26000, ['#5a3d18', '#fff4d2', '#2d1c08'], .16, 2);
    for (const [x0, y0, x1, y1] of [[0, h * .34, w, h * .33], [0, h * .67, w, h * .68], [w * .5, 0, w * .505, h]]) for (const [o, c] of [[0, 'rgba(60,38,12,.3)'], [2, 'rgba(255,246,214,.35)']]) { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0 + o); g.lineTo(x1 + o, y1 + o); g.stroke(); }   // קפלים
    g.globalAlpha = .13; g.strokeStyle = '#4a2c0c'; g.lineWidth = 9; g.beginPath(); g.arc(w * .15, h * .86, 74, 0, 5.6); g.stroke(); g.globalAlpha = 1;       // כתם כוס
    g.globalAlpha = .78; splat(g, w * .93, h * .95, 62, '#6d0a0b'); g.globalAlpha = .5; splat(g, w * .05, h * .1, 26, '#6d0a0b'); g.restore();
    g.save(); g.translate(w / 2, 26); g.rotate(-.03); g.globalAlpha = .82; g.fillStyle = '#b7a877'; g.beginPath(); for (let i = 0; i <= 10; i++) g.lineTo(-95 + (i % 2) * 5, -24 + i * 4.8); for (let i = 10; i >= 0; i--) g.lineTo(95 - (i % 2) * 5, -24 + i * 4.8); g.fill(); g.restore();   // סלוטייפ
  });
  const plank = (base, dark, light) => make(1000, 190, (g, w, h) => {
    const e = new Path2D(), m = 14, pt = []; for (let x = m; x < w - m; x += 24) pt.push([x, m + r(-2.5, 2.5)]); for (let y = m; y < h - m; y += 9) pt.push([w - m - r(0, 20), y]); for (let x = w - m; x > m; x -= 24) pt.push([x, h - m + r(-2.5, 2.5)]); for (let y = h - m; y > m; y -= 9) pt.push([m + r(0, 20), y]); pt.forEach(q => e.lineTo(...q)); e.closePath();
    g.save(); g.shadowColor = '#000'; g.shadowBlur = 13; g.shadowOffsetY = 5; g.fillStyle = dark; g.fill(e); g.restore(); g.save(); g.clip(e);
    const b = g.createLinearGradient(0, 0, 0, h); b.addColorStop(0, light); b.addColorStop(.16, base); b.addColorStop(.8, base); b.addColorStop(1, dark); g.fillStyle = b; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 95; i++) { const y = R() * h, k = r(-9, 9), x = R() * w * .6 - 80; g.globalAlpha = r(.1, .5); g.strokeStyle = R() < .7 ? dark : light; g.lineWidth = r(.6, 3); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 200, y + k, x + 400, y - k, x + r(250, 900), y + k * .5); g.stroke(); }
    for (let i = 0; i < 2; i++) { const x = r(150, 850), y = r(50, 140); for (let q = 26; q > 3; q -= 5) { g.globalAlpha = .4; g.strokeStyle = dark; g.lineWidth = 2; g.beginPath(); g.ellipse(x, y, q * 1.9, q * .7, 0, 0, 7); g.stroke(); } }
    g.globalAlpha = 1; for (let i = 0; i < 3; i++) { let x = R() < .5 ? 0 : w, y = r(40, 150), d = x ? -1 : 1; g.strokeStyle = '#080302'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) g.lineTo(x += d * r(10, 26), y += r(-5, 5)); g.stroke(); }
    speck(g, w, h, 5000, ['#000', light], .25, 3); g.restore();
    for (const x of [58, w - 58]) for (const y of [48, h - 48]) { const q = g.createRadialGradient(x - 3, y - 3, 1, x, y, 10); q.addColorStop(0, '#c9c2b4'); q.addColorStop(.5, '#6d675e'); q.addColorStop(1, '#1d1a17'); g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(x + 2, y + 4, 11, 0, 7); g.fill(); g.fillStyle = q; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
  });
  out['plank-red'] = plank('#8f1512', '#2e0504', '#c9392c'); out['plank-wood'] = plank('#5b4029', '#1d1109', '#8d6b47');
  out.blood = make(1100, 620, (g, w, h) => {
    for (const [x, y, s] of [[w * .47, h * .36, 150], [w * .3, h * .3, 96], [w * .67, h * .33, 110], [w * .55, h * .5, 90]]) splat(g, x, y, s, '#4d0406');
    for (let i = 0; i < 26; i++) { const x = r(w * .27, w * .73), q = r(3, 11), y = h * .4, l = r(60, 300); g.fillStyle = '#4d0406'; g.beginPath(); g.moveTo(x - q * 2.4, y - 30); g.quadraticCurveTo(x - q * .5, y + l * .7, x - q * .7, y + l); g.arc(x, y + l, q * .8, Math.PI, 0, true); g.quadraticCurveTo(x + q * .5, y + l * .7, x + q * 2.4, y - 30); g.fill(); }
    g.globalCompositeOperation = 'source-atop'; const b = g.createLinearGradient(0, 0, 0, h); b.addColorStop(0, 'rgba(150,14,14,.7)'); b.addColorStop(.6, 'rgba(60,2,4,.2)'); b.addColorStop(1, 'rgba(150,14,14,.5)'); g.fillStyle = b; g.fillRect(0, 0, w, h); speck(g, w, h, 6000, ['#000', '#a01a18'], .3, 4);
  });
  out.boards = make(720, 450, (g, w, h) => {                 // קרשים על עולם נעול
    const board = (x, y, a, l) => { g.save(); g.translate(x, y); g.rotate(a); g.shadowColor = '#000'; g.shadowBlur = 18; g.shadowOffsetY = 8; const b = g.createLinearGradient(0, -38, 0, 38); b.addColorStop(0, '#80603e'); b.addColorStop(.2, '#553a24'); b.addColorStop(1, '#24150b'); g.fillStyle = b; g.beginPath(); for (let i = 0; i <= 8; i++) g.lineTo(-l + r(0, 18), -38 + i * 9.5); for (let i = 8; i >= 0; i--) g.lineTo(l - r(0, 18), -38 + i * 9.5); g.fill(); g.shadowColor = 'transparent';
      for (let i = 0; i < 34; i++) { const y2 = r(-34, 34), x2 = r(-l + 24, l * .3); g.globalAlpha = r(.15, .55); g.strokeStyle = R() < .75 ? '#160b05' : '#9a7650'; g.lineWidth = r(.7, 2.6); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 + r(60, l * .65), y2 + r(-3, 3)); g.stroke(); } g.globalAlpha = 1;
      for (const s of [-1, 1]) for (const q of [-17, 17]) { g.fillStyle = '#0b0705'; g.beginPath(); g.arc(s * (l - 42) + 1, q + 2, 8, 0, 7); g.fill(); g.fillStyle = '#8f8a80'; g.beginPath(); g.arc(s * (l - 42), q, 6, 0, 7); g.fill(); } g.restore(); };
    board(w / 2, h * .3, -.13, 335); board(w / 2, h * .62, .11, 340);
  });
  return out;
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), save = (n, u) => fs.writeFileSync(path.join(root, 'img', n + '.webp'), Buffer.from(u.split(',')[1], 'base64'));
  const pg = await b.newPage({ viewport: { width: 720, height: 450 } }); await pg.goto('about:blank');
  for (const [n, u] of Object.entries(await pg.evaluate(paint))) save(n, u);
  require('child_process').execFileSync('python3', [path.join(root, 'build.py')]); await pg.goto('file://' + path.join(root, 'dist/escape-ohad.html')); await pg.waitForTimeout(800);
  for (let w = 0; w < 4; w++) {
    await pg.evaluate(w => {                                // בוחרים מסדרון ארוך, אוהד באמצע שלו
      const D = OHAD_DEBUG, i = w * 3 + 1; D.LEVELS[i].chase = .01; let best = null;
      for (let t = 0; t < 12 && !(best && best.n >= 6); t++) { D.intro(i); const g = D.world().g; best = null; g.forEach((r, y) => r.forEach((v, x) => { if (v) return; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let n = 0; while (!g[y + c * (n + 1)][x + a * (n + 1)]) n++; if (!best || n > best.n) best = { x, y, a, c, n }; } })); }
      D.enter(); const { x, y, a, c } = best, T = 2.6; Object.assign(D.P, { x: (x + .5) * T, z: (y + .5) * T, yaw: Math.atan2(-a, -c) + .06 }); Object.assign(D.O, { x: (x + .5 + a * 1.75) * T, z: (y + .5 + c * 1.75) * T, yaw: Math.atan2(-a, -c), mode: 'chase', wait: 99, goal: null, rage: .8 });
      document.getElementById('film').style.visibility = document.getElementById('hud').style.visibility = document.getElementById('danger').style.visibility = 'hidden';
    }, w);
    await pg.waitForTimeout(900);
    const png = (await pg.screenshot()).toString('base64');
    save('world-' + (w + 1), await pg.evaluate(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = 720; c.height = 450; const g = c.getContext('2d'); g.filter = 'brightness(1.3) contrast(1.05)'; g.drawImage(i, 0, 0); const f = document.createElement('canvas'); f.width = 720; f.height = 450; const h = f.getContext('2d'), m = h.createRadialGradient(378, 212, 55, 378, 212, 95); m.addColorStop(0, '#000'); m.addColorStop(1, '#0000'); h.fillStyle = m; h.fillRect(0, 0, 720, 450); h.globalCompositeOperation = 'source-in'; h.filter = 'brightness(.8)'; h.drawImage(i, 0, 0); g.filter = 'none'; g.drawImage(f, 0, 0); return c.toDataURL('image/webp', .8); }, png));
  }
  await b.close();
})();
