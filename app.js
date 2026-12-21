import { detectPitch, rmsDb, freqToMidi, midiName, HeldNoteTracker, colourFor, MIN_CLARITY, FULL_LIGHT } from './detector.js';

const RANGES = {
  bass: [70, 400],
  tenor: [90, 550],
  alto: [140, 800],
  soprano: [200, 1200],
};

const DEFAULTS = {
  deadzone: 15,
  redAt: 40,
  gate: -45,
  range: 'tenor',
  a4: 440,
  bright: 70,
  showSharp: false,
  // Note name and cents: 'big' = large, only while off pitch; 'small' = small,
  // whenever you hold a note; 'off' = never.
  detail: 'big',
};

const HOLD_MS = 250; // keep showing the last judgement this long after it stops
const FADE_PER_SEC = 4; // how fast the colour moves (higher = snappier)

const $ = (id) => document.getElementById(id);
let settings = load();
let ctx, analyser, buf, timer, stream;
let rendering = false;
let tracker = new HeldNoteTracker();
let lastJudged = { t: -Infinity, cents: 0, note: 0 };
let levelDb = -120;
let wakeLock = null;

// Displayed colour, smoothed towards the target each animation frame.
const shown = { hue: 120, sat: 75, light: 0 };
let smallFade = 0;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem('pitchlight') || '{}');
    // Older versions stored a showDetail on/off setting.
    if (saved.detail == null && saved.showDetail === false) saved.detail = 'off';
    delete saved.showDetail;
    return { ...DEFAULTS, ...saved };
  } catch {
    return { ...DEFAULTS };
  }
}
function save() {
  localStorage.setItem('pitchlight', JSON.stringify(settings));
}

// ---- Audio ----

async function start() {
  $('err').textContent = '';
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    await ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(analyser);
    buf = new Float32Array(analyser.fftSize);
    timer = setInterval(analyse, 25);
    $('start').hidden = true;
    requestWakeLock();
    if (!rendering) {
      rendering = true;
      requestAnimationFrame(render);
    }
  } catch (e) {
    $('err').textContent =
      e && e.name === 'NotAllowedError'
        ? 'Microphone permission was refused. Allow it in your browser settings and reload.'
        : 'Could not start the microphone: ' + (e && e.message ? e.message : e);
  }
}

// Turn the microphone off completely and go back to the start screen.
async function stop() {
  clearInterval(timer);
  timer = null;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  if (ctx) await ctx.close().catch(() => {});
  ctx = null;
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
  tracker.reset();
  lastJudged = { t: -Infinity, cents: 0, note: 0 };
  shown.light = 0;
  $('settings').hidden = true;
  $('start').hidden = false;
}

function analyse() {
  analyser.getFloatTimeDomainData(buf);
  const t = performance.now();
  levelDb = rmsDb(buf);
  let midi = null;
  if (levelDb >= settings.gate) {
    const [lo, hi] = RANGES[settings.range];
    const p = detectPitch(buf, ctx.sampleRate, lo, hi);
    if (p && p.clarity >= MIN_CLARITY) midi = freqToMidi(p.freq, settings.a4);
  }
  const j = tracker.push(t, midi);
  if (j) lastJudged = { t, cents: j.cents, note: j.note };
}

// ---- Display ----

let lastFrame = performance.now();
function render(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  const active = now - lastJudged.t < HOLD_MS;
  const scale = settings.bright / 100;

  let target;
  if (active) {
    const c = colourFor(lastJudged.cents, settings);
    target = { hue: c.hue, sat: c.sat, light: c.light * scale };
  } else {
    target = { hue: shown.hue, sat: shown.sat, light: 0 };
  }
  const a = 1 - Math.exp(-FADE_PER_SEC * dt);
  // Only brightness fades. Hue switches straight to red (flat) or blue (sharp)
  // so it never sweeps through other colours on the way.
  if (target.light > 0) {
    shown.hue = target.hue;
    shown.sat = target.sat;
  }
  shown.light += (target.light - shown.light) * a;
  $('light').style.background = `hsl(${shown.hue.toFixed(1)} ${shown.sat.toFixed(0)}% ${shown.light.toFixed(1)}%)`;

  // Note name and cents. Big: only while the screen is lit (off pitch), fading
  // with the colour. Small: whenever a note is being judged, in tune or not.
  // Either way the last reading stays while it fades out.
  const ro = $('readout');
  const mode = settings.detail;
  if (mode === 'small') smallFade += ((active ? 1 : 0) - smallFade) * a;
  const visible =
    mode === 'big' ? Math.min(1, shown.light / (0.2 * FULL_LIGHT * scale)) : mode === 'small' ? smallFade : 0;
  ro.hidden = visible < 0.02;
  ro.style.opacity = visible.toFixed(2);
  ro.classList.toggle('small', mode === 'small');
  if (active && (mode === 'small' || target.light > 0)) {
    const c = Math.round(lastJudged.cents);
    $('note').textContent = midiName(lastJudged.note);
    $('cents').textContent = (c > 0 ? '+' : '\u2212') + Math.abs(c) + '\u00a2';
  }

  if (!$('settings').hidden) {
    const pct = Math.max(0, Math.min(100, ((levelDb + 80) / 80) * 100));
    $('level').style.width = pct + '%';
    $('gateMark').style.left = ((settings.gate + 80) / 80) * 100 + '%';
  }
  requestAnimationFrame(render);
}

// ---- Wake lock ----

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    /* not supported or refused; the screen may sleep */
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ctx && ctx.state !== 'closed') {
    ctx.resume();
    requestWakeLock();
  }
});

// ---- Settings UI ----

const sliders = ['deadzone', 'redAt', 'gate', 'a4', 'bright'];
function syncUI() {
  for (const k of sliders) {
    $(k).value = settings[k];
    $(k + 'Out').textContent = settings[k];
  }
  $('range').value = settings.range;
  $('showSharp').checked = settings.showSharp;
  $('detail').value = settings.detail;
}
for (const k of sliders) {
  $(k).addEventListener('input', () => {
    settings[k] = Number($(k).value);
    if (k === 'deadzone' && settings.redAt <= settings.deadzone) settings.redAt = settings.deadzone + 5;
    if (k === 'redAt' && settings.redAt <= settings.deadzone) settings.deadzone = Math.max(3, settings.redAt - 5);
    syncUI();
    save();
  });
}
$('range').addEventListener('change', () => {
  settings.range = $('range').value;
  tracker.reset();
  save();
});
$('detail').addEventListener('change', () => {
  settings.detail = $('detail').value;
  save();
});
for (const k of ['showSharp']) {
  $(k).addEventListener('change', () => {
    settings[k] = $(k).checked;
    save();
  });
}
$('resetBtn').addEventListener('click', () => {
  settings = { ...DEFAULTS };
  syncUI();
  save();
});
$('closeBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  $('settings').hidden = true;
});
$('light').addEventListener('click', () => {
  if (ctx) $('settings').hidden = false;
});
$('startBtn').addEventListener('click', start);
$('stopBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  stop();
});

syncUI();

// On iPhone/iPad in a Safari tab, suggest Add to Home Screen for full screen.
const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (isIOS && !standalone) $('a2hs').hidden = false;
