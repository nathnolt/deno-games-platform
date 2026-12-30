// Runs on BOTH server and browser.

/** Seat colours of all three monkey games; the same order as the party colours in TV mode. */
export const COLORS = ['#ff5a4f', '#3d9bff', '#3ecf6b', '#ffc93c', '#b06bff', '#25d0d6', '#ff8f2e', '#ff74b8'];
export const COLOR_NAMES = ['Red', 'Blue', 'Green', 'Yellow', 'Purple', 'Teal', 'Orange', 'Pink'];

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'golf',
  name: 'Monkey Golf',
  description: 'Take turns putting across islands, ice, lava and the moon: 51 holes, four clubs and six power-ups. Knock your friends\' monkeys off on the way. Fewest strokes wins.',
  minPlayers: 1,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'Left: turn. Right: hold for power and let go, and the two small buttons change the club. Map shows the hole from above. Roll through a box for a power-up.', botSeats: 2 },
  settings: [
    { type: 'select', key: 'world', label: 'World', default: 'tour', options: [{ value: 'tour', label: 'World tour' }, { value: 'islands', label: 'Banana Islands' }, { value: 'frost', label: 'Frostbite Peaks' }, { value: 'volcano', label: 'Lava Links' }, { value: 'moon', label: 'Moon Greens' }] },
    { type: 'select', key: 'holes', label: 'Holes', default: '9', options: [{ value: '3', label: '3' }, { value: '6', label: '6' }, { value: '9', label: '9' }, { value: '18', label: '18' }] },
    { type: 'boolean', key: 'items', label: 'Power-ups', default: true },
    { type: 'number', key: 'shotTime', label: 'Seconds per shot', min: 15, max: 90, step: 5, default: 40 },
    { type: 'boolean', key: 'bump', label: 'Monkeys can bump each other', default: true },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};

/** Power-ups. `when`: before the putt ('aim': works on this putt), while rolling, or both. Bots only use the first three. */
export const ITEMS = [
  { id: 'magnet', name: 'Magnet', when: 'aim', tip: 'The cup pulls at this putt' },
  { id: 'free', name: 'Free putt', when: 'aim', tip: 'This putt does not count' },
  { id: 'boom', name: 'Boom', when: 'both', tip: 'Blows the others away' },
  { id: 'hop', name: 'Hop', when: 'roll', tip: 'Tap while rolling to jump' },
  { id: 'brake', name: 'Brake', when: 'roll', tip: 'Tap while rolling to stop' },
  { id: 'rocket', name: 'Rocket', when: 'roll', tip: 'Tap while rolling to speed up' },
];
export const MAX_STROKES = 8; // after this many the hole is over for you
export const INTRO = 4.5;
export const RESULT = 5;
