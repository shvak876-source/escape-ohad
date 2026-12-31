'use strict';
/* כל הסאונד מיוצר בקוד, בלי קבצים */
const Sound = (() => {
  let ac, master, noise, ohad, growlGain, chaseGain, ambGain, dread, volume = .8, beatAt = 0;

  function init() {
    if (ac) { ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); master.gain.value = volume;
    const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const osc = (type, f, dest, det = 0) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(dest); o.start(); return o; };
    const gain = (v, dest) => { const g = ac.createGain(); g.gain.value = v; g.connect(dest); return g; };
    const filt = (type, f, q, dest) => { const x = ac.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; x.connect(dest); return x; };

    // רקע: זמזום נמוך ורוח
    ambGain = gain(0, master);
    const low = filt('lowpass', 160, 2, ambGain);
    osc('sawtooth', 41, gain(.22, low)); osc('sawtooth', 43.4, gain(.2, low)); osc('sine', 58, gain(.2, ambGain));
    const wind = filt('bandpass', 420, 5, gain(.12, ambGain)), ns = ac.createBufferSource(); ns.buffer = noise; ns.loop = true; ns.connect(wind); ns.start();
    osc('sine', .07, gain(240, wind.frequency));

    // מוזיקת מרדף: בס פועם וצליל צורם
    chaseGain = gain(0, master);
    const pulse = gain(.5, chaseGain), cf = filt('lowpass', 420, 6, pulse);
    osc('sawtooth', 55, cf); osc('sawtooth', 58.3, cf); osc('square', 5.2, gain(.5, pulse.gain));
    const hi = gain(.035, chaseGain); osc('sawtooth', 622, hi); osc('sawtooth', 659, hi, 20);

    // מתח: כינורות צורמים ורועדים, שמתחזקים, עולים בטון ורועדים מהר יותר ככל שהוא מתקרב
    const dg = gain(0, master), df = filt('lowpass', 500, 1.5, dg), shiver = gain(.65, df), rate = osc('sine', 5, gain(.35, shiver.gain));
    dread = { gain: dg.gain, cut: df.frequency, rate: rate.frequency, pitch: [220, 233, 330, 349, 466].map((f, i) => osc('sawtooth', f, gain(.3, shiver), i * 5 - 10).detune) };

    // הנהמה של אוהד, ממוקמת במרחב
    ohad = ac.createPanner(); ohad.panningModel = 'HRTF'; ohad.distanceModel = 'exponential'; ohad.refDistance = 2; ohad.rolloffFactor = 1.5; ohad.connect(master);
    growlGain = gain(0, ohad);
    const f1 = filt('bandpass', 380, 4, growlGain), f2 = filt('bandpass', 950, 7, growlGain);
    const gg = gain(1, f1); gg.connect(f2); const g1 = osc('sawtooth', 66, gg); osc('sawtooth', 71, gg);
    osc('sine', 13, gain(16, g1.frequency)); osc('sine', .45, gain(.7, gg.gain));
  }

  function burst({ type = 'lowpass', f = 200, f2, q = 1, vol = .5, dur = .15, dest = master, at = 0 }) {
    if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(), x = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; x.type = type; x.Q.value = q; x.frequency.setValueAtTime(f, t); if (f2) x.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(x); x.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur);
  }
  function tone({ type = 'sine', f = 440, f2, vol = .3, dur = .4, at = 0, dest = master, attack = .005 }) {
    if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + .02);
  }
  const ramp = (p, v, k = .4) => p.setTargetAtTime(v, ac.currentTime, k);

  return {
    init, burst, tone,
    volume(v) { volume = v; if (ac) ramp(master.gain, v, .05); },
    ambience(on) { if (ac) ramp(ambGain.gain, on ? .5 : 0); },
    quiet() { if (ac) { ramp(growlGain.gain, 0, .05); ramp(chaseGain.gain, 0, .1); ramp(dread.gain, 0, .1); } },
    frame(cam, yaw, o, dist, chasing) {
      if (!ac) return;
      const l = ac.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      if (l.positionX) { l.positionX.value = cam.x; l.positionY.value = cam.y; l.positionZ.value = cam.z; l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz; }
      else { l.setPosition(cam.x, cam.y, cam.z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
      if (ohad.positionX) { ohad.positionX.value = o.x; ohad.positionY.value = 1.7; ohad.positionZ.value = o.z; } else ohad.setPosition(o.x, 1.7, o.z);
      ramp(growlGain.gain, chasing ? 2.4 : 1.1, .2); const near = Math.max(0, 1 - dist / 16);
      ramp(chaseGain.gain, chasing ? .24 + near * .3 : 0, chasing ? .15 : .9);
      ramp(dread.gain, near ** 1.5 * (chasing ? .34 : .24), .35); ramp(dread.cut, 450 + near ** 2 * 3200, .35); ramp(dread.rate, 4.5 + near * 9, .35); dread.pitch.forEach(p => ramp(p, near ** 2 * 260, .35));
      if (near > 0 && ac.currentTime > beatAt) { // דופק
        beatAt = ac.currentTime + 1.05 - near * .65;
        tone({ f: 62, f2: 38, vol: .15 + near * .6, dur: .16 }); tone({ f: 54, f2: 34, vol: .1 + near * .4, dur: .16, at: .17 });
        burst({ f: 260, vol: near * .55, dur: .1 }); burst({ f: 200, vol: near * .4, dur: .1, at: .17 });       // נשמע גם ברמקול קטן של טלפון
      }
    },
    step(run) { burst({ f: run ? 520 : 340, vol: run ? .3 : .13, dur: .09 }); },
    ohadStep() { if (ac) { burst({ f: 130, vol: 2.6, dur: .22, dest: ohad }); tone({ f: 70, f2: 32, vol: 1.6, dur: .2, dest: ohad }); } },
    key() { [880, 1175, 1760].forEach((f, i) => tone({ type: 'triangle', f, vol: .16, dur: .5, at: i * .08 })); },
    locked() { burst({ type: 'bandpass', f: 1400, q: 5, vol: .7, dur: .07 }); burst({ type: 'bandpass', f: 900, q: 5, vol: .7, dur: .09, at: .1 }); },
    click() { burst({ type: 'highpass', f: 2600, vol: .22, dur: .03 }); },
    spotted() { for (const f of [311, 330, 466, 494]) tone({ type: 'sawtooth', f, f2: f * 1.5, vol: .13, dur: 1.1, attack: .02 }); burst({ f: 90, vol: .9, dur: .8 }); },
    open() { tone({ type: 'sawtooth', f: 58, f2: 96, vol: .35, dur: 1.6, attack: .3 }); burst({ type: 'bandpass', f: 300, f2: 1300, q: 7, vol: 1, dur: 1.5 }); },
    creak() { const f = 180 + Math.random() * 300; tone({ type: 'sawtooth', f, f2: f * (Math.random() < .5 ? .7 : 1.5), vol: .035, dur: 1 + Math.random(), attack: .3 }); },
    win() { [262, 330, 392, 523].forEach((f, i) => tone({ type: 'triangle', f, vol: .2, dur: 1.2, at: i * .13 })); },
    scream() {
      if (!ac) return;
      for (const f of [410, 433, 617, 880]) { tone({ type: 'sawtooth', f, f2: f * 2.1, vol: .3, dur: .4 }); tone({ type: 'sawtooth', f: f * 2.1, f2: f * .7, vol: .28, dur: 1.3, at: .35 }); }
      burst({ type: 'bandpass', f: 1500, f2: 700, q: .8, vol: 1.3, dur: 1.6 }); tone({ f: 80, f2: 28, vol: .9, dur: 1.2 });
    },
  };
})();
