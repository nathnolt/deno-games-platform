import { throttle, touchpad } from '../../client/pad-kit.js';

/** TV mode: the phone is a touchpad. */
export function mount({ root, send, say }) {
  let x = 0.5;
  let y = 0.5;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const go = throttle((v) => send(v));
  const off = touchpad(root, { move(dx, dy) { x = clamp(x + dx / 420); y = clamp(y + dy / 420); go({ x, y }); } });
  say('Slide to move', true);
  return { onPad() {}, dispose: off };
}
