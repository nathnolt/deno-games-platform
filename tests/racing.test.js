import { TRACKS, build, spot } from '../games/racing/track.js';
import { racing } from '../games/racing/server.js';
import { defaultSettings } from '../shared/settings.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const make = (extra, players, bots) => {
  const box = { result: null, off: 0, bumps: 0, lanes: 0, t: 0 };
  box.g = racing.create({ players, bots, settings: { ...defaultSettings(racing.meta), ...extra }, end: (r) => (box.result = r) });
  box.run = (sec, each) => { for (let i = 0; i < sec * 30 && !box.result; i++) { box.t += 1 / 30; box.g.update(1 / 30); const s = box.g.snapshot(); for (const e of s.ev) { if (e[0] === 'off') box.off++; if (e[0] === 'bump') box.bumps++; if (e[0] === 'lane') box.lanes++; } each?.(s); } };
  return box;
};
for (const t of TRACKS) {
  const g = build(t);
  let gap = 0;
  for (let i = 0; i < 2000; i++) { const a = spot(g, (i / 2000) * g.L, 0); const b = spot(g, ((i + 1) / 2000) * g.L, 0); gap = Math.max(gap, Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y)); }
  ok(gap < (g.L / 2000) * 1.2, `${t.name}: closed and smooth, ${g.L.toFixed(0)} long, ${g.crossings.length} crossings`);
  for (const botSkill of ['easy', 'hard']) {
    const b = make({ track: t.id, laps: 6, botSkill }, [], [0, 1, 2, 3, 4, 5, 6, 7]);
    let size = 0;
    b.run(400, (s) => (size = Math.max(size, JSON.stringify(s).length)));
    ok(b.result && b.result.order.length === 8 && b.off < 30, `   8 ${botSkill} bots, 6 laps in ${b.t.toFixed(0)} s; best lap ${Math.min(...Object.values(b.result.best).filter(Boolean))} s; ${b.off} flew off, ${b.bumps} bumps, ${b.lanes} lane changes; snapshot <= ${size}`);
  }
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
  const o0 = b.g.snapshot().c.find((c) => c[0] === 0)[2];
  b.g.onInput('a', { g: 0.45 });
  b.g.onInput('a', { l: o0 > 0 ? -1 : 1 });
  b.run(9);
  ok(Math.abs(b.g.snapshot().c.find((c) => c[0] === 0)[2] - o0) > 0.9, 'a lane change happens at the next crossing');
  b.g.onLeave('a');
  b.run(1);
  b.g.onLeave('b');
  ok(b.result, 'everybody gone ends the race');
}
console.log('racing tests passed');
