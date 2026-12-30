import { button, buzz, stick } from '../../client/pad-kit.js';

const r = (v) => Math.round(v * 100) / 100;
/** How each kind of control works on a touch surface. 'both': left half moves, right half is the button. */
export function touchControls(root, send, control) {
  const move = (x, y) => send({ m: [r(x), r(y)] });
  const press = { press: () => send({ a: 1 }), release: () => send({ a: 0 }) };
  const offs = control === 'tap' || control === 'hold' ? [button(root, press)]
    : control === 'stick' ? [stick(root, { change: move })]
    : [stick(root, { part: 'left', change: move }), button(root, { part: 'right', ...press })];
  return () => offs.forEach((off) => off());
}
const SAY = { tap: 'Tap anywhere', hold: 'Hold anywhere', stick: 'Slide anywhere', both: 'Left: slide. Right: tap' };

export function mount({ root, send, say }) {
  let off = null;
  let control = null;
  let was = {};
  return {
    onPad(s) {
      if (!s || s.watching) return say('Watching');
      if (s.control !== control) { // the next little game may use another kind
        off?.();
        control = s.control;
        off = touchControls(root, send, control);
      }
      if (s.play && !was.play) buzz([40, 40, 40]);
      if (s.out && !was.out) buzz(220);
      say(s.out ? 'Out! Next round soon' : SAY[control], !s.out);
      was = s;
    },
    dispose: () => off?.(),
  };
}
