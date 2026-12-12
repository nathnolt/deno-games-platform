// Graph-paper koans: the geometry engine. Runs on BOTH server and browser (pure JS, no DOM, no Deno).
//
// A koan lives on a grid of W x H squares, so its intersections are (0..W, 0..H). y grows DOWNWARD (row 0 is the top).
//
//   l: [[x1, y1, x2, y2], ...]  straight lines between two intersections (any slope)
//   v: [[x, y], ...]            vertices placed on their own (a line already makes vertices at its ends)
//   c: [[X, Y, filled], ...]    circles in DOUBLED coordinates: X,Y both even = on an intersection,
//                               both odd = in the middle of a square. filled is 0 or 1
//   f: [[sx, sy], ...]          fill marks in 1/8 units: the polygon (enclosed region) around that point is filled
//
// Definitions (they match the hand-drawn concept sheet):
//   vertex   - where a line ends, where lines meet at an angle or cross on an intersection, or a placed dot.
//              A line that merely passes straight through an intersection does not make a vertex there.
//   line     - a maximal straight run between two vertices. An X drawn through an intersection = 4 lines + a vertex.
//   polygon  - an enclosed region (a bounded face of the drawing). A square with one diagonal = 2 polygons.
//   circle   - not a polygon. Circles and polygons together are "shapes".

export const FILL_SCALE = 8;
const LIMIT = 48; // per element kind; keeps every message far below the 4096 char limit
const EPS = 1e-9;

const gcd = (a, b) => {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};
const arr = (v) => (Array.isArray(v) ? v : []);
const pk = (x, y) => `${x},${y}`;
const fk = (x, y) => `${x.toFixed(6)},${y.toFixed(6)}`;

export function emptyKoan() {
  return { l: [], v: [], c: [], f: [] };
}

export function koanSize(k) {
  return k.l.length + k.v.length + k.c.length + k.f.length;
}

// ── normalisation ────────────────────────────────────────────────────────────────────────────────────

/** Split a segment into primitive pieces (no lattice point strictly inside), canonical direction. */
function addPieces(pieces, x1, y1, x2, y2) {
  if (x2 < x1 || (x2 === x1 && y2 < y1)) [x1, y1, x2, y2] = [x2, y2, x1, y1];
  const g = gcd(x2 - x1, y2 - y1);
  const sx = (x2 - x1) / g, sy = (y2 - y1) / g;
  for (let i = 0; i < g; i++) {
    const ax = x1 + i * sx, ay = y1 + i * sy;
    pieces.set(`${ax},${ay},${ax + sx},${ay + sy}`, [ax, ay, ax + sx, ay + sy]);
  }
}

/**
 * Clean any (possibly hostile) input into a canonical koan and analyse it.
 * @returns {{ koan, geo, facts }}
 */
