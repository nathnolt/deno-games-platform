// Runs on BOTH server and browser.
import { COLORS, COLOR_NAMES } from '../golf/shared.js';
export { COLORS };

/**
 * The worlds. gravity: 1 = normal. fluid: what is at the bottom. rise: how fast it comes up once it starts (per turn), from: after how many
 * rounds. slip: 0..1, how far monkeys slide after being hit. shape: see makeWorld().
 */
export const WORLDS = [
  { id: 'jungle', name: 'Jungle Island', shape: 'island', gravity: 1, fluid: 'water', from: 7, rise: 1.6, slip: 0 },
  { id: 'canyon', name: 'Red Canyon', shape: 'canyon', gravity: 1, fluid: 'water', from: 7, rise: 1.6, slip: 0 },
  { id: 'ice', name: 'Frozen Peaks', shape: 'peaks', gravity: 1, fluid: 'water', from: 7, rise: 1.4, slip: 0.9 },
  { id: 'volcano', name: 'Volcano', shape: 'volcano', gravity: 1, fluid: 'lava', from: 2, rise: 1.1, slip: 0 },
  { id: 'moon', name: 'Moon Rock', shape: 'moon', gravity: 0.45, fluid: 'void', from: 8, rise: 1.4, slip: 0.3, air: 0 },
  { id: 'cave', name: 'Crystal Cave', shape: 'cave', gravity: 1, fluid: 'water', from: 7, rise: 1.4, slip: 0, air: 0 },
];

/**
 * The weapons. use: how it is fired
 *   'power'   aim, hold to charge, let go         'aim'     aim, tap
 *   'here'    tap                                  'target'  move the cross, tap
 * tool: using it does not end the turn. wind: the wind pushes it. ammo per player (Infinity = always there).
 */
