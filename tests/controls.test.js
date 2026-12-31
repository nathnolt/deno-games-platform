// What the phone controls rely on: rehearsals, modes, clubs, spin, and hands in Balance.
import { balance } from '../games/balance/server.js';
import { billiards } from '../games/billiards/server.js';
import { bowling } from '../games/bowling/server.js';
import { golf } from '../games/golf/server.js';
import { minigames } from '../games/minigames/server.js';
import { mortars } from '../games/mortars/server.js';
import { racing } from '../games/racing/server.js';
import { TRACKS } from '../games/racing/track.js';
import { defaultSettings } from '../shared/settings.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const make = (game, extra = {}, slots = [0]) => {
  const box = { ev: [], result: null };
  box.g = game.create({ players: slots.map((slot, i) => ({ id: 'abc'[i], name: 'x', slot })), bots: [], settings: { ...defaultSettings(game.meta), ...extra }, end: (r) => (box.result = r) });
  box.run = (sec) => { for (let i = 0; i < sec * 30 && !box.result; i++) { box.g.update(1 / 30); box.s = box.g.snapshot(); box.ev.push(...(box.s.ev ?? [])); } return box.s; };
  box.until = (f) => { for (let i = 0; i < 3000 && !f(); i++) box.run(1 / 30); };
  box.in = (d) => box.g.onInput('a', d);
  return box;
};

