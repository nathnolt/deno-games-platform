// Runs on BOTH server and browser. No DOM, no Deno APIs, no imports from client/ or server/.

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'zendo',
  name: 'Zendo: Graph Paper',
  description:
    'Find the secret rule. Draw koans on graph paper (vertices, lines, circles, polygons); the master marks each one as following the rule or not.',
  minPlayers: 1,
  maxPlayers: 6,
  seatNames: ['Seat 1', 'Seat 2', 'Seat 3', 'Seat 4', 'Seat 5', 'Seat 6'],
  seatColors: ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#06b6d4'],
  tickRate: 5, // a thinking game: 5 updates a second is plenty (and snapshots carry the whole table)
  soloSettings: { master: 'machine', botPace: 'off' },
  settingGroups: [
    { id: 'master', label: 'Master', description: 'Who invents the secret rule and marks the koans.' },
    { id: 'paper', label: 'Paper and play' },
    {
      id: 'bots',
      label: 'Bot students',
      description: 'Only used when a seat is set to Bot. Bots never guess the rule; they build experiment koans for everyone.',
      collapsed: true,
    },
  ],
  settings: [
    {
      type: 'select', key: 'master', label: 'Master', default: 'machine', group: 'master',
      options: [
        { value: 'machine', label: 'The machine invents a rule (everyone guesses together)' },
        { value: 'human', label: 'The person in Seat 1 is the master (guesses are made in the game)' },
        { value: 'friends', label: 'Friends: Seat 1 makes up any rule, everyone guesses out loud (no guess panel)' },
      ],
    },
    {
      type: 'select', key: 'difficulty', label: 'Machine rule difficulty', default: 'medium', group: 'master',
      options: [
        { value: 'easy', label: 'Easy: counting things' },
        { value: 'medium', label: 'Medium: relations and comparisons' },
        { value: 'hard', label: 'Hard: combined rules (and / or / not), symmetry' },
      ],
    },
    { type: 'number', key: 'gridW', label: 'Grid width (squares)', min: 2, max: 7, step: 1, default: 4, group: 'paper' },
    { type: 'number', key: 'gridH', label: 'Grid height (squares)', min: 2, max: 7, step: 1, default: 3, group: 'paper' },
    {
      type: 'boolean', key: 'stones', label: 'Guessing stones: win them by calling Mondo, spend one per guess (classic Zendo; not used in Friends mode)',
      default: false, group: 'paper',
    },
    {
      type: 'select', key: 'botPace', label: 'Bots build a koan', default: 'slow', group: 'bots',
      options: [
        { value: 'off', label: 'Never (bots just sit there)' },
        { value: 'slow', label: 'Every 40 seconds or so' },
        { value: 'normal', label: 'Every 20 seconds or so' },
      ],
    },
  ],
};

export const COLORS = meta.seatColors;
export const MACHINE = -2; // `by` of koans the machine master built
export const MONDO_SECONDS = 15;

/** Is a person (not the machine) the master? */
export const hasHumanMaster = (settings) => settings.master === 'human' || settings.master === 'friends';

/** The human master's seat: Seat 1, or the lowest seat with a person in it if nobody sits there. */
export function masterSeat(players) {
  const seats = players.map((p) => p.slot).filter((s) => s >= 0);
  return seats.length ? Math.min(...seats) : 0;
}
