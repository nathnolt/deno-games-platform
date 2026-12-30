// The holes, and the physics of a ball on them. Runs on BOTH server and browser: the server simulates with it,
// the browser builds the 3D model from the same data and works out where the moving obstacles are.
//
// Axes: x to the right on screen, z towards the viewer, y up. Holes are wide rather than deep, so a whole hole fits a TV.
//
// A hole is a list of rectangular floor pieces { x, z, w, d, y, y2?, dir? }: with y2 the floor slopes from y to y2 along dir ('x' | 'z').
// Walls appear by themselves along every edge that borders on nothing, except the sides named in `open` ('n','e','s','w'; n = far side).
//   bumps    round hills (h > 0) or hollows (h < 0) added on top of the floor
//   zones    { type: 'sand' | 'ice' | 'boost', x, z, w, d, ax?, az? }
//   spinners rotating arms, sliders moving blocks, posts bouncy mushrooms, walls extra walls [x1, z1, x2, z2]

export const R = 0.46; //      ball radius
export const CUP_R = 0.78;
export const MAX_SPEED = 23; // full power
const G = 20;
const STEP = 1 / 240;
const WALL_T = 0.16; //        half thickness
export const WALL_H = 0.6;
const FALL_Y = -7;
const CAPTURE_SPEED = 9.5;
const FRICTION = { grass: 2.1, sand: 11, ice: 0.25, boost: 1 };

export const HOLES = [
  { name: 'First Banana', par: 2, tee: [2.6, 7], cup: [28.5, 7], pieces: [{ x: 0, z: 3, w: 32, d: 8 }], bumps: [{ x: 15, z: 7, r: 3.2, h: 0.75 }], posts: [{ x: 22, z: 4.6, r: 0.6 }, { x: 22, z: 9.4, r: 0.6 }] },
  { name: 'Around the Bend', par: 3, tee: [2.6, 13], cup: [30, 3],
    pieces: [{ x: 0, z: 10, w: 24, d: 6 }, { x: 18, z: 0, w: 6, d: 10 }, { x: 24, z: 0, w: 9, d: 6 }],
    walls: [[21.5, 16, 24, 13.5]], zones: [{ type: 'sand', x: 25, z: 3.6, w: 3, d: 2.4 }] },
  { name: 'Treehouse', par: 3, tee: [2.6, 7], cup: [27.5, 4.6],
    pieces: [{ x: 0, z: 2, w: 10, d: 10 }, { x: 10, z: 4, w: 6, d: 6, y: 0, y2: 2, dir: 'x' }, { x: 16, z: 1, w: 15, d: 12, y: 2 }],
    bumps: [{ x: 22, z: 8.5, r: 3, h: 0.8 }], posts: [{ x: 24, z: 5, r: 0.7 }] },
  { name: 'Leap of Faith', leap: true, par: 3, tee: [2.6, 5.5], cup: [29.5, 6],
    pieces: [{ x: 0, z: 1, w: 12, d: 9 }, { x: 12, z: 2.5, w: 4, d: 6, y: 0, y2: 1.3, dir: 'x', open: 'e' }, { x: 20.5, z: 1, w: 12, d: 15, open: 'w' }, { x: 5, z: 12.5, w: 15.5, d: 3.5 }, { x: 5, z: 10, w: 4, d: 2.5 }],
    zones: [{ type: 'boost', x: 8.5, z: 3.5, w: 2.6, d: 4, ax: 1 }] },
  { name: 'Twin Windmills', par: 3, tee: [2.6, 7], cup: [30, 7],
    pieces: [{ x: 0, z: 2, w: 33, d: 10 }], spinners: [{ x: 12, z: 7, len: 4.1, speed: 1.3 }, { x: 22, z: 7, len: 4.1, speed: -1.7 }] },
  { name: 'Beach Day', par: 4, tee: [2.6, 3.2], cup: [29.6, 12.6],
    pieces: [{ x: 0, z: 0, w: 33, d: 16 }],
    zones: [{ type: 'sand', x: 7, z: 5, w: 6, d: 11 }, { type: 'sand', x: 17, z: 0, w: 5, d: 9 }, { type: 'sand', x: 24.5, z: 12, w: 2.5, d: 4 }],
    posts: [{ x: 15, z: 8, r: 0.8 }, { x: 24.5, z: 9, r: 0.8 }, { x: 15, z: 13, r: 0.6 }], bumps: [{ x: 14.5, z: 3.5, r: 2.5, h: 0.6 }] },
  { name: 'Slippery Peel', par: 4, tee: [2.6, 3], cup: [3, 13],
    pieces: [{ x: 0, z: 0, w: 32, d: 6 }, { x: 26, z: 6, w: 6, d: 4 }, { x: 0, z: 10, w: 32, d: 6 }],
    zones: [{ type: 'ice', x: 8, z: 0, w: 16, d: 6 }, { type: 'boost', x: 20, z: 11, w: 2.5, d: 4, ax: -1 }],
    walls: [[29, 0, 32, 3], [32, 13, 29, 16]], posts: [{ x: 13, z: 11.6, r: 0.6 }, { x: 13, z: 14.4, r: 0.6 }] },
  { name: 'Rush Hour', par: 3, tee: [2.6, 7], cup: [31, 7],
    pieces: [{ x: 0, z: 2, w: 34, d: 10 }],
    sliders: [{ x: 10, z: 7, w: 1.4, d: 3.6, dz: 3, period: 3.6 }, { x: 17, z: 7, w: 1.4, d: 3.6, dz: 3, period: 3, phase: 0.5 }, { x: 24, z: 7, w: 1.4, d: 3.6, dz: 3, period: 2.5 }] },
  { name: 'Mount Banana', par: 3, tee: [2.6, 8], cup: [25, 8],
    pieces: [{ x: 0, z: 0, w: 34, d: 16 }], bumps: [{ x: 25, z: 8, r: 7, h: 2.6 }, { x: 25, z: 8, r: 2.6, h: -1.3 }],
    zones: [{ type: 'boost', x: 12, z: 2, w: 3, d: 3, ax: 0.8, az: 0.35 }], posts: [{ x: 14, z: 8, r: 0.8 }, { x: 12, z: 12.5, r: 0.8 }] },
];
/** Which holes a short game uses: a mix of easy and spectacular ones. */
export const TOURS = { 3: [0, 3, 8], 6: [0, 1, 3, 4, 6, 8], 9: [0, 1, 2, 3, 4, 5, 6, 7, 8] };

