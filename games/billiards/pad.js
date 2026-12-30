import { onScreen, buzz, sling } from '../../client/pad-kit.js';

const r = (v) => Math.round(v * 1000) / 1000;
/** The controls, for a phone and for a mouse alike: pull back anywhere, let go to shoot. */
export const controls = (root, send, enabled) => sling(root, {
  enabled,
  aim: (x, y, p) => send({ aim: x === null ? null : [r(onScreen(x, y)), r(p)] }),
  shoot: (x, y, p) => send({ shoot: [r(onScreen(x, y)), r(p)] }),
});

/** TV mode: what a phone does. The picture is on the TV. */
export function mount({ root, send, say }) {
  let can = false;
  const off = controls(root, send, () => can);
  say('Wait for your turn');
  return {
    onPad(s) {
      if (s?.can && !can) buzz([60, 60, 60]); // felt in the hand: no need to look
      can = !!s?.can;
      say(can ? 'Your turn: pull back, let go' : 'Wait for your turn', can);
    },
    dispose: off,
  };
}
