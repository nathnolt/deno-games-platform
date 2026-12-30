import { el } from '../../client/dom.js';
import { ahead, arrows, buzz, desk, hitter, key, sling } from '../../client/pad-kit.js';
import { clubPicture, itemPicture } from './art.js';
import { CLUBS } from './course.js';
import { ITEMS } from './shared.js';

const r = (v) => Math.round(v * 1000) / 1000;
/** The controls, for a phone and for a mouse alike: pull back anywhere, let go to shoot. */
export const controls = (root, send, enabled) => sling(root, {
  enabled,
  aim: (x, y, p) => send({ aim: x === null ? null : [r(ahead(x, y)), r(p)] }),
  shoot: (x, y, p) => send({ shoot: [r(ahead(x, y)), r(p)] }),
});

/** TV mode. Left: turn (the camera turns with you). Right: hold to hit, clubs above it. Map: from above and back. */
export function mount({ root, send, say }) {
  let s = {};
  let map = false;
  const can = () => !!s.can;
  const turn = arrows({ add: (v) => send({ yaw: r(v) }), enabled: can, step: 0.035, rate: 1, names: ['Turn left', 'Turn right'] });
  const hit = hitter('Hold to hit', { enabled: can, show: (p) => send({ aim: p === null ? null : [0, p] }), shoot: (p) => send({ shoot: [0, p] }) });
  const pick = (d) => can() && send({ club: ((s.cl ?? 0) + d + CLUBS.length) % CLUBS.length });
  const prev = key('Previous club', { pic: 'left', flat: true, text: 'Club', press: () => pick(-1) });
  const next = key('Next club', { pic: 'right', flat: true, text: 'Club', press: () => pick(1) });
  const look = (on) => { map = on; send({ map: on ? 1 : 0 }); draw(); };
  const mapKey = key('Map', { pic: 'map', flat: true, text: 'Map', press: () => can() && look(true) });
  const back = key('Back', { pic: 'back', flat: true, text: 'Back', press: () => look(false) });
  const back2 = key('Back to the ball', { flat: true, press: () => look(false) });
  // the club in hand, and under it the power-up: that one takes the whole pad while the ball rolls and a tap does something
  const item = key('Power-up', { flat: true, press: () => { buzz(25); send({ use: 1 }); } });
  item.root.classList.add('item');
  const club = el('div', { class: 'now' });
  const info = { root: el('div', { class: 'info' }, club, item.root) };
  const d = desk(root, [turn.l, turn.r, turn, hit, prev, next, mapKey, back, back2, item]);
  const item0 = () => { item.root.className = item.root.className.replace(/ ?\bat-\w+/g, ''); if (item.root.parentNode !== info.root) info.root.append(item.root); };
  let shown = '';
  function draw() {
    const it = ITEMS[s.ar >= 0 ? s.ar : s.it];
    const now = it && s.ar < 0 && (s.roll ? it.when !== 'aim' : s.can && it.when !== 'roll');
    const tap = !!(s.roll && now);
    root.classList.toggle('tapnow', tap);
    root.classList.toggle('noitem', s.it === null || s.it === undefined);
    item.root.classList.toggle('dim', !now);
    if (tap) d.set({ all: item });
    else { item0(); d.set(map ? { tl: back, l: turn.l, r: turn.r, i: info, tr1: prev, tr2: next, m: back2 } : { tl: mapKey, l: turn.l, r: turn.r, i: info, tr1: prev, tr2: next, m: hit }); }
    say(s.can ? (map ? 'Map: turn, then go back' : 'Your turn') : tap ? 'Tap anywhere to use it' : s.roll ? 'Rolling' : 'Wait for your turn', s.can || tap);
    const text = !it ? 'No power-up' : s.ar >= 0 ? `${it.name} is on` : tap ? `${it.name}!` : it.name;
    if (`${text}${!!now}${s.cl}` === shown) return;
    shown = `${text}${!!now}${s.cl}`;
    const c = CLUBS[s.cl ?? 0];
    club.replaceChildren(clubPicture(c.loft), el('b', {}, c.name), el('small', {}, c.tip));
    item.root.firstChild.replaceChildren(el('span', { class: 'now' }, it ? itemPicture(it.id, 144) : '', el('b', {}, text), it && s.ar < 0 && !s.roll ? el('small', {}, now ? 'tap to use' : 'tap it while you roll') : ''));
  }
  draw();
  return {
    onPad(p) {
      const mine = p?.can && !s.can;
      s = p ?? {};
      if (!s.can) { map = false; hit.stop(); turn.stop(); }
      if (mine) buzz([60, 60, 60]); // felt in the hand: no need to look
      draw();
    },
    dispose() { root.classList.remove('tapnow', 'noitem'); d.off(); },
  };
}
