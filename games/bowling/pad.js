import { ahead, buzz, group, sling, throttle } from '../../client/pad-kit.js';
import { MAX_ANGLE } from './shared.js';

const r = (v) => Math.round(v * 1000) / 1000;
const lane = (x, y) => r(Math.max(-1, Math.min(1, ahead(x, y) / 0.9)) * MAX_ANGLE); // a wide pull is a small angle: lanes are narrow

/** Pull back and let go; while the ball rolls, slide left and right to curve it. */
export function controls(root, send, enabled, rolling) {
  let x0 = null;
  const steer = throttle((v) => send({ steer: v }));
  const down = (e) => { if (rolling()) x0 = e.clientX; };
  const move = (e) => {
    if (!rolling()) { x0 = null; return; }
    if (x0 === null) { if (e.pointerType === 'touch' || e.buttons) x0 = e.clientX; return; }
    steer(r(Math.max(-1, Math.min(1, (e.clientX - x0) / 80))));
  };
  const up = () => { if (x0 !== null) steer(0); x0 = null; };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  return group(
    sling(root, {
      enabled,
      aim: (x, y, p) => send({ aim: x === null ? null : [lane(x, y), r(p)] }),
      shoot: (x, y, p) => send({ shoot: [lane(x, y), r(p)] }),
    }),
    () => {
      steer.cancel();
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', up);
    },
  );
}

export function mount({ root, send, say }) {
  let s = {};
  const off = controls(root, send, () => !!s.can, () => !!s.roll);
  say('Wait for your turn');
  return {
    onPad(next) {
      if (next?.can && !s.can) buzz([60, 60, 60]);
      s = next ?? {};
      say(s.can ? 'Your turn: pull back, let go' : s.roll ? 'Slide to curve' : 'Wait for your turn', s.can || s.roll);
    },
    dispose: off,
  };
}
