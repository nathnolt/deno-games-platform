import { warlords } from '../games/warlords/server.js';
import { ramparts } from '../games/rampart/server.js';
import { dotfield } from '../games/dotfield/server.js';
import { balance } from '../games/balance/server.js';
import { bombers } from '../games/bombers/server.js';
import { zendo } from '../games/zendo/server.js';

const availableGames = [
	warlords,
	ramparts,
	balance,
	dotfield,
	bombers,
	zendo,
]

// To add a game: create games/<id>/{shared,server,client}.js and list its ServerGame here
// (and its ClientGame in client/games.js).
export const games = new Map();
for (const g of availableGames) games.set(g.meta.id, g);
