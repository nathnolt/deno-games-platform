import { mortars } from '../games/mortars/server.js';
import { WEAPONS, WORLDS, makeWorld, carve } from '../games/mortars/shared.js';
import { defaultSettings } from '../shared/settings.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const make = (extra, players, bots = []) => {
  const box = { result: null, ev: {} };
  box.g = mortars.create({ players, bots, settings: { ...defaultSettings(mortars.meta), crates: false, wind: 'none', ...extra }, end: (r) => (box.result = r) });
  box.run = (sec) => { for (let i = 0; i < sec * 30 && !box.result; i++) { box.g.update(1 / 30); for (const e of box.g.snapshot().ev) box.ev[e[0]] = (box.ev[e[0]] ?? 0) + 1; } };
  box.until = (f, sec = 60) => { for (let i = 0; i < sec * 30 && !f(); i++) box.run(1 / 30); return f(); };
  return box;
};
const P = [{ id: 'a', slot: 1 }, { id: 'b', slot: 3 }];

for (const w of WORLDS) {
  let min = 1;
  let max = 0;
  for (let seed = 1; seed <= 30; seed++) { const l = makeWorld(seed, w.shape).reduce((a, b) => a + b, 0) / (384 * 216); min = Math.min(min, l); max = Math.max(max, l); }
  ok(min > 0.12 && max < 0.72, `${w.name}: 30 generated worlds are between ${(min * 100).toFixed(0)}% and ${(max * 100).toFixed(0)}% ground`);
  const used = new Set();
  let size = 0;
  let mins = 0;
  for (let n = 0; n < 4; n++) {
    const b = make({ world: w.id, crates: true, wind: 'storm' }, [], [0, 1, 2, 3]);
    let t = 0;
    for (; t < 1500 && !b.result; t += 1 / 30) { b.run(1 / 30); const s = b.g.snapshot(); if (s.ph === 'turn') used.add(WEAPONS[s.w].id); if (n === 0) size = Math.max(size, JSON.stringify(s).length); }
    if (!b.result) throw new Error(`FAILED: ${w.name}: a game never ends`);
    if (mortars.ranking(b.result).flat().length !== 4) throw new Error('FAILED: ranking');
    mins += t / 240;
  }
  ok(true, `   4 bot games end, ${mins.toFixed(1)} min on average; bots used ${[...used].join(' ')}; snapshot <= ${size}`);
}