for (const id of ['rope', 'log']) { // standing still: fine while it is a ghost, not afterwards
  const b = make(minigames, { only: id, rounds: 1 }, [0, 1]);
  b.run(3.5);
  const first = JSON.stringify(b.s.w);
  b.run(0.3);
  ok(b.s.ph === 'intro' && JSON.stringify(b.s.w) !== first && b.g.padState('a').ghost, `${id}: already turns while the title is shown, as a ghost`);
  b.until(() => !b.g.padState('a').ghost);
  ok(b.s.ph === 'play' && b.s.p.every((p) => !(p[5] & 1)) && b.ev.some((e) => e[0] === 'graze') && b.ev.some((e) => e[0] === 'real'), `${id}: nobody goes out before it is real, but you feel that it would have hit`);
  b.until(() => b.s.p.some((p) => p[5] & 1));
  ok(b.s.p.some((p) => p[5] & 1), `${id}: then it counts`);
}
for (const t of TRACKS) {
  const b = make(racing, { track: t.id, laps: 3 });
  b.in({ g: 0.75 });
  b.run(90);
  ok(b.result && !b.ev.some((e) => e[0] === 'off'), `${t.name}: the lever at 75 and left alone gets you round (${b.result?.best[0]} s a lap)`);
}
{
  const b = make(golf, { world: 'islands', items: false });
  b.until(() => b.g.padState('a').can);
  const yaw = b.g.yaw;
  b.in({ yaw: 0.2 });
  ok(Math.abs(b.g.yaw - yaw - 0.2) < 1e-9, 'golf: turning turns the view');
  b.in({ yaw: -0.2 });
  b.in({ map: 1 });
  ok(b.run(0.1).mp === 1, 'golf: map');
  b.in({ club: 3 });
  b.in({ club: 9 });
  b.in({ shoot: [0, 0.7] });
  let top = 0;
  for (let i = 0; i < 40; i++) top = Math.max(top, b.run(1 / 30).b[0][2]);
  ok(top > 2 && b.s.mp === 0, `golf: the wedge goes ${top.toFixed(1)} high, and the map closes`);
}
{ // bowling: one button, three presses
  const b = make(bowling, { shotTime: 60 }, [0, 1]);
  const press = (id = 'a') => b.g.onInput(id, { press: 1 });
  b.until(() => b.g.padState('a').can);
  const seen = { x: [], a: [], p: [] };
  for (let i = 0; i < 60; i++) seen.x.push(b.run(1 / 30).b[0]);
  ok(Math.min(...seen.x) < -0.95 && Math.max(...seen.x) > 0.95 && b.s.a[0] === 0, 'bowling: the ball goes from side to side by itself');
  press('b');
  for (const bad of [null, 5, {}, { press: 0 }, { press: '1' }, { shoot: [0, 1] }, { place: 1 }, { aim: [0.1, 0.4] }]) b.in(bad);
  ok(b.run(1 / 30).q === 0, 'bowling: somebody else, or anything but a press, does nothing');
  b.until(() => b.s.b[0] > 0.3 && b.s.b[0] < 0.6);
  const before = b.s.b[0];
  press();
  press();
  const x = b.run(1 / 30).b[0];
  ok(b.s.q === 1 && Math.abs(x - before) > 0.1 && Math.abs(x - before) < 0.4, `bowling: it stops where people saw it, a tenth of a second back (${before} -> ${x}), and a double tap counts once`);
  for (let i = 0; i < 60; i++) seen.a.push(b.run(1 / 30).a[0]);
  ok(b.s.b[0] === x && Math.min(...seen.a) < -0.14 && Math.max(...seen.a) > 0.14, 'bowling: the place stays, the direction moves');
  b.until(() => Math.abs(b.s.a[0]) < 0.02);
  press();
  const a = b.run(1 / 30).a[0];
  for (let i = 0; i < 50; i++) seen.p.push(b.run(1 / 30).a[1]);
  ok(b.s.q === 2 && b.s.a[0] === a && Math.min(...seen.p) < 0.1 && Math.max(...seen.p) > 0.9, 'bowling: the direction stays, the power goes up and down');
  press();
  b.run(1 / 30);
  ok(b.s.st === 'roll' && b.ev.some((e) => e[0] === 'throw'), 'bowling: the third press throws');
  b.until(() => b.s.st !== 'roll');
  const c = make(bowling, { shotTime: 10 });
  c.run(1.9 + 10.2);
  ok(c.ev.some((e) => e[0] === 'throw'), 'bowling: out of time, it goes by itself');
}
{ // spin: the same straight shot with follow, without, and with draw
  const end = (y) => {
    const b = make(billiards);
    b.until(() => b.g.padState('a').can);
    b.g.balls.forEach((q, i) => { if (i > 1) q.out = true; });
    Object.assign(b.g.cue, { x: -6, z: 0 });
    Object.assign(b.g.balls[1], { x: 0, z: 0 });
    b.g.dir = 0;
    b.in({ spin: [0, y] });
    b.in({ shoot: [0, 0.4] });
    b.run(1.6);
    return b.g.cue.x;
  };
  const [draw, plain, follow] = [end(-1), end(0), end(1)];
  ok(draw < plain - 1 && follow > plain + 1, `billiards: hit low it comes back (${draw.toFixed(1)}), hit high it follows (${follow.toFixed(1)}), else ${plain.toFixed(1)}`);
}
{
  const b = make(mortars, { world: 'jungle', wind: 'none' }, [0, 1]);
  b.until(() => b.g.padState('a').can);
  ok(b.s.a === null, 'mortars: no aim is shown while walking');
  b.in({ ready: 1 });
  const a = b.run(0.1).a;
  b.in({ rot: -1 });
  b.run(0.5);
  b.in({ rot: 0 });
  ok(b.run(0.1).a < a - 0.1, 'mortars: fire mode shows it, the left arrow turns it to the left');
  b.in({ w: 8 });
  const x = b.run(0.1).cu[0];
  b.in({ push: [b.g.active.x < 48 ? 1 : -1, 0] });
  b.run(0.5);
  ok(Math.abs(b.s.cu[0] - x) > 5, 'mortars: a stick moves the cross');
}
{
  const b = make(balance);
  b.g.startedAt = -Infinity;
  b.in({ level: 0 });
  b.run(1);
  ok(b.g.padState('a').on !== null, 'balance: a new hand is at the table, on a block');
  b.in({ grab: 1 });
  b.run(0.2);
  ok(b.g.padState('a').held, 'balance: one press takes it');
  b.in({ m: [0, -1] });
  b.run(0.5);
  b.in({ m: [0, 0] });
  b.run(0.5);
  ok(b.g.padState('a').held && b.s.cu[0][1] > 5, 'balance: it comes along, without holding the button');
  const left = b.s.left;
  b.in({ grab: 1 });
  b.run(0.3);
  ok(!b.g.padState('a').held && b.s.left === left - 1, 'balance: the next press lets it fall');
}
console.log('controls tests passed');
Deno.exit(0);
