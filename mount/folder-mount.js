// Pitchlight folder mount: a corner frame that hooks over BOTH the outer edge
// and the top edge of one cover of a hard choir folder (the RIGHT cover by
// default), and holds an iPhone upright inside the folder, beside the music,
// where the director can't see it.
//
// Generate the STLs:  node folder-mount.js             -> folder-mount.stl, fit-test.stl
// Override settings:  node folder-mount.js folderT=3.2 phoneT=9.5
//
// All sizes in millimetres. The model is built in USE orientation, for the
// LEFT cover, then mirrored for the right cover (hand=1):
//   X: through the cover. 0 = inside face of the cover, positive = towards you.
//   Y: across the cover. 0 = the folder's outer edge, positive = towards the spine.
//   Z: up. 0 = the bottom of the mount; the folder's top edge is at Z = topEdge.
// The exported STLs are turned upside down for printing (standing on the top
// hook), so every surface either sits on the bed or grows at 45 degrees or
// steeper: no supports needed.

const { primitives, booleans, extrusions, transforms, measurements } = require('@jscad/modeling');
const { polygon, cuboid, roundedCuboid, circle, cylinder } = primitives;
const { union, subtract, intersect } = booleans;
const { extrudeLinear } = extrusions;
const { translate, rotateX, rotateY, rotateZ, mirrorY } = transforms;
const { hull } = require('@jscad/modeling').hulls;
const { offset } = require('@jscad/modeling').expansions;

const P = {
  hand: 1, // 1 = right-hand cover (phone to the right of the music), 0 = left-hand cover

  // Folder: thickness of the cover board at its edges.
  folderT: 4.5,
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
  stop: 17, // size of each corner chamfer
  bottomLip: 3.5, // how far the front lips rise above the chamfers
  hoodLip: 6, // how far the hood's front lip overlaps the phone's top edge

  // Slot in the outer wall so you can press the side (lock) button.
  // iPhone 14: button centre 52.5 mm below the top of the phone, 18.3 mm long
  // (Apple's accessory drawing); a 155 mm case adds about 4 mm above that.
  slot: 1,
  buttonFromTop: 56.7, // from the top of the case to the middle of the button
  slotLen: 26, // slot length at the back; it widens at 45 degrees towards the front

  // Rounding.
  fillet: 1.1, // edge rounding on the frame members (must be under half the wall)
  cornerR: 8, // outer corners at the bottom of the frame (seen from the front)
  topCornerR: 3, // outer corners at the top (smaller: they print on the bed)
  insideR: 8, // curve in the inside corner of the L-shaped hook on the outside of the cover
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

// Box with rounded edges. The radius is capped so it always fits.
const rbox = (x0, x1, y0, y1, z0, z1, r) => {
  const size = [x1 - x0, y1 - y0, z1 - z0];
  const rr = Math.min(r, Math.min(...size) / 2 - 0.01);
  if (rr <= 0.05) return box(x0, x1, y0, y1, z0, z1);
  return roundedCuboid({ size, center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], roundRadius: rr, segments: 16 });
};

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

// Prism along X (x0..x1) from a 2D shape drawn in (y, z).
const prismXShape = (x0, x1, shape) =>
  translate([x0, 0, 0], rotateZ(Math.PI / 2, rotateX(Math.PI / 2, extrudeLinear({ height: x1 - x0 }, shape))));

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

