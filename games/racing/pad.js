import { el } from '../../client/dom.js';
import { buzz, key, layout, track, zone } from '../../client/pad-kit.js';

/** TV mode: a gas pedal under one thumb, two lane arrows under the other. */
export function mount({ root, send, say }) {
  const fill = el('div', { class: 'fill' });
  const pedal = el('div', { class: 'cap flat pedal' }, fill, el('b', {}, 'Gas'));
  const gas = zone('gas', pedal);
  let last = -1;
  const set = (g) => {
    g = Math.round(g * 20) / 20;
    if (g === last) return;
    last = g;
    fill.style.transform = `scaleY(${g})`;
    send({ g });
  };
  const off = track(gas, 'all', {
    down() { buzz(10); gas.classList.add('down'); set(1); },
    move(f) { // relative to the highest point of the thumb, so it never runs out of room
      f.top = Math.min(f.top ?? f.y0, f.y);
      set(Math.max(0.15, 1 - Math.max(0, f.y - f.top - 12) / 110));
    },
    up() { gas.classList.remove('down'); set(0); },
  });
  const lane = (dir) => key(dir < 0 ? 'Lane left' : 'Lane right', { pic: dir < 0 ? 'left' : 'right', flat: true, press: () => send({ l: dir }) });
  const [l, r] = [lane(-1), lane(1)];
  const clean = layout(root, 'drive', [el('div', { class: 'row' }, l.root, r.root), gas], [off, l.off, r.off]);
  let was = {};
  say('Hold Gas to drive', true);
  return {
    onPad(s) {
      if (!s || s.watching) return say('Watching');
      if (s.off && !was.off) buzz([120, 60, 120]);
      l.root.classList.toggle('set', s.want < 0);
      r.root.classList.toggle('set', s.want > 0);
      say(s.done ? 'Finished!' : s.off ? 'Off the track!' : s.low === 2 ? 'Empty! Stop in the pit area' : s.low ? 'Fuel is low' : s.want ? 'Changing lane at the next crossing' : 'Let go before corners', s.on && !s.off);
      was = s;
    },
    dispose: clean,
  };
}
