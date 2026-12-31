// Swings a pretend arm with a phone in its hand. Run with: node tests/swing.test.js
import { turnOf } from '../client/motion.js';
import { Swing } from '../games/bowling/swing.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const D = Math.PI / 180;
const mul = (a, b) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]));
const rx = (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
const ry = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const rz = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
/** The three angles a browser gives for a position, rounded like Chrome does, and with some shaking. */
const euler = (m, noise = 0) => {
  let b; let a; let g;
  if (m[8] > 0) { a = Math.atan2(-m[1], m[4]); b = Math.asin(m[7]); g = Math.atan2(-m[6], m[8]); } else if (m[8] < 0) {
    a = Math.atan2(m[1], -m[4]); b = -Math.asin(m[7]); b += b >= 0 ? -Math.PI : Math.PI; g = Math.atan2(m[6], -m[8]);
  } else { a = Math.atan2(m[3], m[0]); b = Math.asin(m[7]); g = 0; }
  return [((a / D) + 360) % 360, b / D, g / D].map((v) => Math.round((v + (Math.random() - 0.5) * noise) * 10) / 10);
};
{
  for (let i = 0; i < 2000; i++) {
    const m = mul(mul(rz(Math.random() * 6.3), rx(Math.random() * 6.3)), ry(Math.random() * 6.3));
    const back = turnOf(...euler(m));
    if (back.some((v, k) => Math.abs(v - m[k]) > 0.02)) throw new Error(`FAILED: angles there and back: ${m} ${back}`);
  }
  ok(true, 'the angles of a browser give the right position, whatever way the phone is held');
}

/**
 * An arm: pointing at the TV (which is in direction `tv`), then back, then forwards. grip: how the phone lies in the hand, turned around its length.
 * up: the angle of the arm; turned: aiming to the right; crooked: how far the swing goes sideways.
 */
function swing({ tv = 0, grip = 0, rate = 400, turned = 0, crooked = 0, hz = 60, noise = 0.3, letGo = 0.05, tilt = 0, start = 0, flips = 1, jitter = 0 }) {
  const s = new Swing();
  let t = 10;
  let up = start * D;
  let side = 0;
  const step = (sec, f) => { const n = Math.round(sec * hz); for (let i = 0; i < n; i++) { f?.((i + 1) / n, 1 / hz); t += 1 / hz; s.move(turnOf(...euler(mul(mul(rz(tv - side), rx(up)), ry((grip + tilt) * D)), noise)), t + Math.random() * jitter); } };
  step(0.5);
  const place = s.place;
  s.hold();
  if (turned) step(0.5, (k) => { side = turned * D * k; });
  step(0.4);
  const aimed = s.aim;
  let peak = null;
  for (let f = 0; f < flips; f++) {
    const [a0, a1] = [up, -110 * D];
    step(0.45, (k) => { up = a0 + (a1 - a0) * (1 - Math.cos(k * Math.PI)) / 2; });
    // forwards: speeds up to `rate`, through the lowest point and up
    const len = (140 * D * Math.PI) / 2 / (rate * D);
    const t0 = t;
    const n = Math.round(len * hz);
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / n;
      if (f === flips - 1 && letGo !== null && t - t0 > len / 2 + letGo) { peak = 1; break; }
      up = a1 + 140 * D * (1 - Math.cos(k * Math.PI)) / 2;
      side = turned * D + crooked * D * k;
      t += 1 / hz;
      s.move(turnOf(...euler(mul(mul(rz(tv - side), rx(up)), ry((grip + tilt) * D)), noise)), t + Math.random() * jitter);
    }
  }
  return { s, place, aimed, out: letGo === null ? null : s.release(), step };
}

