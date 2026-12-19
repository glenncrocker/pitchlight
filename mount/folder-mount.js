// Pitchlight folder mount: a corner frame that hooks over BOTH the outer
// (left) edge and the top edge of the LEFT cover of a hard choir folder, and
// holds an iPhone upright inside the folder, beside the music, where the
// director can't see it.
//
// Generate the STLs:  node folder-mount.js             -> folder-mount.stl, fit-test.stl
// Override settings:  node folder-mount.js folderT=3.2 phoneT=9.5
//
// All sizes in millimetres. The model is built in USE orientation:
//   X: through the cover. 0 = inside face of the cover, positive = towards you.
//   Y: across the cover. 0 = the folder's outer (left) edge, positive = towards the spine.
//   Z: up. 0 = the bottom of the mount; the folder's top edge is at Z = topEdge.
// The exported STLs are turned upside down for printing (standing on the top
// hook), so every surface either sits on the bed or grows at 45 degrees or
// steeper: no supports needed.

const { primitives, booleans, extrusions, transforms, measurements } = require('@jscad/modeling');
const { polygon, cuboid } = primitives;
const { union, subtract, intersect } = booleans;
const { extrudeLinear } = extrusions;
const { translate, rotateX, rotateZ } = transforms;

const P = {
  // Folder: MEASURE THIS. Thickness of the cover board at its edges.
  folderT: 3.5,
  fitClearance: 0.2, // added to folderT for the hook gaps
  gripRidge: 0.5, // small ribs near the hook tips that pinch the cover
  sheetGap: 1.0, // gap under the plate, so the edge of the music can tuck under it

  // Width of the strip beside the music: from the folder's outer edge to the
  // edge of the music. 0 = not measured yet (no fit check).
  margin: 0,

  // Phone in its case.
  phoneL: 155,
  phoneW: 75,
  phoneT: 13, // thickness incl. case (measured)
  caseR: 10, // corner radius of the case seen from the front (sets where the phone rests)
  sideClear: 1.0, // room on each long side, so the walls never press the buttons
  frontClear: 0.6, // room in front of the phone

  wall: 2.4, // general wall thickness
  plateT: 3, // plate the phone lies on
  window: 1, // 1 = save plastic with an opening in the middle of the plate
  backLeg: 22, // left hook: leg on the outside of the cover
  topLeg: 15, // top hook: leg on the outside of the cover
  hookIn: 10, // how far each hook's thick inner part reaches onto the inside face

  // Bottom corner stops: 45-degree chamfers the phone's rounded corners rest
  // on, with a lip in front. The middle of the bottom edge stays open for the
  // mic and speaker.
  stop: 14, // size of each corner chamfer
  bottomLip: 3.5, // how far the front lips rise above the chamfers
  hoodLip: 6, // how far the hood's front lip overlaps the phone's top edge
};

function parseArgs(argv) {
  for (const arg of argv) {
    const [k, v] = arg.split('=');
    if (!(k in P)) throw new Error(`Unknown setting ${k}. Known: ${Object.keys(P).join(', ')}`);
    P[k] = Number(v);
  }
}

// ---- Geometry helpers ----

const box = (x0, x1, y0, y1, z0, z1) =>
  cuboid({ size: [x1 - x0, y1 - y0, z1 - z0], center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });

function ccw(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a < 0 ? pts.slice().reverse() : pts;
}

// Prism along Z (z0..z1), cross-section given as [x, y] points.
const prismZ = (z0, z1, xy) => translate([0, 0, z0], extrudeLinear({ height: z1 - z0 }, polygon({ points: ccw(xy) })));

// Prism along X (x0..x1), cross-section given as [y, z] points.
// Extruding (y, z) along Z gives (a, b, c) = (y, z, t); rotateX(90) then
// rotateZ(90) maps (a, b, c) -> (c, a, b) = (t, y, z).
const prismX = (x0, x1, yz) =>
  translate([x0, 0, 0], rotateZ(Math.PI / 2, rotateX(Math.PI / 2, extrudeLinear({ height: x1 - x0 }, polygon({ points: ccw(yz) })))));

// Prism along Y (y0..y1), cross-section given as [x, z] points.
// Extruding (x, -z) along Z gives (x, -z, t); rotateX(-90) maps (a, b, c) -> (a, c, -b) = (x, t, z).
const prismY = (y0, y1, xz) =>
  translate([0, y0, 0], rotateX(-Math.PI / 2, extrudeLinear({ height: y1 - y0 }, polygon({ points: ccw(xz.map(([x, z]) => [x, -z])) }))));

// ---- Model ----

function dims(p) {
  const gapOut = -(p.folderT + p.fitClearance); // inner face of the hooks' outer legs
  const xPlate = p.sheetGap + p.plateT; // face the phone's back lies on
  const xFront = xPlate + p.phoneT + p.frontClear; // front (screen) side of the phone space
  const W = p.phoneW + 2 * p.sideClear; // between the side walls
  const w = p.wall;
  // Height of the phone's bottom edge when its rounded corners rest on the chamfers.
  const rest = Math.max(1, p.stop - (2 - Math.SQRT2) * p.caseR - p.sideClear);
  const play = p.bottomLip + 1; // the phone lifts this much to clear the bottom lips
  const topEdge = rest + p.phoneL + play; // folder's top edge = underside of the top hook
  return { gapOut, xPlate, xFront, W, w, rest, play, topEdge, zTop: topEdge + w };
}

