import { buzz, desk, lever } from '../../client/pad-kit.js';

/** TV mode: the whole phone is one speed slider that stays where it is put. */
export function mount({ root, send, say }) {
  const speed = lever({ change: (g) => send({ g }), label: 'Speed' });
  const d = desk(root, [speed]);
  d.set({ all: speed });
  let was = {};
  say('Slide the speed up', true);
  return {
    onPad(s) {
      if (!s || s.watching) return say('Watching');
      if (s.off && !was.off) buzz([120, 60, 120]);
      if (s.hot && !was.hot) buzz(60);
      speed.root.classList.toggle('hot', !!s.hot);
      say(s.done ? 'Finished!' : s.off ? 'Off the track!' : s.hot ? 'Too fast, slow down!' : s.low === 2 ? 'Empty! Stop in the pit area' : s.low ? 'Fuel is low' : 'Red means: slow down', s.on && !s.off);
      was = s;
    },
    dispose: d.off,
  };
}
