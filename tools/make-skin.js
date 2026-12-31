/* צובע את העור של אוהד לקובץ img/skin.webp, לפי צורת הראש ומפות השיער שב-js/ohad.js.
   שימוש: node tools/make-skin.js   (דורש playwright) */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
/* רץ בתוך הדף, אחרי ש-ohad.js נטען */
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
  return c.toDataURL('image/webp', .9);
}
(async () => {
  const b = await chromium.launch(), pg = await b.newPage();
  for (const f of ['lib/three.min.js', 'js/ohad.js']) await pg.addScriptTag({ path: path.join(root, f) });
  const url = await pg.evaluate(`(${skinTexture})()`);
  fs.writeFileSync(path.join(root, 'img/skin.webp'), Buffer.from(url.split(',')[1], 'base64')); await b.close();
})();
