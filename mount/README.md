# Folder mount for Pitchlight

Hooks over the top edge of a hard choir folder cover and holds an iPhone in
landscape just above the music, screen facing you.

![From the singer's side](preview-front.png)

![Side profile: phone, mount (orange) and folder cover](preview-side.png)

## Files
- `folder-mount.stl`: the mount, already oriented for printing.
- `fit-test.stl`: just the hook, 10 mm long. Print this first to check the grip on your folder.
- `folder-mount.js`: the parametric model. Change settings and regenerate.

## Before printing: measure
The defaults are guesses. Measure these with calipers (or a ruler, carefully) and regenerate:

| Setting | Default | What to measure |
|---|---|---|
| `folderT` | 3.5 mm | Thickness of the folder cover at its top edge |
| `phoneT` | 11 mm | Phone thickness in its case |
| `phoneH` | 75 mm | Phone width (short side) in its case |

```
npm install
node folder-mount.js folderT=3.2 phoneT=10.5 phoneH=74
node preview.js folderT=3.2 phoneT=10.5 phoneH=74   # optional pictures
```

Other settings are listed at the top of `folder-mount.js` (hook leg lengths,
plate size, MagSafe pocket on or off, ledge on or off).

## Printing
- **Material:** PETG is best. It flexes enough for the hook to grip without cracking. PLA works but may crack or loosen over time.
- **Orientation:** as exported. It stands on its side, 66 mm tall, so the hook's bend lies along the layers and is strong. No supports needed.
- **Settings:** 0.2 mm layers, 4 perimeters (walls), 25-30% infill.
- Roughly 35 g of filament.

## Fit
- The hook gap is the cover thickness plus 0.2 mm, with small ridges at both tips that pinch the cover.
- **Too loose:** lower `fitClearance` (try 0, then -0.2).
- **Too tight or it won't go on:** raise `fitClearance` by 0.2 mm.
- The short leg goes on the music side, the long leg on the outside of the cover.

## Holding the phone
- **Ledge:** the phone's bottom edge rests on a shelf with a small front lip. Put the phone **volume buttons down, with the top of the phone to your left**. The shelf has a notch under the volume buttons, so the phone's weight doesn't press them, and the side (lock) button is on the top edge, clear of everything.
- **MagSafe (optional):** the round pocket on the plate fits an adhesive MagSafe-compatible magnet ring (about 54-56 mm). With it, the phone snaps on and stays put if the folder tilts forward. A bare iPhone 14 works; with a case, the case needs to be MagSafe-compatible.
- Both phone ends hang free, so the microphones at the bottom of the phone stay open.
