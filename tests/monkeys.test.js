// Golf, bowling and billiards without a network: rules, turns, and whole games played by bots.
import { HOLES, STEP, WORLDS, facing, makeBall, rateShot, shoot, stepBall, teeBall, tourOf, worldOf } from '../games/golf/course.js';
import { golf } from '../games/golf/server.js';
import { ITEMS, MAX_STROKES } from '../games/golf/shared.js';
import { bowling } from '../games/bowling/server.js';
import { freshRack, scoreSheet } from '../games/bowling/shared.js';
import { billiards } from '../games/billiards/server.js';
import { defaultSettings } from '../shared/settings.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const settings = (g, extra = {}) => ({ ...defaultSettings(g.meta), ...extra });

// ── golf: every hole can be finished ──
for (const hole of HOLES) {
  let games = 0;
  let strokes = 0;
  let done = false;
  while (!done && games++ < 6) {
    let b = teeBall(hole);
    let t = Math.random() * 5;
    strokes = 0;
    while (!done && strokes < MAX_STROKES) {
      let best = [Infinity, 0, 0, 0];
      for (let k = 0; k < 60; k++) {
        const c = k % 3 ? 0 : 1 + Math.floor(Math.random() * 3);
        const a = k % 2 ? facing(hole, b.x, b.z) + (Math.random() - 0.5) * 0.35 : Math.random() * 6.283;
        const p = 0.1 + Math.random() * 0.9;
        const s = rateShot(hole, b, a, p, t, c) + (c ? 1 : 0);
        if (s < best[0]) best = [s, a, p, c];
      }
      const from = [b.x, b.z];
      shoot(b, best[1], best[2], best[3], worldOf(hole).g);
      strokes++;
      for (let i = 0; i < 240 * 14 && b.moving; i++, t += STEP) {
        const r = stepBall(hole, b, t);
        if (r === 'cup') { done = true; break; }
        if (r === 'fall') b = makeBall(hole, ...from);
      }
    }
  }
  ok(done, `golf: "${hole.name}" can be finished (${strokes} strokes, par ${hole.par}${games > 1 ? `, in game ${games}` : ''})`);
}

// ── golf: which holes a game gets ──
for (const world of ['tour', ...Object.keys(WORLDS)]) {
  const list = HOLES.filter((h) => world === 'tour' || h.world === world);
  for (const n of ['3', '6', '9', '18']) {
    const t = tourOf(world, n);
    if (t.length !== Math.min(Number(n), list.length) || new Set(t).size !== t.length || !t.every((i) => list.includes(HOLES[i]))) throw new Error(`FAILED: golf: ${n} holes in ${world}: ${t}`);
  }
}
ok(JSON.stringify(tourOf('tour', '9')) !== JSON.stringify(tourOf('tour', '9')) && settings(golf).holes === '9', 'golf: 9 holes by default, and other ones every time');

// ── golf: what the power-ups do, and the worlds ──
{
  const at = (item, world = 'islands') => {
    const g = golf.create({ players: [{ id: 'a', slot: 1 }, { id: 'b', slot: 3 }], bots: [], settings: settings(golf, { world }), end() {} });
    while (!g.padState('a').can) g.update(1 / 30);
    g.boxes = [];
    g.players[0].item = ITEMS.findIndex((i) => i.id === item);
    return { g, p: g.players[0], run: (sec) => { for (let i = 0; i < sec * 30; i++) g.update(1 / 30); }, use: (id = 'a') => g.onInput(id, { use: 1 }) };
  };
  let t = at('free');
  t.use('b');
  ok(t.p.item >= 0, 'golf: nobody else can use your power-up');
  t.use();
  t.g.onInput('a', { shoot: [0, 0.3] });
  ok(t.p.strokes === 0 && t.p.item < 0, 'golf: a free putt does not count');
  t = at('brake');
  t.use();
  ok(t.p.item >= 0, 'golf: the brake waits until you roll');
  t.g.onInput('a', { shoot: [0, 0.8] });
  t.run(0.2);
  t.use();
  ok(Math.hypot(t.p.ball.vx, t.p.ball.vz) < 2, 'golf: the brake brakes');
  t = at('hop');
  t.g.onInput('a', { shoot: [0, 0.5] });
  t.run(0.1);
  t.use();
  t.run(0.2);
  ok(t.p.ball.y > 1.2, 'golf: hop jumps');
  t = at('rocket');
  t.g.onInput('a', { shoot: [0, 0.3] });
  t.run(0.1);
  t.use();
  ok(t.p.ball.vx > 15, 'golf: the rocket speeds up');
  t = at('boom');
  Object.assign(t.g.players[1], { ball: makeBall(t.g.hole, t.p.ball.x + 3, t.p.ball.z), last: { x: 5, z: 7 } });
  t.use();
  ok(t.g.players[1].ball.vx > 8 && t.g.padState('a').can, 'golf: boom blows the others away, and you may still putt');
  const lands = (item) => {
    const u = at(item);
    const [cx, cz] = u.g.hole.cup;
    u.p.ball = makeBall(u.g.hole, cx - 5, cz + 1.6);
    u.g.yaw = 0;
    u.use();
    u.g.onInput('a', { shoot: [0, 0.42] });
    u.run(6);
    return u.p.done;
  };
  ok(lands('magnet') && !lands('hop'), 'golf: with the magnet a putt that misses goes in');
  t = at('none');
  t.p.item = -1;
  t.g.boxes = [[t.p.ball.x + 4, t.p.ball.z]];
  t.g.onInput('a', { shoot: [0, 0.6] });
  t.run(1);
  ok(t.p.item >= 0 && !t.g.boxes.length, 'golf: rolling through a box gives a power-up');
}

