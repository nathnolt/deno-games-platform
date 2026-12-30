import { ahead, arrows, buzz, desk, hitter, key, sling, spot } from '../../client/pad-kit.js';

const r = (v) => Math.round(v * 10000) / 10000;
/** For a mouse, or touch in an ordinary game window: pull back anywhere and let go. The angle is seen from behind the cue ball. */
export const controls = (root, send, enabled) => sling(root, {
  enabled,
  aim: (x, y, p) => send({ aim: x === null ? null : [r(ahead(x, y)), r(p)] }),
  shoot: (x, y, p) => send({ shoot: [r(ahead(x, y)), r(p)] }),
});

/** TV mode. Left: turn, with fine steps above. Middle: where the cue hits the ball. Right: hold to shoot, map above. */
export function mount({ root, send, say }) {
  let s = {};
  let map = false;
  const can = () => !!s.can;
  const turn = arrows({ enabled: can, add: (v) => send({ turn: r(v) }), step: 0.03, rate: 1.1, names: ['Turn left', 'Turn right'] });
  const fine = arrows({ enabled: can, add: (v) => send({ turn: r(v) }), step: 0.0025, rate: 0.05, names: ['Fine left', 'Fine right'], text: 'Fine' });
  const hit = hitter('Hold to shoot', { enabled: can, show: (p) => send({ aim: p === null ? null : [0, p] }), shoot: (p) => send({ shoot: [0, p] }) });
  const look = (on) => { map = on; send({ map: on ? 1 : 0 }); draw(); };
  const mapKey = key('Map', { pic: 'map', flat: true, text: 'Map', press: () => can() && look(true) });
  const back = key('Back', { pic: 'back', flat: true, text: 'Back', press: () => look(false) });
  const spin = spot({ label: 'Where to hit the ball', enabled: can, change: (x, y) => send({ spin: [x, y] }) });
  const d = desk(root, [turn.l, turn.r, turn, fine.l, fine.r, fine, hit, mapKey, back, spin]);
  function draw() {
    d.set({ tl1: fine.l, tl2: fine.r, l: turn.l, r: turn.r, i: spin, tr: map ? back : mapKey, m: hit });
    say(s.can ? (map ? 'Map: aim here, or go back' : 'Your turn') : 'Wait for your turn', s.can);
  }
  draw();
  return {
    onPad(next) {
      const mine = next?.can && !s.can;
      s = next ?? {};
      if (mine) { spin.reset(); buzz([60, 60, 60]); }
      if (!s.can) { map = false; hit.stop(); turn.stop(); fine.stop(); }
      draw();
    },
    dispose: d.off,
  };
}