// The mount for the LEFT cover (mirrored by build() for the right).
function buildLeft(p) {
  const { gapOut, xPlate, xFront, W, w, play, rest, topEdge: T, zTop } = dims(p);
  const r = p.gripRidge;
  const R = p.fillet;
  const e = 0.01; // small overlap so parts fuse cleanly
  const parts = [
    // Edge hook, full height: outer leg, bridge round the edge, inner grip.
    rbox(gapOut - w, gapOut + e, -w, p.backLeg, 0, zTop, R),
    rbox(gapOut - w, xPlate + R, -w, e, 0, zTop, R),
    box(-e, xPlate, -e, p.hookIn, 0, T),
    // Plate under the phone (runs up into the top bridge so its top edge is hidden).
    rbox(p.sheetGap, xPlate, p.hookIn - R, W + w, 0, T + R, R),
    // Side walls along both long edges of the phone (backs buried in the plate and bridge).
    rbox(xPlate - R, xFront + w, -w, e, 0, zTop, R),
    rbox(xPlate - R, xFront + w, W - e, W + w, 0, zTop, R),
    // Top hook: bridge over the folder's top edge and the phone, outer leg, inner grip.
    rbox(gapOut - w, xFront + w, -w, W + w, T - e, zTop, R),
    rbox(gapOut - w, gapOut + e, -w, W + w, T - p.topLeg, zTop, R),
    box(-e, p.sheetGap + e, -w, W + w, T - p.hookIn, T),
    // Hood lip over the front of the phone's top edge.
    rbox(xFront - e, xFront + w, -w, W + w, T - play - p.hoodLip, T + R, R),
    // Grip ribs near the hook tips.
    prismZ(0, T - p.topLeg, [[gapOut, p.backLeg - 4], [gapOut + r, p.backLeg - 2], [gapOut, p.backLeg]]),
    prismZ(0, T - p.hookIn, [[0, p.hookIn - 4], [0, p.hookIn], [-r, p.hookIn - 2]]),
    prismY(p.backLeg, W + w, [[gapOut, T - p.topLeg], [gapOut + r, T - p.topLeg + 2], [gapOut, T - p.topLeg + 4]]),
    prismY(p.hookIn, W + w, [[0, T - p.hookIn], [0, T - p.hookIn + 4], [-r, T - p.hookIn + 2]]),
  ];

  // Curve in the inside corner of the L that shows on the outside of the cover.
  if (p.insideR > 0) {
    const f = p.insideR;
    const y = p.backLeg;
    const z = T - p.topLeg;
    const block = box(gapOut - w + 0.3, gapOut - 0.3, y - e, y + f, z - f, z + e);
    const cut = translate([gapOut - w, y + f, z - f], rotateY(Math.PI / 2, cylinder({ radius: f, height: w * 3, segments: 64 })));
    parts.push(subtract(block, cut));
  }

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

  // Round the frame's outer corners, seen from the front.
  const c = (y, z, rad) => circle({ radius: rad, center: [y, z], segments: 64 });
  const outline = hull(
    c(-w + p.cornerR, p.cornerR, p.cornerR),
    c(W + w - p.cornerR, p.cornerR, p.cornerR),
    c(-w + p.topCornerR, zTop - p.topCornerR, p.topCornerR),
    c(W + w - p.topCornerR, zTop - p.topCornerR, p.topCornerR),
  );
  body = intersect(body, prismXShape(gapOut - w - 5, xFront + w + 5, outline));

  if (p.window) {
    // Opening with 45-degree top and bottom (prints without bridging), corners rounded.
    const y0 = p.hookIn + 8;
    const y1 = W - 8;
    const half = (y1 - y0) / 2;
    const z0 = s + 15;
    const z1 = T - p.hookIn - 12;
    if (z1 - z0 > 2 * half + 10) {
      const ym = (y0 + y1) / 2;
      const hex = polygon({ points: ccw([[ym, z0], [y1, z0 + half], [y1, z1 - half], [ym, z1], [y0, z1 - half], [y0, z0 + half]]) });
      const rounded = offset({ delta: 4, corners: 'round', segments: 32 }, offset({ delta: -4, corners: 'edge' }, hex));
      body = subtract(body, prismXShape(p.sheetGap - 1, xPlate + 1, rounded));
    }
  }

  if (p.slot) {
    // Opening in the outer wall at the side button. It widens at 45 degrees
    // towards the front, which also lets it print without supports.
    const zc = rest + p.phoneL - p.buttonFromTop;
    const h = p.slotLen / 2;
    const x0 = xPlate + 3;
    const x1 = xFront + w + 1;
    const d = x1 - x0;
    body = subtract(body, prismY(-w - 1, 0.5, [[x0, zc - h], [x1, zc - h - d], [x1, zc + h + d], [x0, zc + h]]));
  }
  return body;
}

const handed = (p, g) => (p.hand ? mirrorY(g) : g);

function build(p) {
  return handed(p, buildLeft(p));
}

// The top corner only (both hooks), to test the grip on your folder first.
function buildFitTest(p) {
  const { gapOut, xFront, w, topEdge: T, zTop } = dims(p);
  return handed(p, intersect(buildLeft(p), box(gapOut - w - 1, xFront + w + 1, -w - 1, 35, T - 30, zTop + 1)));
}

// Turn upside down (stand on the top hook) and sit on the bed at Z = 0.
function forPrint(g) {
  const flipped = rotateX(Math.PI, g);
  const [[, , zmin]] = measurements.measureBoundingBox(flipped);
  return translate([0, 0, -zmin], flipped);
}

module.exports = { build, buildFitTest, forPrint, dims, handed, P, parseArgs };

if (require.main === module) {
  parseArgs(process.argv.slice(2));
  const path = require('path');
  const { exportSTL } = require('./mesh.js');
  const write = (name, geom) => {
    const r = exportSTL(path.join(__dirname, name), geom);
    console.log(`wrote ${name} (${r.triangles} triangles, ${(r.volume / 1000).toFixed(1)} cm3, watertight)`);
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