export function analyzeKoan(raw, W, H, { symmetry = true } = {}) {
  const k = raw && typeof raw === 'object' ? raw : {};
  const okX = (x) => Number.isInteger(x) && x >= 0 && x <= W;
  const okY = (y) => Number.isInteger(y) && y >= 0 && y <= H;

  // pieces
  const pieces = new Map();
  for (const s of arr(k.l).slice(0, LIMIT)) {
    const [x1, y1, x2, y2] = arr(s);
    if (!okX(x1) || !okY(y1) || !okX(x2) || !okY(y2) || (x1 === x2 && y1 === y2)) continue;
    addPieces(pieces, x1, y1, x2, y2);
  }
  const dots = new Map();
  for (const s of arr(k.v).slice(0, LIMIT)) {
    const [x, y] = arr(s);
    if (okX(x) && okY(y)) dots.set(pk(x, y), [x, y]);
  }

  // lattice adjacency: point -> primitive directions leaving it
  const adj = new Map();
  const addDir = (x, y, dx, dy) => {
    const key = pk(x, y);
    if (!adj.has(key)) adj.set(key, { x, y, dirs: [] });
    adj.get(key).dirs.push([dx, dy]);
  };
  for (const [ax, ay, bx, by] of pieces.values()) {
    addDir(ax, ay, bx - ax, by - ay);
    addDir(bx, by, ax - bx, ay - by);
  }
  const straightThrough = (node) =>
    node.dirs.length === 2 && node.dirs[0][0] === -node.dirs[1][0] && node.dirs[0][1] === -node.dirs[1][1];
  const isVertex = (key) => {
    if (dots.has(key)) return true;
    const node = adj.get(key);
    return !!node && !straightThrough(node);
  };

  // maximal lines
  const lines = [];
  const used = new Set();
  for (const [key, [ax, ay, bx, by]] of pieces) {
    if (used.has(key)) continue;
    used.add(key);
    const dx = bx - ax, dy = by - ay;
    let ex = bx, ey = by;
    while (!isVertex(pk(ex, ey))) {
      used.add(`${ex},${ey},${ex + dx},${ey + dy}`);
      ex += dx;
      ey += dy;
    }
    let sx = ax, sy = ay;
    while (!isVertex(pk(sx, sy))) {
      used.add(`${sx - dx},${sy - dy},${sx},${sy}`);
      sx -= dx;
      sy -= dy;
    }
    lines.push([sx, sy, ex, ey]);
  }
  lines.sort(cmpArr);

  // all vertices (from lines and dots); dots kept in the koan only if lines alone would not make that vertex
  const vertexKeys = new Set([...dots.keys()]);
  for (const [key, node] of adj) if (!straightThrough(node)) vertexKeys.add(key);
  const vertices = [...vertexKeys].map((s) => s.split(',').map(Number)).sort(cmpArr);
  const keptDots = [...dots.entries()]
    .filter(([key]) => {
      const node = adj.get(key);
      return !node || straightThrough(node);
    })
    .map(([, p]) => p)
    .sort(cmpArr);

  // circles
  const circleMap = new Map();
  for (const s of arr(k.c).slice(0, LIMIT)) {
    const [X, Y, f] = arr(s);
    if (!Number.isInteger(X) || !Number.isInteger(Y) || X < 0 || Y < 0 || X > 2 * W || Y > 2 * H) continue;
    if ((X & 1) !== (Y & 1)) continue;
    circleMap.set(pk(X, Y), [X, Y, f ? 1 : 0]);
  }
  const circles = [...circleMap.values()].sort(cmpArr);

  // polygons (bounded faces of the arrangement)
  const pieceList = [...pieces.values()];
  const arrangement = buildFaces(pieceList);
  const faces = arrangement.faces;

  // fills: one seed per face, seeds must be strictly inside a face
  const seeds = [];
  for (const s of arr(k.f).slice(0, LIMIT)) {
    const [sx, sy] = arr(s);
    if (!Number.isInteger(sx) || !Number.isInteger(sy) || sx < 0 || sy < 0 || sx > W * FILL_SCALE || sy > H * FILL_SCALE) continue;
    const fi = locateFace(faces, pieceList, sx / FILL_SCALE, sy / FILL_SCALE);
    if (fi < 0 || faces[fi].filled) continue;
    faces[fi].filled = true;
    seeds.push([sx, sy]);
  }
  seeds.sort(cmpArr);

  const koan = { l: lines, v: keptDots, c: circles, f: seeds };

  // circle placement
  const vertexSet = new Set(vertices.map(([x, y]) => pk(x, y)));
  const circleInfo = circles.map(([X, Y, filled]) => {
    const x = X / 2, y = Y / 2;
    const face = locateFace(faces, pieceList, x, y);
    if (face >= 0) faces[face].circles++;
    const onVertex = X % 2 === 0 && vertexSet.has(pk(x, y));
    return { x, y, filled, face, onVertex };
  });

  const facts = computeFacts({ W, H, lines, vertices, circleInfo, faces, pieceList, adj, arrangement });
  if (symmetry) {
    const sig = signature(koan, W, H, pieceList, faces);
    facts.symLR = sig === signatureOf(mirror(koan, W, H, true), W, H);
    facts.symTB = sig === signatureOf(mirror(koan, W, H, false), W, H);
  }
  const geo = {
    lines,
    vertices,
    circles: circleInfo,
    faces: faces.map((f) => ({ pts: f.pts, holes: f.holes, filled: f.filled, sides: f.sides })),
  };
  return { koan, geo, facts };
}

