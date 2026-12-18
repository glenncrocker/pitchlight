// Feeds synthetic "sung" notes through the detector and tracker, the same way
// app.js does (2048-sample window, 25 ms hop at 48 kHz), and reports the
// judgement. Run: node test/detector.test.mjs
import { detectPitch, rmsDb, freqToMidi, HeldNoteTracker, MIN_CLARITY, colourFor, FULL_LIGHT } from '../detector.js';

const SR = 48000, WIN = 2048, HOP = SR * 0.025;

// A voice: harmonics, vibrato, slight noise. pitchAt(t) gives Hz.
function voice(pitchAt, secs, { amp = 0.3, vibCents = 40, vibHz = 5.5, seed = 1 } = {}) {
  const n = Math.floor(secs * SR), out = new Float32Array(n);
  let ph = 0, s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const harm = [1, 0.6, 0.45, 0.3, 0.2, 0.12, 0.08];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = pitchAt(t) * Math.pow(2, (vibCents * Math.sin(2 * Math.PI * vibHz * t + seed)) / 1200);
    ph += (2 * Math.PI * f) / SR;
    let v = 0;
    for (let h = 0; h < harm.length; h++) v += harm[h] * Math.sin((h + 1) * ph);
    out[i] = amp * (v / 2.5 + 0.01 * rnd());
  }
  return out;
}
const mix = (...xs) => { const o = new Float32Array(xs[0].length); for (const x of xs) for (let i = 0; i < o.length; i++) o[i] += x[i]; return o; };
const cents = (hz, c) => hz * Math.pow(2, c / 1200);

function run(sig, { gate = -45, lo = 90, hi = 550 } = {}) {
  const tr = new HeldNoteTracker();
  const js = [];
  let firstMs = null;
  for (let start = 0; start + WIN <= sig.length; start += HOP) {
    const buf = sig.subarray(start, start + WIN);
    const t = ((start + WIN) / SR) * 1000;
    let midi = null;
    if (rmsDb(buf) >= gate) {
      const p = detectPitch(buf, SR, lo, hi);
      if (p && p.clarity >= MIN_CLARITY) midi = freqToMidi(p.freq, 440);
    }
    const j = tr.push(t, midi);
    if (j) { js.push(j.cents); if (firstMs == null) firstMs = t; }
  }
  if (!js.length) return { judged: 0 };
  const tail = js.slice(Math.floor(js.length / 2));
  const avg = tail.reduce((a, b) => a + b, 0) / tail.length;
  return { judged: js.length, firstMs: Math.round(firstMs), cents: +avg.toFixed(1), min: +Math.min(...tail).toFixed(1), max: +Math.max(...tail).toFixed(1) };
}

const G3 = 196, D4 = 293.66, A3 = 220;
let fails = 0;
function check(name, res, expect) {
  const ok = expect(res);
  if (!ok) fails++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name.padEnd(48) + JSON.stringify(res));
}
const near = (c, tol) => (r) => r.judged > 0 && Math.abs(r.cents - c) <= tol;

for (const c of [0, -10, -15, -25, -40, +20]) {
  check(`tenor G3 ${c} cents, vibrato ±40`, run(voice(() => cents(G3, c), 1.5)), near(c, 3));
}
check('tenor D4 -30 with wide vibrato ±70', run(voice(() => cents(D4, -30), 1.5, { vibCents: 70 })), near(-30, 5));
check('straight tone (no vibrato) A3 -20', run(voice(() => cents(A3, -20), 1.5, { vibCents: 0 })), near(-20, 2));

// Me loud, three choir voices ~12 dB quieter: alto a 3rd above, bass an
// octave below, another tenor slightly flat of pitch.
const me = voice(() => cents(G3, -25), 1.5, { amp: 0.3 });
const others = mix(
  voice(() => cents(G3 * 1.26, 0), 1.5, { amp: 0.075, seed: 2 }),
  voice(() => G3 / 2, 1.5, { amp: 0.075, seed: 3 }),
  voice(() => cents(G3, -5), 1.5, { amp: 0.075, seed: 4 }),
);
check('me -25 with quieter choir around', run(mix(me, others)), near(-25, 6));

// Glide from G3 up to D4 over 1.5 s: should mostly not be judged.
const glide = run(voice((t) => G3 * Math.pow(D4 / G3, t / 1.5), 1.5, { vibCents: 0 }));
check('continuous glide G3→D4 (expect no judgement)', glide, (r) => r.judged <= 3);

// Quiet sound below the gate.
check('quiet voice below gate', run(voice(() => G3, 1.5, { amp: 0.004 })), (r) => r.judged === 0);

// Colour mapping: black in tune, black→red as flat grows.
const S = { deadzone: 15, redAt: 40, showSharp: false };
const L = (c, s = S) => colourFor(c, s).light;
check('in tune / -15 / +30 sharp stay black', { a: L(0), b: L(-15), c: L(30) }, (r) => r.a === 0 && r.b === 0 && r.c === 0);
check('-27.5 is half red, -40 and -60 full red', { half: L(-27.5), full: L(-40), over: L(-60), hue: colourFor(-30, S).hue },
  (r) => r.half === FULL_LIGHT / 2 && r.full === FULL_LIGHT && r.over === FULL_LIGHT && r.hue === 0);
check('sharp glows blue only when enabled', colourFor(40, { ...S, showSharp: true }), (r) => r.hue === 220 && r.light === FULL_LIGHT);

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
