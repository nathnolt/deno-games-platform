// Runs on BOTH server and browser.
import { COLORS, COLOR_NAMES } from '../golf/shared.js';
import { TRACKS } from './track.js';
export { COLORS };

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'racing',
  name: 'Slot Racers',
  description: 'Slot cars on eight lanes, one car on each, and every lane is exactly as long. Slow down for the corners or fly off.',
  minPlayers: 1,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'Your phone is one big speed slider that stays where you put it. Slide it down before a corner: a red sign over your car warns you. Too fast and you fly off.', botSeats: 6 },
  settings: [
    { type: 'select', key: 'track', label: 'Track', default: 'random', options: [{ value: 'random', label: 'Surprise me' }, ...TRACKS.map((t) => ({ value: t.id, label: t.name }))] },
    { type: 'number', key: 'laps', label: 'Laps', min: 2, max: 40, step: 1, default: 5 },
    { type: 'select', key: 'magnets', label: 'Magnets under the cars', default: 'normal', options: [{ value: 'strong', label: 'Strong (easy)' }, { value: 'normal', label: 'Normal' }, { value: 'weak', label: 'Weak (hard)' }] },
    { type: 'boolean', key: 'fuel', label: 'Fuel and pit stops', default: false },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};

export const LIGHTS = 5; //        red lamps, one every LAMP seconds, then out = go
export const LAMP = 0.62;
export const GRIP = { strong: 22, normal: 18, weak: 14 };
export const TOP = 20; //          top speed, units per second
export const GAS = 20;
export const BRAKE = 22; //        a slot car stops hard when you let go
