import { el } from '../../client/dom.js';
import { ahead, buzz, key, shotPad, sling } from '../../client/pad-kit.js';
import { itemPicture } from './art.js';
import { ITEMS } from './shared.js';

const r = (v) => Math.round(v * 1000) / 1000;
/** The controls, for a phone and for a mouse alike: pull back anywhere, let go to shoot. */
export const controls = (root, send, enabled) => sling(root, {
  enabled,
  aim: (x, y, p) => send({ aim: x === null ? null : [r(ahead(x, y)), r(p)] }),
  shoot: (x, y, p) => send({ shoot: [r(ahead(x, y)), r(p)] }),
});

/** TV mode: what a phone does. The picture is on the TV. */
export function mount({ root, send, say }) {
  let s = {};
  const pad = shotPad(root, { send, enabled: () => !!s.can, angle: ahead });
  // the power-up: a bar above the controls, and the whole pad while the ball rolls and a tap does something
  const item = key('Power-up', { flat: true, press: () => { buzz(25); send({ use: 1 }); } });
  item.root.classList.add('item');
  root.prepend(item.root);
  root.classList.add('withitem');
  let shown = '';
  const show = () => {
    const it = ITEMS[s.ar >= 0 ? s.ar : s.it];
    const now = it && s.ar < 0 && (s.roll ? it.when !== 'aim' : s.can && it.when !== 'roll');
    root.classList.toggle('withitem', s.it !== null && s.it !== undefined);
    root.classList.toggle('tapnow', !!(s.roll && now));
    item.root.classList.toggle('dim', !now);
    const text = !it ? 'No power-up' : s.ar >= 0 ? `${it.name} is on` : s.roll && now ? `${it.name}!` : it.name;
    if (text + !!now === shown) return;
    shown = text + !!now;
    item.root.firstChild.replaceChildren(el('span', { class: 'now' }, it ? itemPicture(it.id, 144) : '', el('b', {}, text), it && s.ar < 0 && !s.roll ? el('small', {}, now ? 'tap to use' : it.when === 'roll' ? 'use it while you roll' : '') : ''));
  };
  say('Wait for your turn');
  return {
    onPad(next) {
      const mine = next?.can && !s.can;
      s = next ?? {};
      if (mine) { pad.newTurn(); buzz([60, 60, 60]); } // felt in the hand: no need to look
      show();
      const tap = root.classList.contains('tapnow');
      say(s.can ? 'Your turn' : tap ? 'Tap anywhere to use it' : s.roll ? 'Rolling' : 'Wait for your turn', s.can || tap);
    },
    dispose() { item.off(); root.classList.remove('withitem', 'tapnow'); pad.off(); },
  };
}
