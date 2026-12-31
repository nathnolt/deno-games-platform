import { minigames } from '../games/minigames/server.js';
import { onebutton } from '../games/onebutton/server.js';
import { GAME_IDS, ONE_IDS, RUN } from '../games/minigames/shared.js';
import { defaultSettings } from '../shared/settings.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const make = (extra, players, bots, game = ONE_IDS.includes(extra.only) ? onebutton : minigames) => {
  const box = { result: null };
  box.g = game.create({ players, bots, settings: { ...defaultSettings(game.meta), ...extra }, end: (r) => (box.result = r) });
  return box;
};

const ALL = [...new Set([...GAME_IDS, ...ONE_IDS])];
const LONG = { archers: 262, ducks: 152 };
for (const id of ALL) {
  for (const skill of ['easy', 'hard']) {
    const b = make({ only: id, rounds: 8, botSkill: skill }, [], [0, 1, 2, 3, 4, 5, 6, 7]);
    const len = [];
    let t = 0;
    let max = 0;
    for (let i = 0; i < 30 * 60 * 40 && !b.result; i++) {
      b.g.update(1 / 30);
      if (b.g.phase === 'play') t += 1 / 30;
      else if (t) { len.push(Math.round(t)); t = 0; }
      if (i % 20 === 0) {
        const json = JSON.stringify(b.g.snapshot());
        max = Math.max(max, json.length);
        if (/[[,]null|NaN/.test(json)) throw new Error(`FAILED: ${id}: bad number in ${json}`);
      }
    }
    ok(b.result && len.length === 8 && Math.max(...len) < (LONG[id] ?? 101), `${id} (${skill} bots): 8 rounds of ${len.join(', ')} s, snapshot <= ${max} bytes, points ${Object.values(b.result.totals).join(' ')}`);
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
for (const id of ALL) {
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
for (const [game, ids] of [[minigames, GAME_IDS], [onebutton, ONE_IDS]]) {
  const b = make({ rounds: 8 }, [], [0, 1, 2], game);
  const seen = new Set();
  for (let i = 0; i < 30 * 60 * 40 && !b.result; i++) { b.g.update(1 / 30); seen.add(b.g.id); }
  ok(ids.length === 8 && ids.every((id) => seen.has(id)), `${game.meta.name}: a mix of 8 rounds shows all 8 games`);
}

// the one-button games, played by people
const people = (only) => {
  const b = make({ only, rounds: 1 }, P, []);
  b.ev = [];
  b.run = (sec) => { for (let i = 0; i < sec * 30 - 0.5 && !b.result; i++) { b.g.update(1 / 30); b.s = b.g.snapshot(); b.ev.push(...b.s.ev); } return b.s; };
  b.until = (f, max = 60) => { for (let i = 0; i < max * 30 && !b.result && !f(); i++) b.run(1 / 30); return f(); };
  b.press = (id) => b.g.onInput(id, { a: 1 });
  b.tap = (id) => { b.press(id); b.free(id); };
  b.free = (id) => b.g.onInput(id, { a: 0 });
  b.out = (slot) => !!(b.s.p.find((p) => p[0] === slot)[5] & 1);
  b.run(0.1);
  b.until(() => b.s.ph === 'play');
  return b;
};
{
  const b = people('archers');
  const me = b.s.w.s === 0 ? 'a' : 'b';
  const you = me === 'a' ? 'b' : 'a';
  ok(b.g.padState(me).on && !b.g.padState(you).on, 'bow duel: only one phone is on');
  b.tap(you);
  ok(b.run(0.1).w.st === 0, 'bow duel: the others cannot press for you');
  const seen = [];
  b.tap(me); b.run(0.2); seen.push(b.s.w.a); b.run(0.2); seen.push(b.s.w.a);
  ok(b.s.w.st === 1 && seen[0] !== seen[1], 'bow duel: press 1, the angle swings');
  b.tap(me); b.run(0.1); const a = b.s.w.a; b.run(0.4);
  ok(b.s.w.st === 2 && b.s.w.a === a, 'bow duel: press 2, that is the angle');
  b.tap(me); b.run(0.3); const pw = b.s.w.pw; b.run(0.2);
  ok(b.s.w.st === 3 && b.s.w.pw !== pw, 'bow duel: press 3, the power goes up and down');
  b.tap(me); b.run(0.1);
  ok(b.s.w.st >= 4 && b.ev.some((e) => e[0] === 'shoot'), 'bow duel: press 4 shoots');
  ok(b.until(() => b.s.w.s === (me === 'a' ? 1 : 0) && b.s.w.st === 0, 20), 'bow duel: then it is the turn of the next');
}
{
  const b = people('ducks');
  b.until(() => b.s.w.st === 1);
  let left = b.g.g.w.n;
  while (left-- > 0) { b.tap('a'); b.run(0.1); }
  b.tap('b');
  b.until(() => b.result || b.out(1), 40);
  ok(!b.out(0) && b.out(1), 'duck count: who counted right stays, who did not goes');
}
{
  const b = people('fill');
  b.until(() => b.s.w.st === 1);
  b.press('a');
  b.until(() => b.g.players[0].lv >= b.g.g.w.line - 0.01);
  b.free('a');
  const lv = b.g.players[0].lv;
  b.until(() => b.result || b.out(1), 20);
  ok(!b.out(0) && b.out(1) && b.g.players[0].lv === lv, 'fill it up: hold to pour, let go to stop, nearest to the line wins');
}
{
  const jump = (sec) => { // how high, and how far behind somebody who does not jump
    const b = people('run');
    b.g.g.w.list = [{ id: 999, kind: 0, s: 1e6 }]; // an empty track
    b.g.g.w.next = 1e6;
    b.run(4);
    const [me, you] = ['a', 'b'].map((id) => b.g.g.players.find((p) => p.id === id));
    let top = 0;
    b.press('a');
    for (let t = 0; t < 2; t += 1 / 30) { if (t >= sec) b.free('a'); b.run(1 / 30); top = Math.max(top, me.y); }
    return [top, you.s - me.s];
  };
  const [low, mid, high] = [0.1, 0.2, 0.7].map(jump);
  ok(low[0] > 0.8 && low[0] < 1.3 && mid[0] > low[0] + 0.4 && high[0] > mid[0] + 0.6, `jungle dash: hold longer, jump higher (${[low, mid, high].map((v) => v[0].toFixed(1)).join(', ')})`);
  ok(low[1] > 0.4 && mid[1] > low[1] + 0.2 && high[1] > mid[1] + 0.4, `jungle dash: and lose more ground (${[low, mid, high].map((v) => v[1].toFixed(1)).join(', ')})`);
}
{
  // every kind of obstacle has a height that is right, and some that are not
  const at = (kind, y) => { const [lo, hi] = RUN.kinds[kind]; return !(lo && y < lo - 0.12) && !(hi && y + RUN.tall > hi); };
  const heights = [0, 1, 1.75, 2.9];
  const right = RUN.kinds.map((_, k) => heights.map((y) => (at(k, y) ? 1 : 0)).join(''));
  ok(right.join(' ') === '0111 0011 0001 1000 0100 0010', `jungle dash: standing, low, middle, high (${right.join(' ')})`);
  const b = people('run');
  b.until(() => b.ev.some((e) => e[0] === 'crash'));
  ok(b.ev.some((e) => e[0] === 'crash' && e[3] === 0), 'jungle dash: running into the crates');
  b.until(() => b.result || b.out(0) || b.out(1), 60);
  ok(b.g.g.t < 60, 'jungle dash: the stone gets whoever does not jump');
}
{
  const b = people('snatch');
  b.press('a');
  b.run(0.2);
  ok(b.out(0) && !b.out(1), 'banana snatch: too early is out');
  b.until(() => b.result);
  ok(b.result.totals[0] === 3 && b.result.totals[1] === 5, 'banana snatch: and the points are right');
}
{
  const b = people('trails');
  b.run(0.8);
  b.until(() => b.s.p.some((p) => p[5] & 1), 30);
  ok(b.s.p.some((p) => p[5] & 1), 'tangled vines: running straight on ends in the hedge or a vine');
}
console.log('minigames tests passed');
