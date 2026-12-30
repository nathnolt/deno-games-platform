// Runs on BOTH server and browser.
import { COLORS, COLOR_NAMES } from '../golf/shared.js';
import { TRACKS } from './track.js';
export { COLORS };

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'racing',
  name: 'Slot Racers',
  description: 'Digital slot cars, up to eight on one track. Ease off for the corners or fly off, and change lanes at the crossings to get past.',
  minPlayers: 1,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'Left: a speed lever that stays where you put it. Turn it down before corners, a red sign warns you. Right: change lanes at the next crossing.', botSeats: 6 },
  settings: [
    { type: 'select', key: 'track', label: 'Track', default: 'random', options: [{ value: 'random', label: 'Surprise me' }, ...TRACKS.map((t) => ({ value: t.id, label: t.name }))] },
    { type: 'number', key: 'laps', label: 'Laps', min: 2, max: 40, step: 1, default: 8 },
    { type: 'select', key: 'magnets', label: 'Magnets under the cars', default: 'normal', options: [{ value: 'strong', label: 'Strong (easy)' }, { value: 'normal', label: 'Normal' }, { value: 'weak', label: 'Weak (hard)' }] },
    { type: 'boolean', key: 'fuel', label: 'Fuel and pit stops', default: false },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};

export const LIGHTS = 5; //        red lamps, one every LAMP seconds, then out = go
export const LAMP = 0.62;
export const GRIP = { strong: 62, normal: 42, weak: 28 };
export const TOP = 19; //          top speed, units per second
export const GAS = 17;
export const BRAKE = 13; //        a slot car stops hard when you let go
export const CAR_L = 1.75;