// every weapon does what it says
for (const [i, w] of WEAPONS.entries()) {
  const b = make({ world: 'jungle', monkeys: '1' }, P);
  b.until(() => b.g.padState('a').can);
  const me = b.g.active;
  const in_ = me.x < 48 ? 1 : -1; // towards the middle
  const foe = b.g.monkeys.find((m) => m !== me);
  Object.assign(foe, { x: me.x + in_ * (w.id === 'club' ? 3 : 14), y: me.y + 1, air: true });
  if (w.id === 'club') Object.assign(foe, { y: me.y + 0.5 });
  const [x0, y0, craters] = [me.x, me.y, b.g.craters.length];
  b.g.onInput('a', { w: i });
  b.g.onInput('a', { point: ((a) => (in_ > 0 ? a : Math.PI - a))(['mole', 'nuts'].includes(w.id) ? 0.7 : w.id === 'club' ? 0 : -0.7) });
  if (w.id === 'mango') carve(b.g.map, me.x + in_ * 6, me.y + 14, 3); // sometimes a rock floats exactly there, and nobody can land in a rock
  if (w.use === 'target') b.g.onInput('a', { cursor: [in_ * 6, 14] });
  b.g.onInput('a', { fire: 1 });
  if (w.use === 'power') { b.run(0.5); if (!(b.g.snapshot().pw > 0.2)) throw new Error(`FAILED: ${w.id} charges`); b.g.onInput('a', { fire: 0 }); }
  b.run(0.1);
  if (w.id === 'nuts') { if (b.g.phase !== 'turn') throw new Error('FAILED: second nut'); b.g.onInput('a', { fire: 1 }); b.run(0.1); }
  if (w.id === 'hat') { for (let y = 2; y < 16; y++) carve(b.g.map, me.x, me.y + y, 2.4); /* open sky */ b.g.onInput('a', { jump: 1 }); b.run(1); ok(me.y > y0 + 4 && b.g.phase === 'turn', 'Propeller hat: up in the air, still my turn'); continue; }
  if (w.id === 'mole') { b.run(1.5); ok(b.g.craters.length > craters + 5 && Math.hypot(me.x - x0, me.y - y0) > 5 && b.g.phase === 'turn', 'Mole: a tunnel, still my turn'); continue; }
  if (w.id === 'mango') { ok(Math.abs(me.x - x0) > 4 && b.g.phase !== 'turn', 'Magic mango: somewhere else'); continue; }
  if (b.g.phase !== 'retreat') throw new Error(`FAILED: ${w.id}: turn should be over, is ${b.g.phase}`);
  b.until(() => b.g.turn.id === 'b' || b.result, 20);
  ok(w.id === 'club' ? b.ev.bump === 1 : b.ev.boom >= 1 || b.ev.plop >= 1, `${w.name}: ${JSON.stringify(b.ev)}`);
}
{ // a weapon that needs a cross stays in hand for the next turn, and then has a cross too
  const b = make({ monkeys: '1', health: '100' }, P);
  const i = WEAPONS.findIndex((w) => w.id === 'parrots');
  b.g.players[0].ammo[i] = 3;
  for (let n = 0; n < 2; n++) {
    b.until(() => b.g.padState('a').can || b.result, 90);
    b.g.monkeys.forEach((m) => { m.hp = 100; });
    if (!b.g.padState('a').can) throw new Error('FAILED: the test match ended early');
    b.g.onInput('a', { w: i });
    const gap = (x) => Math.min(...b.g.monkeys.map((m) => Math.abs(m.x - x)));
    const to = Array.from({ length: 90 }, (_, k) => k + 3).reduce((p, q) => (gap(q) > gap(p) ? q : p));
    for (let k = 0; k < 4; k++) b.g.onInput('a', { cursor: [to - (b.g.cursor?.[0] ?? to), 0] }); // far from everybody who has to live on
    if (n === 0) b.g.monkeys.forEach((m) => { m.hp = 190; });
    if (!b.g.cursor) throw new Error(`FAILED: no cross; over: ${!!b.result}, can: ${b.g.padState('a').can}, dead: ${b.g.monkeys.map((m) => m.dead)}`);
    b.g.onInput('a', { fire: 1 });
    b.run(1);
  }
  ok(b.ev.parrots === 2, 'Parrot squad twice in a row');
}
{ // controls
  const b = make({ world: 'moon', monkeys: '1' }, P);
  b.until(() => b.g.padState('a').can);
  b.g.onInput('b', { fire: 1 });
  b.g.onInput('b', { move: 1 });
  ok(b.g.charge < 0 && b.g.move === 0, 'only the player whose turn it is can do anything');
  for (const bad of [null, 1, { w: 99 }, { w: -1 }, { w: 'x' }, { point: NaN }, { cursor: 5 }, { cursor: [NaN, 0] }, { move: Infinity }, { aim: 3 }, { shoot: [] }, { turn: 'up' }]) b.g.onInput('a', bad);
  b.g.onInput('a', { point: -2.5 });
  b.run(0.5);
  ok(Math.abs(b.g.snapshot().a + 2.5 - Math.PI * 2 * Math.round((b.g.snapshot().a + 2.5) / (Math.PI * 2))) < 0.02, 'the aim stays where it was pointed');
  const e = b.g.elev;
  b.g.onInput('a', { turn: 1 });
  b.run(0.4);
  b.g.onInput('a', { turn: 0 });
  b.run(0.4);
  ok(b.g.elev > e + 0.05 && b.g.elev < e + 0.5, `holding "up" raises it, letting go stops it (${(b.g.elev - e).toFixed(2)})`);
  b.g.onInput('a', { fire: 1 });
  b.run(1.5);
  ok(b.g.phase === 'retreat', 'full power fires by itself');
  b.g.onLeave('a');
  b.run(10);
  ok(b.result?.winner === 3, 'the last player standing wins');
}
{
  const b = make({ arsenal: 'classic' }, P);
  b.until(() => b.g.padState('a').can);
  b.g.onInput('a', { w: 6 });
  ok(b.g.turn.weapon === 0 && b.g.padState('a').am.filter(Boolean).length === 3, 'only three weapons when asked for');
}
console.log('mortars tests passed');
