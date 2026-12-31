'use strict';
/* הדמות של אוהד: קריקטורה תלת-ממדית שבנויה כולה מקוד.
   כדי לשנות את המראה שהמשחק מתחיל איתו, עורכים את DEFAULT_LOOK. */
const DEFAULT_LOOK = { hair: 'short', hairColor: '#241811', beard: 'stubble', glasses: 'no', skin: '#c99a72', shirt: '#2d4a63' };

const LOOK_OPTIONS = [
  { key: 'hair', label: 'שיער', opts: [['short', 'קצר'], ['curly', 'תלתלים'], ['long', 'ארוך'], ['bald', 'קירח']] },
  { key: 'hairColor', label: 'צבע', colors: ['#241811', '#5a3417', '#c79a45', '#a5411c', '#8d8a86'] },
  { key: 'beard', label: 'זקן', opts: [['none', 'בלי'], ['stubble', 'זיפים'], ['full', 'מלא']] },
  { key: 'glasses', label: 'משקפיים', opts: [['no', 'בלי'], ['yes', 'עם']] },
  { key: 'skin', label: 'עור', colors: ['#e6bd9c', '#c99a72', '#a06f49', '#6b432a'] },
  { key: 'shirt', label: 'חולצה', colors: ['#2d4a63', '#8a1f1f', '#2e5a34', '#1c1c1f', '#c9c4b8', '#b8862b'] },
];

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* מרחק פני הראש מהמרכז לכל כיוון: מצח ענק, סנטר עקום, גבשושית בצד */
const BUMPS = [
  [V(.2, .8, .55), .5, .2], [V(-.6, .75, .1), .35, .17], [V(.12, -.85, .5), .4, .24],
  [V(.75, -.3, .55), .35, .1], [V(-.75, -.35, .5), .42, .15], [V(-.33, .16, .93), .24, -.07], [V(.36, .2, .9), .26, -.08],
].map(([d, w, a]) => [d.normalize(), w, a]);
function headRadius(d) {
  let r = .6;
  for (const [c, w, a] of BUMPS) { const q = d.distanceTo(c) / w; r += a * Math.exp(-q * q); }
  return r + .012 * Math.sin(d.x * 13 + 1) * Math.sin(d.y * 11) * Math.sin(d.z * 12 + 2);
}
const onHead = (x, y, z, out = 1) => { const d = V(x, y, z).normalize(); return d.multiplyScalar(headRadius(d) * out); };

