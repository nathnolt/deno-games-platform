import { minigames } from '../games/minigames/server.js';
import { GAME_IDS } from '../games/minigames/shared.js';
import { defaultSettings } from '../shared/settings.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const make = (extra, players, bots) => {
  const box = { result: null };
  box.g = minigames.create({ players, bots, settings: { ...defaultSettings(minigames.meta), ...extra }, end: (r) => (box.result = r) });
  return box;
};

for (const id of GAME_IDS) {
  for (const skill of ['easy', 'hard']) {
    const b = make({ only: id, rounds: 8, botSkill: skill }, [], [0, 1, 2, 3, 4, 5, 6, 7]);
    const len = [];
    let t = 0;
    let max = 0;
    for (let i = 0; i < 30 * 60 * 20 && !b.result; i++) {
      b.g.update(1 / 30);
      if (b.g.phase === 'play') t += 1 / 30;
      else if (t) { len.push(Math.round(t)); t = 0; }
      if (i % 20 === 0) {
        const json = JSON.stringify(b.g.snapshot());
        max = Math.max(max, json.length);
        if (/null,|NaN/.test(json.replace(/"gain":null,"win":null/, ''))) throw new Error(`FAILED: ${id}: bad number in ${json}`);
      }
    }
    ok(b.result && len.length === 8 && Math.max(...len) < 101, `${id} (${skill} bots): 8 rounds of ${len.join(', ')} s, snapshot <= ${max} bytes, points ${Object.values(b.result.totals).join(' ')}`);
  }
}

// people: standing still loses, leaving does not break anything
const P = [{ id: 'a', slot: 0 }, { id: 'b', slot: 1 }];
{
  const b = make({ only: 'rope', rounds: 1 }, P, []);
  for (let i = 0; i < 30 * 60 && !b.result; i++) {
    b.g.update(1 / 30);
    const [a, n] = b.g.snapshot().w; // player a jumps in time, player b sleeps
    if (b.g.phase === 'play' && n < 3 && (Math.PI * 2 - (a % (Math.PI * 2))) / 2.6 < 0.3) b.g.onInput('a', { a: 1 });
  }
  ok(b.result.totals[0] === 5 && b.result.totals[1] === 3, 'rope: jumping in time beats not jumping');
}
for (const id of GAME_IDS) {
  const b = make({ only: id, rounds: 2 }, P, []);
  for (let i = 0; i < 150; i++) b.g.update(1 / 30);
  for (const bad of [null, 1, { m: 'x' }, { m: [NaN, 1] }, { m: [1e9, 0] }, { a: 'yes' }]) b.g.onInput('a', bad);
  b.g.onLeave('a');
  for (let i = 0; i < 60; i++) b.g.update(1 / 30);
  b.g.snapshot();
  b.g.onLeave('b');
  if (!b.result) throw new Error(`FAILED: ${id}: everybody left`);
}
ok(true, 'all games: bad input and leaving are harmless');
{
  const b = make({ rounds: 8 }, [], [0, 1, 2]);
  const seen = new Set();
  for (let i = 0; i < 30 * 60 * 20 && !b.result; i++) { b.g.update(1 / 30); seen.add(b.g.id); }
  ok(seen.size === GAME_IDS.length, 'a mix of 8 rounds shows all 8 games');
}
console.log('minigames tests passed');