// ── bowling scores ──
const total = (rolls, n) => scoreSheet(rolls, n).total;
ok(total(Array(12).fill(10), 10) === 300 && scoreSheet(Array(12).fill(10), 10).done, 'bowling: a perfect game is 300');
ok(total(Array(21).fill(5), 10) === 150, 'bowling: all spares of 5 is 150');
ok(total([10, 3, 4, 1, 1], 3) === 26, 'bowling: a strike counts the next two throws');
ok(!scoreSheet([1, 1, 1, 1, 10, 10], 3).done && scoreSheet([1, 1, 1, 1, 10, 10, 10], 3).done, 'bowling: a strike in the last frame gives two more throws');
ok(freshRack([1, 1, 1, 1, 4, 6], 3) && !freshRack([1, 1, 1, 1, 4], 3) && !freshRack([1, 1, 1, 1, 10, 3], 3), 'bowling: the pins are set up again at the right moments');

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
    if (JSON.stringify(s).length > 3500) throw new Error('snapshot too big');
  }
  return { result, turns, minutes: t / 60 };
}
for (const [game, extra] of [...['tour', 'islands', 'frost', 'volcano', 'moon'].map((world) => [golf, { holes: '9', world }]), [bowling, { frames: '10' }], [billiards, { mode: 'nine' }], [billiards, { mode: 'points' }]]) {
  const { result, turns, minutes } = play(game, extra);
  ok(result && turns.size >= (extra.mode === 'points' ? 1 : 3), `${game.meta.id} ${JSON.stringify(extra)}: three bots finish a game in turns (${minutes.toFixed(1)} min), totals ${JSON.stringify(result?.totals)}`);
  ok(game.ranking(result).flat().length === 3, `${game.meta.id}: the ranking lists everybody`);
}

// ── turns: only the player whose turn it is can shoot; leaving never blocks the others ──
for (const game of [golf, bowling, billiards]) {
  let result = null;
  const g = game.create({ players: [{ id: 'a', slot: 1 }, { id: 'b', slot: 3 }], bots: [], settings: settings(game), end: (r) => (result = r) });
  const run = (sec) => { for (let i = 0; i < sec * 30; i++) g.update(1 / 30); };
  for (let i = 0; i < 300 && !g.padState('a').can; i++) g.update(1 / 30);
  ok(g.padState('a').can && !g.padState('b').can, `${game.meta.id}: player 1 is up, player 2 waits`);
  g.onInput('b', game === bowling ? { press: 1 } : { shoot: [0, 0.5] });
  ok(g.padState('a').can, `${game.meta.id}: shooting out of turn does nothing`);
  for (const bad of [null, 5, {}, { shoot: 1 }, { shoot: ['x', 1] }, { shoot: [NaN, 1] }, { aim: [1] }, { aim: [Infinity, 2] }]) g.onInput('a', bad);
  ok(g.padState('a').can, `${game.meta.id}: nonsense input is ignored`);
  if (game === bowling) for (let i = 0; i < 3; i++) { run(0.3); g.onInput('a', { press: 1 }); } // three presses, see controls.test.js
  else {
    g.onInput('a', { aim: [0.1, 0.4] });
    ok(g.snapshot().a?.[1] === 0.4, `${game.meta.id}: the aim shows on the TV`);
    g.onInput('a', { shoot: [0.1, 0.4] });
  }
  ok(!g.padState('a').can, `${game.meta.id}: the shot is taken`);
  g.onLeave('a');
  run(20);
  ok(g.snapshot().turn === 3, `${game.meta.id}: when player 1 leaves, it is player 2's turn`);
  g.onLeave('b');
  ok(result !== null, `${game.meta.id}: everybody gone ends the game`);
}
console.log('monkey games tests passed');
