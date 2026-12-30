// Runs on BOTH server and browser.

/** Seat colours of all three monkey games; the same order as the party colours in TV mode. */
export const COLORS = ['#ff5a4f', '#3d9bff', '#3ecf6b', '#ffc93c', '#b06bff', '#25d0d6', '#ff8f2e', '#ff74b8'];
export const COLOR_NAMES = ['Red', 'Blue', 'Green', 'Yellow', 'Purple', 'Teal', 'Orange', 'Pink'];

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'golf',
  name: 'Monkey Golf',
  description: 'Take turns putting around floating islands. Knock your friends\' monkeys into the sea on the way. Fewest strokes wins.',
  minPlayers: 1,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'Your turn: pull back anywhere on your phone, let go to putt.', botSeats: 2 },
  settings: [
    { type: 'select', key: 'holes', label: 'Holes', default: '3', options: [{ value: '3', label: '3' }, { value: '6', label: '6' }, { value: '9', label: '9 (all)' }] },
    { type: 'number', key: 'shotTime', label: 'Seconds per putt', min: 10, max: 60, step: 5, default: 25 },
    { type: 'boolean', key: 'bump', label: 'Monkeys can bump each other', default: true },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};

export const MAX_STROKES = 7; // after this many the hole is over for you
export const INTRO = 4.5;
export const RESULT = 5;
