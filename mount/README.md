# Folder mount for Pitchlight

A corner frame that hooks over **both the outer (right) edge and the top edge**
of the right cover of a hard choir folder. It holds an iPhone upright inside the
folder, in the strip to the right of your music. You can see the screen; the
director can't. The top hook carries the phone's weight, so it can't slide down
the edge. (`hand=0` makes a left-hand version.)

![From where you stand](preview-front.png)

From the director's side, only an L-shaped strip along the two edges shows
(print it in black):

![Director's view](preview-director.png)

A slice through the top hook, seen from the side: the phone (blue) sits in front
of the plate; the hook wraps the folder's top edge (dark grey) with grip ribs on
both sides; the hood's front lip holds the top of the phone:

![Section through the top hook](preview-section.png)

The bottom corners: the phone's rounded corners rest on 45° stops with small
lips in front. The middle of the bottom edge is open for the microphone and speaker:

![Bottom corner stops](preview-bottom.png)

## Files
- `folder-mount.stl`: the mount, already turned upside down for printing.
- `fit-test.stl`: just the top corner with both hooks. Print this first to check the grip on your folder.
- `folder-mount.js`: the parametric model. Change settings and regenerate.
- `mesh.js`: cleans up and checks the mesh (watertight) and writes the STLs.
- `preview.js`: renders the pictures above.

## Measurements used
| Setting | Value | |
|---|---|---|
| `folderT` | 4.5 mm | Folder cover thickness |
| `phoneW` × `phoneL` × `phoneT` | 75 × 155 × 13 mm | Phone in its case |
| `buttonFromTop` | 56.7 mm | Top of the case to the middle of the side button (iPhone 14: 52.5 mm on the phone itself, per Apple's accessory drawing, plus about 4 mm of case) |
| `caseR` | 10 mm | Corner radius of the case seen from the front (guess; sets where the phone rests) |
| `margin` | not set | Distance from the folder's outer edge to the edge of the music. The script says whether the mount fits beside it |

```
npm install
node folder-mount.js margin=80          # any setting can be overridden like this
node preview.js margin=80               # optional pictures
```

Other settings are at the top of `folder-mount.js`.

## Printing
- **Material:** PETG, in black so it disappears against the folder. PETG flexes enough for the hooks to grip without cracking; PLA may crack or loosen.
- **Orientation:** as exported: upside down, standing on the top hook, about 172 mm tall. Everything either starts on the bed or grows at 45° or steeper, so no supports are needed. The plate opening and the button slot are shaped for the same reason.
- **Settings:** 0.2 mm layers, 4 perimeters (walls), 20-25% infill.
- Roughly 80 g of filament. (`window=0` gives a solid plate.)

## Fit
- Push the mount onto the top-right corner of the cover, like a photo corner. Both hooks slide on together.
- Each hook gap is the cover thickness plus 0.2 mm, with small ribs near the tips that pinch the cover.
- **Too loose:** lower `fitClearance` (try 0, then -0.2). Thin rubber or felt tape inside the hooks also helps.
- **Too tight or it won't go on:** raise `fitClearance` by 0.2 mm.
- The mount is about 82 mm across. The plate sits 1 mm off the cover (`sheetGap`), so if the music comes a little closer than that, its edge tucks under the plate.

## Putting the phone in
1. Push the top of the phone up into the hood, behind its front lip.
2. Swing the bottom of the phone back against the plate, past the two small bottom lips.
3. Let it drop onto the corner stops.

To take it out, push it up and swing the bottom out.

- The side (lock) button faces the outer wall, which has a slot there so you can press it. If the slot doesn't line up with your case's button, measure from the top of the case to the middle of the button and set `buttonFromTop`.
- There's 1 mm of room along each long side, so the walls don't press the buttons.
