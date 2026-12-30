import { buzz, group, onScreen, sling, stick } from '../../client/pad-kit.js';

const r = (v) => Math.round(v * 1000) / 1000;
/** Left half: walk, flick up = jump. Right half: pull back and let go = fire, tap = next weapon. `whole`: a mouse may pull anywhere. */
export function controls(root, send, enabled, whole = false) {
  const aim = sling(root, {
    part: whole ? 'all' : 'right',
    enabled,
    aim: (x, y, p) => send({ aim: x === null ? null : [r(onScreen(x, y)), r(p)] }),
    shoot: (x, y, p) => send({ shoot: [r(onScreen(x, y)), r(p)] }),
    tap: () => send({ weapon: 1 }),
  });
  if (whole) return aim;
  let was = 0;
  return group(aim, stick(root, {
    part: 'left',
    change(x) { const v = Math.abs(x) < 0.3 ? 0 : Math.sign(x); if (v !== was) { was = v; send({ move: v }); } },
    flick: () => { buzz(12); send({ jump: 1 }); },
  }));
}

export function mount({ root, send, say }) {
  let s = {};
  const off = controls(root, send, () => !!s.can);
  say('Wait for your turn');
  return {
    onPad(next) {
      if (next?.can && !s.can) buzz([60, 60, 60]);
      s = next ?? {};
      say(s.can ? 'Left: walk, flick to jump. Right: pull to fire, tap to change weapon' : s.move ? 'Run for cover!' : 'Wait for your turn', s.can || s.move);
    },
    dispose: off,
  };
}