const pieceY = (p, x, z) => {
  const y = p.y ?? 0;
  if (p.y2 === undefined) return y;
  const k = p.dir === 'z' ? (z - p.z) / p.d : (x - p.x) / p.w;
  return y + (p.y2 - y) * Math.max(0, Math.min(1, k));
};
const inside = (p, x, z, m = 0) => x >= p.x - m && x <= p.x + p.w + m && z >= p.z - m && z <= p.z + p.d + m;
export const bumpY = (hole, x, z) => {
  let y = 0;
  for (const b of hole.bumps ?? []) {
    const d = Math.hypot(x - b.x, z - b.z) / b.r;
    if (d < 1) y += b.h * (0.5 + 0.5 * Math.cos(Math.PI * d));
  }
  return y;
};

/** Height of the highest floor at (x, z) that is not above `max`; null over nothing. */
export function floorAt(hole, x, z, max = Infinity) {
  let best = null;
  for (const p of hole.pieces) {
    if (!inside(p, x, z)) continue;
    const y = pieceY(p, x, z);
    if (y <= max && (best === null || y > best)) best = y;
  }
  return best === null ? null : best + bumpY(hole, x, z);
}

/** Walls of a hole: [{ x1, z1, x2, z2, y1, y2 (floor height at both ends), h, cliff? }]. Worked out once per hole. */
export function wallsOf(hole) {
  if (hole._walls) return hole._walls;
  const out = [];
  const S = 0.5;
  const EDGES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
  for (const p of hole.pieces) {
    for (const [side, [ox, oz]] of Object.entries(EDGES)) {
      const alongX = oz !== 0;
      const len = alongX ? p.w : p.d;
      const at = (s) => (alongX ? [p.x + s, oz < 0 ? p.z : p.z + p.d] : [ox < 0 ? p.x : p.x + p.w, p.z + s]);
      let run = null;
      const flush = () => {
        if (run) out.push(run);
        run = null;
      };
      for (let s = 0; s < len - 1e-6; s += S) {
        const e = Math.min(len, s + S);
        const [mx, mz] = at((s + e) / 2);
        const mine = pieceY(p, mx, mz);
        let kind = p.open?.includes(side) ? null : 'wall';
        let top = 0;
        for (const q of hole.pieces) {
          if (q === p || !inside(q, mx + ox * 0.05, mz + oz * 0.05)) continue;
          const y = pieceY(q, mx, mz);
          if (y > mine + 0.3) { kind = 'cliff'; top = y - mine; break; } // the side of a higher floor
          kind = null; // level with it, or a drop: nothing in the way
        }
        if (!kind || (run && run.cliff !== (kind === 'cliff'))) flush();
        if (!kind) continue;
        const [ex, ez] = at(e);
        if (!run) {
          const [sx, sz] = at(s);
          run = { x1: sx, z1: sz, y1: pieceY(p, sx, sz), cliff: kind === 'cliff', h: kind === 'cliff' ? top : WALL_H };
        }
        run.x2 = ex;
        run.z2 = ez;
        run.y2 = pieceY(p, ex, ez);
      }
      flush();
    }
  }
  for (const [x1, z1, x2, z2] of hole.walls ?? []) {
    out.push({ x1, z1, x2, z2, y1: floorAt(hole, x1, z1) ?? 0, y2: floorAt(hole, x2, z2) ?? 0, h: WALL_H, cliff: false });
  }
  Object.defineProperty(hole, '_walls', { value: out });
  return out;
}

