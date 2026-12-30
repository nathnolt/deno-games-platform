import { groupBy } from '../../shared/ranking.js';
import { collection } from '../minigames/server.js';
import { ONE_IDS } from '../minigames/shared.js';
import { meta } from './shared.js';

/** @type {import('../../shared/contracts.js').ServerGame} */
export const onebutton = { meta, create: collection(ONE_IDS), ranking: (r) => groupBy(r.totals) };
