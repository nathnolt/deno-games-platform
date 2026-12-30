import { el } from '../../client/dom.js';
import { key, layout, throttle, touchpad, zone } from '../../client/pad-kit.js';
import { ARENA, PAD_C, tFromPoint } from './shared.js';

/**
 * TV mode. The phone is a touchpad for an invisible pointer near your corner; the shield follows it exactly as it follows a mouse.
 * Holding the Catch button keeps a ball that hits the shield, letting go throws it.
 */
export function mount({ root, send, say, slot }) {
  // the pointer in corner coordinates: u, v = distance from the two walls
  let u = PAD_C;
  let v = PAD_C;
  const sx = slot & 1 ? -1 : 1;
  const sy = slot >> 1 ? -1 : 1;
  const t = throttle((x) => send({ t: x }), 16);
  const clamp = (n) => Math.max(0, Math.min(PAD_C, n));
  const area = zone('', el('div', { class: 'ring' }, el('div', { class: 'tip', style: 'position:static' }, 'Slide')));
  const slide = touchpad(area, {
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
  });
  const hold = key('Catch', { press: () => send({ hold: true }), release: () => send({ hold: false }) });
  const off = layout(root, 'two', [area, hold.root], [slide, hold.off]);
  say('Slide your shield, hold Catch', true);
  return { onPad() {}, dispose: off };
}
