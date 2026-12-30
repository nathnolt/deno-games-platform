import { dpad, key, layout } from '../../client/pad-kit.js';

/** TV mode: a direction pad and a bomb button. */
export function mount({ root, send, say }) {
  const walk = dpad({ four: true, change: (x, y) => send({ d: x > 0 ? 2 : x < 0 ? 4 : y > 0 ? 3 : y < 0 ? 1 : 0 }) });
  const bomb = key('Bomb', { press: () => send({ b: 1 }) });
  const off = layout(root, 'two', [walk.root, bomb.root], [walk.off, bomb.off]);
  say('Walk and drop bombs', true);
  return { onPad() {}, dispose: off };
}
