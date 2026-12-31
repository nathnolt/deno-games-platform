// The tracks and their geometry. Runs on BOTH server and browser.
//
// A track is a closed line through corner points { x, z, r, y? }: straights between them, and a real arc of radius r at each.
// `grip` below 1 makes the road slippery (for wide, fast corners).
// The road has eight lanes and every car keeps its own. For that to be fair, all lanes have to be equally long. On a simple loop they are
// not: the outside is 2 x pi x (distance between the lanes) longer. So every track turns as much to the left as to the right, like a figure
// eight; then what a lane loses in one corner it gets back in another, exactly. That takes one place where the road crosses itself:
// it is found by itself, and the second time round goes over a bridge there. tests/racing.test.js checks all of this for every track.

export const LANES = 8;
export const GAP = 0.76; //     between two lanes
export const ROAD_W = LANES * GAP + 0.62;
export const BRIDGE = 3; //     how high
export const LENGTH = 131; //   of every track, along the middle of the road
const DS = 0.1;

export const TRACKS = [
  { id: 'kidney', name: 'Kitchen Table', theme: 'table', corners: [{ x: -20.423, z: -10, r: 5.2 }, { x: -4.5, z: -10, r: 5 }, { x: 10.5, z: 10, r: 5 }, { x: 20.423, z: 10, r: 5.2 }, { x: 20.423, z: -10, r: 5.2 }, { x: 11.5, z: -10, r: 5, y: 0.3 }, { x: -4.5, z: 10, r: 5, y: 0.3 }, { x: -20.423, z: 10, r: 5.2 }] },
  { id: 'eight', name: 'Figure Eight', theme: 'beach', corners: [{ x: -21.141, z: -10, r: 5.4 }, { x: -10, z: -10, r: 5 }, { x: 10, z: 10, r: 5 }, { x: 21.141, z: 10, r: 5.4 }, { x: 21.141, z: -10, r: 5.4 }, { x: 10, z: -10, r: 5, y: 0.3 }, { x: -10, z: 10, r: 5, y: 0.3 }, { x: -21.141, z: 10, r: 5.4 }] },
  { id: 'snake', name: 'Snake Pass', theme: 'jungle', corners: [{ x: -23.4, z: 5.762, r: 4.6 }, { x: -10, z: -1, r: 5 }, { x: 12, z: -1, r: 5 }, { x: 23.4, z: -7.762, r: 4.6 }, { x: 23.4, z: 10, r: 5 }, { x: 2, z: 10, r: 5, y: 1.45 }, { x: 2, z: -10.4, r: 4.6, y: 1.45 }, { x: -23.4, z: -10.4, r: 4.6 }] },
  { id: 'rally', name: 'Snowy Rally', theme: 'snow', corners: [{ x: -21.277, z: -10, r: 5 }, { x: -12.4, z: -10, r: 4.8 }, { x: -7.5, z: -5.4, r: 4.8 }, { x: -1, z: -5.4, r: 4.8 }, { x: 12, z: 10, r: 4.8 }, { x: 20.077, z: 10, r: 4.8 }, { x: 20.077, z: -10, r: 4.8 }, { x: 11, z: -10, r: 5, y: 0.6 }, { x: -6, z: 10, r: 5, y: 0.6 }, { x: -21.277, z: 10, r: 5 }] },
  { id: 'speedway', name: 'Night Speedway', theme: 'night', grip: 0.8, corners: [{ x: -23.251, z: -9.9, r: 9.6 }, { x: -10.251, z: -9.9, r: 7 }, { x: 10.251, z: 9.9, r: 7 }, { x: 23.251, z: 9.9, r: 9.6 }, { x: 23.251, z: -9.9, r: 9.6 }, { x: 10.251, z: -9.9, r: 7, y: 0.3 }, { x: -10.251, z: 9.9, r: 7, y: 0.3 }, { x: -23.251, z: 9.9, r: 9.6 }] },
];

/** Adds the point where the line crosses itself, twice: below, and on the bridge. */
function withBridge(P) {
  const out = P.map((p) => [p]);
  for (let i = 0; i < P.length; i++) for (let j = i + 2; j < P.length; j++) {
    const [a, b, c, d] = [P[i], P[i + 1], P[j], P[(j + 1) % P.length]];
    if (a === d) continue;
    const den = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x);
    const u = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / den;
    const v = ((c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)) / den;
    if (!den || u <= 0 || u >= 1 || v <= 0 || v >= 1) continue;
    const at = { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, r: 0 };
    out[i].push(at);
    out[j].push({ ...at, y: BRIDGE });
  }
  return out.flat();
}

/** Works out the whole line: { L, n, x, z, y, h (heading), k (curvature, + = turning right) }. Once per track. */
export function build(t) {
  if (t._built) return t._built;
  const P = withBridge(t.corners);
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
  // The start line: on the longest straight that lies on the ground, away from the bridge.
  const crossing = P.find((p) => p.y === BRIDGE);
  let main = { len: 0 };
  for (const p of pieces) {
    if (p.k) continue;
    const near = Math.abs((crossing.x - p.x) * Math.sin(p.h) - (crossing.z - p.z) * Math.cos(p.h)) < 0.01; // it runs through the crossing
    const to = near ? (crossing.x - p.x) * Math.cos(p.h) + (crossing.z - p.z) * Math.sin(p.h) : null;
    const [a, b] = to === null ? [0, p.len] : to > p.len / 2 ? [0, to - ROAD_W * 0.62] : [to + ROAD_W * 0.62, p.len];
    const flat = P.every((q) => !q.y || Math.hypot(q.x - p.x, q.z - p.z) > 4 || q.y < 0.1); // not on the way up
    if (flat && b - a > main.len) main = { len: b - a, s: p.s + a };
  }
  const zero = main.s + main.len * 0.72;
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
