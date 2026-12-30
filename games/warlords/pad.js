import { analog, desk, key } from '../../client/pad-kit.js';
import { ARENA, PAD_C, tFromPoint } from './shared.js';

/**
 * TV mode. The stick points where the shield should be, seen from your corner; it stays there when you let go.
 * Holding the Catch button keeps a ball that hits the shield, letting go throws it.
 */
export function mount({ root, send, say, slot }) {
  const sx = slot & 1 ? -1 : 1; // which way the middle of the field is
  const sy = slot >> 1 ? -1 : 1;
  const stick = analog({
    label: 'Shield',
    change(x, y) {
      const u = Math.max(0, x * sx); // in corner coordinates: distance from the two walls
      const v = Math.max(0, y * sy);
      const far = Math.max(u, v);
      if (Math.hypot(x, y) < 0.2) return;
      const [a, b] = far > 0.05 ? [(u / far) * PAD_C, (v / far) * PAD_C] : Math.abs(x) > Math.abs(y) ? [0, PAD_C] : [PAD_C, 0]; // pointing at a wall: the end next to it
      send({ t: Math.round(tFromPoint(slot, sx > 0 ? a : ARENA - a, sy > 0 ? b : ARENA - b) * 10) / 10 });
    },
  });
  const hold = key('Catch', { press: () => send({ hold: true }), release: () => send({ hold: false }) });
  const k = desk(root, [stick, hold]);
  k.set({ big: stick, tallm: hold });
  say('Point your shield, hold Catch', true);
  return { onPad() {}, dispose: k.off };
}
