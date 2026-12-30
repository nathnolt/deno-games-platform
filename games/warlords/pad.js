import { throttle, touchpad } from '../../client/pad-kit.js';
import { ARENA, PAD_C, tFromPoint } from './shared.js';

/**
 * TV mode. The phone is a touchpad for an invisible pointer near your corner; the shield follows it exactly as it follows a mouse.
 * A second finger holds the ball, lifting it throws.
 */
export function mount({ root, send, say, slot }) {
  // the pointer in corner coordinates: u, v = distance from the two walls
  let u = PAD_C;
  let v = PAD_C;
  const sx = slot & 1 ? -1 : 1;
  const sy = slot >> 1 ? -1 : 1;
  const t = throttle((x) => send({ t: x }), 16);
  const clamp = (n) => Math.max(0, Math.min(PAD_C, n));
  const off = touchpad(root, {
    move(dx, dy) {
      const k = 1.25;
      u += dx * sx * k;
      v += dy * sy * k;
      // stay on the L: one of the two always touches the outside, so every movement counts at once
      const far = Math.max(u, v) || 1;
      u = clamp((u * PAD_C) / far);
      v = clamp((v * PAD_C) / far);
      t(Math.round(tFromPoint(slot, sx > 0 ? u : ARENA - u, sy > 0 ? v : ARENA - v) * 10) / 10);
    },
    second: (on) => send({ hold: on }),
  });
  say('Slide to move your shield', true);
  return { onPad() {}, dispose: off };
}
