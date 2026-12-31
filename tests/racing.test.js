import { BRIDGE, LANES, LENGTH, ROAD_W, TRACKS, build, curve, laneOffset, spot } from '../games/racing/track.js';
import { racing } from '../games/racing/server.js';
import { defaultSettings } from '../shared/settings.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const make = (extra, players, bots) => {
  const box = { result: null, off: 0, t: 0 };
  box.g = racing.create({ players, bots, settings: { ...defaultSettings(racing.meta), ...extra }, end: (r) => (box.result = r) });
  box.run = (sec, each) => { for (let i = 0; i < sec * 30 && !box.result; i++) { box.t += 1 / 30; box.g.update(1 / 30); const s = box.g.snapshot(); for (const e of s.ev) { if (e[0] === 'off') box.off++; } each?.(s); } };
  return box;
};
ok(LANES === 8, 'eight lanes');
for (const t of TRACKS) {
  const g = build(t);
  let gap = 0;
  for (let i = 0; i < 2000; i++) { const a = spot(g, (i / 2000) * g.L, 0); const b = spot(g, ((i + 1) / 2000) * g.L, 0); gap = Math.max(gap, Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y)); }
  ok(gap < (g.L / 2000) * 1.2, `${t.name}: closed and smooth`);
  // measured with a ruler, the way a car goes
  const long = Array.from({ length: LANES }, (_, l) => {
    let d = 0;
    let p = spot(g, 0, laneOffset(l));
    for (let i = 1; i <= 20000; i++) { const q = spot(g, (g.L * i) / 20000, laneOffset(l)); d += Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); p = q; }
    return d;
  });
  ok(Math.max(...long) - Math.min(...long) < 0.12 && Math.abs(g.L - LENGTH) < 0.05, `   all eight lanes are ${Math.min(...long).toFixed(2)} to ${Math.max(...long).toFixed(2)} long, and the track is ${g.L.toFixed(2)} like the others`);
  let clash = 0;
  let top = 0;
  const pts = Array.from({ length: Math.floor(g.L * 2) }, (_, i) => [i / 2, spot(g, i / 2)]);
  for (const [s, a] of pts) {
    top = Math.max(top, a.y);
    for (const [q, b] of pts) if (Math.min(Math.abs(s - q), g.L - Math.abs(s - q)) > 14 && Math.hypot(a.x - b.x, a.z - b.z) < ROAD_W && Math.abs(a.y - b.y) < 1.4) clash++;
  }
  ok(!clash && Math.abs(top - BRIDGE) < 0.1, '   the road is nowhere in its own way, except on the bridge over it');
  ok([-3, -2, -1, 0, 1].every((s) => !curve(g, s)), '   the start is on a straight');
  { // eight times the same driver: whoever gets which lane does not matter
    const b = make({ track: t.id, laps: 5 }, [], [0, 1, 2, 3, 4, 5, 6, 7]);
    const lanes = b.g.cars.map((c) => c.lane);
    const o = b.g.cars.map((c) => c.o);
    ok(new Set(lanes).size === 8 && b.g.cars.every((c) => c.d === b.g.cars[0].d), '   a lane for everybody, all side by side at the start');
    const real = Math.random;
    Math.random = () => 0.5; // nobody is brave by accident
    for (const c of b.g.cars) c.pace = 0.85;
    b.run(300);
    Math.random = real;
    const best = Object.values(b.result.best);
    ok(Math.max(...best) / Math.min(...best) < 1.012 && b.g.cars.every((c, i) => c.o === o[i]), `   the same driver in every lane: laps of ${Math.min(...best)} to ${Math.max(...best)} s, and nobody left their lane`);
  }
  for (const botSkill of ['easy', 'hard']) {
    const b = make({ track: t.id, laps: 6, botSkill }, [], [0, 1, 2, 3, 4, 5, 6, 7]);
    let size = 0;
    b.run(400, (s) => (size = Math.max(size, JSON.stringify(s).length)));
    ok(b.result && b.result.order.length === 8 && b.off < 45, `   8 ${botSkill} bots, 6 laps in ${b.t.toFixed(0)} s; best lap ${Math.min(...Object.values(b.result.best).filter(Boolean))} s; ${b.off} flew off; snapshot <= ${size}`);
  }
  // the slider is the only control, so it has to matter: leaving it alone is never the best
  const fixed = [0.5, 0.55, 0.6, 0.65, 0.7, 0.8, 1].map((v) => { const b = make({ track: t.id, laps: 3 }, [{ id: 'a', slot: 0 }], []); b.g.onInput('a', { g: v }); b.run(200); return b.result.best[0]; });
  const good = make({ track: t.id, laps: 3, botSkill: 'hard' }, [], [0]);
  good.g.cars[0].pace = 0.94;
  good.run(200, () => (good.g.cars[0].rash = 0));
  const lap = good.result.best[0];
  ok(lap < Math.min(...fixed) * 0.97, `   slowing down for corners (${lap} s a lap) beats every fixed speed (${Math.min(...fixed)} s)`);
}
{
  const b = make({ track: 'snake', laps: 12, fuel: true, botSkill: 'normal' }, [], [0, 1, 2, 3]);
  let pits = 0;
  b.run(900, (s) => (pits += s.ev.filter((e) => e[0] === 'full').length));
  ok(b.result && pits > 0, `with fuel: ${pits} pit stops in 12 laps (${b.t.toFixed(0)} s)`);
}
{ // full gas all the time is not the way to win
  const b = make({ track: 'snake', laps: 4 }, [{ id: 'a', slot: 0 }], [1]);
  b.g.onInput('a', { g: 1 });
  for (const bad of [null, 3, { g: 'x' }, { g: NaN }, { l: 7 }]) b.g.onInput('a', bad);
  b.run(300);
  ok(b.result.order[0] === 1, `full gas flies off ${b.off} times and loses to a normal bot`);
}
{
  const b = make({ track: 'kidney', laps: 5 }, [{ id: 'a', slot: 0 }, { id: 'b', slot: 3 }], []);
  b.run(9);
  ok(b.g.cars.map((c) => c.lane).sort().join() === '3,4', 'two cars: the lanes in the middle');
  const at = () => b.g.snapshot().c.find((c) => c[0] === 0);
  const o = at()[2];
  b.g.onInput('a', { g: 0.45 });
  for (const l of [1, -1, 1]) b.g.onInput('a', { l });
  b.run(9);
  ok(at()[2] === o && at()[1] > 20, 'the slider drives, and there is no way out of your lane');
  b.g.onLeave('a');
  b.run(1);
  b.g.onLeave('b');
  ok(b.result, 'everybody gone ends the race');
}
console.log('racing tests passed');