const grips = { 'screen up': 0, 'screen left': -90, 'screen right': 90, 'screen down': 180, 'a bit turned': 35 };
for (const [name, grip] of Object.entries(grips)) {
  const p = [200, 400, 700].map((rate) => swing({ grip, rate, tv: Math.random() * 6 }).out);
  ok(p.every(Boolean) && p[0].power < p[1].power - 0.15 && p[1].power < p[2].power - 0.15 && p[2].power > 0.85, `${name}: slow, normal, fast is ${p.map((x) => x.power.toFixed(2)).join(', ')}`);
  ok(p.every((x) => Math.abs(x.aim) < 0.12), `${name}: straight on is straight (${p.map((x) => x.aim.toFixed(2)).join(', ')})`);
}
for (const tv of [0, 1.5, 3, 4.5]) {
  const [l, r] = [-20, 20].map((turned) => swing({ turned, tv }).out);
  if (!(l.aim < -0.45 && l.aim > -0.8 && r.aim > 0.45 && r.aim < 0.8)) throw new Error(`FAILED: aim ${tv} ${l.aim} ${r.aim}`);
}
ok(true, 'turning the phone aims, wherever the TV is');
{
  const c = [-30, 30].map((crooked) => swing({ crooked }).out.aim);
  ok(c[0] < -0.02 && c[1] > 0.02 && Math.abs(c[0]) < 0.3 && Math.abs(c[1]) < 0.3, `a swing that is 30 degrees crooked only counts a little (${c.map((v) => v.toFixed(2)).join(', ')})`);
}
{
  const p = [-40, -16, 0, 16, 40].map((tilt) => swing({ tilt }).place);
  ok(p[0] === -1 && p[1] < -0.3 && p[1] > -0.7 && Math.abs(p[2]) < 0.02 && p[3] > 0.3 && p[3] < 0.7 && p[4] === 1, `tilting chooses the place (${p.map((v) => v.toFixed(2)).join(', ')})`);
}
ok(swing({ rate: 80 }).out === null, 'moving slowly is not a throw');
{
  const s = new Swing();
  for (let t = 0; t < 1; t += 1 / 60) s.move(turnOf(0, 20, 0), t);
  s.hold();
  for (let t = 1; t < 1.5; t += 1 / 60) s.move(turnOf(0, 20, 0), t);
  ok(s.release() === null, 'only pressing is not a throw');
}
ok(swing({ letGo: -0.08 }).out && swing({ letGo: 0.18 }).out, 'letting go a little early or late is fine');
{
  const { s, step } = swing({ letGo: null });
  ok(!s.forgot, 'thumb still down at the end of the swing: a moment to swing back');
  step(0.8);
  ok(s.forgot && s.release().power > 0.3, 'then it goes by itself');
  const two = swing({ letGo: 0.05, flips: 3 });
  ok(two.out?.power > 0.3, 'swinging back and forth first is fine');
  const w = swing({ letGo: null, flips: 3 });
  ok(!w.s.forgot, 'and does not throw by itself');
}
for (const hz of [30, 100]) ok(Math.abs(swing({ hz, rate: 400 }).out.power - swing({ rate: 400 }).out.power) < 0.15, `the same at ${hz} measurements a second`);
{
  let bad = 0;
  for (let i = 0; i < 300; i++) {
    const x = swing({ grip: Math.random() * 360, tv: Math.random() * 6.3, rate: 250 + Math.random() * 450, start: -80 + Math.random() * 100, noise: 1, letGo: Math.random() * 0.15 - 0.03, hz: 40 + Math.random() * 60, jitter: 0.004 });
    if (!x.out || Math.abs(x.out.aim) > 0.35) bad++;
  }
  ok(bad <= 6, `300 people, each in their own way: ${300 - bad} good throws`);
}
{
  ok(swing({}).s.curve === 0, 'after the throw: no curve');
  const go = (tilt) => { const q = swing({}); let t = 100; for (let i = 0; i < 40; i++) q.s.move(turnOf(...euler(mul(rx(30 * D), ry(0)))), (t += 1 / 60)); q.s.settle(); for (let i = 0; i < 40; i++) q.s.move(turnOf(...euler(mul(rx(30 * D), ry(tilt * D)))), (t += 1 / 60)); return q.s.curve; };
  ok(go(-30) === -1 && go(30) === 1 && Math.abs(go(12)) > 0.2, 'tilting curves the ball');
}
console.log('swing tests passed');
