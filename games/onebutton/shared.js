// Runs on BOTH server and browser. The little games themselves are in games/minigames: this is the collection that needs one button only.
import { COLORS, COLOR_NAMES } from '../golf/shared.js';
import { GAMES, ONE_IDS } from '../minigames/shared.js';
export { COLORS };

/** @type {import('../../shared/settings.js').GameMeta} */
export const meta = {
  id: 'onebutton',
  name: 'One Button Party',
  description: `${ONE_IDS.length} games for everybody, with one single button: a bow duel, counting ducks, flapping, pouring, a race over crates. The last one standing wins.`,
  minPlayers: 1,
  maxPlayers: 8,
  seatNames: COLOR_NAMES,
  seatColors: COLORS,
  tickRate: 30,
  soloSettings: {},
  phone: { how: 'The whole phone is one button. Press it anywhere; in some games you hold it and let go.', botSeats: 4 },
  settings: [
    { type: 'number', key: 'rounds', label: 'Rounds', min: 1, max: 16, step: 1, default: 6 },
    { type: 'select', key: 'only', label: 'Which games', default: 'mix', options: [{ value: 'mix', label: 'A mix' }, ...ONE_IDS.map((id) => ({ value: id, label: GAMES[id].name }))] },
    { type: 'select', key: 'botSkill', label: 'Bot skill', default: 'normal', options: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }] },
  ],
};