export function normalizeKoan(raw, W, H) {
  return analyzeKoan(raw, W, H, { symmetry: false }).koan;
}

function cmpArr(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

// ── faces of the line arrangement ─────────────────────────────────────────────────────────────────────

const orient = (ax, ay, bx, by, cx, cy) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));

function buildFaces(pieceList) {
  // 1. proper crossings between primitive pieces (always off-lattice, since pieces contain no lattice point inside)
  const cuts = pieceList.map(() => []);
  const crossingKeys = new Set();
  for (let i = 0; i < pieceList.length; i++) {
    const [ax, ay, bx, by] = pieceList[i];
    for (let j = i + 1; j < pieceList.length; j++) {
      const [cx, cy, dx, dy] = pieceList[j];
      if (Math.max(ax, bx) < Math.min(cx, dx) || Math.max(cx, dx) < Math.min(ax, bx)) continue;
      if (Math.max(ay, by) < Math.min(cy, dy) || Math.max(cy, dy) < Math.min(ay, by)) continue;
      const o1 = orient(ax, ay, bx, by, cx, cy), o2 = orient(ax, ay, bx, by, dx, dy);
      const o3 = orient(cx, cy, dx, dy, ax, ay), o4 = orient(cx, cy, dx, dy, bx, by);
      if (o1 * o2 >= 0 || o3 * o4 >= 0) continue;
      const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
      const den = rx * sy - ry * sx;
      const t = ((cx - ax) * sy - (cy - ay) * sx) / den;
      const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
      const px = ax + t * rx, py = ay + t * ry;
      cuts[i].push([t, px, py]);
      cuts[j].push([u, px, py]);
      crossingKeys.add(fk(px, py));
    }
  }

  // 2. planar graph
  const nodeId = new Map();
  const nodes = [];
  const id = (x, y) => {
    const key = fk(x, y);
    let n = nodeId.get(key);
    if (n === undefined) {
      n = nodes.length;
      nodeId.set(key, n);
      nodes.push([x, y]);
    }
    return n;
  };
  const edgeSet = new Set();
  const edges = [];
  pieceList.forEach(([ax, ay, bx, by], i) => {
    const pts = [[0, ax, ay], ...cuts[i].sort((a, b) => a[0] - b[0]), [1, bx, by]];
    for (let s = 0; s + 1 < pts.length; s++) {
      const u = id(pts[s][1], pts[s][2]), v = id(pts[s + 1][1], pts[s + 1][2]);
      if (u === v) continue;
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      edges.push([u, v]);
    }
  });

  // 3. prune dangling edges (they never bound a face)
  const nb = nodes.map(() => new Set());
  for (const [u, v] of edges) {
    nb[u].add(v);
    nb[v].add(u);
  }
  const queue = [];
  nb.forEach((s, i) => s.size === 1 && queue.push(i));
  while (queue.length) {
    const u = queue.pop();
    if (nb[u].size !== 1) continue;
    const [v] = nb[u];
    nb[u].delete(v);
    nb[v].delete(u);
    if (nb[v].size === 1) queue.push(v);
  }

  // 4. components (for nesting holes)
  const comp = nodes.map(() => -1);
  let nComp = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (comp[i] >= 0 || nb[i].size === 0) continue;
    const stack = [i];
    comp[i] = nComp;
    while (stack.length) {
      const u = stack.pop();
      for (const v of nb[u]) if (comp[v] < 0) (comp[v] = nComp), stack.push(v);
    }
    nComp++;
  }

  // 5. face traversal
  const sorted = nb.map((s, i) => {
    const [x, y] = nodes[i];
    return [...s].sort((a, b) => Math.atan2(nodes[a][1] - y, nodes[a][0] - x) - Math.atan2(nodes[b][1] - y, nodes[b][0] - x));
  });
  const seen = new Set();
  const bounded = [];
  const outers = [];
  for (let u = 0; u < nodes.length; u++) {
    for (const v0 of sorted[u]) {
      if (seen.has(`${u}>${v0}`)) continue;
      const cyc = [];
      let a = u, b = v0;
      for (let guard = 0; guard < 4000 && !seen.has(`${a}>${b}`); guard++) {
        seen.add(`${a}>${b}`);
        cyc.push(a);
        const list = sorted[b];
        const idx = list.indexOf(a);
        const c = list[(idx - 1 + list.length) % list.length];
        a = b;
        b = c;
      }
      let area = 0;
      for (let i = 0; i < cyc.length; i++) {
        const [x1, y1] = nodes[cyc[i]], [x2, y2] = nodes[cyc[(i + 1) % cyc.length]];
        area += x1 * y2 - x2 * y1;
      }
      area /= 2;
      const pts = cyc.map((n) => nodes[n]);
      // With y pointing down and this turning rule, bounded faces come out with positive signed area.
      if (area > EPS) bounded.push({ pts, area, comp: comp[u], holes: [], filled: false, circles: 0, sides: countSides(pts) });
      else if (area < -EPS) outers.push({ pts, comp: comp[u] });
    }
  }

  // 6. nest each component's outline inside the smallest face of another component that contains it
  for (const o of outers) {
    const [px, py] = o.pts[0];
    let best = null;
    for (const f of bounded) {
      if (f.comp === o.comp || !pointInPoly(px, py, f.pts)) continue;
      if (!best || f.area < best.area) best = f;
    }
    if (best) best.holes.push(o.pts);
  }
  return { faces: bounded, crossings: crossingKeys.size };
}

