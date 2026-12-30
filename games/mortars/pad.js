import { el } from '../../client/dom.js';
import { analog, buzz, desk, group, key, onScreen, sling, stick } from '../../client/pad-kit.js';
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

const picture = (i) => { const c = el('canvas', { width: 96, height: 96 }); drawWeapon(c.getContext('2d'), WEAPONS[i].id, 48, 51, 33); return c; };

/**
 * TV mode, in two modes.
 *   Move: arrows walk; Jump, and Fire mode above it.
 *   Fire: arrows aim (or a stick, for weapons with a cross), small arrows change the weapon, hold Fire. Back = walk again.
 */
export function mount({ root, send, say }) {
  let s = {};
  let fire = false;
  const hold = (label, pic, on, stop) => key(label, { pic, flat: true, press: () => send(on), release: () => send(stop) });
  const wl = hold('Walk left', 'left', { move: -1 }, { move: 0 });
  const wr = hold('Walk right', 'right', { move: 1 }, { move: 0 });
  const jump = key('Jump', { flat: true, press: () => send({ jump: 1 }), release: () => send({ jump: 0 }) });
  const toFire = key('Fire mode', { flat: true, press: () => s.can && go(true) });
  const back = key('Back', { pic: 'back', flat: true, text: 'Back', press: () => go(false) });
  const al = hold('Aim left', 'left', { rot: -1 }, { rot: 0 });
  const ar = hold('Aim right', 'right', { rot: 1 }, { rot: 0 });
  const cross = analog({ label: 'Move the cross', change: (x, y) => send({ push: [x, y] }) });
  const shoot = key('Hold to fire', { flat: true, press: () => send({ fire: 1 }), release: () => { buzz(25); send({ fire: 0 }); } });
  const pick = (dir) => { // the next one there is still ammunition for
    if (!s.can) return;
    let i = s.w;
    do i = (i + dir + WEAPONS.length) % WEAPONS.length; while (!s.am[i]);
    send({ w: i });
  };
  const prev = key('Previous weapon', { pic: 'left', flat: true, text: 'Weapon', press: () => pick(-1) });
  const next = key('Next weapon', { pic: 'right', flat: true, text: 'Weapon', press: () => pick(1) });
  const now = el('span', { class: 'now' });
  const all = key('All weapons', { flat: true, press: () => { armed = false; list(true); } });
  all.root.firstChild.replaceChildren(now);
  let armed = false; // the tap that opens the page must not choose the weapon that appears under it
  const picker = el('div', { class: 'picker mk-solid', onpointerdown: () => { armed = true; } });
  const d = desk(root, [wl, wr, jump, toFire, back, al, ar, cross, shoot, prev, next, all]);

  function go(on) {
    fire = on;
    send({ ready: on ? 1 : 0 });
    draw();
  }
  function draw() {
    const w = WEAPONS[s.w ?? 0];
    if (fire && s.can) d.set({ tl: back, ...(w.use === 'target' ? { left: cross } : { l: al, r: ar }), i: all, tr1: prev, tr2: next, m: shoot });
    else d.set({ l: wl, r: wr, m: jump, tr: s.can ? toFire : null });
    jump.label(s.fly ? 'Hold to fly' : 'Jump');
    shoot.label(s.dig ? 'Stop' : w.use === 'power' ? 'Hold to fire' : w.tool ? 'Use' : 'Fire');
    say(s.out ? 'Out! Watch the others' : s.can ? (s.fly ? 'Hold Jump to fly' : s.dig ? 'Digging: arrows steer' : fire ? w.tip : 'Walk, jump, or go to Fire mode') : s.move ? 'Run for cover!' : 'Wait for your turn', s.can || s.move);
  }
  function list(open) {
    if (!open) return picker.remove();
    picker.replaceChildren(...WEAPONS.map((w, i) => (s.am?.[i] ? el('button', {
      class: `gun press${i === s.w ? ' on' : ''}`,
      onclick: () => { if (!armed) return; buzz(12); send({ w: i }); list(false); },
    }, picture(i), el('b', {}, w.name), el('small', {}, s.am[i] > 0 ? `${s.am[i]} left` : 'always')) : '')), el('button', { class: 'gun back press', onclick: () => armed && list(false) }, 'Close'));
    root.append(picker);
  }

  draw();
  return {
    onPad(p) {
      if (!p || p.watching) return say('Watching');
      if (p.can && !s.can) { fire = false; buzz([60, 60, 60]); } // a new turn starts with walking
      if (!p.can) list(false);
      if (p.fly && !s.fly) fire = false; // the propeller: steer with the walking arrows
      const changed = p.w !== s.w || String(p.am) !== String(s.am);
      s = p;
      if (changed) {
        now.replaceChildren(picture(s.w), el('b', {}, WEAPONS[s.w].name), el('small', {}, s.am[s.w] > 0 ? `${s.am[s.w]} left` : 'see all'));
        if (picker.isConnected) list(true);
      }
      draw();
    },
    dispose() { picker.remove(); d.off(); },
  };
}
