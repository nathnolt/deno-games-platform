import { analog, desk } from '../../client/pad-kit.js';

/** TV mode: the stick moves the dot's target, gently or fast. */
export function mount({ root, send, say }) {
  let [x, y, dx, dy] = [0.5, 0.5, 0, 0];
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const timer = setInterval(() => {
    if (!dx && !dy) return;
    x = clamp(x + dx * 0.028);
    y = clamp(y + dy * 0.028);
    send({ x, y });
  }, 40);
  const pad = analog({ change: (a, b) => { dx = a; dy = b; } });
  const k = desk(root, [pad]);
  k.set({ big: pad });
  say('Move your dot', true);
  return { onPad() {}, dispose() { clearInterval(timer); k.off(); } };
}
