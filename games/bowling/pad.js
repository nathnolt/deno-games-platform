import { ahead, buzz, group, place, shotPad, sling, throttle } from '../../client/pad-kit.js';
import { MAX_ANGLE } from './shared.js';

const r = (v) => Math.round(v * 1000) / 1000;
const lane = (x, y) => r(Math.max(-1, Math.min(1, ahead(x, y) / 0.9)) * MAX_ANGLE); // a wide pull is a small angle: lanes are narrow

/** While the ball rolls: slide left and right to curve it. */
function slideToCurve(root, send, rolling) {
  let x0 = null;
  const steer = throttle((v) => send({ steer: v }));
  const down = (e) => { if (rolling()) x0 = place(e.clientX, e.clientY)[0]; };
  const move = (e) => {
    if (!rolling()) { x0 = null; return; }
    if (x0 === null) { if (e.pointerType === 'touch' || e.buttons) x0 = place(e.clientX, e.clientY)[0]; return; }
    steer(r(Math.max(-1, Math.min(1, (place(e.clientX, e.clientY)[0] - x0) / 80))));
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

/** TV mode: what a phone does. The arrows aim before the throw, and curve the ball after it. */
export function mount({ root, send, say }) {
  let s = {};
  const rolling = () => !!s.roll;
  const pad = shotPad(root, {
    send, rolling, enabled: () => !!s.can, angle: lane, step: 0.005, rate: 0.07, limit: MAX_ANGLE, verb: 'Hold to bowl',
    steer: (v) => send({ steer: v }), extra: (zone) => slideToCurve(zone, send, rolling),
  });
  say('Wait for your turn');
  return {
    onPad(next) {
      const mine = next?.can && !s.can;
      s = next ?? {};
      if (mine) { pad.newTurn(); buzz([60, 60, 60]); }
      say(s.can ? 'Your turn' : s.roll ? 'Left or right: curve the ball' : 'Wait for your turn', s.can || s.roll);
    },
    dispose: pad.off,
  };
}
