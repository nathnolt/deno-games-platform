// Golf, bowling and billiards without a network: rules, turns, and whole games played by bots.
import { HOLES, STEP, makeBall, rateShot, shoot, stepBall, teeBall } from '../games/golf/course.js';
import { golf } from '../games/golf/server.js';
import { bowling } from '../games/bowling/server.js';
import { freshRack, scoreSheet } from '../games/bowling/shared.js';
import { billiards } from '../games/billiards/server.js';
import { mortars } from '../games/mortars/server.js';
import { makeIsland, solidAt } from '../games/mortars/shared.js';
import { defaultSettings } from '../shared/settings.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const settings = (g, extra = {}) => ({ ...defaultSettings(g.meta), ...extra });

// ── golf: every hole can be finished ──
for (const hole of HOLES) {
  let worst = 0;
  for (let game = 0; game < 3; game++) {
    let b = teeBall(hole);
    let t = Math.random() * 5;
    let strokes = 0;
    let done = false;
    while (!done && strokes < 7) {
      let best = [Infinity, 0, 0];
      for (let k = 0; k < 50; k++) {
        const a = k % 2 ? Math.atan2(hole.cup[1] - b.z, hole.cup[0] - b.x) + (Math.random() - 0.5) * 0.3 : Math.random() * 6.283;
        const p = 0.1 + Math.random() * 0.9;
        const s = rateShot(hole, b, a, p, t);
        if (s < best[0]) best = [s, a, p];
      }
      const from = [b.x, b.z];
      shoot(b, best[1], best[2]);
      strokes++;
      for (let i = 0; i < 240 * 14 && b.moving; i++, t += STEP) {
        const r = stepBall(hole, b, t);
        if (r === 'cup') { done = true; break; }
        if (r === 'fall') b = makeBall(hole, ...from);
      }
    }
    if (!done) worst = 99;
    worst = Math.max(worst, strokes);
  }
  ok(worst <= 7, `golf: "${hole.name}" can be finished (worst of 3 games: ${worst}, par ${hole.par})`);
}

// ── bowling scores ──
const total = (rolls, n) => scoreSheet(rolls, n).total;
ok(total(Array(12).fill(10), 10) === 300 && scoreSheet(Array(12).fill(10), 10).done, 'bowling: a perfect game is 300');
ok(total(Array(21).fill(5), 10) === 150, 'bowling: all spares of 5 is 150');
ok(total([10, 3, 4, 1, 1], 3) === 26, 'bowling: a strike counts the next two throws');
ok(!scoreSheet([1, 1, 1, 1, 10, 10], 3).done && scoreSheet([1, 1, 1, 1, 10, 10, 10], 3).done, 'bowling: a strike in the last frame gives two more throws');
ok(freshRack([1, 1, 1, 1, 4, 6], 3) && !freshRack([1, 1, 1, 1, 4], 3) && !freshRack([1, 1, 1, 1, 10, 3], 3), 'bowling: the pins are set up again at the right moments');

// ── mortars: islands ──
for (let seed = 1; seed <= 40; seed++) {
  const map = makeIsland(seed);
  const land = map.reduce((a, b) => a + b, 0) / map.length;
  if (land < 0.15 || land > 0.7 || solidAt(map, 1, 5)) throw new Error(`FAILED: island ${seed} (${land})`);
}
ok(true, 'mortars: 40 generated islands all have a sensible size');

// ── whole games ──
function play(game, extra, people = []) {
  let result = null;
  const g = game.create({ players: people, bots: [0, 2, 5].filter((s) => !people.some((p) => p.slot === s)), settings: settings(game, extra), end: (r) => (result = r) });
  let turns = new Set();
  let t = 0;
  for (; t < 60 * 60 && !result; t += 1 / 30) {
    g.update(1 / 30);
    const s = g.snapshot();
    if (s.turn >= 0) turns.add(s.turn);
    if (JSON.stringify(s).length > 6000) throw new Error('snapshot too big');
  }
  return { result, turns, minutes: t / 60 };
}
for (const [game, extra] of [[golf, { holes: '9' }], [bowling, { frames: '10' }], [billiards, { mode: 'nine' }], [billiards, { mode: 'points' }], [mortars, {}], [mortars, { monkeys: '3', wind: 'storm' }]]) {
  const { result, turns, minutes } = play(game, extra);
  ok(result && turns.size === 3, `${game.meta.id} ${JSON.stringify(extra)}: three bots finish a game in turns (${minutes.toFixed(1)} min), totals ${JSON.stringify(result?.totals)}`);
  ok(game.ranking(result).flat().length === 3, `${game.meta.id}: the ranking lists everybody`);
}

// ── turns: only the player whose turn it is can shoot; leaving never blocks the others ──
for (const game of [golf, bowling, billiards, mortars]) {
  let result = null;
  const g = game.create({ players: [{ id: 'a', slot: 1 }, { id: 'b', slot: 3 }], bots: [], settings: settings(game), end: (r) => (result = r) });
  const run = (sec) => { for (let i = 0; i < sec * 30; i++) g.update(1 / 30); };
  for (let i = 0; i < 300 && !g.padState('a').can; i++) g.update(1 / 30);
  ok(g.padState('a').can && !g.padState('b').can, `${game.meta.id}: player 1 is up, player 2 waits`);
  g.onInput('b', { shoot: [0, 0.5] });
  ok(g.padState('a').can, `${game.meta.id}: shooting out of turn does nothing`);
  for (const bad of [null, 5, {}, { shoot: 1 }, { shoot: ['x', 1] }, { shoot: [NaN, 1] }, { aim: [1] }, { aim: [Infinity, 2] }]) g.onInput('a', bad);
  ok(g.padState('a').can, `${game.meta.id}: nonsense input is ignored`);
  g.onInput('a', { aim: [0.1, 0.4] });
  ok(g.snapshot().a?.[1] === 0.4, `${game.meta.id}: the aim shows on the TV`);
  g.onInput('a', { shoot: [0.1, 0.4] });
  ok(!g.padState('a').can, `${game.meta.id}: the shot is taken`);
  g.onLeave('a');
  if (game === mortars) { run(12); ok(result?.winner === 3 && game.ranking(result)[0][0] === 3, 'mortars: the last player standing wins'); continue; }
  run(20);
  ok(g.snapshot().turn === 3, `${game.meta.id}: when player 1 leaves, it is player 2's turn`);
  g.onLeave('b');
  ok(result !== null, `${game.meta.id}: everybody gone ends the game`);
}
console.log('monkey games tests passed');
