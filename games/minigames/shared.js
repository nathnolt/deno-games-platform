// Runs on BOTH server and browser.
import { COLORS, COLOR_NAMES } from '../golf/shared.js';
export { COLORS };

/**
 * The little games. `control`: 'tap' (one button), 'hold' (press and keep pressing), 'stick' (move) or 'both' (move + button).
 * `button`: the word on the phone's button ('Jump' when left out).
 * To add one: a line here, its rules in arenas.js, its looks in props.js.
 */
export const GAMES = {
  rope: { name: 'Jump the Rope', how: 'Jump when the rope comes round', control: 'tap' },
  tiles: { name: 'Crumble Floor', how: 'Keep moving, the floor falls away', control: 'both' },
  sumo: { name: 'Belly Bump', how: 'Push the others off, button to charge', control: 'both', button: 'Charge' },
  log: { name: 'Spinning Log', how: 'Jump over the log', control: 'both' },
  rain: { name: 'Coconut Rain', how: 'Stay out of the shadows', control: 'stick' },
  bomb: { name: 'Hot Pineapple', how: 'Touch somebody to pass it on', control: 'stick' },
  colors: { name: 'Colour Panic', how: 'Run to the colour on the screen', control: 'both' },
  freeze: { name: 'Sleepy Gorilla', how: 'Hold to run, let go when he looks', control: 'hold', button: 'Run' },
};
export const GAME_IDS = Object.keys(GAMES);

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'minigames',
  name: 'Last Monkey Standing',
  description: `${GAME_IDS.length} quick games where everybody plays at once and the last one standing wins: jump the rope, crumbling floors, belly bumps and more.`,
  minPlayers: 1,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'A stick on the left, one button on the right. Ropes and logs start as ghosts, so you can feel the timing first.', botSeats: 4 },
  settings: [
    { type: 'number', key: 'rounds', label: 'Rounds', min: 1, max: 16, step: 1, default: 6 },
    { type: 'select', key: 'only', label: 'Which games', default: 'mix', options: [{ value: 'mix', label: 'A mix' }, ...GAME_IDS.map((id) => ({ value: id, label: GAMES[id].name }))] },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};

export const POINTS = [5, 3, 2, 1];
export const PR = 0.62; //        monkey radius

// Sizes that rules and pictures share. x to the right, z towards the viewer, y up, floor at y = 0.
export const ROPE = { R: 3.9, y: 3.75 };
export const TILES = { n: 11, m: 7, size: 1.7 };
export const DISC = { sumo: 8.2, log: 8 };
export const FIELD = { w: 18, d: 10 }; // rain, bomb
export const PANIC = { n: 6, m: 4, size: 2.7, colors: ['#ff5a4f', '#3d9bff', '#3ecf6b', '#ffc93c', '#b06bff'], names: ['RED', 'BLUE', 'GREEN', 'YELLOW', 'PURPLE'] };
export const TRACK = { from: -11, to: 9.5 };
