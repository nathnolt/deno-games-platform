import { el } from '../../client/dom.js';
import { ahead, arrows, buzz, desk, group, hitter, key, place as seen, sling, throttle, track, zone } from '../../client/pad-kit.js';
import { Motion } from '../../client/motion.js';
import { MAX_ANGLE } from './shared.js';
import { Swing } from './swing.js';

const r = (v) => Math.round(v * 1000) / 1000;
const lane = (x, y) => r(Math.max(-1, Math.min(1, ahead(x, y) / 0.9)) * MAX_ANGLE); // a wide pull is a small angle: lanes are narrow

/** While the ball rolls: slide left and right to curve it. */
function slideToCurve(root, send, rolling) {
  let x0 = null;
  const steer = throttle((v) => send({ steer: v }));
  const down = (e) => { if (rolling()) x0 = seen(e.clientX, e.clientY)[0]; };
  const move = (e) => {
    if (!rolling()) { x0 = null; return; }
    if (x0 === null) { if (e.pointerType === 'touch' || e.buttons) x0 = seen(e.clientX, e.clientY)[0]; return; }
    steer(r(Math.max(-1, Math.min(1, (seen(e.clientX, e.clientY)[0] - x0) / 80))));
  };
  const up = () => { if (x0 !== null) steer(0); x0 = null; };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  return () => {
    steer.cancel();
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
  };
}

/** For a mouse, or touch in an ordinary game window: pull back anywhere and let go, then slide. */
export const controls = (root, send, enabled, rolling) => group(
  sling(root, {
    enabled,
    aim: (x, y, p) => send({ aim: x === null ? null : [lane(x, y), r(p)] }),
    shoot: (x, y, p) => send({ shoot: [lane(x, y), r(p)] }),
  }),
  slideToCurve(root, send, rolling),
);

/** With buttons, in two steps: the arrows choose a place on the lane, then (after Aim) the direction; hold to bowl. Afterwards they curve the ball. */
function buttons({ root, send, say }) {
  let s = {};
  let step = 0; // 0 = place, 1 = direction
  let x = 0;
  let a = 0;
  const can = () => !!s.can;
  const show = (p) => send({ aim: [r(a), p ?? 0] });
  const place = arrows({ enabled: can, step: 0.06, rate: 1.1, names: ['Step left', 'Step right'], add(d) { x = Math.max(-1, Math.min(1, x + d)); send({ place: r(x) }); } });
  const turn = arrows({ enabled: can, step: 0.004, rate: 0.07, names: ['Aim left', 'Aim right'], add(d) { a = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, a + d)); show(); } });
  const curve = (v) => key(v < 0 ? 'Curve left' : 'Curve right', { pic: v < 0 ? 'left' : 'right', flat: true, press: () => send({ steer: v }), release: () => send({ steer: 0 }) });
  const [cl, cr] = [curve(-1), curve(1)];
  const go = (n) => { step = n; if (n) show(); else send({ aim: null }); draw(); };
  const aim = key('Aim', { flat: true, press: () => can() && go(1) });
  const back = key('Back', { pic: 'back', flat: true, text: 'Back', press: () => go(0) });
  const hit = hitter('Hold to bowl', { enabled: can, show, shoot: (p) => send({ shoot: [r(a), p] }) });
  const hint = { root: el('div', { class: 'hint' }) };
  const d = desk(root, [place.l, place.r, place, turn.l, turn.r, turn, cl, cr, aim, back, hit]);
  function draw() {
    if (s.roll) { d.set({ l: cl, r: cr, i: hint }); hint.root.textContent = 'Curve the ball'; } else if (!step) { d.set({ l: place.l, r: place.r, i: hint, m: aim }); hint.root.textContent = '1. Your place on the lane'; } else { d.set({ tl: back, l: turn.l, r: turn.r, i: hint, m: hit }); hint.root.textContent = '2. Direction and power'; }
    say(s.can ? (step ? 'Aim, then hold the button' : 'Choose your place') : s.roll ? 'Left or right: curve the ball' : 'Wait for your turn', s.can || s.roll);
  }
  draw();
  send({ gyro: false });
  return {
    onPad(next) {
      const mine = next?.can && !s.can;
      s = next ?? {};
      if (mine) { step = 0; a = 0; x = s.x ?? 0; buzz([60, 60, 60]); }
      if (!s.can) { hit.stop(); place.stop(); turn.stop(); }
      draw();
    },
    dispose: d.off,
  };
}

/**
 * The phone is the arm. Tilt: your place. Thumb on the screen: turn to aim, swing, and lift the thumb. Tilt while it rolls: a curve.
 * The whole screen is one button, so nobody has to look at it. The sums are in swing.js.
 */
