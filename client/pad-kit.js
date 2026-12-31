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
  // On the window: a finger that slides off, or whose element is taken away, is still followed until it is lifted.
  root.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  return () => {
    root.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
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
  map: () => svg('<path d="M3.5 6.5 9 4.2l6 2.3 5.5-2.3v13.3L15 19.8l-6-2.3-5.5 2.3zM9 4.2v13.3M15 6.5v13.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>'),
  spinl: () => svg('<path d="M5 12a7.5 7.5 0 1 0 3-6M8.5 1.8 7.6 6.6l4.8.9" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  spinr: () => svg('<path d="M19 12a7.5 7.5 0 1 1-3-6M15.5 1.8l.9 4.8-4.8.9" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  more: () => svg('<path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'),
};
export const zone = (cls = '', ...kids) => el('div', { class: `zone ${cls}` }, ...kids);

/** A button to tap or hold. press(), release(cancelled). `flat`: fills its zone instead of being round. */
export function key(label, { press, release, pic, flat = false, text, every = false }) {
  const cap = el('div', { class: `cap${flat ? ' flat' : ''}` }, ...(pic ? [icon[pic]()] : []), ...(text ? [el('small', {}, text)] : pic && flat ? [] : [label]));
  const root = zone('', cap);
  root.setAttribute('role', 'button');
  root.setAttribute('aria-label', label);
  const off = track(root, 'all', {
    down(_, all) { if (all.size > 1) { if (every) { release?.(false); buzz(12); press?.(); } return; } // every: each finger is a press of its own
      root.classList.add('down'); buzz(12); press?.(); },
    up(_, all, cancelled) { if (all.size) return; root.classList.remove('down'); release?.(cancelled); },
  }, 3);
  return { root, off, label: (t) => { if (cap.lastChild.textContent !== t) cap.lastChild.textContent = t; } };
}

/**
 * The analog stick: a ring with a knob that follows the thumb. change(x, y), each -1..1, any strength in between; 0, 0 when let go.
 * A thumb that lands beside the ring moves the ring there, so nobody has to look. `line`: only left and right.
 */
export function analog({ change, line = false, label = 'Move' }) {
  const knob = el('div', { class: 'knob' });
  const ring = el('div', { class: `ring stick${line ? ' line' : ''}` }, knob);
  const root = zone('analog', ring);
  root.setAttribute('role', 'slider');
  root.setAttribute('aria-label', label);
  const send = throttle((v) => change(...v), 30);
  const DEAD = 0.13;
  let edge = false;
  const move = (f) => {
    let x = f.x - f.cx;
    let y = line ? 0 : f.y - f.cy;
    const d = Math.hypot(x, y);
    if (d > f.reach * 1.35) { // the ring comes along: turning round never needs a long way back
      const k = 1 - (f.reach * 1.35) / d;
      f.cx += x * k;
      f.cy += y * k;
      x -= x * k;
      y -= y * k;
    }
    const n = Math.min(1, Math.hypot(x, y) / f.reach);
    const a = Math.atan2(y, x);
    if (n === 1 !== edge) { edge = n === 1; if (edge) buzz(6); }
    knob.style.transform = `translate(${Math.cos(a) * n * f.reach}px, ${Math.sin(a) * n * f.reach}px)`;
    const v = n < DEAD ? 0 : (n - DEAD) / (1 - DEAD);
    send([Math.round(Math.cos(a) * v * 100) / 100, Math.round(Math.sin(a) * v * 100) / 100]);
  };
  const off = track(root, 'all', {
    down(f) {
      const b = ring.getBoundingClientRect();
      const [cx, cy] = place(b.left + b.width / 2, b.top + b.height / 2);
      const size = Math.min(b.width, b.height) || 120;
      f.reach = (line ? Math.max(b.width, b.height) : size) * 0.33;
      [f.cx, f.cy] = Math.hypot(f.x - cx, f.y - cy) < Math.max(b.width, b.height) * 0.6 ? [cx, cy] : [f.x, f.y];
      if (f.cx !== cx || f.cy !== cy) ring.style.transform = `translate(${f.cx - cx}px, ${f.cy - cy}px)`;
      ring.classList.add('on');
      move(f);
    },
    move,
    up() {
      send.cancel();
      edge = false;
      knob.style.transform = ring.style.transform = '';
      ring.classList.remove('on');
      change(0, 0);
    },
  });
  return { root, off };
}

/** A lever that stays where it is put: tap or slide. change(0..1), bottom = 0. */
export function lever({ change, label = 'Speed', steps = 40 }) {
  const fill = el('div', { class: 'fill' });
  const grip = el('div', { class: 'grip' }, el('b', {}, '0'));
  const slot = el('div', { class: 'slot' }, fill, grip);
  const root = zone('lever', slot);
  root.setAttribute('role', 'slider');
  root.setAttribute('aria-label', label);
  const send = throttle(change, 30);
  let v = -1;
  const show = (n) => {
    v = n;
    fill.style.height = `${n * 100}%`;
    grip.style.bottom = `${n * 100}%`;
    grip.firstChild.textContent = String(Math.round(n * 100));
    root.setAttribute('aria-valuenow', String(Math.round(n * 100)));
  };
  const at = (f) => {
    const b = slot.getBoundingClientRect();
    const [, y1] = place(b.left, b.top);
    const [, y2] = place(b.right, b.bottom);
    const [top, end] = [Math.min(y1, y2), Math.max(y1, y2)];
    const n = Math.round(Math.max(0, Math.min(1, (end - f.y) / (end - top))) * steps) / steps;
    if (n === v) return;
    if (n === 0 || n === 1 || Math.floor(n * 10) !== Math.floor(v * 10)) buzz(6);
    show(n);
    send(n);
  };
  const off = track(root, 'all', { down: at, move: at });
  show(0);
  return { root, off, set(n) { show(n); send(n); }, value: () => v };
}

/** Two arrows that turn or move something: a tap is one step, holding goes on, slowly at first. add(amount), enabled(). */
export function arrows({ add, enabled = () => true, step, rate, names = ['Left', 'Right'], pics = ['left', 'right'], text }) {
  let timer = 0;
  const stop = () => { clearInterval(timer); timer = 0; };
  const one = (dir) => key(names[dir < 0 ? 0 : 1], {
    pic: pics[dir < 0 ? 0 : 1], flat: true, text,
    press() {
      stop();
      if (!enabled()) return;
      add(dir * step);
      const t0 = performance.now();
      timer = setInterval(() => {
        const t = performance.now() - t0;
        if (!enabled()) return stop();
        if (t > 260) add(dir * rate * 0.04 * Math.min(2, 0.5 + t / 1200));
      }, 40);
    },
    release: stop,
  });
  return { l: one(-1), r: one(1), stop };
}

/** Hold for power, let go to shoot. show(power) while holding, shoot(power). The power goes up and down again. */
export function hitter(verb, { enabled, show, shoot, time = 1300 }) {
  let timer = 0;
  let since = 0;
  let power = 0;
  const r = (v) => Math.max(0.05, Math.round(v * 1000) / 1000);
  const stop = () => { clearInterval(timer); timer = 0; };
  const k = key(verb, {
    flat: true,
    press() {
      stop();
      if (!enabled()) return;
      since = performance.now();
      power = 0;
      timer = setInterval(() => {
        if (!enabled()) { since = 0; return stop(); }
        const p = ((performance.now() - since) / time) % 2;
        power = p < 1 ? p : 2 - p;
        show(r(power));
      }, 33);
    },
    release(cancelled) {
      stop();
      if (!since) return;
      const quick = performance.now() - since < 140;
      since = 0;
      if (cancelled || quick || !enabled()) return void (enabled() && show(null)); // a slip of the thumb is not a shot
      buzz(25);
      shoot(r(power));
    },
  });
  return Object.assign(k, { stop() { stop(); since = 0; } });
}

/** The cue ball seen from behind, with a dot to move: where the cue hits it. change(x, y): right and up, -1..1. A tap near the middle is the middle. */
export function spot({ change, enabled = () => true, label }) {
  const dot = el('div', { class: 'dot' });
  const ball = el('div', { class: 'cueball' }, dot);
  const root = zone('spot', ball, el('div', { class: 'tip' }, 'Hit here'));
  root.setAttribute('role', 'slider');
  root.setAttribute('aria-label', label);
  const send = throttle((v) => change(...v), 40);
  const show = (x, y) => { dot.style.left = `${50 + x * 36}%`; dot.style.top = `${50 - y * 36}%`; };
  const at = (f) => {
    if (!enabled()) return;
    const b = ball.getBoundingClientRect();
    const [cx, cy] = place(b.left + b.width / 2, b.top + b.height / 2);
    let x = (f.x - cx) / (b.width * 0.36);
    let y = (cy - f.y) / (b.width * 0.36);
    const n = Math.hypot(x, y);
    if (n > 1) { x /= n; y /= n; }
    if (n < 0.22) x = y = 0;
    show(x, y);
    send([Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
  };
  show(0, 0);
  return { root, off: track(root, 'all', { down(f) { buzz(8); at(f); }, move: at }), reset() { show(0, 0); } };
}

/**
 * The one arrangement every game uses: what moves or aims is on the left, what acts is on the right.
 *   tl | tl1 tl2    small buttons at the top left       tr | tr1 tr2    small ones at the top right
 *   l  r  | left    two arrows, or one stick            m | m1 m2       the main button, or two
 *   i               in the middle: a picture, a power-up
 * set({ l: key, r: key, m: key, ... }) shows those; the same place is always the same size, so thumbs learn it.
 */
export function desk(root, all) {
  root.classList.add('desk');
  let now = {};
  return {
    set(next) {
      const keys = Object.entries(next).filter(([, k]) => k);
      if (keys.length === Object.keys(now).length && keys.every(([c, k]) => now[c] === k)) return;
      now = Object.fromEntries(keys);
      for (const [c, k] of keys) k.root.className = `${k.root.className.replace(/ ?\bat-\w+/g, '')} at-${c}`;
      const roots = keys.map(([, k]) => k.root);
      for (const c of [...root.children]) if (!roots.includes(c) && !c.classList.contains('picker')) c.remove();
      for (const e of roots) if (!e.isConnected) root.append(e);
    },
    off() { all.forEach((k) => { k.stop?.(); k.off?.(); }); root.classList.remove('desk'); root.replaceChildren(); },
  };
}