export const WEAPONS = [
  { id: 'coconut', name: 'Coconut', use: 'power', ammo: Infinity, blast: 4.2, damage: 48, wind: true, tip: 'Explodes where it lands' },
  { id: 'pineapple', name: 'Pineapple', use: 'power', ammo: 5, blast: 5, damage: 60, fuse: 3, bounce: 0.5, tip: 'Bounces, explodes after 3 seconds' },
  { id: 'bananas', name: 'Banana bunch', use: 'power', ammo: 2, blast: 2.6, damage: 22, wind: true, split: 5, tip: 'Splits into five' },
  { id: 'nuts', name: 'Nut blaster', use: 'aim', ammo: 3, blast: 1.7, damage: 27, shots: 2, tip: 'Straight line, two shots' },
  { id: 'club', name: 'Palm club', use: 'aim', ammo: 3, damage: 28, tip: 'Hits whoever stands next to you, far away' },
  { id: 'melon', name: 'Rolling melon', use: 'power', ammo: 2, blast: 5.6, damage: 65, fuse: 5, bounce: 0.25, rolls: true, tip: 'Rolls downhill until it hits somebody' },
  { id: 'bees', name: 'Angry bees', use: 'power', ammo: 2, blast: 3, damage: 38, homing: true, tip: 'Look for the nearest enemy' },
  { id: 'durian', name: 'Stink durian', use: 'here', ammo: 1, blast: 8.2, damage: 85, fuse: 4, bounce: 0, tip: 'Drop it and run' },
  { id: 'parrots', name: 'Parrot squad', use: 'target', ammo: 1, blast: 3.2, damage: 32, tip: 'Five coconuts from above' },
  { id: 'mole', name: 'Mole', use: 'aim', ammo: 3, tool: true, tip: 'Digs a tunnel. You can still shoot' },
  { id: 'hat', name: 'Propeller hat', use: 'here', ammo: 2, tool: true, tip: 'Hold Jump to fly. You can still shoot' },
  { id: 'mango', name: 'Magic mango', use: 'target', ammo: 1, tip: 'Takes you to the cross' },
];
export const CLASSIC = ['coconut', 'pineapple', 'bananas'];

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'mortars',
  name: 'Monkey Mortars',
  description: `Rival monkeys on a crumbling world. ${WORLDS.length} worlds, ${WEAPONS.length} silly weapons, crates from the sky. Last player standing wins.`,
  minPlayers: 2,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'Left: walk. Right: jump, or go to Fire mode. There the left arrows aim, the small arrows on the right change the weapon, and you hold Fire for power. Back lets you walk again.', botSeats: 3 },
  settings: [
    { type: 'select', key: 'world', label: 'World', default: 'random', options: [{ value: 'random', label: 'Surprise me' }, ...WORLDS.map((w) => ({ value: w.id, label: w.name }))] },
    { type: 'select', key: 'arsenal', label: 'Weapons', default: 'all', options: [{ value: 'all', label: 'Everything' }, { value: 'classic', label: 'Only three' }, { value: 'mad', label: 'Everything, unlimited' }] },
    { type: 'select', key: 'monkeys', label: 'Monkeys per player', default: 'auto', options: [{ value: 'auto', label: 'Automatic' }, { value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }] },
    { type: 'select', key: 'health', label: 'Health', default: '100', options: [{ value: '50', label: '50 (quick)' }, { value: '100', label: '100' }, { value: '150', label: '150' }] },
    { type: 'boolean', key: 'crates', label: 'Crates', default: true },
    { type: 'number', key: 'turnTime', label: 'Seconds per turn', min: 10, max: 60, step: 5, default: 35 },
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
export const MR = 1.35; //     monkey radius
export const G = 22;
export const MAX_SHOT = 47;
export const WATER = 3.2;
export const CHARGE = 1.25; // seconds to full power

// ── value noise with whole-number hashing, so every browser and the server build exactly the same world ──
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
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** @returns {Uint8Array} GW * GH cells, row 0 at the bottom; 1 = ground */
export function makeWorld(seed, shape = 'island') {
  const map = new Uint8Array(GW * GH);
  const n = (k, x) => noise1(seed + k, x);
  const bites = Array.from({ length: 9 }, (_, i) => [8 + hash(seed + 50, i) * (WW - 16), 13 + hash(seed + 51, i) * 13, 2.4 + hash(seed + 52, i) * 3.2]);
  const peak = 40 + hash(seed + 60, 1) * 16; // the volcano's middle
  for (let i = 0; i < GW; i++) {
    const x = (i + 0.5) * CELL;
    const shore = clamp01(Math.min(x - 5, WW - 5 - x) / 9);
    let top = 0;
    if (shore > 0 || shape === 'cave') {
      if (shape === 'canyon') { // flat-topped rocks with narrow gorges
        const q = n(0, x / 11) * 4.4;
        const f = Math.floor(q);
        top = 7 + (f + smooth(clamp01((q - f - 0.72) / 0.28))) * 6.6 + n(2, x / 3) * 1.1;
        if (n(4, x / 5.5) > 0.8) top = Math.min(top, 7);
      } else if (shape === 'peaks') {
        const r = 1 - Math.abs(n(0, x / 9) * 2 - 1);
        top = 9 + r * r * 25 + n(1, x / 21) * 7 + n(2, x / 2.4) * 1.2;
      } else if (shape === 'volcano') {
        const d = Math.abs(x - peak);
        top = 9 + 31 * Math.pow(clamp01(1 - d / 44), 1.7) + n(1, x / 5) * 4.5 + n(2, x / 2.2);
        if (d < 5) top -= (5 - d) * 2.6;
      } else if (shape === 'moon') top = 15 + 9 * n(0, x / 19) + 3 * n(1, x / 7) + 0.6 * n(2, x / 2);
      else if (shape === 'cave') top = 9 + 12 * n(0, x / 14) + 6 * n(1, x / 5) + n(2, x / 2.2);
      else top = 13 + 15 * n(0, x / 17) + 7 * n(1, x / 7) + 1.6 * n(2, x / 2.6);
      top *= shape === 'cave' ? 1 : smooth(shore);
    }
    const roof = shape === 'cave' ? 45 - 8 * n(7, x / 10) - 5 * n(8, x / 3.6) : Infinity;
    for (let j = 0; j < GH; j++) {
      const y = (j + 0.5) * CELL;
      let solid = y < top;
      if (shape === 'cave') {
        solid = solid || y > roof || x < 2.5 + 2 * n(9, y / 4) || x > WW - 2.5 - 2 * n(10, y / 4);
        if (!solid && y > top + 7 && y < roof - 6 && noise2(seed + 4, x / 9, y / 3.2) > 0.76) solid = true; // ledges
      } else if (shape === 'moon') {
        for (const [bx, by, r] of bites) if (Math.hypot(x - bx, y - by - 7) < r) solid = false;
        if (!solid && y > 28 && y < 46 && shore > 0.6 && noise2(seed + 4, x / 7, y / 4) > 0.77) solid = true; // rocks in the sky
      } else {
        if (solid && y > 7 && y < top - 1.5 && noise2(seed + 3, x / 9, y / 6) > (shape === 'peaks' ? 0.76 : 0.7) + Math.max(0, 12 - y) * 0.05) solid = false; // caves
        if (!solid && y > 27 && y < 41 && shore > 0.9 && noise2(seed + 4, x / 11, y / 3.4) > (shape === 'volcano' ? 0.86 : 0.79)) solid = true; // floating rocks
      }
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
