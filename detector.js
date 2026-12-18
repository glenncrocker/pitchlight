// Pitch detection and held-note judgement for Pitchlight.
// Pure functions and a small stateful tracker, no DOM, so it runs in the
// browser and under Node for tests.

// Minimum NSDF clarity for a frame to count as voiced. Background voices
// lower clarity, so this is deliberately lenient; the held-note tracker
// does the real filtering.
export const MIN_CLARITY = 0.7;

// McLeod Pitch Method (normalised squared difference function).
// Returns { freq, clarity } or null when no usable periodicity is found.
export function detectPitch(buf, sampleRate, minHz, maxHz) {
  const n = buf.length;
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxLag = Math.min(n - 2, Math.ceil(sampleRate / minHz));
  if (maxLag <= minLag) return null;

  // Remove DC offset.
  let mean = 0;
  for (let i = 0; i < n; i++) mean += buf[i];
  mean /= n;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = buf[i] - mean;

  const nsdf = new Float32Array(maxLag + 2);
  for (let tau = 0; tau <= maxLag + 1; tau++) {
    let acf = 0;
    let m = 0;
    for (let i = 0; i < n - tau; i++) {
      const a = x[i];
      const b = x[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Collect the highest peak between each pair of positive-going and
  // negative-going zero crossings, skipping the lag-0 lobe.
  const peaks = [];
  let tau = 1;
  while (tau <= maxLag && nsdf[tau] > 0) tau++;
  while (tau <= maxLag) {
    while (tau <= maxLag && nsdf[tau] <= 0) tau++;
    let best = -1;
    let bestTau = -1;
    while (tau <= maxLag && nsdf[tau] > 0) {
      if (nsdf[tau] > best && tau >= minLag) {
        best = nsdf[tau];
        bestTau = tau;
      }
      tau++;
    }
    if (bestTau > 0) peaks.push(bestTau);
  }
  if (peaks.length === 0) return null;

  let highest = 0;
  for (const p of peaks) highest = Math.max(highest, nsdf[p]);
  const threshold = 0.9 * highest;
  let chosen = peaks[0];
  for (const p of peaks) {
    if (nsdf[p] >= threshold) {
      chosen = p;
      break;
    }
  }

  // Parabolic interpolation around the chosen lag.
  const y0 = nsdf[chosen - 1];
  const y1 = nsdf[chosen];
  const y2 = nsdf[chosen + 1];
  const denom = y0 - 2 * y1 + y2;
  const shift = denom !== 0 ? (0.5 * (y0 - y2)) / denom : 0;
  const lag = chosen + Math.max(-0.5, Math.min(0.5, shift));
  const clarity = y1 - 0.25 * (y0 - y2) * shift;
  const freq = sampleRate / lag;
  if (freq < minHz || freq > maxHz) return null;
  return { freq, clarity };
}

export function rmsDb(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  const rms = Math.sqrt(s / buf.length);
  return rms > 0 ? 20 * Math.log10(rms) : -120;
}

// Fractional MIDI note number for a frequency, given the A4 reference.
export function freqToMidi(freq, a4) {
  return 69 + 12 * Math.log2(freq / a4);
}

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export function midiName(m) {
  const r = Math.round(m);
  return NOTE_NAMES[((r % 12) + 12) % 12] + (Math.floor(r / 12) - 1);
}

// Tracks frames over time and decides when a note is held steadily enough to
// judge. Averaging over a window of about two vibrato cycles means a singer
// with wide vibrato is judged on the centre of the vibrato, not its extremes.
export class HeldNoteTracker {
  constructor(opts = {}) {
    this.settleMs = opts.settleMs ?? 200; // ignore the attack of each note
    this.windowMs = opts.windowMs ?? 400; // averaging window (~2 vibrato cycles)
    this.maxDriftCents = opts.maxDriftCents ?? 25; // slide detector
    this.jumpCents = opts.jumpCents ?? 110; // frame-to-note jump = candidate new note
    this.confirmFrames = opts.confirmFrames ?? 3; // consecutive jumps needed for a new note
    this.gapMs = opts.gapMs ?? 120; // tolerated dropout inside a note
    this.reset();
  }

  reset() {
    this.frames = []; // { t, midi }
    this.noteStart = null;
    this.lastVoiced = -Infinity;
    this.pending = []; // frames that disagree with the current note
  }

  // midi is null for unvoiced frames. Returns a judgement or null.
  push(t, midi) {
    if (midi == null) {
      if (t - this.lastVoiced > this.gapMs) {
        this.frames = [];
        this.noteStart = null;
        this.pending = [];
      }
      return null;
    }

    if (this.frames.length > 0) {
      const avg = this._mean(this.frames.slice(-8));
      // Fold octave errors (another voice an octave away briefly winning)
      // back onto the current note.
      const oct = Math.round((midi - avg) / 12);
      if (oct !== 0 && Math.abs(midi - 12 * oct - avg) * 100 < this.jumpCents) {
        midi -= 12 * oct;
      }
      if (Math.abs(midi - avg) * 100 > this.jumpCents) {
        // Possibly a new note. Only believe it once several frames agree,
        // so a single stray frame doesn't throw the note away.
        this.pending.push({ t, midi });
        const p = this.pending;
        const consistent = p.every((f) => Math.abs(f.midi - p[0].midi) * 100 < this.jumpCents);
        if (!consistent) this.pending = [{ t, midi }];
        if (this.pending.length < this.confirmFrames) return this._judge(t);
        this.frames = this.pending;
        this.noteStart = this.pending[0].t;
        this.pending = [];
        this.lastVoiced = t;
        return null;
      }
      this.pending = [];
    }
    if (this.noteStart == null) this.noteStart = t;
    this.lastVoiced = t;
    this.frames.push({ t, midi });
    while (this.frames.length && this.frames[0].t < t - this.windowMs) this.frames.shift();
    return this._judge(t);
  }

  _judge(t) {
    if (this.noteStart == null) return null;
    if (t - this.noteStart < this.settleMs + this.windowMs * 0.5) return null;
    const win = this.frames.filter((f) => f.t >= this.noteStart + this.settleMs);
    if (win.length < 6) return null;

    // Slide check: compare the first and second halves of the window.
    const half = Math.floor(win.length / 2);
    const drift = Math.abs(this._mean(win.slice(0, half)) - this._mean(win.slice(half))) * 100;
    if (drift > this.maxDriftCents) return null;

    const centre = this._mean(win);
    const nearest = Math.round(centre);
    return { midi: centre, note: nearest, cents: (centre - nearest) * 100 };
  }

  _mean(fr) {
    let s = 0;
    for (const f of fr) s += f.midi;
    return s / fr.length;
  }
}

// Map a judgement to a display colour in HSL.
// In tune stays black (light 0). Flat beyond the in-tune zone fades up from
// black to full red at s.redAt; sharp optionally does the same in blue.
export const FULL_LIGHT = 50;
export function colourFor(cents, s) {
  const span = Math.max(1, s.redAt - s.deadzone);
  const flat = -cents;
  if (flat > s.deadzone) {
    const k = Math.min(1, (flat - s.deadzone) / span);
    return { hue: 0, sat: 90, light: FULL_LIGHT * k, k };
  }
  if (s.showSharp && cents > s.deadzone) {
    const k = Math.min(1, (cents - s.deadzone) / span);
    return { hue: 220, sat: 90, light: FULL_LIGHT * k, k: 0 };
  }
  return { hue: 0, sat: 90, light: 0, k: 0 };
}
