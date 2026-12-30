import { el } from '../../client/dom.js';
import { analog, button, buzz, desk, key, stick } from '../../client/pad-kit.js';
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

/** TV mode: the stick is always on the left and the button always on the right. A side that a little game does not need says so. */
function drawn(root, send, game) {
  const { control, button: label = 'Jump' } = GAMES[game];
  if (control === 'tap' || control === 'hold') { // one button: then the whole phone is that button
    const big = key(label, { flat: true, every: control === 'tap', press: () => send({ a: 1 }), release: () => send({ a: 0 }) });
    big.root.classList.add('whole');
    const d = desk(root, [big]);
    d.set({ all: big });
    return { off: d.off, show(s) { big.label(s.n === undefined ? s.b ?? label : `${s.b} (${s.n})`); big.root.classList.toggle('dim', s.on === false); } };
  }
  const empty = (text) => ({ root: el('div', { class: 'hint' }, text) });
  const left = control === 'stick' || control === 'both' ? analog({ change: (x, y) => send({ m: [x, y] }) }) : empty('No walking in this one');
  const right = control === 'stick' ? empty('No button in this one') : key(label, { press: () => send({ a: 1 }), release: () => send({ a: 0 }) });
  const d = desk(root, [left, right]);
  d.set({ big: left, tallm: right });
  return { off: d.off, show(s) { right.root.classList.toggle('dim', s.on === false && control === 'both'); } };
}

export function mount({ root, send, say }) {
  let off = null;
  let game = null;
  let was = {};
  return {
    onPad(s) {
      if (!s || s.watching) return say('Watching');
      if (s.g !== game) { // the next little game has its own controls
        off?.off();
        game = s.g;
        off = drawn(root, send, game);
      }
      off.show(s);
      if (s.on && was.on === false && s.b) buzz([50, 50, 50]);
      if (s.play && !was.play) buzz([40, 40, 40]);
      if (s.out && !was.out) buzz(220);
      say(s.out ? 'Out! Next round soon' : s.ghost ? 'Practice: it cannot hit you yet' : GAMES[game].how, !s.out);
      was = s;
    },
    dispose: () => off?.off(),
  };
}
