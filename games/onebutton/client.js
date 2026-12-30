import { MinigamesView } from '../minigames/client.js';
import { meta } from './shared.js';

/** @type {import('../../shared/contracts.js').ClientGame} */
export const onebutton = { meta, mount: (ctx) => new MinigamesView(ctx) };