export const spinnerAngle = (s, t) => (s.phase ?? 0) + s.speed * t;
export const sliderPos = (s, t) => {
  const k = Math.sin(((t / s.period) + (s.phase ?? 0)) * Math.PI * 2);
  return { x: s.x + (s.dx ?? 0) * k, z: s.z + (s.dz ?? 0) * k };
};
const zoneAt = (hole, x, z) => (hole.zones ?? []).find((q) => inside(q, x, z));

export const teeBall = (hole) => makeBall(hole, hole.tee[0], hole.tee[1]);
export const makeBall = (hole, x, z) => ({ x, z, y: (floorAt(hole, x, z) ?? 0) + R, vx: 0, vy: 0, vz: 0, still: 0, moving: false });

export function shoot(ball, angle, power) {
  const v = MAX_SPEED * power;
  ball.vx = Math.cos(angle) * v;
  ball.vz = Math.sin(angle) * v;
  ball.vy = 0;
  ball.still = 0;
  ball.moving = true;
}

/** Pushes a ball out of something and bounces it. (nx, nz) points at the ball; (wx, wz) is the speed of the surface. */
function bounce(b, nx, nz, depth, e, wx = 0, wz = 0) {
  b.x += nx * depth;
  b.z += nz * depth;
  const vn = (b.vx - wx) * nx + (b.vz - wz) * nz;
  if (vn >= 0) return 0;
  b.vx -= (1 + e) * vn * nx;
  b.vz -= (1 + e) * vn * nz;
  if (-vn > 0.3) { b.moving = true; b.still = 0; }
  return -vn;
}
function hitSegment(b, x1, z1, x2, z2, thick, e, vel) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const k = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.z - z1) * dz) / (dx * dx + dz * dz || 1)));
  const px = x1 + dx * k;
  const pz = z1 + dz * k;
  const d = Math.hypot(b.x - px, b.z - pz);
  if (d >= R + thick || d < 1e-6) return { k, hit: 0 };
  const [wx, wz] = vel ? vel(px, pz) : [0, 0];
  return { k, hit: bounce(b, (b.x - px) / d, (b.z - pz) / d, R + thick - d, e, wx, wz) };
}

/**
 * One fixed step of one ball. @returns {'cup' | 'fall' | null}
 * `t` is the hole clock (moving obstacles are a function of it). `ev(kind, strength)` reports what to make a sound of.
 */
