import { buzz, onScreen, shotPad, sling } from '../../client/pad-kit.js';

const r = (v) => Math.round(v * 1000) / 1000;
/** The controls, for a phone and for a mouse alike: pull back anywhere, let go to shoot. */
export const controls = (root, send, enabled) => sling(root, {
  enabled,
  aim: (x, y, p) => send({ aim: x === null ? null : [r(onScreen(x, y)), r(p)] }),
  shoot: (x, y, p) => send({ shoot: [r(onScreen(x, y)), r(p)] }),
});

/** TV mode: what a phone does. The picture is on the TV. */
export function mount({ root, send, say }) {
  let s = {};
  const pad = shotPad(root, { send, enabled: () => !!s.can, angle: onScreen, face: () => s.face ?? 0, step: 0.012, rate: 0.7 });
  say('Wait for your turn');
  return {
    onPad(next) {
      const mine = next?.can && !s.can;
      s = next ?? {};
      if (mine) { pad.newTurn(); buzz([60, 60, 60]); } // felt in the hand: no need to look
      say(s.can ? 'Your turn' : 'Wait for your turn', s.can);
    },
    dispose: pad.off,
  };
}
