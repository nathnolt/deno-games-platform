import { button, group, stick } from '../../client/pad-kit.js';

/** TV mode. Left half: walk. Right half, anywhere: bomb. */
export function mount({ root, send, say }) {
  let was = 0;
  const off = group(
    stick(root, {
      part: 'left',
      change(x, y) {
        const d = Math.hypot(x, y) < 0.35 ? 0 : Math.abs(x) > Math.abs(y) ? (x > 0 ? 2 : 4) : y > 0 ? 3 : 1;
        if (d !== was) { was = d; send({ d }); }
      },
    }),
    button(root, { part: 'right', press: () => send({ b: 1 }) }),
  );
  say('Left: walk. Right: bomb', true);
  return { onPad() {}, dispose: off };
}
