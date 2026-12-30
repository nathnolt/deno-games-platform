import { dpad, layout } from '../../client/pad-kit.js';

/** TV mode: a direction pad that moves the dot's target. */
export function mount({ root, send, say }) {
  let x = 0.5;
  let y = 0.5;
  let dx = 0;
  let dy = 0;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const timer = setInterval(() => {
    if (!dx && !dy) return;
    x = clamp(x + dx * 0.024);
    y = clamp(y + dy * 0.024);
    send({ x, y });
  }, 40);
  const pad = dpad({ change: (a, b) => { dx = a; dy = b; } });
  const off = layout(root, '', [pad.root], [pad.off, () => clearInterval(timer)]);
  say('Move your dot', true);
  return { onPad() {}, dispose: off };
}
