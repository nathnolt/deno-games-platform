import { button, buzz, dpad, key, layout, stick } from '../../client/pad-kit.js';
import { GAMES } from './shared.js';

const r = (v) => Math.round(v * 100) / 100;
/** Touch in an ordinary game window: nothing is drawn over the game. 'both': left half moves, right half is the button. */
export function touchControls(root, send, control) {
  const move = (x, y) => send({ m: [r(x), r(y)] });
  const press = { press: () => send({ a: 1 }), release: () => send({ a: 0 }) };
  const offs = control === 'tap' || control === 'hold' ? [button(root, press)]
    : control === 'stick' ? [stick(root, { change: move })]
    : [stick(root, { part: 'left', change: move }), button(root, { part: 'right', ...press })];
  return () => offs.forEach((off) => off());
}

/** TV mode: a direction pad, a button, or both, whatever the little game needs. */
function drawn(root, send, game) {
  const { control, button: label = 'Jump' } = GAMES[game];
  const parts = [];
  if (control === 'stick' || control === 'both') parts.push(dpad({ change: (x, y) => send({ m: [x, y] }) }));
  if (control !== 'stick') parts.push(key(label, { press: () => send({ a: 1 }), release: () => send({ a: 0 }) }));
  return layout(root, parts.length > 1 ? 'two' : '', parts.map((p) => p.root), parts.map((p) => p.off));
}

export function mount({ root, send, say }) {
  let off = null;
  let game = null;
  let was = {};
  return {
    onPad(s) {
      if (!s || s.watching) return say('Watching');
      if (s.g !== game) { // the next little game has its own controls
        off?.();
        game = s.g;
        off = drawn(root, send, game);
      }
      if (s.play && !was.play) buzz([40, 40, 40]);
      if (s.out && !was.out) buzz(220);
      say(s.out ? 'Out! Next round soon' : GAMES[game].how, !s.out);
      was = s;
    },
    dispose: () => off?.(),
  };
}
