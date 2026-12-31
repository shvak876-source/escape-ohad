'use strict';
/* הדמות של אוהד: קריקטורה תלת-ממדית שבנויה כולה מקוד, בלי תמונות.
   קואורדינטות הפנים: x ימינה, y למעלה, z קדימה, והאפס במרכז הראש. */
const SKIN = [208, 158, 128], PINK = [196, 96, 82], HAIR = [30, 23, 20];
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* גולגולת מוארכת: מצח ענק, לסת צרה וסנטר בולט */
const BUMPS = [[0, .72, .69, .55, .1], [0, -.86, .5, .36, .12], [-.52, .8, -.1, .5, .06], [.8, -.42, .42, .4, -.03], [-.8, -.42, .42, .4, -.03], [-.33, .1, .94, .2, -.05], [.33, .1, .94, .2, -.05], [.66, -.1, .74, .28, .03], [-.66, -.1, .74, .28, .03]];
function headRadius(x, y, z) {
  let r = 1 / Math.sqrt(x * x / .325 + y * y / .6 + z * z / .4);
  for (const [a, b, c, w, k] of BUMPS) { const q = ((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (w * w); if (q < 6) r += k * Math.exp(-q); }
  return r;
}
/* הנקודה על פני הראש שנמצאת בדיוק ב-x,y כשמסתכלים מלפנים */
function onFace(x, y, out = 0) {
  const p = V(x, y, .6); let r = 0;
  for (let i = 0; i < 14; i++) { const d = p.clone().normalize(); r = headRadius(d.x, d.y, d.z); p.x += x - d.x * r; p.y += y - d.y * r; p.z = Math.max(.05, d.z * r); }
  p.z += out; return p;
}

/* איפה יש שיער: מחזיר 0 עד 1 לכל נקודה על הראש */
const HAIRY = {
  scalp(x, y, z) {
    const ax = Math.abs(x), line = .515 - .035 * Math.exp(-x * x / .006) + .02 * smooth(.1, .3, ax);   // קו שיער ישר עם חוד קטן
    const front = smooth(line - .012, line + .012, y), edge = .33 - .17 * smooth(.2, -.12, y), side = (1 - smooth(edge - .02, edge, z)) * smooth(-.16, -.08, y);
    const back = z < -.08 ? smooth(-.42, -.3, y) : 0;
    return Math.max(front, side, back) * (.5 + .5 * smooth(-.15, .4, y));                    // דירוג בצדדים
  },
  brow(x, y, z) {
    if (z < 0) return 0; const u = (Math.abs(x) - .065) / .36; if (u < 0 || u > 1) return 0;
    const c = .235 + .1 * u - .2 * Math.max(0, u - .62), t = .042 * (1 - .62 * u) * smooth(0, .06, u);
    return 1 - smooth(t * .75, t * 1.15, Math.abs(y - c));
  },
  moustache(x, y, z) {
    if (z < 0) return 0; const ax = Math.abs(x), u = (ax - .022) / .255; if (u < 0 || u > 1) return 0;
    const c = -.352 - .065 * u * u, t = .027 * (1 - .55 * u) * smooth(0, .12, u);
    return 1 - smooth(t * .7, t * 1.2, Math.abs(y - c));
  },
  beard(x, y, z) {
    if (z < -.2) return 0; const ax = Math.abs(x), soul = z > 0 && ax < .055 ? (1 - smooth(0, .055, ax)) * smooth(-.65, -.61, y) * (1 - smooth(-.6, -.565, y)) * .8 : 0;
    const top = -.665 + 1.15 * ax * ax + 1.7 * ax ** 4, w = .25 - .34 * ax;                             // פס דק לאורך הלסת, עבה יותר בסנטר
    const strap = ax < .53 ? smooth(0, .05, top - y) * (1 - smooth(w - .02, w + .02, top - y)) * (1 - smooth(-.32, -.2, y)) * (1 - .45 * smooth(.25, .5, ax)) : 0;
    return Math.max(soul, strap);
  },
};

function skinTexture() {
  const W = 1400, Hh = 700, c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const g = c.getContext('2d'), im = g.createImageData(W, Hh), D = im.data;
  const gauss = (x, y, a, b, w, h) => Math.exp(-(((x - a) / w) ** 2) - ((y - b) / h) ** 2);
  for (let j = 0, i = 0; j < Hh; j++) {
    const th = (j + .5) / Hh * Math.PI, st = Math.sin(th), dy = Math.cos(th);
    for (let k = 0; k < W; k++, i += 4) {
      const ph = (k + .5) / W * 6.28318, dx = -Math.cos(ph) * st, dz = Math.sin(ph) * st, r = headRadius(dx, dy, dz), x = dx * r, y = dy * r, z = dz * r, ax = Math.abs(x);
      let blush = 0, dark = 0;
      if (z > 0) {
        blush = .5 * gauss(ax, y, .33, -.14, .16, .13) + .45 * gauss(x, y, 0, -.12, .14, .2) + .25 * gauss(x, y, 0, -.48, .3, .1);
        dark = .42 * gauss(ax, y, .2, .02, .17, .1) + .3 * gauss(ax, y, .19, -.3, .03, .09);                          // שקיות מתחת לעיניים וקמטי צחוק
        if (ax < .33) for (const l of [.355, .4, .445]) dark += .5 * Math.exp(-(((y - l - .012 * Math.sin(x * 9 + l * 40) + x * x * .15) / .007) ** 2)) * (1 - smooth(.18, .33, ax));  // קמטי מצח
        if ((x - .3) ** 2 + (y + .3) ** 2 < .00004 || (x + .36) ** 2 + (y + .2) ** 2 < .00003) dark = .8;               // נקודות חן
      }
      const h = Math.min(1, HAIRY.scalp(x, y, z) * .93 + HAIRY.brow(x, y, z) * .9 + HAIRY.moustache(x, y, z) * .75 + HAIRY.beard(x, y, z) * .72);
      const n = 1 + (Math.random() - .5) * .07;
      for (let q = 0; q < 3; q++) { let v = SKIN[q] + (PINK[q] - SKIN[q]) * blush; v *= 1 - dark * .62; D[i + q] = (v + (HAIR[q] - v) * h) * n; }
      D[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function eyeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), cx = 128, cy = 256;
  g.fillStyle = '#ece4d2'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#b0201c';
  for (let i = 0; i < 40; i++) {                             // עיניים אדומות מעייפות
    let r = 165, b = i / 40 * 6.283; g.lineWidth = 1 + Math.random() * 2.2; g.beginPath(); g.moveTo(cx + Math.cos(b) * r * .5, cy + Math.sin(b) * r);
    const end = 78 + Math.random() * 40; while (r > end) { r -= 12; b += Math.random() * .24 - .12; g.lineTo(cx + Math.cos(b) * r * .5, cy + Math.sin(b) * r); } g.stroke();
  }
  const disc = (r, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(cx, cy, r * .5, r, 0, 0, 7); g.fill(); };   // האליפסה מפצה על המתיחה סביב הכדור
  disc(74, '#2f3322'); disc(68, '#84864f');
  for (let i = 0; i < 90; i++) { const a = i / 90 * 6.283, r = 40 + Math.random() * 26; g.strokeStyle = i % 2 ? '#a9ad72' : '#5b6238'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 28); g.lineTo(cx + Math.cos(a) * r * .5, cy + Math.sin(a) * r); g.stroke(); }
  disc(38, '#8a6a35'); disc(29, '#050505'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(cx + 9, cy - 22, 5, 10, 0, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildOhad() {
  const root = new THREE.Group(), head = new THREE.Group(), rgb = a => `rgb(${a.map(Math.round)})`, mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .75, ...o });
  const add = (parent, geo, m, p, s, r) => {
    const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true;
    if (p) o.position.copy(p); if (s) o.scale.set(...s); if (r) o.rotation.set(...r); parent.add(o); return o;
  };
  const skin = mat('#fff', { map: skinTexture(), roughness: .55 }), plain = mat(rgb(SKIN), { roughness: .55 });
  const noseM = mat(rgb(mix(SKIN, PINK, .4)), { roughness: .5 }), lidM = mat(rgb(mix(SKIN, PINK, .22).map(v => v * .86)), { roughness: .6 });
  const hairM = mat(rgb(HAIR), { roughness: .8 }), dark = mat('#150404', { roughness: 1 }), ball = new THREE.SphereGeometry(1, 24, 18);

  // ---- ראש, עם לסת שנפתחת הרבה יותר מדי
  const JAW = .3, jawDrop = (y, z) => JAW * smooth(-.44, -.6, y) * smooth(-.45, .1, z);
  const hg = new THREE.SphereGeometry(1, 96, 80), pos = hg.attributes.position, drop = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const d = V(0, 0, 0).fromBufferAttribute(pos, i).normalize().multiplyScalar(1), r = headRadius(d.x, d.y, d.z); d.multiplyScalar(r); pos.setXYZ(i, d.x, d.y, d.z);
    drop.set([d.x, d.y - jawDrop(d.y, d.z), d.z], i * 3);
  }
  hg.computeVertexNormals(); hg.morphAttributes.position = [new THREE.BufferAttribute(drop, 3)];
  const skull = add(head, hg, skin); skull.frustumCulled = false;

  // ---- שיער, גבות, שפם וזקן: קווצות קצרות בדיוק איפה שצבוע שיער
  const tufts = (parent, n, mask, len, rad, lean) => {
    const list = [], o = new THREE.Object3D(), up = V(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const y = 1 - (i + .5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996, q = V(Math.cos(a) * r, y, Math.sin(a) * r), R = headRadius(q.x, q.y, q.z), p = q.clone().multiplyScalar(R);
      const m = mask(p.x, p.y, p.z); if (m < .3 || Math.random() > m) continue;
      const k = () => (Math.random() - .5) * .5; o.position.copy(p); o.quaternion.setFromUnitVectors(up, lean(q.clone(), p).add(V(k(), k(), k())).normalize());
      o.scale.set(1, .6 + Math.random() * .7, 1).multiplyScalar(.6 + m * .4); o.updateMatrix(); list.push(o.matrix.clone());
    }
    if (!parent) {
      const src = new THREE.ConeGeometry(rad, len, 4).toNonIndexed(), P = [], N = [], M = [], v = V(0, 0, 0), nm = new THREE.Matrix3();
      for (const m of list) {
        const fall = jawDrop(m.elements[13], m.elements[14]); nm.getNormalMatrix(m);
        for (let i = 0; i < src.attributes.position.count; i++) { v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(m); P.push(v.x, v.y, v.z); M.push(v.x, v.y - fall, v.z); v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.morphAttributes.position = [new THREE.Float32BufferAttribute(M, 3)];
      const mesh = new THREE.Mesh(g, hairM); mesh.frustumCulled = false; head.add(mesh); return mesh;
    }
    const im = new THREE.InstancedMesh(new THREE.ConeGeometry(rad, len, 4), hairM, list.length); list.forEach((m, i) => im.setMatrixAt(i, m)); im.frustumCulled = false; parent.add(im);
  };
  tufts(head, 9000, HAIRY.scalp, .075, .016, (q, p) => q.add(V(0, .1, p.y > .45 ? .55 : -.2)));
  tufts(head, 26000, HAIRY.brow, .07, .011, (q, p) => V(Math.sign(p.x) * 1.3, .35, .75));
  tufts(head, 26000, HAIRY.moustache, .055, .008, (q, p) => V(Math.sign(p.x) * .9, -.9, .75));
  const beard = tufts(null, 16000, HAIRY.beard, .06, .009, q => q.add(V(0, -.7, .2)));   // זקן כגוף אחד, כדי שיימתח עם הלסת

  // ---- עיניים בולטות, אחת קצת יותר גדולה
  const eyeM = new THREE.MeshStandardMaterial({ map: eyeTexture(), roughness: .1, emissive: '#fff', emissiveIntensity: .1 }); eyeM.emissiveMap = eyeM.map;
  const eyes = [], lids = [];
  for (const [x, y, r] of [[-.225, .07, .158], [.225, .075, .136]]) {
    const g = new THREE.Group(); g.position.copy(onFace(x, y, -.055)); g.scale.set(1.12, .96, 1); head.add(g);
    eyes.push(add(g, new THREE.SphereGeometry(r, 36, 26), eyeM));
    lids.push(add(g, new THREE.SphereGeometry(r * 1.07, 32, 16, 0, 6.283, 0, 1.3), lidM, null, null, [0, 0, x < 0 ? -.13 : .13]));
    add(g, new THREE.SphereGeometry(r * 1.05, 32, 16, 0, 6.283, 2.12, 1.02), lidM);
  }

  // ---- אף ארוך וישר עם קצה עגול
  const ng = new THREE.PlaneGeometry(2, 1, 28, 40), np = ng.attributes.position, T0 = .2, T1 = -.27;
  for (let i = 0; i < np.count; i++) {
    const u = np.getX(i) * Math.PI / 2, t = .5 - np.getY(i), y = T0 + (T1 - T0) * t;
    const w = .05 + .035 * smooth(.1, .6, t) + .05 * Math.exp(-(((t - .84) / .13) ** 2)), depth = (.03 + .21 * smooth(0, .75, t) + .07 * Math.exp(-(((t - .8) / .13) ** 2))) * Math.sqrt(Math.max(0, 1 - smooth(.86, 1, t) ** 2));
    np.setXYZ(i, Math.sin(u) * w + .012 * Math.sin(t * 3), y, onFaceZ(y) - .035 + depth * Math.cos(u));
  }
  function onFaceZ(y) { return onFace(0, y).z; }
  ng.computeVertexNormals(); noseM.side = THREE.DoubleSide; add(head, ng, noseM);
  const nz = onFaceZ(-.2);
  for (const s of [-1, 1]) {
    add(head, ball, noseM, V(s * .105 + .008, -.2, nz + .035), [.052, .052, .085]);
    add(head, ball, dark, V(s * .058 + .008, -.255, nz + .1), [.03, .016, .045]);
  }

  // ---- פה: שפתיים מלאות ושיניים עקומות
  const mouth = new THREE.Group(); mouth.position.copy(onFace(0, -.47, -.015)); mouth.rotation.x = .1; head.add(mouth);
  const lipM = mat('#b0605a', { roughness: .4 }), hole = add(mouth, ball, dark), lip = add(mouth, new THREE.TorusGeometry(1, .15, 14, 44), lipM);
  const tongue = add(mouth, ball, mat('#a3424a', { roughness: .3 }), null, [.12, .045, .06]), teeth = [new THREE.Group(), new THREE.Group()];
  teeth.forEach((g, row) => {
    mouth.add(g);
    for (let i = 0; i < 6; i++) {
      if (row && i === 1) continue;                          // שן חסרה
      const x = (i - 2.5) * .062, h = (row ? .05 : .075) * (.8 + ((i * 37 + row * 13) % 10) / 22);
      const t = add(g, new THREE.CapsuleGeometry(.026, h * .8, 4, 10), mat(['#d9cf9e', '#c4b272', '#e2dab4'][(i * 2 + row) % 3], { roughness: .3 }), V(x, (row ? 1 : -1) * h * .45, .035 - x * x * .9), [1, 1, .6]);
      t.userData = { x, h, up: row ? -1 : 1 }; t.rotation.z = (((i * 53 + row * 29) % 11) - 5) * .045;
    }
  });

  // ---- אוזניים
  for (const s of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(s * .555, -.02, -.02); e.rotation.y = s * -.75; e.scale.setScalar(s < 0 ? 1.08 : 1); head.add(e);
    add(e, ball, plain, V(s * .07, .02, 0), [.11, .175, .035]); add(e, ball, plain, V(s * .035, -.13, .005), [.055, .07, .035]);
    add(e, new THREE.TorusGeometry(.1, .024, 10, 28), noseM, V(s * .08, .04, .022), [1, 1.45, 1]); add(e, ball, lidM, V(s * .05, -.01, .026), [.04, .07, .018]);
  }

  // ---- גוף קטן: קפוצ'ון שחור ומכנסי ספורט קצרים עם פס לבן
  const hood = mat('#23272d', { roughness: .95 }), shorts = mat('#17171a', { roughness: 1 }), white = mat('#cfcfca'), shoe = mat('#0d0c0c'), body = new THREE.Group(); root.add(body);
  add(body, new THREE.CapsuleGeometry(.25, .34, 6, 20), hood, V(0, 1.02, 0), [1.18, 1, .88]);
  add(body, new THREE.TorusGeometry(.17, .075, 12, 28), hood, V(0, 1.33, -.03), [1.15, 1, 1], [1.35, 0, 0]);
  add(body, ball, hood, V(0, 1.24, -.22), [.2, .18, .11]);
  add(body, new THREE.BoxGeometry(.32, .15, .05), hood, V(0, .88, .22));
  for (const s of [-1, 1]) add(body, new THREE.CapsuleGeometry(.009, .2, 3, 6), white, V(s * .07, 1.14, .235), null, [-.05, 0, s * .06]);
  add(body, new THREE.CylinderGeometry(.27, .29, .16, 20), shorts, V(0, .76, 0), [1, 1, .85]);
  const limb = (m1, m2, x, y, len, r) => {
    const top = new THREE.Group(); top.position.set(x, y, 0); body.add(top); add(top, new THREE.CapsuleGeometry(r, len, 4, 12), m1, V(0, -len / 2, 0));
    const low = new THREE.Group(); low.position.y = -len - r * .5; top.add(low); add(low, new THREE.CapsuleGeometry(r * .8, len, 4, 12), m2, V(0, -len / 2, 0)); return { top, low };
  };
  const arms = [-1, 1].map(s => {
    const a = limb(hood, hood, s * .33, 1.24, .42, .085), hand = new THREE.Group(); hand.position.y = -.52; a.low.add(hand); add(hand, ball, plain, null, [.09, .1, .045]);
    for (let i = 0; i < 4; i++) {
      add(hand, new THREE.CapsuleGeometry(.018, .16, 3, 6), plain, V((i - 1.5) * .045, -.16, .02), null, [-.25, 0, (i - 1.5) * .14]);
      add(hand, new THREE.ConeGeometry(.016, .07, 6), dark, V((i - 1.5) * .062, -.28, .05), null, [Math.PI - .3, 0, 0]);
    }
    return a;
  });
  const legs = [-1, 1].map(s => {
    const l = limb(shorts, plain, s * .15, .74, .26, .1); add(l.top, new THREE.BoxGeometry(.02, .3, .05), white, V(s * .102, -.14, 0)); add(l.top, new THREE.CylinderGeometry(.115, .125, .22, 16), shorts, V(0, -.2, 0));
    add(l.low, ball, shoe, V(0, -.33, .07), [.1, .07, .19]); return l;
  });
  head.position.set(0, 1.98, .06); body.add(head); eyes.forEach(e => { e.receiveShadow = false; });

  let phase = 0, open = .1, t = 0, blink = 3;
  return {
    root, head,
    /* speed: מטר לשנייה, rage: 0 עד 1, scream: פה פתוח לגמרי */
    animate(dt, speed, rage, scream = 0) {
      t += dt; phase += dt * (speed * 2.3); const m = Math.min(1, speed / 3), sw = Math.sin(phase);
      legs.forEach((l, i) => { const s = i ? sw : -sw; l.top.rotation.x = -s * .75 * m; l.low.rotation.x = Math.max(0, s) * .9 * m; });
      arms.forEach((a, i) => {
        const s = i ? -sw : sw, reach = -1.45 + Math.sin(t * 7 + i * 2) * .14;
        a.top.rotation.x = THREE.MathUtils.lerp(-s * .6 * m, reach, rage); a.low.rotation.x = -.25 - rage * .2; a.top.rotation.z = (i ? 1 : -1) * (.16 - rage * .1);
      });
      body.position.y = Math.abs(Math.cos(phase)) * .07 * m; body.rotation.x = rage * .13;
      head.rotation.z = Math.sin(phase) * .15 * m + Math.sin(t * .8) * .06 + rage * Math.sin(t * 23) * .025; head.rotation.x = -rage * .1 + Math.cos(phase * 2) * .04 * m;
      const want = Math.min(1, scream || (.08 + rage * .5 + Math.sin(t * (2 + rage * 9)) * (.04 + rage * .13))); open += (want - open) * Math.min(1, dt * 14);
      const h = .035 + open * .16, w = .2 + open * .02, y = -open * .15;      // השפה העליונה נשארת מתחת לשפם, הלסת יורדת
      hole.scale.set(w, h, .05); lip.scale.set(w, h, .3); hole.position.set(0, y, -.01); lip.position.set(0, y, .02);
      for (const g of teeth) { g.visible = open > .12; for (const q of g.children) { const { x, h: len, up } = q.userData; q.position.y = y + up * (h * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) - len * .5); } }
      tongue.position.set(0, y - h * .6, .02); tongue.visible = open > .2;
      skull.morphTargetInfluences[0] = beard.morphTargetInfluences[0] = open;
      blink -= dt; if (blink < -.13) blink = 1.5 + Math.random() * 4;
      lids.forEach((l, i) => { l.rotation.x = blink < 0 && !scream ? 1 : .2 - rage * .4 - scream * .3 + (i ? .06 : 0); });
      eyes.forEach((e, i) => { e.rotation.set(Math.sin(t * 1.7 + i) * .05, Math.sin(t * 1.1) * .1 + (Math.random() - .5) * rage * .05, 0); });
    },
  };
}
