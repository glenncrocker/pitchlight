// Pitchlight folder mount: hooks over the OUTER edge of the LEFT cover of a
// hard choir folder and holds an iPhone upright (portrait) in front of the
// left page, inside the folder where the director can't see it.
//
// Generate the STLs:  node folder-mount.js             -> folder-mount.stl, fit-test.stl
// Override settings:  node folder-mount.js folderT=3.2 phoneT=9.5
//
// All sizes in millimetres. Coordinates are the PRINT orientation, which is
// also easy to picture in use:
//   X: through the cover. 0 = inside face of the cover, positive = towards you.
//   Y: across the cover. 0 = the folder's outer edge, positive = towards the spine.
//   Z: up along the edge. 0 = the bottom of the mount (it prints standing on this end).

const { primitives, booleans, extrusions, transforms } = require('@jscad/modeling');
const { rectangle, polygon, cuboid, cylinder } = primitives;
const { union, subtract } = booleans;
const { extrudeLinear } = extrusions;
const { translate, rotateY } = transforms;

const P = {
  // Folder: MEASURE THIS. Thickness of the cover board at its outer edge.
  folderT: 3.5,
  fitClearance: 0.2, // added to folderT for the hook gap
  gripRidge: 0.5, // small ridges near the hook tips that pinch the cover
  sheetGap: 1.0, // gap under the plate, so the edge of the music can tuck under it

  // Width of the strip beside the music: from the folder's outer edge to the
  // edge of the music. 0 = not measured yet (no fit check).
  margin: 0,

  // Phone in its case. iPhone 14 bare: 146.7 x 71.5 x 7.8.
  phoneL: 150, // long side (runs along the folder edge)
  phoneW: 75, // short side (across the cover)
  phoneT: 11, // thickness incl. case
  phoneClear: 0.6, // slack around the phone in the cradle

  wall: 2.4, // general wall thickness
  plateT: 3, // plate the phone lies on
  backLeg: 22, // hook leg on the outside of the cover (the only part the director could see)
  hookIn: 10, // how far the thick part of the hook reaches in on the inside

  // Cradle: rails along the lower part of both long sides of the phone, with
  // small lips over the edge of the screen, and stops under the two bottom
  // corners. The middle of the bottom edge stays open for the mic and speaker.
  cradleH: 45, // rail length from the bottom (stays below the buttons)
  lipW: 2.5, // how far the lips reach over the front of the phone
  stopT: 2.4, // thickness of the corner stops (the phone stands on these)
  stopW: 10, // width of each corner stop

  // MagSafe: shallow round pocket that locates an adhesive MagSafe-compatible
  // magnet ring (most are 54-56 mm across), centred behind the phone.
  magsafe: 1, // 1 = pocket (and a plate long enough for it), 0 = shorter plain plate
  ringOD: 57,
  ringDepth: 1.0,
};

function parseArgs(argv) {
  for (const arg of argv) {
    const [k, v] = arg.split('=');
    if (!(k in P)) throw new Error(`Unknown setting ${k}. Known: ${Object.keys(P).join(', ')}`);
    P[k] = Number(v);
  }
}

// Axis-aligned rectangle in the X/Y profile plane.
const rect = (x0, x1, y0, y1) => rectangle({ size: [x1 - x0, y1 - y0], center: [(x0 + x1) / 2, (y0 + y1) / 2] });
// Axis-aligned box.
const box = (x0, x1, y0, y1, z0, z1) =>
  cuboid({ size: [x1 - x0, y1 - y0, z1 - z0], center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });

function dims(p) {
  const gapOut = -(p.folderT + p.fitClearance); // inner face of the back leg
  const xPlate = p.sheetGap + p.plateT; // the face the phone's back lies on
  const xFront = xPlate + p.phoneT + p.phoneClear; // the phone's front (screen) face
  const W = p.phoneW + p.phoneClear; // cradle opening
  const length = p.magsafe
    ? p.stopT + p.phoneL / 2 + p.ringOD / 2 + 6
    : p.cradleH + 20;
  return { gapOut, xPlate, xFront, W, length };
}

