# Folder mount for Pitchlight

Hooks over the **outer edge of the left cover** of a hard choir folder and holds
an iPhone upright inside the folder, in the strip between the folder's edge and
your music. You can see the screen; the director can't.

![From where you stand](preview-front.png)

Looking straight down the folder edge from above. The folder cover is dark grey,
the mount orange, the phone blue. The long hook leg is on the outside of the cover:

![Hook profile from above](preview-top.png)

From the director's side, only a strip of the hook along the folder edge shows
(print it in black):

![Director's view](preview-director.png)

## Files
- `folder-mount.stl`: the mount, already oriented for printing.
- `fit-test.stl`: just the hook, 10 mm long. Print this first to check the grip on your folder.
- `folder-mount.js`: the parametric model. Change settings and regenerate.
- `preview.js`: renders the pictures above.

## Before printing: measure
The defaults are guesses. Measure these with calipers if you can and regenerate:

| Setting | Default | What to measure |
|---|---|---|
| `folderT` | 3.5 mm | Thickness of the folder cover at its outer edge |
| `phoneT` | 11 mm | Phone thickness in its case |
| `phoneW` | 75 mm | Phone width (short side) in its case |
| `phoneL` | 150 mm | Phone length in its case (only places the MagSafe pocket) |
| `margin` | not set | Distance from the folder's outer edge to the edge of the music. The script then says whether the mount fits beside it |

```
npm install
node folder-mount.js folderT=3.2 phoneT=10.5 phoneW=74
node preview.js folderT=3.2 phoneT=10.5 phoneW=74   # optional pictures
```

Other settings are at the top of `folder-mount.js`: hook leg lengths, rail
length, lip size, MagSafe pocket on or off.

## Printing
- **Material:** PETG, in black so it disappears against the folder. PETG flexes enough for the hook to grip without cracking; PLA may crack or loosen.
- **Orientation:** as exported. It stands on its bottom end, 112 mm tall. Everything starts at the bed and nothing overhangs, so no supports are needed.
- **Settings:** 0.2 mm layers, 4 perimeters (walls), 25-30% infill.
- Roughly 45 g of filament.

## Fit
- The hook gap is the cover thickness plus 0.2 mm, with small ridges near both tips that pinch the cover.
- **Too loose, or it slides down the edge:** lower `fitClearance` (try 0, then -0.2). A strip of thin rubber or felt tape inside the hook also helps.
- **Too tight or it won't go on:** raise `fitClearance` by 0.2 mm.
- The mount is about 80 mm across (phone plus a rail each side). The plate sits 1 mm off the cover (`sheetGap`), so if the music is a little closer than that, its edge tucks under the plate.

## Holding the phone
- Slide the phone down into the cradle from the top. It stands on two small stops under its bottom corners.
- The rails and lips only cover the lower 45 mm of the long sides, well below the volume and side buttons.
- The middle of the bottom edge is open, so the microphone and speaker aren't blocked.
- **MagSafe (optional):** the round pocket behind the phone fits an adhesive MagSafe-compatible magnet ring (about 54-56 mm across). It stops the phone lifting out if the folder tips. A bare iPhone 14 works; with a case, the case needs to be MagSafe-compatible.