function build(p) {
  const { gapOut, xPlate, xFront, W, w, play, topEdge: T, zTop } = dims(p);
  const r = p.gripRidge;
  const e = 0.01; // small overlap so parts fuse cleanly
  const parts = [
    // Left hook, full height: outer leg, bridge round the edge, inner grip.
    box(gapOut - w, gapOut + e, -w, p.backLeg, 0, zTop),
    box(gapOut - w, xPlate, -w, e, 0, zTop),
    box(-e, xPlate, -e, p.hookIn, 0, T),
    // Plate under the phone.
    box(p.sheetGap, xPlate, p.hookIn - e, W + w, 0, T),
    // Side walls along both long edges of the phone.
    box(xPlate - e, xFront + w, -w, e, 0, zTop),
    box(xPlate - e, xFront + w, W - e, W + w, 0, zTop),
    // Top hook: bridge over the folder's top edge and the phone, outer leg, inner grip.
    box(gapOut - w, xFront + w, -w, W + w, T - e, zTop),
    box(gapOut - w, gapOut + e, -w, W + w, T - p.topLeg, zTop),
    box(-e, p.sheetGap + e, -w, W + w, T - p.hookIn, T),
    // Hood lip over the front of the phone's top edge.
    box(xFront - e, xFront + w, -w, W + w, T - play - p.hoodLip, T),
    // Grip ribs near the hook tips.
    prismZ(0, T - p.topLeg, [[gapOut, p.backLeg - 4], [gapOut + r, p.backLeg - 2], [gapOut, p.backLeg]]),
    prismZ(0, T - p.hookIn, [[0, p.hookIn - 4], [0, p.hookIn], [-r, p.hookIn - 2]]),
    prismY(p.backLeg, W + w, [[gapOut, T - p.topLeg], [gapOut + r, T - p.topLeg + 2], [gapOut, T - p.topLeg + 4]]),
    prismY(p.hookIn, W + w, [[0, T - p.hookIn], [0, T - p.hookIn + 4], [-r, T - p.hookIn + 2]]),
  ];

  // Bottom corner stops: 45-degree chamfers, with taller lips in front.
  const s = p.stop;
  const L = s + p.bottomLip;
  parts.push(
    prismX(xPlate - e, xFront + e, [[0, 0], [s, 0], [0, s]]),
    prismX(xFront, xFront + w, [[0, 0], [L, 0], [0, L]]),
    prismX(xPlate - e, xFront + e, [[W, 0], [W, s], [W - s, 0]]),
    prismX(xFront, xFront + w, [[W, 0], [W, L], [W - L, 0]]),
  );

  let body = union(...parts);

  if (p.window) {
    // Hexagonal opening with 45-degree top and bottom, so it prints without bridging.
    const y0 = p.hookIn + 8;
    const y1 = W - 8;
    const half = (y1 - y0) / 2;
    const z0 = s + 15;
    const z1 = T - p.hookIn - 12;
    if (z1 - z0 > 2 * half + 10) {
      const ym = (y0 + y1) / 2;
      const hex = [[ym, z0], [y1, z0 + half], [y1, z1 - half], [ym, z1], [y0, z1 - half], [y0, z0 + half]];
      body = subtract(body, prismX(p.sheetGap - 1, xPlate + 1, hex));
    }
  }
  return body;
}

// The top corner only (both hooks), to test the grip on your folder first.
function buildFitTest(p) {
  const { gapOut, xFront, w, topEdge: T, zTop } = dims(p);
  return intersect(build(p), box(gapOut - w - 1, xFront + w + 1, -w - 1, 35, T - 30, zTop + 1));
}

// Turn upside down (stand on the top hook) and sit on the bed at Z = 0.
function forPrint(g) {
  const flipped = rotateX(Math.PI, g);
  const [[, , zmin]] = measurements.measureBoundingBox(flipped);
  return translate([0, 0, -zmin], flipped);
}

module.exports = { build, buildFitTest, forPrint, dims, P, parseArgs };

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
  write('folder-mount.stl', forPrint(build(P)));
  write('fit-test.stl', forPrint(buildFitTest(P)));
  const { W, w, zTop, topEdge } = dims(P);
  console.log(
    `hook gap ${(P.folderT + P.fitClearance).toFixed(1)} mm; phone space ${W.toFixed(1)} wide x ${(P.phoneT + P.frontClear).toFixed(1)} deep; ` +
      `mount ${(W + 2 * w).toFixed(0)} mm wide, ${zTop.toFixed(0)} mm tall; phone top sits ${(topEdge - dims(P).rest - P.phoneL).toFixed(1)} mm below the folder's top edge`,
  );
  if (P.margin > 0) {
    const over = W + w - P.margin; // from the folder edge to the inner side of the mount
    console.log(
      over <= 0
        ? `fits beside the music with ${(-over).toFixed(1)} mm to spare`
        : `reaches ${over.toFixed(1)} mm over the music (it can tuck under the plate if that's under ~10 mm)`,
    );
  }
}
