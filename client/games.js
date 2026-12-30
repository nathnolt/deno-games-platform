import { warlords } from '../games/warlords/client.js';
import { ramparts } from '../games/rampart/client.js';
import { dotfield } from '../games/dotfield/client.js';
import { balance } from '../games/balance/client.js';
import { bombers } from '../games/bombers/client.js';
import { zendo } from '../games/zendo/client.js';
import { minigames } from '../games/minigames/client.js';
import { onebutton } from '../games/onebutton/client.js';
import { mortars } from '../games/mortars/client.js';
import { racing } from '../games/racing/client.js';
import { golf } from '../games/golf/client.js';
import { bowling } from '../games/bowling/client.js';
import { billiards } from '../games/billiards/client.js';

const availableGames = [
	minigames,
	onebutton,
	mortars,
	racing,
	golf,
	bowling,
	billiards,
	warlords,
	ramparts,
	balance,
	dotfield,
	bombers,
	zendo,
]

// To add a game: create games/<id>/{shared,server,client}.js and list its ClientGame here
// (and its ServerGame in server/games.js).
export const clientGames = new Map();
for (const g of availableGames) clientGames.set(g.meta.id, g);
