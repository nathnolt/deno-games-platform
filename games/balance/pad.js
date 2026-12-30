import { el } from '../../client/dom.js';
import { analog, buzz, desk, key } from '../../client/pad-kit.js';
import { PHASE, levels, worldKeyOf, worlds } from './shared.js';

/** TV mode. Left: the stick moves your hand. Right: hold on to a block or let go, and turn it. The list of levels is a page of its own. */
export function mount({ root, send, say }) {
  let s = {};
  let page = false;
  const stick = analog({ label: 'Move your hand', change: (x, y) => send({ m: [x, y] }) });
  const grab = key('Grab', { flat: true, press: () => send({ grab: 1 }) });
  const left = key('Turn left', { pic: 'spinl', flat: true, text: 'Turn', press: () => send({ spin: 1 }) });
  const right = key('Turn right', { pic: 'spinr', flat: true, text: 'Turn', press: () => send({ spin: -1 }) });
  const list = key('Levels', { flat: true, press: () => { armed = false; open(true); } });
  const again = key('Start again', { flat: true, press: () => send({ again: 1 }) });
  const d = desk(root, [stick, grab, left, right, list, again]);
  d.set({ tl1: list, tl2: again, left: stick, tr1: left, tr2: right, m: grab });

  let armed = false; // the tap that opens the list must not choose a level
  const box = el('div', { class: 'picker levels mk-solid', onpointerdown: () => { armed = true; } });
  function open(on) {
    page = on;
    if (!on) return box.remove();
    const groups = Object.keys(worlds).map((k) => [worlds[k].name, levels.map((lv, i) => [lv, i]).filter(([lv]) => worldKeyOf(lv) === k)]).filter(([, list]) => list.length);
    box.replaceChildren(...groups.flatMap(([name, list]) => [el('h3', {}, name), ...list.map(([lv, i]) => el('button', {
      class: `gun press${i === s.lv ? ' on' : ''}`,
      onclick: () => { if (!armed) return; buzz(12); send({ level: i }); open(false); },
    }, el('b', {}, lv.name), el('small', {}, lv.difficulty ?? '')))]), s.lv >= 0 ? el('button', { class: 'gun back press', onclick: () => armed && open(false) }, 'Close') : '');
    root.append(box);
  }

  return {
    onPad(p) {
      if (!p || p.watching) return say('Watching');
      if (p.no > (s.no ?? 0)) buzz([40, 40, 40]);
      const first = s.ph === undefined;
      const was = s.ph;
      s = p;
      if (s.ph === PHASE.MENU && (first || was !== PHASE.MENU)) { armed = true; open(true); }
      if (s.ph !== PHASE.MENU && was === PHASE.MENU && page) open(false); // somebody chose one
      grab.label(s.held ? 'Let go' : 'Grab');
      grab.root.classList.toggle('lit', s.held && !s.bad);
      say(s.ph === PHASE.MENU ? 'Choose a level' : s.ph === PHASE.WON ? 'Level cleared!' : s.ph === PHASE.LOST ? 'Lost. Once more...' : s.held ? (s.bad ? 'No room here' : 'Move it over the bowl and let go') : s.on !== null ? 'Grab this block' : 'Down to the table for a block', s.ph === PHASE.PLAY || s.ph === PHASE.MENU);
    },
    dispose() { box.remove(); d.off(); },
  };
}