function skinTexture(look) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = look.skin; g.fillRect(0, 0, 1024, 512);
  const blot = (n, col, r0, r1, a) => {
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 1024, y = Math.random() * 512, r = r0 + Math.random() * (r1 - r0);
      const q = g.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, col); q.addColorStop(1, 'transparent');
      g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  };
  blot(60, '#7c2f22', 20, 80, .28); blot(40, '#5d6b35', 20, 70, .22); blot(260, '#4a2115', 2, 6, .5);
  g.globalAlpha = .4; g.strokeStyle = '#5b3350'; // ורידים
  for (let i = 0; i < 26; i++) {
    let x = Math.random() * 1024, y = Math.random() * 230; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 9; k++) { x += Math.random() * 26 - 13; y += Math.random() * 16 - 3; g.lineTo(x, y); }
    g.stroke();
  }
  if (look.beard === 'stubble') { // u=0.25 בכדור של three פונה ל-z+
    g.fillStyle = look.hairColor; g.globalAlpha = .8;
    for (let i = 0; i < 5200; i++) {
      const x = 256 + (Math.random() + Math.random() - 1) * 210, y = 305 + Math.random() * 170;
      if (Math.abs(x - 256) < 95 && y < 325) continue;
      g.fillRect(x, y, 2, 3);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function eyeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), cx = 128, cy = 256;
  g.fillStyle = '#e8dcb4'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = '#b01515';
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * 6.283; let r = 150, b = a; g.lineWidth = 1 + Math.random() * 2.6; g.beginPath();
    g.moveTo(cx + Math.cos(b) * r * .6, cy + Math.sin(b) * r);
    while (r > 52) { r -= 14; b += Math.random() * .24 - .12; g.lineTo(cx + Math.cos(b) * r * .6, cy + Math.sin(b) * r); }
    g.stroke();
  }
  // האליפסה מפצה על המתיחה של הטקסטורה סביב הכדור
  const disc = (r, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(cx, cy, r * .5, r, 0, 0, 7); g.fill(); };
  disc(66, '#3a2a08'); disc(60, '#c8b21e'); disc(42, '#8a5a0c'); disc(26, '#000');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildOhad(look) {
  const root = new THREE.Group(), head = new THREE.Group();
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .75, ...o });
  const add = (parent, geo, m, p, s, r) => {
    const o = new THREE.Mesh(geo, m); o.castShadow = true;
    if (p) o.position.copy(p); if (s) o.scale.set(...s); if (r) o.rotation.set(...r);
    parent.add(o); return o;
  };
  const skinTex = skinTexture(look);
  const skin = mat('#fff', { map: skinTex, bumpMap: skinTex, bumpScale: 3, roughness: .5 });
  const flesh = mat(new THREE.Color(look.skin).lerp(new THREE.Color('#a83a2c'), .28), { roughness: .45 });
  const plain = mat(look.skin, { roughness: .55 });
  const hairM = mat(look.hairColor, { roughness: .9 });
  const dark = mat('#160303', { roughness: 1 });
  const ball = new THREE.SphereGeometry(1, 24, 18);

  // ---- גולגולת
  const hg = new THREE.SphereGeometry(1, 72, 54), pos = hg.attributes.position, d = V(0, 0, 0);
  for (let i = 0; i < pos.count; i++) { d.fromBufferAttribute(pos, i).normalize(); d.multiplyScalar(headRadius(d)); pos.setXYZ(i, d.x, d.y, d.z); }
  hg.computeVertexNormals(); add(head, hg, skin);

  // ---- עיניים: אחת ענקית, אחת קטנה, שתיהן בולטות
  const eyeM = new THREE.MeshStandardMaterial({ map: eyeTexture(), roughness: .12, emissive: '#fff', emissiveIntensity: .1 });
  eyeM.emissiveMap = eyeM.map;
  const eyes = [], lids = [];
  for (const [x, y, r] of [[-.35, .2, .205], [.37, .27, .14]]) {
    const g = new THREE.Group(); g.position.copy(onHead(x, y, .9, .93)); head.add(g);
    const e = add(g, new THREE.SphereGeometry(r, 32, 24), eyeM); eyes.push(e);
    lids.push(add(g, new THREE.SphereGeometry(r * 1.09, 28, 14, 0, 6.283, 0, 1.35), flesh, null, null, [-.15, 0, x < 0 ? .22 : -.4]));
    add(g, new THREE.SphereGeometry(r * 1.07, 28, 14, 0, 6.283, 2.15, 1), flesh);           // שק מתחת לעין
    const brow = add(head, new THREE.CapsuleGeometry(.05, r * 1.9, 4, 10), hairM, onHead(x * .95, y + r * 1.75, .9, 1.05), [1, 1, 1.2]);
    brow.rotation.z = Math.PI / 2 + (x < 0 ? -.38 : .5);
  }

  // ---- אף, נחיריים, יבלות
  const np = onHead(.02, -.02, 1);
  add(head, ball, flesh, np.clone().add(V(0, .1, .03)), [.075, .2, .1], [-.25, 0, .16]);
  add(head, ball, flesh, np.clone().add(V(.04, -.06, .12)), [.155, .13, .16]);
  for (const s of [-1, 1]) {
    add(head, ball, flesh, np.clone().add(V(.04 + s * .12, -.09, .06)), [.085, .075, .1]);
    add(head, ball, dark, np.clone().add(V(.04 + s * .065, -.155, .17)), [.036, .03, .05]);
  }
  add(head, ball, flesh, np.clone().add(V(.12, .02, .23)), [.032, .032, .032]);
  for (const [x, y, z, r] of [[.62, -.12, .8, .045], [-.72, -.05, .7, .035], [.25, .72, .7, .05], [-.45, -.75, .7, .04]]) add(head, ball, flesh, onHead(x, y, z), [r, r, r]);

  // ---- פה ענק עם שיניים עקומות
  const mouth = new THREE.Group(); mouth.position.copy(onHead(.03, -.47, .88, .985)); mouth.rotation.set(.32, 0, -.09); head.add(mouth);
  const hole = add(mouth, ball, dark, V(0, 0, -.02), [.31, .1, .075]);
  const lip = add(mouth, new THREE.TorusGeometry(1, .13, 12, 40), mat('#7c2620', { roughness: .35 }), V(0, 0, .02));
  const tongue = add(mouth, ball, mat('#a3323c', { roughness: .25 }), V(.04, -.06, .05), [.13, .05, .08]);
  const teeth = [new THREE.Group(), new THREE.Group()];
  teeth.forEach((g, row) => {
    mouth.add(g);
    for (let i = 0; i < 7; i++) {
      if (row === 0 && i === 4 || row === 1 && i === 2) continue; // שן חסרה
      const x = (i - 3) * .078, h = (row ? .075 : .1) * (.75 + ((i * 37 + row * 13) % 10) / 14);
      const t = add(g, new THREE.BoxGeometry(.068, h, .035), mat(['#cbb768', '#b09a4a', '#d8cb8f', '#8a7434'][(i * 3 + row) % 4], { roughness: .35 }));
      t.position.set(x, (row ? 1 : -1) * h * .42, .065 - x * x * .35); t.rotation.z = (((i * 53 + row * 29) % 11) - 5) * .05;
    }
  });

  // ---- אוזניים בולטות
  for (const s of [-1, 1]) {
    const e = new THREE.Group(); e.position.copy(onHead(s, .02, -.05)); e.rotation.y = s * -.75; e.scale.setScalar(s < 0 ? 1.25 : 1); head.add(e);
    add(e, ball, plain, V(s * .1, .02, 0), [.17, .24, .045]);
    add(e, new THREE.TorusGeometry(.15, .034, 10, 28), flesh, V(s * .11, .04, .03), [1, 1.35, 1]);
    add(e, ball, dark, V(s * .06, 0, .035), [.05, .08, .02]);
  }

  // ---- שיער וזקן: קווצות מפוזרות על פני הראש
  const tufts = (n, geo, filter, place) => {
    const list = [], o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const y = 1 - (i + .5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996, q = V(Math.cos(a) * r, y, Math.sin(a) * r);
      if (!filter(q)) continue;
      o.position.copy(q).multiplyScalar(headRadius(q)); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
      place(o, q); o.updateMatrix(); list.push(o.matrix.clone());
    }
    const im = new THREE.InstancedMesh(geo, hairM, list.length); list.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true; im.frustumCulled = false; head.add(im);
  };
  const up = V(0, 1, 0), rnd = a => (Math.random() - .5) * a;
  const point = (o, q, dx, dy, dz, k) => { o.quaternion.setFromUnitVectors(up, q.clone().add(V(dx + rnd(k), dy + rnd(k), dz + rnd(k))).normalize()); };
  const scalp = q => q.y > .5 + q.z * .42 || (q.z < -.15 && q.y > -.25);
  if (look.hair === 'short') tufts(1500, new THREE.ConeGeometry(.035, .16, 5), scalp, (o, q) => { point(o, q, .25, .3, .3, .7); o.scale.y = .7 + Math.random() * .8; });
  if (look.hair === 'curly') tufts(520, new THREE.TorusGeometry(.055, .026, 6, 10), scalp, (o, q) => { o.position.multiplyScalar(1.05 + Math.random() * .14); o.rotation.set(rnd(6), rnd(6), rnd(6)); o.scale.setScalar(.9 + Math.random() * .7); });
  if (look.hair === 'long') tufts(760, new THREE.CapsuleGeometry(.024, .55, 3, 6), scalp, (o, q) => {
    const side = q.y < .62; o.position.multiplyScalar(1.03);
    if (side) { o.position.y -= .22; o.rotation.set(rnd(.3), 0, rnd(.3)); } else { point(o, q, q.x * 3, -.6, -.9, .4); o.scale.y = .6; }
  });
  if (look.hair === 'bald') tufts(150, new THREE.CapsuleGeometry(.007, .26, 2, 5), q => q.y > .45 && Math.random() < .3, (o, q) => point(o, q, 0, .4, 0, 1.4));
  if (look.beard === 'full') tufts(1900, new THREE.ConeGeometry(.032, .2, 5),
    q => q.z > -.1 && q.y < -.12 && !(Math.abs(q.x - .03) < .4 && q.y > -.72 && q.y < -.24 && q.z > .3) && !(Math.abs(q.x) < .24 && q.y > -.24) && (Math.abs(q.x) > .62 || q.y < -.18),
    (o, q) => { point(o, q, 0, -.8, .1, .5); o.scale.y = .7 + Math.random() * .7; });

  if (look.glasses === 'yes') {
    const fm = mat('#0b0b0c', { roughness: .3 }), z = .72;
    const a = add(head, new THREE.TorusGeometry(.235, .024, 10, 36), fm, V(-.24, .15, z)), b = add(head, new THREE.TorusGeometry(.2, .024, 10, 36), fm, V(.25, .2, z), null, [0, 0, .1]);
    a.rotation.y = -.12; b.rotation.y = .12;
    add(head, new THREE.CapsuleGeometry(.02, .08, 4, 8), fm, V(.02, .2, z + .02), null, [0, 0, 1.5]);
    for (const s of [-1, 1]) add(head, new THREE.CapsuleGeometry(.018, .66, 4, 8), fm, V(s * .57, .19, .38), null, [1.5, 0, s * .32]);
  }

  // ---- גוף קטן, ידיים ארוכות מדי
  const shirt = mat(look.shirt, { roughness: .95 }), pants = mat('#23222a', { roughness: 1 }), shoe = mat('#0d0c0c');
  const body = new THREE.Group(); root.add(body);
  add(body, new THREE.CapsuleGeometry(.25, .34, 6, 18), shirt, V(0, 1.02, 0), [1.15, 1, .85]);
  add(body, ball, shirt, V(0, .9, .1), [.27, .2, .2]);
  add(body, new THREE.CylinderGeometry(.09, .11, .25, 12), plain, V(0, 1.38, 0));
  const limb = (parent, m1, m2, x, y, len, r) => {
    const top = new THREE.Group(); top.position.set(x, y, 0); parent.add(top);
    add(top, new THREE.CapsuleGeometry(r, len, 4, 10), m1, V(0, -len / 2, 0));
    const low = new THREE.Group(); low.position.y = -len - r * .5; top.add(low);
    add(low, new THREE.CapsuleGeometry(r * .82, len, 4, 10), m2, V(0, -len / 2, 0));
    return { top, low };
  };
  const arms = [-1, 1].map(s => {
    const a = limb(body, shirt, plain, s * .33, 1.24, .42, .075);
    const hand = new THREE.Group(); hand.position.y = -.5; a.low.add(hand);
    add(hand, ball, plain, null, [.09, .1, .045]);
    for (let i = 0; i < 4; i++) {
      add(hand, new THREE.CapsuleGeometry(.018, .16, 3, 6), plain, V((i - 1.5) * .045, -.16, .02), null, [-.25, 0, (i - 1.5) * .14]);
      add(hand, new THREE.ConeGeometry(.016, .07, 6), dark, V((i - 1.5) * .062, -.28, .05), null, [Math.PI - .3, 0, 0]);
    }
    return a;
  });
  const legs = [-1, 1].map(s => {
    const l = limb(body, pants, pants, s * .15, .74, .26, .095);
    add(l.low, ball, shoe, V(0, -.33, .07), [.1, .07, .19]); return l;
  });
  head.position.set(0, 1.86, .06); body.add(head);
  root.traverse(o => { if (o.isMesh) o.receiveShadow = o !== eyes[0] && o !== eyes[1]; });

  let phase = 0, open = .2, t = 0, blink = 3;
  return {
    root, head,
    /* speed: מטר לשנייה, rage: 0 עד 1, scream: פה פתוח לגמרי */
    animate(dt, speed, rage, scream = 0) {
      t += dt; phase += dt * (speed * 2.3);
      const m = Math.min(1, speed / 3), sw = Math.sin(phase);
      legs.forEach((l, i) => { const s = i ? sw : -sw; l.top.rotation.x = -s * .75 * m; l.low.rotation.x = Math.max(0, s) * .9 * m; });
      arms.forEach((a, i) => {
        const s = i ? -sw : sw, reach = -1.45 + Math.sin(t * 7 + i * 2) * .14;
        a.top.rotation.x = THREE.MathUtils.lerp(-s * .6 * m, reach, rage); a.low.rotation.x = -.25 - rage * .2;
        a.top.rotation.z = (i ? 1 : -1) * (.16 - rage * .1);
      });
      body.position.y = Math.abs(Math.cos(phase)) * .07 * m; body.rotation.x = rage * .13;
      head.rotation.z = Math.sin(phase) * .15 * m + Math.sin(t * .8) * .06 + rage * Math.sin(t * 23) * .025;
      head.rotation.x = -rage * .1 + Math.cos(phase * 2) * .04 * m;
      const want = scream || (.16 + rage * .5 + Math.sin(t * (2 + rage * 9)) * (.05 + rage * .13));
      open += (want - open) * Math.min(1, dt * 14);
      const h = .06 + open * .24, w = .33 - open * .04;
      hole.scale.set(w, h, .075); lip.scale.set(w, h, .35);
      teeth[0].position.y = h * .93; teeth[1].position.y = -h * .93; tongue.position.y = -h * .6;
      blink -= dt; if (blink < -.13) blink = 1.5 + Math.random() * 4;
      lids.forEach((l, i) => { l.rotation.x = blink < 0 && !scream ? .8 : -.15 - rage * .3 - scream * .4 + (i ? .3 : 0); });
      eyes.forEach((e, i) => { e.rotation.set(Math.sin(t * 1.7 + i) * .07, Math.sin(t * 1.1 + i * 2) * .1 + rnd(rage * .05), 0); });
    },
    dispose() { root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } }); },
  };
}
