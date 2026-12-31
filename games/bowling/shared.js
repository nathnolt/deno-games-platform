// Runs on BOTH server and browser.
import { COLORS, COLOR_NAMES } from '../golf/shared.js';
export { COLORS };

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'bowling',
  name: 'Monkey Bowling',
  description: 'One button, three presses: your place, the direction, the power. A strike leaves a banana peel for the player in the lead.',
  minPlayers: 1,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'The whole screen is one button. The ball goes from side to side: press to stop it. Then the direction, then the power. Three presses and it rolls.', botSeats: 2 },
  settings: [
    { type: 'select', key: 'frames', label: 'Frames', default: '5', options: [{ value: '3', label: '3 (quick)' }, { value: '5', label: '5' }, { value: '10', label: '10 (full game)' }] },
    { type: 'number', key: 'shotTime', label: 'Seconds per throw', min: 10, max: 60, step: 5, default: 20 },
    { type: 'select', key: 'pace', label: 'Speed of the aiming', default: 'normal', options: [{ value: 'calm', label: 'Calm' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }] },
    { type: 'boolean', key: 'peels', label: 'Strikes leave banana peels', default: true },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};

// One lane, in its own coordinates: x across (0 = middle), z = 0 at the foul line, negative towards the pins.
export const LANE_W = 3;
export const LANE_L = 18;
export const BALL_R = 0.4;
export const PIN_R = 0.19;
export const PIN_H = 1.15;
export const MAX_X = 1.05; //     how far from the middle the ball may start
export const MAX_ANGLE = 0.16; // radians, the most sideways direction
// Seconds for going there and back: the place, the direction, the power.
export const SWEEP = [1.8, 1.5, 1.1];
export const PACE = { calm: 0.65, normal: 1, fast: 1.45 };
/** 0..1..0..1: where something is that goes back and forth, t seconds after it started. */
export const sweep = (t, step, pace) => { const k = ((t * PACE[pace]) / SWEEP[step]) % 1; return k < 0.5 ? k * 2 : 2 - k * 2; };
const GAP = 0.86;
export const PINS = [0, 1, 2, 3].flatMap((row) => Array.from({ length: row + 1 }, (_, i) => ({ x: (i - row / 2) * GAP, z: -14 - row * GAP * 0.87 })));

/**
 * Ten-pin scoring for a game of `frames` frames.
 * @param {number[]} rolls  pins per throw
 * @returns {{frames: {rolls: number[], total: number | null}[], total: number, done: boolean, first: boolean}}
 *   total per frame is null while a strike or spare still waits for its bonus; `total` counts what is certain plus pins so far
 */
export function scoreSheet(rolls, frames) {
  const out = [];
  let i = 0;
  let sum = 0;
  let done = false;
  let first = true;
  for (let f = 0; f < frames; f++) {
    const last = f === frames - 1;
    const a = rolls[i];
    if (a === undefined) { out.push({ rolls: [], total: null }); continue; }
    const b = rolls[i + 1];
    const c = rolls[i + 2];
    const strike = a === 10;
    const spare = !strike && b !== undefined && a + b === 10;
    const need = strike || spare ? 3 : 2;
    const own = last ? rolls.slice(i, i + need) : strike ? [a] : rolls.slice(i, i + 2);
    const known = need === 3 ? c !== undefined : b !== undefined;
    sum += a + (b ?? 0) + (need === 3 ? c ?? 0 : 0);
    out.push({ rolls: own, total: known ? sum : null });
    if (last) done = own.length === need;
    first = last ? own.length === 0 : own.length === (strike ? 1 : 2);
    i += last ? own.length : strike ? 1 : 2;
  }
  return { frames: out, total: sum, done, first };
}

/** How many pins stand before the next throw (all ten again after a strike, a spare or a finished frame). */
export function freshRack(rolls, frames) {
  let i = 0;
  for (let f = 0; f < frames - 1; f++) {
    if (rolls[i] === undefined) return true;
    if (rolls[i] === 10) { i++; continue; }
    if (rolls[i + 1] === undefined) return false;
    i += 2;
  }
  const own = rolls.slice(i);
  if (own.length === 0) return true;
  if (own.length === 1) return own[0] === 10;
  return own[0] === 10 ? own[1] === 10 : true; // after a spare; or strike + strike; strike + open keeps the pins
}
