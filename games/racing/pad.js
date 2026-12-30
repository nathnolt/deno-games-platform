import { buzz, desk, key, lever } from '../../client/pad-kit.js';

/** TV mode: a speed lever on the left that stays where it is put, two lane arrows on the right. */
export function mount({ root, send, say }) {
  const speed = lever({ change: (g) => send({ g }), label: 'Speed' });
  const lane = (dir) => key(dir < 0 ? 'Lane left' : 'Lane right', { pic: dir < 0 ? 'left' : 'right', flat: true, text: 'Lane', press: () => send({ l: dir }) });
  const [l, r] = [lane(-1), lane(1)];
  const d = desk(root, [speed, l, r]);
  d.set({ big: speed, k1: l, k2: r });
  let was = {};
  say('Slide the speed up', true);
  return {
    onPad(s) {
      if (!s || s.watching) return say('Watching');
      if (s.off && !was.off) buzz([120, 60, 120]);
      if (s.hot && !was.hot) buzz(60);
      speed.root.classList.toggle('hot', !!s.hot);
      l.root.classList.toggle('lit', s.want < 0);
      r.root.classList.toggle('lit', s.want > 0);
      say(s.done ? 'Finished!' : s.off ? 'Off the track!' : s.hot ? 'Too fast, slow down!' : s.low === 2 ? 'Empty! Stop in the pit area' : s.low ? 'Fuel is low' : s.want ? 'Changing lane at the next crossing' : 'Red means: slow down', s.on && !s.off);
      was = s;
    },
    dispose: d.off,
  };
}
