// Pitchlight folder mount: hooks over the top edge of a hard choir folder
// cover and holds an iPhone (in landscape) just above the music.
//
// Generate the STL:  node folder-mount.js            -> folder-mount.stl
// Override settings: node folder-mount.js folderT=3.2 phoneT=9.5
//
// All sizes in millimetres. Coordinates are the PRINT orientation: the part
// lies on its side, so the cross-section below is what each layer looks like
// and Z runs along the folder edge.
//   X: through the folder (negative = outside of the cover, positive = the
//      singer's side, where the phone faces)
//   Y: up (0 = top edge of the folder cover)
//   Z: along the folder edge

const { primitives, booleans, extrusions, transforms } = require('@jscad/modeling');
const { polygon, cuboid, cylinder } = primitives;
const { union, subtract } = booleans;
const { extrudeLinear } = extrusions;
const { translate, rotateY } = transforms;

const P = {
  // Folder: MEASURE THIS. Thickness of the cover board at its top edge.
  folderT: 3.5,
  fitClearance: 0.2, // added to folderT for the hook gap
  gripRidge: 0.5, // small ridges at the hook tips that pinch the cover

  // Phone in its case, held in landscape. iPhone 14 bare: 146.7 x 71.5 x 7.8.
  phoneL: 150, // long side (lies along the folder edge)
  phoneH: 75, // short side (vertical on the folder)
  phoneT: 11, // thickness incl. case

  wall: 2.4, // hook wall thickness
  frontLeg: 12, // hook leg on the music side (keep short: it sits over the top margin)
  backLeg: 25, // hook leg on the outside of the cover (longer = more grip)

  plateW: 66, // back plate width along the edge
  plateT: 4, // back plate thickness
  lift: 5, // gap from folder edge to the bottom of the phone

  // MagSafe: shallow round pocket that locates an adhesive MagSafe-compatible
  // magnet ring (most are 54-56 mm across).
  magsafe: 1, // 1 = pocket, 0 = plain plate
  ringOD: 57,
  ringDepth: 1.0,

  // Ledge: a shelf as wide as the plate that the phone's bottom edge rests on.
  // Put the phone volume-buttons-down; the shelf has a notch under them so the
  // phone's weight never presses a button. The notch is at the high-Z end of
  // the print (the singer's left in use), so put the phone's top to the left.
  ledge: 1, // 1 = shelf with notch, 0 = none (MagSafe only)
  support: 8, // shelf runs from the far end to this far past the plate centre
  barH: 3, // shelf thickness under the notch (stays below the phone)
  lip: 3, // how far the front lip rises above the phone's bottom edge
  lipT: 2,
};

for (const arg of process.argv.slice(2)) {
  const [k, v] = arg.split('=');
  if (!(k in P)) throw new Error(`Unknown setting ${k}. Known: ${Object.keys(P).join(', ')}`);
  P[k] = Number(v);
}

function build(p) {
  const gap = p.folderT + p.fitClearance;
  const xIn = gap / 2; // inner face of the front leg
  const xOut = -gap / 2; // inner face of the back leg
  const xFront = xIn + p.wall; // front face of the plate (phone's back rests here)
  const xPlateBack = xFront - p.plateT;
  const plateTop = p.lift + p.phoneH * 0.5 + p.ringOD / 2 + 6;
  const L = p.plateW;
  const zMid = L / 2;

  // Hook and plate cross-section (counter-clockwise polygon in X/Y).
  const r = p.gripRidge;
  const section = polygon({
    points: [
      [xOut - p.wall, -p.backLeg], // back leg tip, outside
      [xOut, -p.backLeg], // back leg tip, inside
      [xOut + r, -p.backLeg + 2], // grip ridge
      [xOut, -p.backLeg + 4],
      [xOut, 0], // underside of the bridge
      [xIn, 0],
      [xIn, -p.frontLeg + 4],
      [xIn - r, -p.frontLeg + 2], // grip ridge
      [xIn, -p.frontLeg],
      [xFront, -p.frontLeg], // front leg tip, outside
      [xFront, plateTop], // plate front face
      [xPlateBack + 1, plateTop], // small chamfer on the top edge
      [xPlateBack, plateTop - 1],
      [xPlateBack, p.wall + 2],
      [xOut - p.wall, p.wall], // bridge top, sloping to the back
    ],
  });
  let body = translate([0, 0, zMid - p.plateW / 2], extrudeLinear({ height: p.plateW }, section));

  if (p.magsafe) {
    const ringY = p.lift + p.phoneH / 2;
    const ring = cylinder({ radius: p.ringOD / 2, height: p.ringDepth * 2, segments: 96 });
    // Cylinder axis along X, centred on the plate front face.
    body = subtract(body, translate([xFront, ringY, zMid], rotateY(Math.PI / 2, ring)));
  }

  if (p.ledge) {
    const depth = p.phoneT + 1; // from the plate face to the lip
    const xLip = xFront + depth;
    const box = (x0, x1, y1, z0, z1) =>
      cuboid({ size: [x1 - x0, y1, z1 - z0], center: [(x0 + x1) / 2, y1 / 2, (z0 + z1) / 2] });
    const z0 = 0;
    const z1 = p.plateW;
    const zSupport = Math.min(z1, p.plateW / 2 + p.support);
    body = union(
      body,
      box(xPlateBack, xLip + p.lipT, p.barH, z0, z1), // thin shelf, full width
      box(xFront, xLip, p.lift, z0, zSupport), // where the phone rests
      box(xLip, xLip + p.lipT, p.lift + p.lip, z0, zSupport), // front lip
    );
  }
  return { body, plateTop, L, xFront };
}

// Just the hook, 10 mm long, to test the grip on your folder before
// printing the whole mount.
function buildFitTest(p) {
  const q = { ...p, plateW: 10, ledge: 0, magsafe: 0, lift: 0, phoneH: 0, ringOD: 0 };
  return build(q).body;
}

module.exports = { build, buildFitTest, P };

if (require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const stlSerializer = require('@jscad/stl-serializer');
  const write = (name, geom) => {
    const data = stlSerializer.serialize({ binary: true }, geom);
    fs.writeFileSync(path.join(__dirname, name), Buffer.concat(data.map((d) => Buffer.from(d))));
    console.log(`wrote ${name}`);
  };
  const { body, plateTop } = build(P);
  write('folder-mount.stl', body);
  write('fit-test.stl', buildFitTest(P));
  console.log(`hook gap ${(P.folderT + P.fitClearance).toFixed(1)} mm, plate ${P.plateW} x ${plateTop.toFixed(0)} mm, print height ${P.plateW} mm`);
}
