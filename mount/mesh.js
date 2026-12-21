// Mesh output helpers: triangulate a JSCAD solid, repair T-junctions (a vertex
// lying in the middle of a neighbouring triangle's edge, which JSCAD's
// booleans leave behind on curved surfaces), check that every edge is shared
// by exactly two triangles, and write a binary STL.
const { geometries } = require('@jscad/modeling');

const EPS = 1e-4;

function triangles(geom) {
  const out = [];
  for (const poly of geometries.geom3.toPolygons(geom)) {
    const v = poly.vertices;
    for (let i = 1; i + 1 < v.length; i++) out.push([v[0], v[i], v[i + 1]]);
  }
  return out;
}

const key = (p) => p.map((x) => (Math.abs(x) < EPS ? 0 : x).toFixed(4)).join(',');

function edgeCounts(tris) {
  const counts = new Map();
  for (const t of tris) {
    for (let k = 0; k < 3; k++) {
      const a = key(t[k]);
      const b = key(t[(k + 1) % 3]);
      if (a === b) continue;
      const e = a < b ? a + '|' + b : b + '|' + a;
      counts.set(e, (counts.get(e) || 0) + 1);
    }
  }
  return counts;
}

function badEdges(tris) {
  let bad = 0;
  for (const c of edgeCounts(tris).values()) if (c !== 2) bad++;
  return bad;
}

// Split triangles wherever another vertex lies on one of their edges.
function repairTJunctions(tris) {
  const verts = new Map();
  for (const t of tris) for (const p of t) verts.set(key(p), p);
  const points = [...verts.values()];

  // Point strictly inside segment a-b (within EPS), or null.
  const onSegment = (a, b, p) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
    if (len2 < EPS * EPS) return null;
    const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const t = (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2;
    const len = Math.sqrt(len2);
    if (t * len < 1e-3 || (1 - t) * len < 1e-3) return null; // at (or next to) an endpoint
    const d = [ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]];
    return d[0] * d[0] + d[1] * d[1] + d[2] * d[2] < EPS * EPS ? t : null;
  };

  // Only triangles with an edge that isn't shared by exactly two need checking.
  const counts = edgeCounts(tris);
  const edgeBad = (a, b) => {
    const ka = key(a), kb = key(b);
    return ka !== kb && counts.get(ka < kb ? ka + '|' + kb : kb + '|' + ka) !== 2;
  };
  const out = [];
  const queue = [];
  for (const t of tris) {
    if (edgeBad(t[0], t[1]) || edgeBad(t[1], t[2]) || edgeBad(t[2], t[0])) queue.push(t);
    else out.push(t);
  }
  let guard = 0;
  while (queue.length) {
    if (++guard > 1e5) throw new Error('T-junction repair did not converge');
    const t = queue.pop();
    let split = false;
    for (let k = 0; k < 3 && !split; k++) {
      const a = t[k];
      const b = t[(k + 1) % 3];
      const c = t[(k + 2) % 3];
      const lo = [0, 1, 2].map((i) => Math.min(a[i], b[i]) - EPS);
      const hi = [0, 1, 2].map((i) => Math.max(a[i], b[i]) + EPS);
      let best = null;
      let bestT = 2;
      for (const p of points) {
        if (p[0] < lo[0] || p[0] > hi[0] || p[1] < lo[1] || p[1] > hi[1] || p[2] < lo[2] || p[2] > hi[2]) continue;
        const s = onSegment(a, b, p);
        if (s != null && Math.abs(s - 0.5) < Math.abs(bestT - 0.5)) {
          best = p;
          bestT = s;
        }
      }
      if (best) {
        queue.push([a, best, c], [best, b, c]);
        split = true;
      }
    }
    if (!split) out.push(t);
  }
  return out;
}

// Close tiny holes: chain the edges used by only one triangle into loops and
// cap each loop with a fan of triangles facing the right way.
function fillHoles(tris) {
  const pos = new Map();
  const directed = new Set();
  for (const t of tris) {
    for (let k = 0; k < 3; k++) {
      const a = key(t[k]);
      const b = key(t[(k + 1) % 3]);
      pos.set(a, t[k]);
      if (a !== b) directed.add(a + '|' + b);
    }
  }
  // A boundary edge a->b has no partner b->a. The cap needs the edge b->a,
  // so walking from b to a around each hole gives the cap's winding.
  const next = new Map(); // vertex -> list of vertices (several where loops touch)
  for (const e of directed) {
    const [a, b] = e.split('|');
    if (directed.has(b + '|' + a)) continue;
    if (!next.has(b)) next.set(b, []);
    next.get(b).push(a);
  }
  const caps = [];
  let open = 0;
  let complex = 0;
  for (const start of [...next.keys()]) {
    while (next.get(start) && next.get(start).length) {
      // Follow unused boundary edges until we get back to the start.
      const loop = [start];
      let v = next.get(start).pop();
      let steps = 0;
      while (v !== start && steps++ < 100000) {
        loop.push(v);
        const outs = next.get(v);
        if (!outs || !outs.length) break;
        if (outs.length > 1) complex++;
        v = outs.pop();
      }
      if (v !== start || loop.length < 3) {
        open++;
        continue;
      }
      for (let i = 1; i + 1 < loop.length; i++) caps.push([pos.get(loop[0]), pos.get(loop[i]), pos.get(loop[i + 1])]);
    }
  }
  return { tris: tris.concat(caps), caps: caps.length, open, complex };
}

function writeSTL(file, tris) {
  const buf = Buffer.alloc(84 + 50 * tris.length);
  buf.write('Pitchlight folder mount', 0);
  buf.writeUInt32LE(tris.length, 80);
  let o = 84;
  for (const [a, b, c] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    for (const x of [...n.map((q) => q / l), ...a, ...b, ...c]) {
      buf.writeFloatLE(x, o);
      o += 4;
    }
    buf.writeUInt16LE(0, o);
    o += 2;
  }
  require('fs').writeFileSync(file, buf);
}

// Watertight and consistently oriented: every directed edge a->b has exactly
// one partner b->a. Also returns the enclosed volume (positive = outward normals).
function check(tris) {
  const directed = new Map();
  let vol = 0;
  for (const t of tris) {
    const [a, b, c] = t;
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (let k = 0; k < 3; k++) {
      const e = key(t[k]) + '|' + key(t[(k + 1) % 3]);
      directed.set(e, (directed.get(e) || 0) + 1);
    }
  }
  let problems = 0;
  for (const [e, n] of directed) {
    const [a, b] = e.split('|');
    if (a === b) continue;
    if (n !== 1 || directed.get(b + '|' + a) !== 1) problems++;
  }
  return { problems, volume: vol };
}

// Triangulate, repair and write a JSCAD solid as STL. Throws if it isn't clean.
function exportSTL(file, geom) {
  const { modifiers } = require('@jscad/modeling');
  const g = modifiers.generalize({ snap: true, triangulate: true }, geom);
  const { tris } = fillHoles(repairTJunctions(triangles(g)));
  const c = check(tris);
  if (c.problems) throw new Error(`${file}: mesh has ${c.problems} bad edges after repair`);
  writeSTL(file, tris);
  return { triangles: tris.length, volume: c.volume };
}

module.exports = { triangles, repairTJunctions, fillHoles, badEdges, check, writeSTL, exportSTL };