export function stepBall(hole, b, t, ev) {
  const [cx, cz] = hole.cup;
  let onIt = false;
  let slope = 0;
  let mu = FRICTION.grass;
  if (b.moving) {
    b.vy -= G * STEP;
    b.x += b.vx * STEP;
    b.y += b.vy * STEP;
    b.z += b.vz * STEP;
    const g = floorAt(hole, b.x, b.z, b.y - R + 0.45);
    if (g !== null && b.y <= g + R + 0.015) {
      onIt = true;
      const e = 0.02;
      const hx = ((floorAt(hole, b.x + e, b.z, g + 0.3) ?? g) - (floorAt(hole, b.x - e, b.z, g + 0.3) ?? g)) / (2 * e);
      const hz = ((floorAt(hole, b.x, b.z + e, g + 0.3) ?? g) - (floorAt(hole, b.x, b.z - e, g + 0.3) ?? g)) / (2 * e);
      const steep = Math.abs(hx) < 2 && Math.abs(hz) < 2;
      const n = steep ? 1 / Math.hypot(hx, 1, hz) : 1;
      const nx = steep ? -hx * n : 0;
      const nz = steep ? -hz * n : 0;
      b.y = Math.max(b.y, g + R);
      const vn = b.vx * nx + b.vy * n + b.vz * nz;
      if (vn < 0) {
        const k = 1 + (vn < -2.5 ? 0.35 : 0);
        if (vn < -2.5) ev?.('land', -vn);
        b.vx -= k * vn * nx;
        b.vy -= k * vn * n;
        b.vz -= k * vn * nz;
      }
      slope = G * Math.hypot(nx, nz);
      const zone = zoneAt(hole, b.x, b.z);
      if (zone) mu = FRICTION[zone.type];
      if (zone?.type === 'boost') {
        b.vx += (zone.ax ?? 0) * 34 * STEP;
        b.vz += (zone.az ?? 0) * 34 * STEP;
      }
      const v = Math.hypot(b.vx, b.vy, b.vz);
      if (v > 0) {
        const k = Math.max(0, v - (mu + 0.22 * v) * STEP) / v;
        b.vx *= k;
        b.vy *= k;
        b.vz *= k;
      }
    }
    if (b.y < FALL_Y) return 'fall';
  }

  for (const w of wallsOf(hole)) {
    const lo = Math.min(w.x1, w.x2) - 1;
    if (b.x < lo || b.x > Math.max(w.x1, w.x2) + 1 || b.z < Math.min(w.z1, w.z2) - 1 || b.z > Math.max(w.z1, w.z2) + 1) continue;
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const k = Math.max(0, Math.min(1, ((b.x - w.x1) * dx + (b.z - w.z1) * dz) / (dx * dx + dz * dz)));
    const base = w.y1 + (w.y2 - w.y1) * k;
    if (b.y - R * 0.6 > base + w.h || b.y + R < base - 0.2) continue; // over it, or below the course
    const hit = hitSegment(b, w.x1, w.z1, w.x2, w.z2, w.cliff ? 0.01 : WALL_T, 0.78).hit;
    if (hit > 1) ev?.('wall', hit);
  }
  for (const p of hole.posts ?? []) {
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d >= R + p.r || b.y > (floorAt(hole, p.x, p.z) ?? 0) + 1.6) continue;
    const hit = bounce(b, (b.x - p.x) / d, (b.z - p.z) / d, R + p.r - d, 1.05);
    if (hit > 0.5) ev?.('post', hit);
  }
  for (const s of hole.spinners ?? []) {
    if (Math.hypot(b.x - s.x, b.z - s.z) > s.len + 1) continue;
    const a = spinnerAngle(s, t);
    const ex = Math.cos(a) * s.len;
    const ez = Math.sin(a) * s.len;
    const { hit } = hitSegment(b, s.x - ex, s.z - ez, s.x + ex, s.z + ez, 0.28, 0.6, (px, pz) => [-(pz - s.z) * s.speed, (px - s.x) * s.speed]);
    if (hit > 0.8) ev?.('wall', hit);
  }
  for (const s of hole.sliders ?? []) {
    const p = sliderPos(s, t);
    const q = sliderPos(s, t + STEP);
    const ox = Math.max(p.x - s.w / 2, Math.min(p.x + s.w / 2, b.x));
    const oz = Math.max(p.z - s.d / 2, Math.min(p.z + s.d / 2, b.z));
    let nx = b.x - ox;
    let nz = b.z - oz;
    let d = Math.hypot(nx, nz);
    if (d >= R) continue;
    if (d < 1e-6) { nx = b.x < p.x ? -1 : 1; nz = 0; d = 1e-6; } else { nx /= d; nz /= d; }
    const hit = bounce(b, nx, nz, R - d, 0.6, (q.x - p.x) / STEP, (q.z - p.z) / STEP);
    if (hit > 0.8) ev?.('wall', hit);
  }

  if (!b.moving) return null;
  const cd = Math.hypot(b.x - cx, b.z - cz);
  const speed = Math.hypot(b.vx, b.vz);
  if (onIt && cd < CUP_R && speed < CAPTURE_SPEED) return 'cup';
  if (onIt && cd < CUP_R + 0.45 && speed < 5) { // the edge of the cup leans inwards a little
    b.vx -= ((b.x - cx) / cd) * 9 * STEP;
    b.vz -= ((b.z - cz) / cd) * 9 * STEP;
  }
  b.still = onIt && speed < 0.22 && slope < mu + 0.4 ? b.still + STEP : 0;
  if (b.still > 0.18) {
    b.vx = b.vy = b.vz = 0;
    b.moving = false;
  }
  return null;
}