function countSides(pts) {
  let n = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[(i - 1 + pts.length) % pts.length], [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    if (Math.abs((x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1)) > 1e-7) n++;
  }
  return n;
}

export function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Index of the face strictly containing (x, y), or -1 (outside every polygon, or on a line). */
export function locateFace(faces, pieceList, x, y) {
  for (const [ax, ay, bx, by] of pieceList) if (distToSeg(x, y, ax, ay, bx, by) < 1e-7) return -1;
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    if (pointInPoly(x, y, f.pts) && !f.holes.some((h) => pointInPoly(x, y, h))) return i;
  }
  return -1;
}

// ── facts ─────────────────────────────────────────────────────────────────────────────────────────────

function computeFacts({ W, H, lines, vertices, circleInfo, faces, pieceList, adj, arrangement }) {
  const f = {};
  f.vertices = vertices.length;
  f.lines = lines.length;
  f.hlines = lines.filter(([, y1, , y2]) => y1 === y2).length;
  f.vlines = lines.filter(([x1, , x2]) => x1 === x2).length;
  f.dlines = f.lines - f.hlines - f.vlines;
  f.circles = circleInfo.length;
  f.filledCircles = circleInfo.filter((c) => c.filled).length;
  f.openCircles = f.circles - f.filledCircles;
  f.polygons = faces.length;
  f.filledPolygons = faces.filter((x) => x.filled).length;
  f.openPolygons = f.polygons - f.filledPolygons;
  f.triangles = faces.filter((x) => x.sides === 3).length;
  f.quads = faces.filter((x) => x.sides === 4).length;
  f.shapes = f.circles + f.polygons;
  f.innerCircles = circleInfo.filter((c) => c.face >= 0).length;
  f.outerCircles = f.circles - f.innerCircles;
  f.vacantPolygons = faces.filter((x) => x.circles === 0).length;
  f.circlesOnVertices = circleInfo.filter((c) => c.onVertex).length;
  const onEdge = (x, y) => x === 0 || y === 0 || x === W || y === H;
  f.edgeVertices = vertices.filter(([x, y]) => onEdge(x, y)).length;

  // crossings: off-lattice crossings + lattice points where two straight lines pass through each other
  let latticeCrossings = 0;
  for (const node of adj.values()) {
    if (node.dirs.length < 4) continue;
    let pairs = 0;
    for (let i = 0; i < node.dirs.length; i++)
      for (let j = i + 1; j < node.dirs.length; j++)
        if (node.dirs[i][0] === -node.dirs[j][0] && node.dirs[i][1] === -node.dirs[j][1]) pairs++;
    if (pairs >= 2) latticeCrossings++;
  }
  f.crossings = arrangement.crossings + latticeCrossings;

  // separate drawings: connected groups of lines/vertices (crossing lines are connected)
  const parent = new Map();
  const find = (a) => {
    while (parent.get(a) !== a) {
      parent.set(a, parent.get(parent.get(a)));
      a = parent.get(a);
    }
    return a;
  };
  const union = (a, b) => parent.set(find(a), find(b));
  const add = (a) => parent.has(a) || parent.set(a, a);
  for (const [x, y] of vertices) add(pk(x, y));
  pieceList.forEach(([ax, ay, bx, by], i) => {
    add(`p${i}`);
    add(pk(ax, ay));
    add(pk(bx, by));
    union(`p${i}`, pk(ax, ay));
    union(`p${i}`, pk(bx, by));
  });
  for (let i = 0; i < pieceList.length; i++) {
    for (let j = i + 1; j < pieceList.length; j++) {
      const [ax, ay, bx, by] = pieceList[i], [cx, cy, dx, dy] = pieceList[j];
      const o1 = orient(ax, ay, bx, by, cx, cy), o2 = orient(ax, ay, bx, by, dx, dy);
      const o3 = orient(cx, cy, dx, dy, ax, ay), o4 = orient(cx, cy, dx, dy, bx, by);
      if (o1 * o2 < 0 && o3 * o4 < 0) union(`p${i}`, `p${j}`);
    }
  }
  const roots = new Set();
  for (const key of parent.keys()) if (!key.startsWith('p')) roots.add(find(key));
  f.groups = roots.size;

  // halves (vertices and circles; things exactly on the middle line count for neither)
  const marks = [...vertices.map(([x, y]) => [x, y]), ...circleInfo.map((c) => [c.x, c.y])];
  f.topMarks = marks.filter(([, y]) => y < H / 2).length;
  f.bottomMarks = marks.filter(([, y]) => y > H / 2).length;
  f.leftMarks = marks.filter(([x]) => x < W / 2).length;
  f.rightMarks = marks.filter(([x]) => x > W / 2).length;

  f.touchesEdge =
    pieceList.some(([ax, ay, bx, by]) => onEdge(ax, ay) || onEdge(bx, by)) ||
    vertices.some(([x, y]) => onEdge(x, y)) ||
    circleInfo.some((c) => onEdge(c.x, c.y));
  f.empty = f.vertices + f.circles === 0;
  return f;
}

