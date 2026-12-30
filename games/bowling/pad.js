import { el } from '../../client/dom.js';
import { ahead, arrows, buzz, desk, group, hitter, key, place as seen, sling, throttle } from '../../client/pad-kit.js';
import { MAX_ANGLE } from './shared.js';

const r = (v) => Math.round(v * 1000) / 1000;
const lane = (x, y) => r(Math.max(-1, Math.min(1, ahead(x, y) / 0.9)) * MAX_ANGLE); // a wide pull is a small angle: lanes are narrow

/** While the ball rolls: slide left and right to curve it. */
function slideToCurve(root, send, rolling) {
  let x0 = null;
  const steer = throttle((v) => send({ steer: v }));
  const down = (e) => { if (rolling()) x0 = seen(e.clientX, e.clientY)[0]; };
  const move = (e) => {
    if (!rolling()) { x0 = null; return; }
    if (x0 === null) { if (e.pointerType === 'touch' || e.buttons) x0 = seen(e.clientX, e.clientY)[0]; return; }
    steer(r(Math.max(-1, Math.min(1, (seen(e.clientX, e.clientY)[0] - x0) / 80))));
  };
  const up = () => { if (x0 !== null) steer(0); x0 = null; };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  return () => {
    steer.cancel();
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
  };
}

/** For a mouse, or touch in an ordinary game window: pull back anywhere and let go, then slide. */
export const controls = (root, send, enabled, rolling) => group(
  sling(root, {
    enabled,
    aim: (x, y, p) => send({ aim: x === null ? null : [lane(x, y), r(p)] }),
    shoot: (x, y, p) => send({ shoot: [lane(x, y), r(p)] }),
  }),
  slideToCurve(root, send, rolling),
);

/** TV mode, in two steps: the arrows choose a place on the lane, then (after Aim) the direction; hold to bowl. Afterwards they curve the ball. */
export function mount({ root, send, say }) {
  let s = {};
  let step = 0; // 0 = place, 1 = direction
  let x = 0;
  let a = 0;
  const can = () => !!s.can;
  const show = (p) => send({ aim: [r(a), p ?? 0] });
  const place = arrows({ enabled: can, step: 0.06, rate: 1.1, names: ['Step left', 'Step right'], add(d) { x = Math.max(-1, Math.min(1, x + d)); send({ place: r(x) }); } });
  const turn = arrows({ enabled: can, step: 0.004, rate: 0.07, names: ['Aim left', 'Aim right'], add(d) { a = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, a + d)); show(); } });
  const curve = (v) => key(v < 0 ? 'Curve left' : 'Curve right', { pic: v < 0 ? 'left' : 'right', flat: true, press: () => send({ steer: v }), release: () => send({ steer: 0 }) });
  const [cl, cr] = [curve(-1), curve(1)];
  const go = (n) => { step = n; if (n) show(); else send({ aim: null }); draw(); };
  const aim = key('Aim', { flat: true, press: () => can() && go(1) });
  const back = key('Back', { pic: 'back', flat: true, text: 'Back', press: () => go(0) });
  const hit = hitter('Hold to bowl', { enabled: can, show, shoot: (p) => send({ shoot: [r(a), p] }) });
  const hint = { root: el('div', { class: 'hint' }) };
  const d = desk(root, [place.l, place.r, place, turn.l, turn.r, turn, cl, cr, aim, back, hit]);
  function draw() {
    if (s.roll) { d.set({ l: cl, r: cr, i: hint }); hint.root.textContent = 'Curve the ball'; } else if (!step) { d.set({ l: place.l, r: place.r, i: hint, m: aim }); hint.root.textContent = '1. Your place on the lane'; } else { d.set({ tl: back, l: turn.l, r: turn.r, i: hint, m: hit }); hint.root.textContent = '2. Direction and power'; }
    say(s.can ? (step ? 'Aim, then hold the button' : 'Choose your place') : s.roll ? 'Left or right: curve the ball' : 'Wait for your turn', s.can || s.roll);
  }
  draw();
  return {
    onPad(next) {
      const mine = next?.can && !s.can;
      s = next ?? {};
      if (mine) { step = 0; a = 0; x = s.x ?? 0; buzz([60, 60, 60]); }
      if (!s.can) { hit.stop(); place.stop(); turn.stop(); }
      draw();
    },
    dispose: d.off,
  };
}