function swinging({ root, send, say, motion }) {
  let s = {};
  let settled = 0;
  let steering = 0;
  const swing = new Swing();
  const shape = el('div', { class: 'phoneshape' }, el('i'));
  const big = el('b');
  const small = el('span');
  const area = zone('swing', shape, big, small);
  area.setAttribute('role', 'button');
  area.setAttribute('aria-label', 'Hold, swing and let go');
  const place = throttle((v) => send({ place: v }));
  const show = throttle(([a, arm]) => { if (swing.held) send({ aim: [a, 0], arm }); });
  const steer = throttle((v) => send({ steer: v }));

  const text = (a, b) => { big.textContent = a; small.textContent = b; };
  function draw() {
    area.classList.toggle('live', !!(s.can || s.roll));
    area.classList.toggle('held', swing.held);
    if (s.roll) text('Tilt to curve', '');
    else if (swing.held) text('Swing and let go', 'Turn to aim first. Lift only your thumb, keep hold of the phone');
    else if (s.can) text('Tilt: your place', 'Then hold your thumb here');
    else text('Wait for your turn', 'Hold the phone like a remote, pointing at the TV');
    say(s.can ? (swing.held ? 'Turn to aim, swing, let go' : 'Tilt, then hold your thumb down') : s.roll ? 'Tilt to curve the ball' : 'Wait for your turn', s.can || s.roll);
  }
  function up() {
    if (!swing.held) return;
    const o = swing.release();
    show.cancel();
    if (!s.can) return;
    if (o) { buzz(45); settled = performance.now() + 180; send({ shoot: [r(o.aim * MAX_ANGLE), r(o.power)] }); s = { ...s, can: false, roll: true }; } else send({ aim: null, arm: null, weak: true });
    draw();
  }
  // Also when the phone takes the touch away (it turns its screen in the middle of a swing): that is a thumb coming up.
  const off = track(area, 'all', { down() { if (!s.can) return; place.cancel(); swing.hold(); buzz(15); send({ aim: [0, 0], arm: 0 }); draw(); }, up });
  root.append(area);
  motion.onTurn = (m, t) => {
    swing.move(m, t);
    shape.style.transform = `rotate(${Math.round((swing.lean * 180) / Math.PI)}deg)`;
    if (s.can && swing.held) {
      if (swing.forgot) up();
      else show([r(swing.aim * MAX_ANGLE), Math.round(swing.arm * 100) / 100]);
    } else if (s.can) {
      const x = Math.round(swing.place * 100) / 100;
      if (Math.abs(x - (s.x ?? 0)) >= 0.02) { s.x = x; place(x); }
    } else if (s.roll) {
      if (settled) { if (performance.now() < settled) return; settled = 0; swing.settle(); }
      const v = Math.round(swing.curve * 20) / 20;
      if (v !== steering) { steering = v; steer(v); }
    }
  };
  send({ gyro: true });
  draw();
  return {
    onPad(next) {
      const mine = next?.can && !s.can;
      const x = s.x; // what was sent last is newer than what comes back
      s = { ...next };
      if (s.can && !mine) s.x = x;
      if (mine) { send({ gyro: true }); buzz([60, 60, 60]); }
      if (!s.can && swing.held) { swing.drop(); settled = performance.now() + 250; } // the time was up
      if (!s.roll) steering = 0;
      draw();
    },
    dispose() { place.cancel(); show.cancel(); steer.cancel(); off(); motion.onTurn = () => {}; area.remove(); },
  };
}

const WHY = {
  http: ['No swinging on this address', 'Phones only share their movement with pages that start with https. You get buttons instead.'],
  none: ['No movement sensor', 'This phone or browser does not share its movement. You get buttons instead.'],
  denied: ['Swinging is off', 'The phone does not share its movement with this page. To be asked again, close this page and scan the code once more. You get buttons until then.'],
};
const mem = {
  get: () => { try { return localStorage.getItem('bowling'); } catch { return null; } },
  set: (v) => { try { localStorage.setItem('bowling', v); } catch { /* private window */ } },
};
let told = false; // the reason for the buttons is given once

/** TV mode: swinging when the phone can, otherwise buttons. The small button at the top changes that. */
export function mount(ctx) {
  const { root, say } = ctx;
  let ui = null;
  let last;
  const motion = new Motion(() => {});
  const area = el('div', { class: 'swingroot' });
  const swap = el('button', { class: 'swap' });
  root.append(area, swap);
  const use = (make) => {
    ui?.dispose();
    area.replaceChildren();
    area.className = 'swingroot';
    ui = make?.({ ...ctx, root: area, motion }) ?? null;
    if (last !== undefined) ui?.onPad(last);
  };
  const panel = (title, text, label, fn, more) => {
    use(null);
    say('Bowling');
    area.replaceChildren(el('div', { class: 'swingask' }, el('b', {}, title), el('span', {}, text), el('button', { class: 'go', onclick: fn }, label), more ?? ''));
  };
  const toButtons = () => { mem.set('buttons'); choose(); };
  function choose() {
    const can = !WHY[motion.state];
    const wantButtons = mem.get() === 'buttons';
    swap.classList.toggle('hidden', !can || motion.state === 'wait' || (motion.state === 'ask' && !wantButtons));
    swap.textContent = wantButtons ? 'Swing' : 'Buttons';
    if (wantButtons) return use(buttons);
    if (motion.state === 'on') return use(swinging);
    if (motion.state === 'wait') return use(null);
    if (motion.state === 'ask') return panel('Your phone is the bowling arm', 'It asks once whether this page may feel how it moves.', 'Turn on swinging', () => motion.ask(), el('button', { class: 'plain', onclick: toButtons }, 'Use buttons'));
    if (told) return use(buttons);
    panel(...WHY[motion.state], 'OK', () => { told = true; choose(); });
  }
  swap.onclick = () => { buzz(10); if (mem.get() === 'buttons') { mem.set('swing'); choose(); } else toButtons(); };
  motion.onState = choose;
  choose();
  return {
    onPad(next) {
      const mine = next?.can && !last?.can;
      last = next;
      if (ui) ui.onPad(next);
      else if (mine) buzz([60, 60, 60]);
      swap.classList.toggle('away', !!next?.roll);
    },
    dispose() { motion.off(); ui?.dispose(); },
  };
}