// ── symmetry ──────────────────────────────────────────────────────────────────────────────────────────

function signature(koan, W, H, pieceList, faces) {
  const parts = [];
  for (const [ax, ay, bx, by] of pieceList) parts.push(`p${ax},${ay},${bx},${by}`);
  for (const [x, y] of koan.v) parts.push(`v${x},${y}`);
  for (const [X, Y, f] of koan.c) parts.push(`c${X},${Y},${f}`);
  for (const face of faces) {
    if (!face.filled) continue;
    let sx = 0, sy = 0;
    for (const [x, y] of face.pts) (sx += x), (sy += y);
    parts.push(`F${(sx / face.pts.length).toFixed(4)},${(sy / face.pts.length).toFixed(4)}`);
  }
  return parts.sort().join('|');
}

function signatureOf(koan, W, H) {
  const r = analyzeKoan(koan, W, H, { symmetry: false });
  // rebuild the piece list the same way analyzeKoan does
  const pieces = new Map();
  for (const [x1, y1, x2, y2] of r.koan.l) addPieces(pieces, x1, y1, x2, y2);
  const faces = r.geo.faces;
  return signature(r.koan, W, H, [...pieces.values()], faces);
}

export function mirror(k, W, H, leftRight) {
  const mx = (x) => (leftRight ? W - x : x), my = (y) => (leftRight ? y : H - y);
  return {
    l: k.l.map(([a, b, c, d]) => [mx(a), my(b), mx(c), my(d)]),
    v: k.v.map(([x, y]) => [mx(x), my(y)]),
    c: k.c.map(([X, Y, f]) => [leftRight ? 2 * W - X : X, leftRight ? Y : 2 * H - Y, f]),
    f: k.f.map(([x, y]) => [leftRight ? W * FILL_SCALE - x : x, leftRight ? y : H * FILL_SCALE - y]),
  };
}

