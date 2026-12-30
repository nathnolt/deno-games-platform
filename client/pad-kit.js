import { el } from './dom.js';

// Touch controls that never need looking at: they start wherever a finger lands, anywhere in a large area.
// The same code drives phones in TV mode and mouse / touch in an ordinary game window.

/**
 * On a phone the controls can be shown turned (see play.js): 0, or 90 / -90 degrees. Browsers report touches in the coordinates of the
 * screen; place() turns them into the coordinates of what people see. Only differences matter, so there is no offset to add.
 */
export const hold = { turn: 0 };
export const place = (x, y) => (hold.turn === 90 ? [y, -x] : hold.turn === -90 ? [-y, x] : [x, y]);

/** Follows fingers (or the mouse) that start in one part of `root`. part: 'all' | 'left' | 'right' */
export function track(root, part, { down, move, up }, max = 1) {
  const active = new Map();
  const mine = (e) => {
    const r = root.getBoundingClientRect();
    const left = e.clientX < r.left + r.width / 2;
    return part === 'all' || (part === 'left') === left;
  };
  const onDown = (e) => {
    if (e.button > 0 || active.size >= max || !mine(e) || e.target.closest?.('button, input, select, a, .mk-solid')) return;
    e.preventDefault();
    try { root.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const [x, y] = place(e.clientX, e.clientY);
    active.set(e.pointerId, { x0: x, y0: y, x, y, t: performance.now(), far: 0 });
    down?.(active.get(e.pointerId), active);
  };
  const onMove = (e) => {
    const f = active.get(e.pointerId);
    if (!f) return;
    const [x, y] = place(e.clientX, e.clientY);
    f.dx = x - f.x;
    f.dy = y - f.y;
    f.x = x;
    f.y = y;
    f.far = Math.max(f.far, Math.hypot(f.x - f.x0, f.y - f.y0));
    move?.(f, active);
  };
  const onUp = (e) => {
    const f = active.get(e.pointerId);
    if (!f) return;
    active.delete(e.pointerId);
    up?.(f, active, e.type === 'pointercancel');
  };
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  return () => {
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
  };
}

/** Sends at most every `ms`, always including the latest value. */
export function throttle(send, ms = 33) {
  let timer = 0;
  let next;
  let last = 0;
  const flush = () => {
    timer = 0;
    last = performance.now();
    send(next);
  };
  const f = (v) => {
    next = v;
    if (timer) return;
    const wait = last + ms - performance.now();
    if (wait <= 0) flush();
    else timer = setTimeout(flush, wait);
  };
  f.cancel = () => { clearTimeout(timer); timer = 0; };
  return f;
}

export const buzz = (pattern) => { try { navigator.vibrate?.(pattern); } catch { /* not allowed */ } };

const tapLike = (f) => f.far < 14 && performance.now() - f.t < 350;

/**
 * Pull back and let go, starting anywhere. (vx, vy) is the direction of the SHOT on the screen (opposite to the pull), power 0..1.
 * Pulling further than full power is allowed and makes the direction finer. Going back to the start cancels.
 *   aim(vx, vy, power) | aim(null)    shoot(vx, vy, power)    tap()    enabled() -> is it my turn?
 */
export function sling(root, { part = 'all', aim, shoot, tap, enabled = () => true, show }) {
  const send = throttle((v) => aim(...v));
  const full = () => Math.max(90, Math.min(230, Math.min(root.clientWidth, root.clientHeight) * 0.42));
  const DEAD = 16;
  let click = 0;
  const read = (f) => {
    const px = f.x0 - f.x;
    const py = f.y0 - f.y;
    const d = Math.hypot(px, py);
    return d < DEAD ? null : [px / d, py / d, Math.min(1, (d - DEAD) / (full() - DEAD))];
  };
  return track(root, part, {
    down(f) { f.on = enabled(); click = 0; },
    move(f) {
      if (!f.on) { if (enabled()) { f.on = true; f.x0 = f.x; f.y0 = f.y; } return; } // the thumb was already down when the turn came
      const v = read(f);
      const step = v ? Math.floor(v[2] * 8) : 0; // a little click per step of power, so the thumb feels how far it is
      if (step !== click) { click = step; buzz(8); }
      show?.(v ? f.x - f.x0 : 0, v ? f.y - f.y0 : 0);
      send(v ?? [null]);
    },
    up(f, _, cancelled) {
      send.cancel();
      show?.(null);
      if (!f.on) return;
      const v = read(f);
      if (cancelled || !v || !enabled()) { aim(null); if (!cancelled && tapLike(f)) tap?.(); return; }
      buzz(25);
      shoot(...v);
    },
  });
}
/** Direction as an angle on the screen: 0 = right, positive = downwards. */
export const onScreen = (vx, vy) => Math.atan2(vy, vx);
/** Direction seen from behind a player: 0 = straight ahead (up), positive = to the right. */
export const ahead = (vx, vy) => Math.atan2(vx, -vy);

/** A joystick whose centre is wherever the thumb lands and trails after it. change(x, y) with -1..1; flick('up' | ...) for quick swipes. */
export function stick(root, { part = 'all', change, flick, tap }) {
  const send = throttle((v) => change(...v), 25);
  const REACH = 46;
  return track(root, part, {
    down(f) { f.cx = f.x; f.cy = f.y; },
    move(f) {
      let x = f.x - f.cx;
      let y = f.y - f.cy;
      const d = Math.hypot(x, y);
      if (d > REACH) { // the centre is dragged along: turning round never needs a long way back
        f.cx += x * (1 - REACH / d);
        f.cy += y * (1 - REACH / d);
        x *= REACH / d;
        y *= REACH / d;
      }
      if (flick && !f.flicked && f.y0 - f.y > 40 && f.y0 - f.y > Math.abs(f.x - f.x0) * 1.2 && performance.now() - f.t < 260) { f.flicked = true; flick('up'); }
      if (f.dy < -9 && flick && performance.now() - (f.lastFlick ?? 0) > 350 && Math.abs(f.dy) > Math.abs(f.dx) * 1.5 && !f.flicked) { f.lastFlick = performance.now(); flick('up'); }
      send(Math.hypot(x, y) < 9 ? [0, 0] : [x / REACH, y / REACH]);
    },
    up(f) {
      send.cancel();
      change(0, 0);
      if (tapLike(f)) tap?.();
    },
  });
}

/** One big button. press() and release(). */
export function button(root, { part = 'all', press, release }) {
  return track(root, part, { down: () => { buzz(12); press(); }, up: () => release?.() }, 3);
}

/** Relative movement, like a laptop's touchpad. move(dx, dy) in pixels; second(true | false) when another finger joins or leaves. */
export function touchpad(root, { part = 'all', move, second }) {
  let main = null;
  return track(root, part, {
    down(f, all) { if (!main) main = f; if (all.size === 2) { buzz(12); second?.(true); } },
    move(f) { if (f === main) move(f.dx, f.dy); },
    up(f, all) {
      if (f === main) main = all.values().next().value ?? null;
      if (all.size === 1) second?.(false);
    },
  }, 2);
}

/** Keeps several of the above and removes them together. */
export const group = (...offs) => () => offs.forEach((off) => off());

// ── drawn controls for the phone ──
// Each gets an element of its own ("zone") that is much larger than the picture in it: a thumb that lands beside the button still hits it,
// so people can look at the TV.

const svg = (body, box = '0 0 24 24') => {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="${box}" aria-hidden="true">${body}</svg>`;
  return t.content.firstChild;
};
export const icon = {
  left: () => svg('<path d="M16.5 3.6v16.8L4.5 12z"/>'),
  right: () => svg('<path d="M7.5 3.6v16.8l12-8.4z"/>'),
  up: () => svg('<path d="M3.6 16.5h16.8L12 4.5z"/>'),
  down: () => svg('<path d="M3.6 7.5h16.8L12 19.5z"/>'),
  back: () => svg('<path d="M15 4.5 7.5 12l7.5 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  turn: () => svg('<rect x="3.5" y="9" width="9" height="12" rx="1.8" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12.5 4.5h3a4.5 4.5 0 0 1 4.5 4.5v3M16.8 9.6l3.2 3.2 3.2-3.2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  more: () => svg('<path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'),
};
export const zone = (cls = '', ...kids) => el('div', { class: `zone ${cls}` }, ...kids);

/** A button to tap or hold. press(), release(cancelled). `flat`: fills its zone instead of being round. */
export function key(label, { press, release, pic, flat = false }) {
  const cap = el('div', { class: `cap${flat ? ' flat' : ''}` }, ...(pic ? [icon[pic]()] : []), ...(pic && flat ? [] : [label]));
  const root = zone('', cap);
  root.setAttribute('role', 'button');
  root.setAttribute('aria-label', label);
  const off = track(root, 'all', {
    down(_, all) { if (all.size > 1) return; root.classList.add('down'); buzz(12); press?.(); },
    up(_, all, cancelled) { if (all.size) return; root.classList.remove('down'); release?.(cancelled); },
  }, 3);
  return { root, off, label: (t) => { if (cap.lastChild.textContent !== t) cap.lastChild.textContent = t; } };
}

/**
 * A direction pad. Tap or hold an arrow, or slide between them. change(x, y): a direction of length 1, or 0, 0.
 * Landing beside the drawing works too: then the centre is where the thumb landed. `four`: no diagonals.
 */
export function dpad({ change, four = false }) {
  const arm = (r) => `<g transform="rotate(${r} 50 50)"><path class="arm" d="M37 4h26q4 0 4 4v23L50 48 33 31V8q0-4 4-4z"/><path class="tri" d="M50 12l9 12H41z"/></g>`;
  const pic = svg([0, 90, 180, 270].map(arm).join(''), '0 0 100 100');
  const arms = [...pic.querySelectorAll('.arm')]; // up, right, down, left
  const cross = el('div', { class: 'cross' }, pic);
  const root = zone('', cross);
  let was = '0,0';
  const set = (x, y) => {
    if (four && (x || y)) [x, y] = Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
    else if (x || y) { // eight directions feel crisp; a tap on an arrow is exactly that direction
      const a = Math.round(Math.atan2(y, x) / (Math.PI / 4)) * (Math.PI / 4);
      [x, y] = [Math.round(Math.cos(a) * 100) / 100, Math.round(Math.sin(a) * 100) / 100];
    }
    const k = `${x},${y}`;
    if (k === was) return;
    was = k;
    if (x || y) buzz(8);
    [y < -0.5, x > 0.5, y > 0.5, x < -0.5].forEach((on, i) => arms[i].classList.toggle('on', on));
    change(x, y);
  };
  const at = (f) => {
    const x = f.x - f.cx;
    const y = f.y - f.cy;
    const d = Math.hypot(x, y);
    if (d > f.reach) { f.cx += x * (1 - f.reach / d); f.cy += y * (1 - f.reach / d); } // sliding far drags the centre along
    set(...(d < 14 ? [0, 0] : [x / d, y / d]));
  };
  const off = track(root, 'all', {
    down(f) {
      const r = cross.getBoundingClientRect();
      const [cx, cy] = place(r.left + r.width / 2, r.top + r.height / 2);
      const on = Math.hypot(f.x - cx, f.y - cy) < r.width * 0.62;
      [f.cx, f.cy] = on ? [cx, cy] : [f.x, f.y];
      f.reach = on ? r.width * 0.5 : 50;
      at(f);
    },
    move: at,
    up: () => set(0, 0),
  });
  return { root, off };
}

/** Pull back and let go, with a drawn ring and a knob that follows the thumb. Options as in sling(). */
export function pullPad(tip, opts) {
  const knob = el('div', { class: 'knob' });
  const ring = el('div', { class: 'ring' }, knob);
  const root = zone('aim', el('div', { class: 'tip' }, tip), ring);
  const off = sling(root, {
    ...opts,
    show(x, y) {
      ring.classList.toggle('on', x !== null && (x || y));
      knob.style.transform = x === null ? '' : `translate(${x}px, ${y}px)`;
    },
  });
  return { root, off };
}

/**
 * Everything for a game with aimed shots. Two ways that work together:
 *   pull back on the ring and let go, or
 *   tap / hold the arrows to turn, hold the big button until the power is right, and let go.
 * send({ aim: [angle, power] | null }) and send({ shoot: [angle, power] }).
 *   angle(vx, vy)   turns a direction on the phone into the game's angle
 *   face()          the angle to start from when nothing has been aimed yet
 *   step, rate      radians per tap, and per second while an arrow is held
 *   limit           largest angle to either side (optional)
 *   steer(v)        optional: while rolling() the arrows steer (-1, 0, 1) instead
 */
export function shotPad(root, { send, enabled, angle, face = () => 0, step = 0.03, rate = 0.9, limit = Infinity, steer, rolling = () => false, verb = 'Hold to hit', extra }) {
  const r = (v) => Math.round(v * 1000) / 1000;
  let aimed = null;
  let timer = 0;
  const SHOWN = 0.4; // the length of the aiming line while only turning
  const now = () => aimed ?? face();
  const stop = () => { clearInterval(timer); timer = 0; };
  const turn = (d) => { aimed = r(Math.max(-limit, Math.min(limit, now() + d))); send({ aim: [aimed, SHOWN] }); };
  const arrow = (dir) => key(dir < 0 ? 'Left' : 'Right', {
    pic: dir < 0 ? 'left' : 'right', flat: true,
    press() {
      if (rolling()) return steer?.(dir);
      if (!enabled()) return;
      turn(dir * step);
      stop();
      const t0 = performance.now();
      timer = setInterval(() => {
        const t = performance.now() - t0;
        if (!enabled()) return stop();
        if (t > 260) turn(dir * rate * 0.04 * Math.min(2, 0.5 + t / 1200)); // slowly at first, then quicker
      }, 40);
    },
    release() { stop(); if (rolling()) steer?.(0); },
  });
  let power = 0;
  let since = 0;
  const hit = key(verb, {
    flat: true,
    press() {
      if (!enabled()) return;
      stop();
      since = performance.now();
      power = 0;
      timer = setInterval(() => {
        if (!enabled()) { since = 0; return stop(); }
        const p = ((performance.now() - since) / 1300) % 2; // up and down again
        power = p < 1 ? p : 2 - p;
        send({ aim: [now(), Math.max(0.05, r(power))] });
      }, 33);
    },
    release(cancelled) {
      stop();
      if (!since) return;
      const quick = performance.now() - since < 140;
      since = 0;
      if (cancelled || quick || !enabled()) return void (enabled() && send({ aim: [now(), SHOWN] })); // a slip of the thumb is not a shot
      buzz(25);
      send({ shoot: [now(), Math.max(0.05, r(power))] });
    },
  });
  const pull = pullPad('Pull back and let go', {
    enabled,
    aim(x, y, p) { if (x === null) return send({ aim: null }); aimed = r(angle(x, y)); send({ aim: [aimed, r(p)] }); },
    shoot(x, y, p) { aimed = r(angle(x, y)); send({ shoot: [aimed, r(p)] }); },
  });
  const [l, rt] = [arrow(-1), arrow(1)];
  root.classList.add('shot');
  root.append(pull.root, el('div', { class: 'row' }, l.root, hit.root, rt.root));
  const offs = [pull.off, l.off, hit.off, rt.off, extra?.(pull.root) ?? (() => {})];
  return { newTurn() { stop(); since = 0; aimed = null; }, off() { stop(); offs.forEach((f) => f()); root.classList.remove('shot'); root.replaceChildren(); } };
}

/** For pads made of keys and zones: puts them in the surface, and takes them away again. */
export function layout(root, cls, kids, offs) {
  root.classList.add(...cls.split(' ').filter(Boolean));
  root.append(...kids);
  return () => { offs.forEach((f) => f()); root.classList.remove(...cls.split(' ').filter(Boolean)); root.replaceChildren(); };
}