function hookSection(p, withPlate) {
  const { gapOut, xPlate, W } = dims(p);
  const w = p.wall;
  const r = p.gripRidge;
  const parts = [
    rect(gapOut - w, gapOut, -w, p.backLeg), // back leg (outside of the cover)
    rect(gapOut - w, xPlate, -w, 0), // bridge around the edge
    rect(0, xPlate, 0, p.hookIn), // inside part of the hook
    polygon({ points: [[gapOut, p.backLeg - 4], [gapOut + r, p.backLeg - 2], [gapOut, p.backLeg]] }), // grip ridge
    polygon({ points: [[0, p.hookIn - 4], [0, p.hookIn], [-r, p.hookIn - 2]] }), // grip ridge
  ];
  if (withPlate) parts.push(rect(p.sheetGap, xPlate, p.hookIn - 0.01, W + w)); // plate under the phone
  return union(...parts);
}

function build(p) {
  const { xPlate, xFront, W, length } = dims(p);
  const w = p.wall;

  let body = extrudeLinear({ height: length }, hookSection(p, true));

  // Cradle rails with lips, lower part only.
  const rails = union(
    rect(xPlate - 0.01, xFront + w, -w, 0), // outer rail (over the folder edge)
    rect(xFront, xFront + w, -0.01, p.lipW), // outer lip
    rect(xPlate - 0.01, xFront + w, W, W + w), // inner rail
    rect(xFront, xFront + w, W - p.lipW, W + 0.01), // inner lip
  );
  body = union(
    body,
    extrudeLinear({ height: p.cradleH }, rails),
    box(xPlate - 0.01, xFront, -0.01, p.stopW, 0, p.stopT), // corner stop, outer
    box(xPlate - 0.01, xFront, W - p.stopW, W + 0.01, 0, p.stopT), // corner stop, inner
  );

  if (p.magsafe) {
    const pocket = cylinder({ radius: p.ringOD / 2, height: p.ringDepth * 2, segments: 96 });
    body = subtract(body, translate([xPlate, W / 2, p.stopT + p.phoneL / 2], rotateY(Math.PI / 2, pocket)));
  }
  return body;
}

// Just the hook, 10 mm long, to test the grip on your folder first.
function buildFitTest(p) {
  return extrudeLinear({ height: 10 }, hookSection(p, false));
}

module.exports = { build, buildFitTest, dims, P, parseArgs };

if (require.main === module) {
  parseArgs(process.argv.slice(2));
  const fs = require('fs');
  const path = require('path');
  const stlSerializer = require('@jscad/stl-serializer');
  const write = (name, geom) => {
    const data = stlSerializer.serialize({ binary: true }, geom);
    fs.writeFileSync(path.join(__dirname, name), Buffer.concat(data.map((d) => Buffer.from(d))));
    console.log(`wrote ${name}`);
  };
  write('folder-mount.stl', build(P));
  write('fit-test.stl', buildFitTest(P));
  const { length, W } = dims(P);
  if (P.margin > 0) {
    const reach = W + P.wall; // from the folder edge to the inner side of the mount
    const over = reach - P.margin;
    if (over <= 0) console.log(`fits beside the music with ${(-over).toFixed(1)} mm to spare`);
    else console.log(`the mount reaches ${over.toFixed(1)} mm over the music: it can tuck under the plate if over <= ~10 mm, or reduce phoneClear/wall`);
  }
  console.log(
    `hook gap ${(P.folderT + P.fitClearance).toFixed(1)} mm, cradle opening ${W.toFixed(1)} x ${(P.phoneT + P.phoneClear).toFixed(1)} mm, print height ${length.toFixed(0)} mm`,
  );
}
