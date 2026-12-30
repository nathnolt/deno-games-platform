// The holes, and the physics of a ball on them. Runs on BOTH server and browser: the server simulates with it,
// the browser builds the 3D model from the same data and works out where the moving obstacles are.
//
// Axes: x to the right on screen, z towards the viewer, y up. Holes are wide rather than deep, so a whole hole fits a TV.
//
// A hole is a list of rectangular floor pieces { x, z, w, d, y, y2?, dir? }: with y2 the floor slopes from y to y2 along dir ('x' | 'z').
// Walls appear by themselves along every edge that borders on nothing, except the sides named in `open` ('n','e','s','w'; n = far side).
//   bumps    round hills (h > 0) or hollows (h < 0) added on top of the floor
//   zones    { type: 'sand' | 'ice' | 'boost' | 'wind' | 'lava', x, z, w, d, ax?, az? } (lava counts as falling off)
//   jets     { x, z, r, up, period?, phase? }: throws a ball up; with a period it is a geyser that is on a third of the time
//   portals  { a: [x, z], b: [x, z] }: in at a, out at b, just as fast
// `world` decides about gravity and how far a ball rolls, and about the looks.
//   spinners rotating arms, sliders moving blocks, posts bouncy mushrooms, walls extra walls [x1, z1, x2, z2]

import { FROST2, ISLANDS2, MOON2, VOLCANO2 } from './holes2.js';

export const R = 0.46; //      ball radius
export const CUP_R = 0.78;
export const MAX_SPEED = 23; // full power
const STEP = 1 / 240;
const WALL_T = 0.16; //        half thickness
export const WALL_H = 0.6;
const FALL_Y = -7;
const CAPTURE_SPEED = 7.5;
const FRICTION = { grass: 2.1, sand: 11, ice: 0.25, boost: 1 };
/** g = gravity, grass = how much the ground slows a ball down */
export const WORLDS = {
  islands: { name: 'Banana Islands', g: 20, grass: 2.1 },
  frost: { name: 'Frostbite Peaks', g: 20, grass: 1.5 },
  volcano: { name: 'Lava Links', g: 20, grass: 2.3 },
  moon: { name: 'Moon Greens', g: 7, grass: 1.7 },
};
export const worldOf = (hole) => WORLDS[hole.world ?? 'islands'];

