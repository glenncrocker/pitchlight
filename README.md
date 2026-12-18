# Pitchlight

A web app for choir singers. Clip your phone to your folder and the screen goes
**green** when you hold a note in tune, shading to **red** as you go flat. It
stays **dark** when you aren't holding a note (breaths, consonants, slides).

Open it, tap **Start listening**, allow the microphone. Tap the screen for settings.
On iPhone, use Share → Add to Home Screen to run it full-screen.

## Settings
- **In-tune zone** (default ±15 cents): flat by less than this stays green.
- **Full red at** (default 40 cents flat): the colour fades green → amber → red between the two.
- **Mic sensitivity**: sounds quieter than this are ignored. Sing, and set the yellow line just below your level so neighbours don't count.
- **Voice range**: bass / tenor / alto / soprano.
- **A4 reference** (default 440 Hz), **brightness**, optional blue tint when sharp, optional note and cents readout.

## How it judges
- Pitch by the McLeod method on ~43 ms windows, every 25 ms.
- A note is only judged after it settles (~0.5 s) and while it holds steady.
  The pitch is averaged over ~0.4 s so vibrato is judged by its centre.
- Slides are ignored. Single stray frames and octave errors from other voices are filtered out.

## Files
- `index.html`, `style.css`, `app.js`: the page, display and settings.
- `detector.js`: pitch detection and held-note logic (no DOM).
- `test/detector.test.mjs`: synthetic voice tests. Run `node test/detector.test.mjs`.

Static files only. Any HTTPS host works (GitHub Pages, Cloudflare Pages); the microphone needs HTTPS.
