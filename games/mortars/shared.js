// Runs on BOTH server and browser.
import { COLORS, COLOR_NAMES } from '../golf/shared.js';
export { COLORS };

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'mortars',
  name: 'Monkey Mortars',
  description: 'Rival monkeys on one crumbling island. Walk, aim, fire, and mind the wind. Last player standing wins.',
  minPlayers: 2,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'Left side: slide to walk, flick up to jump. Right side: pull back and let go to fire, tap to change weapon.', botSeats: 3 },
  settings: [
    { type: 'select', key: 'monkeys', label: 'Monkeys per player', default: 'auto', options: [{ value: 'auto', label: 'Automatic' }, { value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }] },
    { type: 'number', key: 'turnTime', label: 'Seconds per turn', min: 10, max: 60, step: 5, default: 30 },
    { type: 'select', key: 'wind', label: 'Wind', default: 'normal', options: [{ value: 'none', label: 'None' }, { value: 'normal', label: 'Normal' }, { value: 'storm', label: 'Storm' }] },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};

// World units: 96 x 54 (16:9), y up. The ground is a bitmap of quarter-unit cells.
export const WW = 96;
export const WH = 54;
export const CELL = 0.25;
export const GW = WW / CELL;
export const GH = WH / CELL;
export const MR = 1.35; //      monkey radius
export const G = 22;
export const MAX_SHOT = 47;
export const WATER = 3.2;
export const WEAPONS = [
  { id: 'coconut', name: 'Coconut', ammo: Infinity, blast: 4.2, damage: 48, wind: true },
  { id: 'pineapple', name: 'Pineapple', ammo: 4, blast: 5, damage: 60, fuse: 3 }, // bounces
  { id: 'bananas', name: 'Banana bunch', ammo: 2, blast: 2.6, damage: 22, wind: true, split: 5 },
];

// ── the island: value noise with whole-number hashing, so every browser and the server build exactly the same one ──
const hash = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const smooth = (t) => t * t * (3 - 2 * t);
const noise1 = (seed, x) => {
  const i = Math.floor(x);
  const a = hash(seed, i);
  return a + (hash(seed, i + 1) - a) * smooth(x - i);
};
const noise2 = (seed, x, y) => {
  const j = Math.floor(y);
  const a = noise1(seed + j * 7919, x);
  return a + (noise1(seed + (j + 1) * 7919, x) - a) * smooth(y - j);
};

/** @returns {Uint8Array} GW * GH cells, row 0 at the bottom; 1 = ground */
export function makeIsland(seed) {
  const map = new Uint8Array(GW * GH);
  for (let i = 0; i < GW; i++) {
    const x = (i + 0.5) * CELL;
    const edge = Math.min(1, Math.min(x - 5, WW - 5 - x) / 9); // the shores
    const top = edge <= 0 ? 0 : smooth(edge) * (13 + 15 * noise1(seed, x / 17) + 7 * noise1(seed + 1, x / 7) + 1.6 * noise1(seed + 2, x / 2.6));
    for (let j = 0; j < GH; j++) {
      const y = (j + 0.5) * CELL;
      let solid = y < top;
      if (solid && y > 7 && y < top - 1.5 && noise2(seed + 3, x / 9, y / 6) > 0.7 + Math.max(0, 12 - y) * 0.05) solid = false; // caves
      if (!solid && y > 27 && y < 41 && edge > 0.9 && noise2(seed + 4, x / 11, y / 3.4) > 0.79) solid = true; // floating rocks
      if (solid) map[j * GW + i] = 1;
    }
  }
  return map;
}
export const solidAt = (map, x, y) => {
  const i = Math.floor(x / CELL);
  const j = Math.floor(y / CELL);
  return i >= 0 && i < GW && j >= 0 && j < GH && map[j * GW + i] === 1;
};
export function carve(map, x, y, r) {
  for (let j = Math.max(0, Math.floor((y - r) / CELL)); j <= Math.min(GH - 1, (y + r) / CELL); j++) {
    for (let i = Math.max(0, Math.floor((x - r) / CELL)); i <= Math.min(GW - 1, (x + r) / CELL); i++) {
      if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - y) < r) map[j * GW + i] = 0;
    }
  }
}