const ISLANDS = [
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
const FROST = [
  { name: 'First Frost', par: 2, tee: [2.6, 7], cup: [29.5, 7], pieces: [{ x: 0, z: 2.5, w: 33, d: 9 }],
    zones: [{ type: 'ice', x: 9, z: 2.5, w: 11, d: 9 }], posts: [{ x: 21, z: 5, r: 0.8 }, { x: 21, z: 9, r: 0.8 }] },
  { name: 'Frozen Lake', par: 3, tee: [2.6, 3.2], cup: [30, 12.6], pieces: [{ x: 0, z: 0, w: 33, d: 16 }],
    zones: [{ type: 'ice', x: 7, z: 0, w: 18, d: 16 }], posts: [{ x: 11, z: 6, r: 0.8 }, { x: 15, z: 11, r: 0.8 }, { x: 19, z: 4.6, r: 0.8 }, { x: 22, z: 9.6, r: 0.8 }, { x: 28, z: 9, r: 0.7 }] },
  { name: 'Ski Jump', leap: true, par: 3, tee: [2.6, 7], cup: [31, 7],
    pieces: [{ x: 0, z: 3, w: 9, d: 8, y: 3 }, { x: 9, z: 3, w: 6, d: 8, y: 3, y2: 0, dir: 'x' }, { x: 15, z: 3, w: 4, d: 8, y: 0, y2: 1.3, dir: 'x', open: 'e' }, { x: 23, z: 0, w: 11, d: 14, open: 'w' }],
    zones: [{ type: 'ice', x: 9, z: 3, w: 6, d: 8 }], posts: [{ x: 28, z: 4, r: 0.7 }, { x: 28, z: 10, r: 0.7 }] },
  { name: 'Snowball Alley', par: 3, tee: [2.6, 7], cup: [31.5, 7], pieces: [{ x: 0, z: 2, w: 34, d: 10 }],
    zones: [{ type: 'ice', x: 14.5, z: 2, w: 8, d: 10 }],
    sliders: [{ x: 11, z: 7, w: 1.6, d: 3.4, dz: 3.1, period: 4.4 }, { x: 18.5, z: 7, w: 1.6, d: 3.4, dz: 3.1, period: 3.8, phase: 0.4 }, { x: 26, z: 7, w: 1.6, d: 3.4, dz: 3.1, period: 3.2, phase: 0.7 }] },
  { name: 'Blizzard', par: 3, tee: [2.6, 4], cup: [30, 4],
    pieces: [{ x: 0, z: 0, w: 8, d: 13 }, { x: 8, z: 0, w: 15, d: 13, open: 's' }, { x: 23, z: 0, w: 10, d: 13 }],
    zones: [{ type: 'wind', x: 8, z: 0, w: 15, d: 13, az: 5 }], posts: [{ x: 15.5, z: 4, r: 0.9 }, { x: 25, z: 9, r: 0.8 }] },
  { name: 'Avalanche Peak', par: 4, tee: [2.6, 8], cup: [25, 8], pieces: [{ x: 0, z: 0, w: 34, d: 16 }],
    bumps: [{ x: 25, z: 8, r: 7.5, h: 2.7 }, { x: 25, z: 8, r: 2.8, h: -1.4 }], zones: [{ type: 'ice', x: 7, z: 4, w: 5, d: 8 }],
    spinners: [{ x: 14.2, z: 8, len: 3.4, speed: 1.1 }], posts: [{ x: 14.2, z: 1.9, r: 0.8 }, { x: 14.2, z: 14.1, r: 0.8 }] },
];
const VOLCANO = [
  { name: 'Hot Feet', par: 2, tee: [2.6, 7], cup: [30, 7], pieces: [{ x: 0, z: 2, w: 33, d: 10 }],
    zones: [{ type: 'lava', x: 10, z: 2, w: 3, d: 4.4 }, { type: 'lava', x: 20, z: 7.6, w: 3, d: 4.4 }] },
  { name: 'Lava Bridge', par: 3, tee: [2.6, 7], cup: [30, 4],
    pieces: [{ x: 0, z: 2, w: 9, d: 10 }, { x: 9, z: 5.2, w: 13, d: 3.6, open: 'ns' }, { x: 22, z: 1, w: 11, d: 12 }], posts: [{ x: 26, z: 7, r: 0.8 }] },
  { name: 'Geyser Field', leap: true, par: 3, tee: [2.6, 5], cup: [30, 5], pieces: [{ x: 0, z: 0, w: 33, d: 14 }],
    zones: [{ type: 'lava', x: 14, z: 0, w: 4.5, d: 10.8 }],
    jets: [{ x: 11.8, z: 5, r: 1.5, up: 8.5, period: 3 }, { x: 11.8, z: 9, r: 1.2, up: 8.5, period: 3, phase: 0.5 }] },
  { name: 'Crater Rim', par: 3, tee: [2.6, 8], cup: [30, 8], pieces: [{ x: 0, z: 0, w: 33, d: 16 }],
    bumps: [{ x: 16, z: 8, r: 7.5, h: -1.05 }], zones: [{ type: 'lava', x: 14.2, z: 6.2, w: 3.6, d: 3.6 }], posts: [{ x: 26, z: 5.4, r: 0.8 }, { x: 26, z: 10.6, r: 0.8 }] },
  { name: 'Burning Bend', par: 4, tee: [2.6, 3], cup: [3, 13],
    pieces: [{ x: 0, z: 0, w: 32, d: 6 }, { x: 26, z: 6, w: 6, d: 4 }, { x: 0, z: 10, w: 32, d: 6 }],
    walls: [[29, 0, 32, 3], [32, 13, 29, 16]],
    zones: [{ type: 'lava', x: 12, z: 0, w: 2.4, d: 2 }, { type: 'lava', x: 20, z: 4, w: 2.4, d: 2 }, { type: 'lava', x: 13, z: 13.8, w: 3, d: 2.2 }, { type: 'boost', x: 20, z: 10.6, w: 2.5, d: 3, ax: -1 }] },
  { name: 'Heart of the Volcano', par: 4, tee: [2.6, 7.5], cup: [31, 3],
    pieces: [{ x: 0, z: 3, w: 9, d: 9, y: 3 }, { x: 9, z: 5, w: 5, d: 5, y: 3, y2: 1.5, dir: 'x' }, { x: 14, z: 1, w: 9, d: 13, y: 1.5 }, { x: 23, z: 0, w: 11, d: 15 }],
    spinners: [{ x: 18.5, z: 7.5, len: 3.6, speed: 1.2 }], zones: [{ type: 'lava', x: 26, z: 5.4, w: 5, d: 3 }] },
];
const MOON = [
  { name: 'One Small Putt', leap: true, par: 2, tee: [2.6, 7], cup: [30, 7],
    pieces: [{ x: 0, z: 3, w: 12, d: 8 }, { x: 12, z: 3, w: 3, d: 8, y: 0, y2: 0.8, dir: 'x', open: 'e' }, { x: 19.5, z: 1, w: 14, d: 12, open: 'w' }], bumps: [{ x: 30, z: 7, r: 3.5, h: -0.7 }] },
  { name: 'Crater Field', par: 3, tee: [2.6, 3.2], cup: [29, 11.5], pieces: [{ x: 0, z: 0, w: 33, d: 15 }],
    bumps: [{ x: 11, z: 4.5, r: 3.6, h: -0.9 }, { x: 18.5, z: 10, r: 4, h: -1 }, { x: 24, z: 3.6, r: 3, h: -0.8 }, { x: 29, z: 11.5, r: 3.2, h: -0.7 }, { x: 10, z: 11, r: 3, h: 0.8 }] },
  { name: 'Wormhole', par: 3, tee: [2.6, 7], cup: [30, 7],
    pieces: [{ x: 0, z: 0, w: 14, d: 14 }, { x: 20, z: 0, w: 13, d: 14 }],
    portals: [{ a: [11.5, 7], b: [22, 11.6] }, { a: [11.5, 2], b: [22, 2.6] }], posts: [{ x: 7.5, z: 7, r: 0.9 }, { x: 26, z: 9, r: 0.8 }] },
  { name: 'Trampolines', leap: true, par: 3, tee: [2.6, 7], cup: [29.5, 7],
    pieces: [{ x: 0, z: 2, w: 10, d: 10 }, { x: 10, z: 2, w: 10, d: 10, y: 1.7 }, { x: 20, z: 1, w: 13, d: 12, y: 3.4 }],
    jets: [{ x: 7.4, z: 7, r: 1.7, up: 6.6 }, { x: 17.2, z: 7, r: 1.7, up: 6.6 }] },
  { name: 'Satellites', par: 3, tee: [2.6, 7.5], cup: [30, 7.5], pieces: [{ x: 0, z: 0, w: 33, d: 15 }],
    spinners: [{ x: 11, z: 7.5, len: 5.4, speed: 0.75 }, { x: 22, z: 7.5, len: 5.4, speed: -0.95 }] },
  { name: 'The Dark Side', leap: true, par: 4, tee: [2.6, 3], cup: [29.5, 3],
    pieces: [{ x: 0, z: 0, w: 13, d: 6 }, { x: 0, z: 9, w: 11, d: 6 }, { x: 11, z: 9, w: 3, d: 6, y: 0, y2: 0.9, dir: 'x', open: 'e' }, { x: 19, z: 0, w: 14, d: 15, open: 'w' }],
    portals: [{ a: [10.8, 3], b: [2.4, 12] }], bumps: [{ x: 25, z: 9.5, r: 3, h: 0.9 }], posts: [{ x: 26, z: 4.5, r: 0.7 }] },
];
export const HOLES = [[...ISLANDS, ...ISLANDS2], [...FROST, ...FROST2], [...VOLCANO, ...VOLCANO2], [...MOON, ...MOON2]].flatMap((list, i) => list.map((h) => ({ ...h, world: Object.keys(WORLDS)[i] })));

/**
 * The holes of a game, as numbers in HOLES: `count` of them (or all there are), harder and harder. Every game picks others.
 * world: one of WORLDS, or 'tour' for all worlds in turn. The lists above go from easy to hard, so the place in the list is the difficulty.
 */
export function tourOf(world, count, rnd = Math.random) {
  const all = HOLES.map((_, i) => i);
  const lists = (WORLDS[world] ? [world] : Object.keys(WORLDS)).map((w) => all.filter((i) => HOLES[i].world === w));
  const n = Math.min(Number(count) || 9, lists.flat().length);
  const out = [];
  for (let k = 0; k < n; k++) {
    const list = lists[k % lists.length];
    const free = list.filter((i) => !out.includes(i));
    const want = Math.min(1, 0.12 + 0.88 * ((k + rnd()) / n)); // starts above the very easiest
    out.push((free.length ? free : all.filter((i) => !out.includes(i))).reduce((a, b) => (Math.abs(list.indexOf(b) / (list.length - 1) - want) < Math.abs(list.indexOf(a) / (list.length - 1) - want) ? b : a)));
  }
  return lists.length === 1 ? out.sort((a, b) => a - b) : out;
}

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
  const bump = bumpY(hole, x, z);
  for (const p of hole.pieces) {
    if (!inside(p, x, z)) continue;
    const y = pieceY(p, x, z) + bump;
    if (y <= max && (best === null || y > best)) best = y;
  }
  return best;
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

/** Is a geyser blowing at this moment? Without a period it always is (a trampoline). */
export const jetOn = (j, t) => !j.period || (((t / j.period + (j.phase ?? 0)) % 1) + 1) % 1 < 0.36;

export const isLava = (hole, x, z) => zoneAt(hole, x, z)?.type === 'lava';

export const teeBall = (hole) => makeBall(hole, hole.tee[0], hole.tee[1]);
export const makeBall = (hole, x, z) => ({ x, z, y: (floorAt(hole, x, z) ?? 0) + R, vx: 0, vy: 0, vz: 0, still: 0, moving: false });

/** loft in radians: how steeply the ball leaves; v: how hard this club hits compared with the putter. */
export const CLUBS = [
  { id: 'putter', name: 'Putter', tip: 'Rolls all the way', loft: 0, v: 1 },
  { id: 'driver', name: 'Driver', tip: 'Low and very far', loft: 0.19, v: 1.32 },
  { id: 'iron', name: 'Iron', tip: 'Over walls and gaps', loft: 0.55, v: 0.86 },
  { id: 'wedge', name: 'Wedge', tip: 'High and short', loft: 0.98, v: 0.72 },
];
/** Speed of a shot: [forwards, upwards]. In low gravity the lofted clubs hit more softly, so they reach about as far everywhere. */
export function launch(power, club = 0, g = 20) {
  const c = CLUBS[club] ?? CLUBS[0];
  const v = MAX_SPEED * power * c.v * (c.loft ? Math.sqrt(g / 20) : 1);
  return [v * Math.cos(c.loft), v * Math.sin(c.loft)];
}

export function shoot(ball, angle, power, club = 0, g = 20) {
  const [v, up] = launch(power, club, g);
  ball.vx = Math.cos(angle) * v;
  ball.vz = Math.sin(angle) * v;
  ball.vy = up;
  if (up) ball.y += 0.05;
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
  const { g: G, grass } = worldOf(hole);
  let mu = grass;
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
      if (zone?.type === 'lava') return 'fall';
      if (zone) mu = FRICTION[zone.type] ?? grass;
      if (zone?.type === 'wind') { b.vx += (zone.ax ?? 0) * STEP; b.vz += (zone.az ?? 0) * STEP; }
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
    if (onIt) {
      for (const j of hole.jets ?? []) if (Math.hypot(b.x - j.x, b.z - j.z) < j.r && jetOn(j, t)) { b.vy = j.up; b.y += 0.05; onIt = false; ev?.('hop', 9); }
      for (const p of hole.portals ?? []) {
        if (Math.hypot(b.x - p.a[0], b.z - p.a[1]) > 0.85) continue;
        [b.x, b.z] = p.b;
        b.y = floorAt(hole, b.x, b.z) + R;
        ev?.('warp', 9);
      }
    }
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
  if (b.magnet && cd < 6 && cd > 0.05) { // the magnet: pulls towards the cup and slows down what would fly past
    b.vx += (-(b.x - cx) / cd * 22 - b.vx * 1.6) * STEP;
    b.vz += (-(b.z - cz) / cd * 22 - b.vz * 1.6) * STEP;
  }
  if (onIt && cd < CUP_R && speed < CAPTURE_SPEED + (b.magnet ? 5 : 0)) return 'cup';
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
    cost[j * w + i] = y === null || type === 'lava' ? (hole.leap ? 5 : 60) : type === 'sand' ? 2.2 : 1;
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
      for (const p of hole.portals ?? []) {
        if (Math.floor(p.b[1] / C) * w + Math.floor(p.b[0] / C) !== c) continue;
        const a = Math.floor(p.a[1] / C) * w + Math.floor(p.a[0] / C);
        if (dist[c] + 1 < dist[a]) { dist[a] = dist[c] + 1; next.push(a); }
      }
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
  if (hole.leap && Math.hypot(x - hole.tee[0], z - hole.tee[1]) < 1) return 0; // straight at the jump
  const field = distanceField(hole);
  let best = Infinity;
  let angle = Math.atan2(hole.cup[1] - z, hole.cup[0] - x);
  const reach = Math.min(7, Math.hypot(hole.cup[0] - x, hole.cup[1] - z));
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const px = x + Math.cos(a) * reach;
    const pz = z + Math.sin(a) * reach;
    if (floorAt(hole, px, pz) === null) continue;
    if (!hole.leap && [0.2, 0.4, 0.6, 0.8].some((k) => floorAt(hole, x + (px - x) * k, z + (pz - z) * k) === null)) continue; // not across a gap
    if (field(px, pz) < best - 0.3) { best = field(px, pz); angle = a; }
  }
  const direct = Math.atan2(hole.cup[1] - z, hole.cup[0] - x);
  if (angle !== direct && field(x, z) > 1.5 * Math.hypot(hole.cup[0] - x, hole.cup[1] - z)) return angle; // the cup is around a corner
  const off = Math.atan2(Math.sin(angle - direct), Math.cos(angle - direct));
  return Math.abs(off) < 0.3 ? direct : angle; // nearly straight at it anyway: then exactly at it
}

/** Plays a shot in a copy of the world. Lower is better; 0 = in the cup. */
export function rateShot(hole, ball, angle, power, t, club = 0) {
  const b = { ...ball };
  shoot(b, angle, power, club, worldOf(hole).g);
  for (let i = 0; i < 240 * 9 && b.moving; i++) {
    const r = stepBall(hole, b, t + i * STEP);
    if (r === 'cup') return 0;
    if (r === 'fall') return 500;
  }
  return 1 + distanceField(hole)(b.x, b.z);
}
export { STEP };
