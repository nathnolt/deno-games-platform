import { buzz, button, desk, key } from '../../client/pad-kit.js';

export const STEPS = ['Place', 'Direction', 'Power'];

/** For a mouse or touch in an ordinary game window: press anywhere. */
export const controls = (root, send, enabled) => button(root, { press: () => { if (enabled()) send({ press: 1 }); } });

/** TV mode: the whole phone is the button. Three presses: place, direction, power. */
export function mount({ root, send, say }) {
  let s = {};
  const big = key('Place', { flat: true, every: true, press: () => { if (s.can) send({ press: 1 }); } });
  big.root.classList.add('whole');
  const d = desk(root, [big]);
  d.set({ all: big });
  const draw = () => {
    big.label(s.can ? STEPS[s.step] : s.roll ? '' : 'Wait');
    big.root.classList.toggle('dim', !s.can);
    say(s.can ? 'Press at the right moment' : s.roll ? 'There it goes' : 'Wait for your turn', s.can);
  };
  draw();
  return {
    onPad(next) {
      if (next?.can && !s.can) buzz([60, 60, 60]);
      s = next ?? {};
      draw();
    },
    dispose: d.off,
  };
}
