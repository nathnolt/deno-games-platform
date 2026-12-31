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
  trails: { name: 'Tangled Vines', how: 'Do not touch a vine. The button jumps over one', control: 'both' },
  colors: { name: 'Colour Panic', how: 'Run to the colour on the screen', control: 'both' },
  freeze: { name: 'Sleepy Gorilla', how: 'Hold to run, let go when he looks', control: 'hold', button: 'Hold to run' },
  archers: { name: 'Bow Duel', how: 'Press for the angle, press for the power. One hit and you are out', control: 'tap', button: 'Wait for your turn' },
  ducks: { name: 'Duck Count', how: 'One press for every duck. Only ducks!', control: 'tap', button: 'One more duck' },
  flap: { name: 'Flap Flap', how: 'Every press is a flap. Stay in the air', control: 'tap', button: 'Flap' },
  fill: { name: 'Fill It Up', how: 'Hold to pour, let go at the line', control: 'hold', button: 'Hold to pour' },
  run: { name: 'Jungle Dash', how: 'Hold to jump higher. High is slow!', control: 'hold', button: 'Jump' },
  snatch: { name: 'Banana Snatch', how: 'Press when you see a banana. Only a banana!', control: 'tap', button: 'Mine!' },
};
/** The two collections made of these: with a stick (this game), and with one button (games/onebutton). */
export const GAME_IDS = ['rope', 'tiles', 'sumo', 'log', 'rain', 'trails', 'colors', 'freeze'];
export const ONE_IDS = ['rope', 'freeze', 'archers', 'ducks', 'flap', 'fill', 'run', 'snatch'];

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'minigames',
  name: 'Last Monkey Standing',
  description: `${GAME_IDS.length} quick games where everybody plays at once and the last one standing wins: tangled vines, crumbling floors, belly bumps and more.`,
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
export const FIELD = { w: 18, d: 10 }; // rain
export const VINES = { w: 23, d: 13, c: 0.25, n: 92, m: 52 };
export const ARCH = { w: 31, r: 1.15, g: 13, sea: -3.4 };
export const WALK = { x: 13, z: 5.2, kinds: ['ducks', 'geese', 'chicks', 'penguins', 'pigs'], one: ['duck', 'goose', 'chick', 'penguin', 'pig'], twins: [2, 0, 0, 1, 2] }; // twins: what looks most like it
export const FLAP = { x: 17, top: 10.5, r: 0.8 };
export const CUP = { h: 2 };
// Jungle Dash. x0: where the first runner is on the screen. A jump starts with speed `jump`; letting go takes the speed out of it (`cut`), so
// holding is height: 0.1 s = 1.0, 0.2 s = 1.7, 0.3 s = 2.3, all the way = 2.9. `air`: how much slower everybody is off the ground.
// kinds: [top of what stands there, bottom of what hangs there], 0 = nothing. The last one lies between "too low" and "too high".
export const RUN = { x0: 1, lane: 1.2, jump: 9, up: 14, down: 24, cut: 2.4, tap: 0.09, air: 2, tall: 1.55, kinds: [[0.6, 0], [1.3, 0], [2, 0], [0, 2], [0.6, 3.2], [1.3, 4]] };
export const PANIC = { n: 6, m: 4, size: 2.7, colors: ['#ff5a4f', '#3d9bff', '#3ecf6b', '#ffc93c', '#b06bff'], names: ['RED', 'BLUE', 'GREEN', 'YELLOW', 'PURPLE'] };
export const TRACK = { from: -11, to: 9.5 };
