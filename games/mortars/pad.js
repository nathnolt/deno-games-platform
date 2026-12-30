import { el } from '../../client/dom.js';
import { buzz, group, key, layout, onScreen, place, sling, stick, throttle, track, zone } from '../../client/pad-kit.js';
import { drawWeapon } from './art.js';
import { WEAPONS } from './shared.js';

const r = (v) => Math.round(v * 1000) / 1000;
/** Left half: walk, flick up = jump. Right half: pull back and let go = fire, tap = next weapon. `whole`: a mouse may pull anywhere. */
export function controls(root, send, enabled, whole = false) {
  const aim = sling(root, {
    part: whole ? 'all' : 'right',
    enabled,
    aim: (x, y, p) => send({ aim: x === null ? null : [r(onScreen(x, y)), r(p)] }),
    shoot: (x, y, p) => send({ shoot: [r(onScreen(x, y)), r(p)] }),
    tap: () => enabled() && send({ weapon: 1 }),
  });
  if (whole) return aim;
  let was = 0;
  return group(aim, stick(root, {
    part: 'left',
    change(x) { const v = Math.abs(x) < 0.3 ? 0 : Math.sign(x); if (v !== was) { was = v; send({ move: v }); } },
    flick: () => { buzz(12); send({ jump: 1 }); },
  }));
}

/** The dial: put a thumb on it, and the needle points there and stays. For weapons with a cross it moves the cross instead. */
function dial(send, state) {
  const needle = el('div', { class: 'needle' });
  const face = el('div', { class: 'ring dial' }, needle);
  const tip = el('div', { class: 'tip' }, 'Aim');
  const root = zone('aim', tip, face);
  const go = throttle((v) => send(v));
  let sum = [0, 0];
  const cross = throttle(() => { send({ cursor: sum.map((v) => Math.round(v * 10) / 10) }); sum = [0, 0]; });
  const move = (f) => {
    if (!state().can) return;
    if (state().target) { if (f.dx || f.dy) { sum = [sum[0] + (f.dx ?? 0) * 0.17, sum[1] - (f.dy ?? 0) * 0.17]; cross(); } return; }
    const x = f.x - f.cx;
    const y = f.y - f.cy;
    if (Math.hypot(x, y) < 14) return;
    const a = r(Math.atan2(y, x));
    needle.style.transform = `rotate(${a}rad)`;
    go({ point: a });
  };
  const off = track(root, 'all', {
    move,
    down(f) {
      const b = face.getBoundingClientRect();
      const [cx, cy] = place(b.left + b.width / 2, b.top + b.height / 2);
      f.on = Math.hypot(f.x - cx, f.y - cy) < b.width * 0.75;
      [f.cx, f.cy] = f.on ? [cx, cy] : [f.x, f.y]; // beside it: then around the thumb
      move(f);
    },
  });
  return {
    root, off,
    show(a, target) {
      face.classList.toggle('target', target);
      tip.textContent = target ? 'Slide to move the cross' : 'Aim';
      if (a !== null && !target) needle.style.transform = `rotate(${a}rad)`;
    },
  };
}

const picture = (i) => { const c = el('canvas', { width: 96, height: 96 }); drawWeapon(c.getContext('2d'), WEAPONS[i].id, 48, 51, 33); return c; };

/** TV mode: walk, jump, aim, fire, and a page of weapons to tap on. */
export function mount({ root, send, say }) {
  let s = {};
  const hold = (label, pic, on, stop) => key(label, { pic, flat: true, press: () => send(on), release: () => send(stop) });
  const l = hold('Walk left', 'left', { move: -1 }, { move: 0 });
  const rt = hold('Walk right', 'right', { move: 1 }, { move: 0 });
  const jump = key('Jump', { flat: true, press: () => send({ jump: 1 }), release: () => send({ jump: 0 }) });
  const up = hold('Aim up', 'up', { turn: 1 }, { turn: 0 });
  const down = hold('Aim down', 'down', { turn: -1 }, { turn: 0 });
  const fire = key('Fire', { flat: true, press: () => send({ fire: 1 }), release: () => { buzz(25); send({ fire: 0 }); } });
  const aim = dial(send, () => ({ can: s.can, target: WEAPONS[s.w ?? 0].use === 'target' }));
  const now = el('span', { class: 'now' });
  const choose = key('Weapon', { flat: true, press: () => { armed = false; list(true); } });
  choose.root.firstChild.replaceChildren(now);
  let armed = false; // the tap that opens the page must not choose the weapon that appears under it
  const picker = el('div', { class: 'picker mk-solid', onpointerdown: () => { armed = true; } });
  const names = [['wpn', choose], ['aimz', aim], ['up', up], ['dn', down], ['wl', l], ['wr', rt], ['jmp', jump], ['fir', fire]];
  for (const [c, k] of names) k.root.classList.add(c);
  const clean = layout(root, 'mortar', names.map(([, k]) => k.root), names.map(([, k]) => k.off));

  function list(open) {
    if (!open) return picker.remove();
    picker.replaceChildren(...WEAPONS.map((w, i) => (s.am?.[i] ? el('button', {
      class: `gun press${i === s.w ? ' on' : ''}`,
      onclick: () => { if (!armed) return; buzz(12); send({ w: i }); list(false); },
    }, picture(i), el('b', {}, w.name), el('small', {}, s.am[i] > 0 ? `${s.am[i]} left` : 'always'))  : '')), el('button', { class: 'gun back press', onclick: () => armed && list(false) }, 'Close'));
    root.append(picker);
  }

  say('Wait for your turn');
  return {
    onPad(next) {
      if (!next || next.watching) return say('Watching');
      if (next.can && !s.can) buzz([60, 60, 60]);
      if (!next.can && !next.move) list(false);
      const changed = next.w !== s.w || String(next.am) !== String(s.am);
      s = next;
      const w = WEAPONS[s.w];
      if (changed) { now.replaceChildren(picture(s.w), el('b', {}, w.name), el('small', {}, s.am[s.w] > 0 ? `${s.am[s.w]} left` : 'change')); if (picker.isConnected) list(true); }
      fire.label(s.dig ? 'Stop' : w.use === 'power' ? 'Hold to fire' : w.tool ? 'Use' : 'Fire');
      aim.show(s.a, w.use === 'target');
      say(s.out ? 'Out! Watch the others' : s.can ? (s.fly ? 'Hold Jump to fly' : w.tip) : s.move ? 'Run for cover!' : 'Wait for your turn', s.can || s.move);
    },
    dispose() { picker.remove(); clean(); },
  };
}
