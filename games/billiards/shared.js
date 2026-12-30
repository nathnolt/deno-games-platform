// Runs on BOTH server and browser.
import { COLORS, COLOR_NAMES } from '../golf/shared.js';
export { COLORS };

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'billiards',
  name: 'Monkey Billiards',
  description: 'One table, one shot per turn, and you keep going while you pot. Nine-ball, or a points race for a crowd.',
  minPlayers: 1,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'Left: turn, with small arrows for fine steps. Right: hold for power and let go. Move the dot on the white ball to hit it off-centre. Map shows the table from above.', botSeats: 2 },
  settings: [
    { type: 'select', key: 'mode', label: 'Rules', default: 'nine', options: [{ value: 'nine', label: 'Nine-ball' }, { value: 'points', label: 'Points race' }] },
    { type: 'number', key: 'shotTime', label: 'Seconds per shot', min: 15, max: 90, step: 5, default: 45 },
    { type: 'boolean', key: 'guide', label: 'Long aiming line', default: true },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};

export const W = 13; // half length of the playing field (x)
export const D = 6.5; // half width (z)
export const R = 0.46;
export const POCKET_R = 0.95;
export const POCKETS = [[-W, -D], [0, -D - 0.25], [W, -D], [-W, D], [0, D + 0.25], [W, D]];
export const MAX_SPEED = 40;
export const HEAD = [-W / 2, 0]; // where the monkey (cue ball) starts
export const GOLD = 9; //          worth three in the points race
export const BALL_COLORS = ['', '#f6c445', '#3478d4', '#e2483d', '#7d4fc4', '#f08a35', '#2f9e5b', '#8e2f3f', '#2c2f3a', '#ffd84a'];

/** Where an aimed ball first touches something: { x, z (its centre then), ball: index in `balls` or -1 }. */
export function castShot(x, z, angle, balls) {
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  const tx = dx > 0 ? (W - R - x) / dx : dx < 0 ? (-W + R - x) / dx : Infinity;
  const tz = dz > 0 ? (D - R - z) / dz : dz < 0 ? (-D + R - z) / dz : Infinity;
  let best = Math.max(0, Math.min(tx, tz));
  let ball = -1;
  balls.forEach((b, i) => {
    const ox = b.x - x;
    const oz = b.z - z;
    const along = ox * dx + oz * dz;
    const off2 = ox * ox + oz * oz - along * along;
    if (along <= 0 || off2 >= 4 * R * R) return;
    const t = along - Math.sqrt(4 * R * R - off2);
    if (t < best) { best = Math.max(0, t); ball = i; }
  });
  return { x: x + dx * best, z: z + dz * best, ball };
}