/** Two monkeys meeting: equal weights, slightly bouncy. @returns the strength of the bump (0 = none) */
export function collideBalls(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dy, dz);
  if (d >= 2 * R || d < 1e-6) return 0;
  const nx = dx / d;
  const nz = dz / d;
  const push = (2 * R - d) / 2;
  a.x -= nx * push; a.z -= nz * push;
  b.x += nx * push; b.z += nz * push;
  const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (vn >= 0) return 0;
  const j = -vn * 0.96;
  a.vx -= j * nx; a.vz -= j * nz;
  b.vx += j * nx; b.vz += j * nz;
  if (-vn > 0.2) { a.moving = b.moving = true; a.still = b.still = 0; }
  return -vn;
}

// ── distances, for the bots ──
/** Rolling distance from any place to the cup, on a grid. Crossing a gap is only an idea on holes marked `leap`. */
export function distanceField(hole) {
  if (hole._field) return hole._field;
  const C = 0.5;
  const maxX = Math.max(...hole.pieces.map((p) => p.x + p.w));
  const maxZ = Math.max(...hole.pieces.map((p) => p.z + p.d));
  const w = Math.ceil(maxX / C);
  const h = Math.ceil(maxZ / C);
  const cost = new Float64Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + 0.5) * C;
    const z = (j + 0.5) * C;
    const y = floorAt(hole, x, z);
    const type = zoneAt(hole, x, z)?.type;
    cost[j * w + i] = y === null ? (hole.leap ? 5 : 60) : type === 'sand' ? 2.2 : 1;
  }
  const dist = new Float64Array(w * h).fill(Infinity);
  const start = Math.floor(hole.cup[1] / C) * w + Math.floor(hole.cup[0] / C);
  dist[start] = 0;
  let open = [start];
  while (open.length) { // small grid: a simple relaxation is quick enough
    const next = [];
    for (const c of open) {
      const ci = c % w;
      const cj = (c - ci) / w;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        const j = cj + dj;
        if ((!di && !dj) || i < 0 || j < 0 || i >= w || j >= h) continue;
        const n = j * w + i;
        const d = dist[c] + C * Math.hypot(di, dj) * cost[n];
        if (d < dist[n] - 1e-9) { dist[n] = d; next.push(n); }
      }
    }
    open = next;
  }
  const field = (x, z) => dist[Math.max(0, Math.min(h - 1, Math.floor(z / C))) * w + Math.max(0, Math.min(w - 1, Math.floor(x / C)))];
  Object.defineProperty(hole, '_field', { value: field });
  return field;
}

/** The direction a golfer would face from (x, z): towards the shortest way to the cup, looking a few metres ahead. */
export function facing(hole, x, z) {
  const field = distanceField(hole);
  let best = Infinity;
  let angle = Math.atan2(hole.cup[1] - z, hole.cup[0] - x);
  const reach = Math.min(7, Math.hypot(hole.cup[0] - x, hole.cup[1] - z));
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const px = x + Math.cos(a) * reach;
    const pz = z + Math.sin(a) * reach;
    if (floorAt(hole, px, pz) === null) continue;
    if (field(px, pz) < best - 0.3) { best = field(px, pz); angle = a; }
  }
  const direct = Math.atan2(hole.cup[1] - z, hole.cup[0] - x);
  const off = Math.atan2(Math.sin(angle - direct), Math.cos(angle - direct));
  return Math.abs(off) < 0.3 ? direct : angle; // nearly straight at it anyway: then exactly at it
}

/** Plays a shot in a copy of the world. Lower is better; 0 = in the cup. */
export function rateShot(hole, ball, angle, power, t) {
  const b = { ...ball };
  shoot(b, angle, power);
  for (let i = 0; i < 240 * 9 && b.moving; i++) {
    const r = stepBall(hole, b, t + i * STEP);
    if (r === 'cup') return 0;
    if (r === 'fall') return 500;
  }
  return 1 + distanceField(hole)(b.x, b.z);
}
export { STEP };