// ── random and mutated koans (machine master, bots, "surprise me" button) ─────────────────────────────

const ri = (rng, a, b) => a + Math.floor(rng() * (b - a + 1)); // inclusive
const pick = (rng, list) => list[Math.floor(rng() * list.length)];

function randomLine(rng, W, H) {
  for (let tries = 0; tries < 20; tries++) {
    const x = ri(rng, 0, W), y = ri(rng, 0, H);
    const r = rng();
    const [dx, dy] = r < 0.6
      ? pick(rng, [[1, 0], [-1, 0], [0, 1], [0, -1]])
      : r < 0.9
      ? pick(rng, [[1, 1], [1, -1], [-1, 1], [-1, -1]])
      : pick(rng, [[2, 1], [1, 2], [-2, 1], [1, -2]]);
    const len = ri(rng, 1, Math.max(1, Math.min(3, Math.max(W, H) - 1)));
    const x2 = x + dx * len, y2 = y + dy * len;
    if (x2 >= 0 && x2 <= W && y2 >= 0 && y2 <= H) return [x, y, x2, y2];
  }
  return null;
}

function randomPolygon(rng, W, H) {
  const a = ri(rng, 1, Math.min(2, W)), b = ri(rng, 1, Math.min(2, H));
  const x = ri(rng, 0, W - a), y = ri(rng, 0, H - b);
  const kind = rng();
  if (kind < 0.45) {
    // rectangle
    return {
      lines: [[x, y, x + a, y], [x + a, y, x + a, y + b], [x + a, y + b, x, y + b], [x, y + b, x, y]],
      seed: [(x + a / 2) * FILL_SCALE, (y + b / 2) * FILL_SCALE],
    };
  }
  // right triangle, random corner
  const corners = [[x, y], [x + a, y], [x + a, y + b], [x, y + b]];
  const skip = ri(rng, 0, 3);
  const p = corners.filter((_, i) => i !== skip);
  const cx = (p[0][0] + p[1][0] + p[2][0]) / 3, cy = (p[0][1] + p[1][1] + p[2][1]) / 3;
  return {
    lines: [[...p[0], ...p[1]], [...p[1], ...p[2]], [...p[2], ...p[0]]],
    seed: [Math.round(cx * FILL_SCALE), Math.round(cy * FILL_SCALE)],
  };
}

function randomCircle(rng, W, H) {
  if (rng() < 0.5) return [2 * ri(rng, 0, W), 2 * ri(rng, 0, H), rng() < 0.5 ? 1 : 0];
  return [2 * ri(rng, 0, W - 1) + 1, 2 * ri(rng, 0, H - 1) + 1, rng() < 0.5 ? 1 : 0];
}

