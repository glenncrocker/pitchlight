import { detectPitch, rmsDb, freqToMidi, midiName, HeldNoteTracker, colourFor, MIN_CLARITY } from './detector.js';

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
  showCents: false,
};

const HOLD_MS = 250; // keep showing the last judgement this long after it stops
const FADE_PER_SEC = 4; // how fast the colour moves (higher = snappier)

const $ = (id) => document.getElementById(id);
let settings = load();
let ctx, analyser, buf, timer;
let tracker = new HeldNoteTracker();
let lastJudged = { t: -Infinity, cents: 0, note: 0 };
let levelDb = -120;
let wakeLock = null;

// Displayed colour, smoothed towards the target each animation frame.
const shown = { hue: 120, sat: 75, light: 0 };

function load() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('pitchlight') || '{}') };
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
    const stream = await navigator.mediaDevices.getUserMedia({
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
    requestAnimationFrame(render);
  } catch (e) {
    $('err').textContent =
      e && e.name === 'NotAllowedError'
        ? 'Microphone permission was refused. Allow it in your browser settings and reload.'
        : 'Could not start the microphone: ' + (e && e.message ? e.message : e);
  }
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
  // Fade in from dark at the current target hue rather than sweeping hues.
  if (shown.light < 1) {
    shown.hue = target.hue;
    shown.sat = target.sat;
  }
  shown.hue += (target.hue - shown.hue) * a;
  shown.sat += (target.sat - shown.sat) * a;
  shown.light += (target.light - shown.light) * a;
  $('light').style.background = `hsl(${shown.hue.toFixed(1)} ${shown.sat.toFixed(0)}% ${shown.light.toFixed(1)}%)`;

  const ro = $('readout');
  ro.hidden = !settings.showCents;
  if (settings.showCents) {
    if (active) {
      const c = Math.round(lastJudged.cents);
      $('note').textContent = midiName(lastJudged.note);
      $('cents').textContent = (c > 0 ? '+' : '') + c + '¢';
    } else {
      $('note').textContent = '';
      $('cents').textContent = '';
    }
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
  if (document.visibilityState === 'visible' && ctx) {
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
  $('showCents').checked = settings.showCents;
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
for (const k of ['showSharp', 'showCents']) {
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

syncUI();

// On iPhone/iPad in a Safari tab, suggest Add to Home Screen for full screen.
const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (isIOS && !standalone) $('a2hs').hidden = false;
