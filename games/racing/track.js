// The tracks and their geometry. Runs on BOTH server and browser.
//
// A track is a closed line through corner points { x, z, r, y? }: straights between them, and a real arc of radius r at each.
// r = 0 is a point on a straight, useful to lift the road for a bridge. The road has four lanes.
// Crossings (where cars can change lanes) appear by themselves on every straight that is long enough.

export const LANES = 4;
export const GAP = 0.98; //     between two lanes
export const ROAD_W = LANES * GAP + 0.7;
export const CHANGE_L = 3.4; // length of a crossing
const DS = 0.1;

export const TRACKS = [
  { id: 'kidney', name: 'Kitchen Table', theme: 'table', corners: [{ x: -20, z: -10, r: 5.4 }, { x: 20, z: -10, r: 5.4 }, { x: 20, z: 10, r: 5.4 }, { x: 6, z: 10, r: 4 }, { x: 0, z: 1.4, r: 3.8 }, { x: -6, z: 10, r: 4 }, { x: -20, z: 10, r: 5.4 }] },
  { id: 'eight', name: 'Figure Eight', theme: 'beach', corners: [{ x: -20, z: -10, r: 5 }, { x: -8, z: -10, r: 5 }, { x: 0, z: 0, r: 0 }, { x: 8, z: 10, r: 5 }, { x: 20, z: 10, r: 5 }, { x: 20, z: -10, r: 5 }, { x: 8, z: -10, r: 5, y: 0.3 }, { x: 0, z: 0, r: 0, y: 3 }, { x: -8, z: 10, r: 5, y: 0.3 }, { x: -20, z: 10, r: 5 }] },
  { id: 'snake', name: 'Snake Pass', theme: 'jungle', corners: [{ x: -20, z: -10.4, r: 5 }, { x: 20, z: -10.4, r: 3.45 }, { x: 20, z: -3.4, r: 3.45 }, { x: -8, z: -3.4, r: 3.45 }, { x: -8, z: 3.6, r: 3.45 }, { x: 20, z: 3.6, r: 3.45 }, { x: 20, z: 10.6, r: 3.45 }, { x: -20, z: 10.6, r: 5 }] },
  { id: 'rally', name: 'Snowy Rally', theme: 'snow', corners: [{ x: -20, z: 1.5, r: 4.2 }, { x: -20, z: -10, r: 5 }, { x: -8, z: -10, r: 4 }, { x: -1, z: -3.6, r: 4 }, { x: 6, z: -10, r: 4 }, { x: 20, z: -10, r: 5 }, { x: 20, z: 1, r: 4 }, { x: 9, z: 1, r: 3.6 }, { x: 9, z: 10, r: 4 }, { x: -10, z: 10, r: 3.8 }, { x: -10, z: 1.5, r: 3.8 }] },
  { id: 'speedway', name: 'Night Speedway', theme: 'night', corners: [{ x: -20, z: -10, r: 9.8 }, { x: 20, z: -10, r: 9.8 }, { x: 20, z: 10, r: 9.8 }, { x: -20, z: 10, r: 9.8 }] },
];