/** A random koan. `size` 0..1 scales how busy it is. */
export function randomKoan(rng, W, H, size = rng()) {
  const k = emptyKoan();
  const polys = rng() < 0.35 + 0.4 * size ? ri(rng, 1, 1 + Math.round(size * 1.5)) : 0;
  for (let i = 0; i < polys; i++) {
    const p = randomPolygon(rng, W, H);
    k.l.push(...p.lines);
    if (rng() < 0.5) k.f.push(p.seed);
  }
  const nl = ri(rng, 0, Math.round(1 + size * 4));
  for (let i = 0; i < nl; i++) {
    const l = randomLine(rng, W, H);
    if (l) k.l.push(l);
  }
  const nc = ri(rng, 0, Math.round(1 + size * 4));
  for (let i = 0; i < nc; i++) k.c.push(randomCircle(rng, W, H));
  if (rng() < 0.3) k.v.push([ri(rng, 0, W), ri(rng, 0, H)]);
  return normalizeKoan(k, W, H);
}

/** One small change to a koan, the way a careful student experiments. */
export function mutateKoan(src, rng, W, H) {
  const k = { l: src.l.map((x) => [...x]), v: src.v.map((x) => [...x]), c: src.c.map((x) => [...x]), f: src.f.map((x) => [...x]) };
  const ops = ['addCircle', 'addLine', 'toggleCircle', 'removeCircle', 'removeLine', 'moveCircle', 'addPoly', 'toggleFill', 'addDot'];
  for (let tries = 0; tries < 6; tries++) {
    const op = pick(rng, ops);
    if (op === 'addCircle') k.c.push(randomCircle(rng, W, H));
    else if (op === 'addLine') {
      const l = randomLine(rng, W, H);
      if (!l) continue;
      k.l.push(l);
    } else if (op === 'addPoly') {
      const p = randomPolygon(rng, W, H);
      k.l.push(...p.lines);
      if (rng() < 0.5) k.f.push(p.seed);
    } else if (op === 'addDot') k.v.push([ri(rng, 0, W), ri(rng, 0, H)]);
    else if (op === 'toggleCircle' && k.c.length) {
      const c = pick(rng, k.c);
      c[2] = c[2] ? 0 : 1;
    } else if (op === 'removeCircle' && k.c.length) k.c.splice(ri(rng, 0, k.c.length - 1), 1);
    else if (op === 'removeLine' && k.l.length) k.l.splice(ri(rng, 0, k.l.length - 1), 1);
    else if (op === 'moveCircle' && k.c.length) {
      const i = ri(rng, 0, k.c.length - 1);
      k.c[i] = [...randomCircle(rng, W, H).slice(0, 2), k.c[i][2]];
    } else if (op === 'toggleFill') {
      const { geo } = analyzeKoan(k, W, H, { symmetry: false });
      if (!geo.faces.length) continue;
      const face = pick(rng, geo.faces);
      if (face.filled) k.f = k.f.filter(([sx, sy]) => !pointInPoly(sx / FILL_SCALE, sy / FILL_SCALE, face.pts));
      else {
        const seed = interiorPoint(face);
        if (!seed) continue;
        k.f.push(seed);
      }
    } else continue;
    break;
  }
  return normalizeKoan(k, W, H);
}

/** A fill seed (1/8 units) strictly inside a face, or null. */
export function interiorPoint(face) {
  const xs = face.pts.map((p) => p[0]), ys = face.pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let sy = Math.ceil(y0 * FILL_SCALE); sy <= y1 * FILL_SCALE; sy++) {
    for (let sx = Math.ceil(x0 * FILL_SCALE); sx <= x1 * FILL_SCALE; sx++) {
      const x = sx / FILL_SCALE, y = sy / FILL_SCALE;
      if (!pointInPoly(x, y, face.pts) || face.holes.some((h) => pointInPoly(x, y, h))) continue;
      // keep away from edges
      let ok = true;
      for (let i = 0, j = face.pts.length - 1; i < face.pts.length && ok; j = i++)
        if (distToSeg(x, y, ...face.pts[j], ...face.pts[i]) < 0.05) ok = false;
      if (ok) return [sx, sy];
    }
  }
  return null;
}

export function koanEquals(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
