import { el } from './dom.js';

// Touch controls that never need looking at: they start wherever a finger lands, anywhere in a large area.
// The same code drives phones in TV mode and mouse / touch in an ordinary game window.

/** Follows fingers (or the mouse) that start in one part of `root`. part: 'all' | 'left' | 'right' */
function track(root, part, { down, move, up }, max = 1) {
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
    active.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), far: 0 });
    down?.(active.get(e.pointerId), active);
  };
  const onMove = (e) => {
    const f = active.get(e.pointerId);
    if (!f) return;
    f.dx = e.clientX - f.x;
    f.dy = e.clientY - f.y;
    f.x = e.clientX;
    f.y = e.clientY;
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
export function sling(root, { part = 'all', aim, shoot, tap, enabled = () => true }) {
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
      send(v ?? [null]);
    },
    up(f, _, cancelled) {
      send.cancel();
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

/** TV menu: swipe = left / right / up / down (keep sliding to go on), tap = ok, press and hold = back. */
export function remote(root, send) {
  const STEP = 58;
  return track(root, 'all', {
    down(f) {
      f.sx = f.x;
      f.sy = f.y;
      f.hold = setTimeout(() => { if (f.far < 14) { f.used = true; buzz([20, 40, 20]); send('back'); } }, 600);
    },
    move(f) {
      const dx = f.x - f.sx;
      const dy = f.y - f.sy;
      if (f.used && !f.swiped) return;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < (f.swiped ? STEP * 1.35 : STEP * 0.6)) return;
      clearTimeout(f.hold);
      f.used = f.swiped = true;
      f.sx = f.x;
      f.sy = f.y;
      buzz(10);
      send(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    },
    up(f, _, cancelled) {
      clearTimeout(f.hold);
      if (!f.used && !cancelled && f.far < 20) { buzz(15); send('ok'); }
    },
  });
}

/** Keeps several of the above and removes them together. */
export const group = (...offs) => () => offs.forEach((off) => off());
export { el };