/** Works out the whole line: { L, n, x, z, y, h (heading), k (curvature, + = turning right), crossings: [s, ...], straights }. Once per track. */
export function build(t) {
  if (t._built) return t._built;
  const P = t.corners;
  const N = P.length;
  const c = P.map((p, i) => {
    const a = P[(i + N - 1) % N];
    const b = P[(i + 1) % N];
    const h1 = Math.atan2(p.z - a.z, p.x - a.x);
    const h2 = Math.atan2(b.z - p.z, b.x - p.x);
    const turn = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1));
    return { ...p, h1, h2, turn, tan: p.r * Math.tan(Math.abs(turn) / 2) };
  });
  const pieces = [];
  const marks = []; // where along the line each corner point lies, for the heights
  let s = 0;
  for (let i = 0; i < N; i++) { // from the middle of the first straight's end: arc i, then the straight to i + 1
    const p = c[i];
    const q = c[(i + 1) % N];
    const arc = Math.abs(p.turn) * p.r;
    marks.push({ s: s + arc / 2, y: p.y ?? 0 });
    if (arc) pieces.push({ s, len: arc, k: Math.sign(p.turn) / p.r, x: p.x - Math.cos(p.h1) * p.tan, z: p.z - Math.sin(p.h1) * p.tan, h: p.h1 });
    s += arc;
    const len = Math.hypot(q.x - p.x, q.z - p.z) - p.tan - q.tan;
    if (len < -1e-6) throw new Error(`Track ${t.id}: corners ${i} and ${(i + 1) % N} are too close together (${len.toFixed(2)})`);
    pieces.push({ s, len: Math.max(0, len), k: 0, x: p.x + Math.cos(p.h2) * p.tan, z: p.z + Math.sin(p.h2) * p.tan, h: p.h2 });
    s += Math.max(0, len);
  }
  const L = s;
  // The start line: on the longest straight, with room for the grid before it.
  const straights = pieces.filter((p) => !p.k);
  const main = straights.reduce((a, b) => (b.len > a.len ? b : a));
  const zero = main.s + main.len * 0.5;
  const n = Math.round(L / DS);
  const g = { L, n, x: new Float64Array(n), z: new Float64Array(n), y: new Float64Array(n), h: new Float64Array(n), k: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const at = (zero + (i / n) * L) % L;
    const p = pieces.findLast((q) => q.s <= at + 1e-9);
    const d = at - p.s;
    if (p.k) {
      const r = 1 / p.k;
      g.h[i] = p.h + d * p.k;
      g.x[i] = p.x + r * (Math.sin(g.h[i]) - Math.sin(p.h));
      g.z[i] = p.z - r * (Math.cos(g.h[i]) - Math.cos(p.h));
    } else {
      g.h[i] = p.h;
      g.x[i] = p.x + Math.cos(p.h) * d;
      g.z[i] = p.z + Math.sin(p.h) * d;
    }
    g.k[i] = p.k;
    let j = marks.findLastIndex((m) => m.s <= at);
    if (j < 0) j = marks.length - 1;
    const a = marks[j];
    const b = marks[(j + 1) % marks.length];
    const span = (b.s - a.s + L) % L || L;
    const f = ((at - a.s + L) % L) / span;
    g.y[i] = a.y + (b.y - a.y) * f * f * (3 - 2 * f);
  }
  g.crossings = [];
  for (const p of straights) {
    const count = p.len > 26 ? 2 : p.len >= 4.6 ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const at = (p.s + (p.len * (i + 1)) / (count + 1) - CHANGE_L / 2 - zero + 2 * L) % L;
      if (p === main && count === 1) g.crossings.push((p.s + p.len - CHANGE_L - 0.5 - zero + 2 * L) % L); // not on the start line
      else g.crossings.push(at);
    }
  }
  g.crossings.sort((a, b) => a - b);
  Object.defineProperty(t, '_built', { value: g });
  return g;
}

const wrap = (g, s) => ((s % g.L) + g.L) % g.L;
/** Curvature at s. */
export const curve = (g, s) => g.k[Math.floor((wrap(g, s) / g.L) * g.n) % g.n];
/** A place on the road: s along it, `o` to the right of the middle. */
export function spot(g, s, o = 0) {
  const f = (wrap(g, s) / g.L) * g.n;
  const i = Math.floor(f) % g.n;
  const j = (i + 1) % g.n;
  const t = f - Math.floor(f);
  let dh = g.h[j] - g.h[i];
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  const h = g.h[i] + dh * t;
  return { x: g.x[i] + (g.x[j] - g.x[i]) * t - Math.sin(h) * o, z: g.z[i] + (g.z[j] - g.z[i]) * t + Math.cos(h) * o, y: g.y[i] + (g.y[j] - g.y[i]) * t, h };
}
export const laneOffset = (lane) => (lane - (LANES - 1) / 2) * GAP;
export const smooth = (t) => t * t * (3 - 2 * t);
/** The pit area: the last stretch before the line. */
export const PIT = [8.5, 1.2];
