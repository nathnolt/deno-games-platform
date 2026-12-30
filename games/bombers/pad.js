import { analog, desk, key } from '../../client/pad-kit.js';

/** TV mode: the stick walks (in four directions, like the game), the button drops a bomb. */
export function mount({ root, send, say }) {
  let d = 0;
  const walk = analog({
    label: 'Walk',
    change(x, y) {
      const [ax, ay] = [Math.abs(x), Math.abs(y)];
      let n = 0;
      if (Math.max(ax, ay) > 0.25) {
        const sideways = d === 2 || d === 4 ? ax * 1.35 > ay : d ? ax > ay * 1.35 : ax > ay; // no flickering near the diagonal
        n = sideways ? (x > 0 ? 2 : 4) : y > 0 ? 3 : 1;
      }
      if (n !== d) { d = n; send({ d }); }
    },
  });
  const bomb = key('Bomb', { press: () => send({ b: 1 }) });
  const k = desk(root, [walk, bomb]);
  k.set({ big: walk, tallm: bomb });
  say('Walk and drop bombs', true);
  return { onPad() {}, dispose: k.off };
}
