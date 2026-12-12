// Headless tests for Zendo: Graph Paper. Run with `deno run tests/zendo.test.js` (or `node tests/zendo.test.js`).
import { zendo } from '../games/zendo/server.js';
import { analyzeKoan } from '../games/zendo/geometry.js';
import { evalRule, randomRule, ruleText, sanitizeRule } from '../games/zendo/rules.js';

const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('ok  -', m); };
const defaults = Object.fromEntries(zendo.meta.settings.map((f) => [f.key, f.default]));
const make = (over = {}, players = [{ id: 'a', name: 'A', slot: 0 }], bots = []) => {
  const out = { result: null };
  const g = zendo.create({ players, bots, settings: { ...defaults, ...over }, end: (r) => (out.result = r) });
  return { g, out, run: (sec) => { for (let i = 0; i < sec * 5 && !out.result; i++) g.update(0.2); } };
};

// geometry matches the concept sheet
{
  const f = analyzeKoan({ l: [[0, 0, 2, 0], [0, 0, 2, 2], [2, 0, 0, 2], [0, 2, 2, 2]], f: [[8, 3]] }, 2, 2).facts;
  ok(f.polygons === 2 && f.lines === 6 && f.vertices === 5 && f.filledPolygons === 1, 'hourglass = 2 polygons (1 filled), 6 lines, 5 vertices');
  const sq = analyzeKoan({ l: [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]], c: [[1, 1, 0]] }, 3, 3).facts;
  ok(sq.polygons === 1 && sq.quads === 1 && sq.innerCircles === 1 && sq.circles === 1, 'a circle in a square is inside a four-sided polygon');
  const junk = analyzeKoan({ l: [[0, 0, 99, 0], 'x', [1, 1, 1, 1]], c: [[1, 2, 1]], v: [[-1, 0]], f: [[1, 1]] }, 3, 3);
  ok(junk.koan.l.length === 0 && junk.koan.c.length === 0 && junk.koan.v.length === 0 && junk.koan.f.length === 0, 'hostile koan input is cleaned away');
}

// rules
{
  ok(sanitizeRule({ k: 'and', x: { k: 'and', x: {}, y: {} }, y: {} }) === null, 'deeply nested rules are refused');
  ok(sanitizeRule({ k: 'count', f: 'circles', op: '>=', n: 999 }) === null, 'out-of-range numbers are refused');
  const r = sanitizeRule({ k: 'or', x: { k: 'not', x: { k: 'prop', p: 'symLR' } }, y: { k: 'cmp', a: 'filledCircles', b: 'openCircles', op: '>' } });
  ok(r && ruleText(r) === 'A koan follows the rule if it is not mirror-symmetric left to right, or has more filled circles than hollow circles.', 'rule text: ' + ruleText(r));
  for (const d of ['easy', 'medium', 'hard']) for (let i = 0; i < 200; i++) if (!sanitizeRule(randomRule(Math.random, d))) throw new Error('bad random rule');
  ok(true, 'random rules always pass validation');
}

// machine master: start koans are marked correctly
{
  const { g, run } = make();
  const s = g.snapshot();
  ok(s.koans.length === 2 && s.koans[0].m === 1 && s.koans[1].m === 0, 'machine master opens with one white and one black koan');
  g.onInput('a', { a: 'koan', k: { c: [[1, 1, 1]] } });
  ok(g.snapshot().koans.length === 3 && g.snapshot().koans[2].m >= 0, 'a student koan is marked at once');
  g.onInput('zzz', { a: 'koan', k: {} });
  ok(g.snapshot().koans.length === 3, 'spectator input is ignored');
}

// guessing the exact rule wins; a wrong guess gets a counterexample
{
  let solved = 0, refuted = 0;
  for (let t = 0; t < 12; t++) {
    const { g, out, run } = make({ difficulty: ['easy', 'medium', 'hard'][t % 3] });
    const secret = g.rule; // white-box peek, test only
    g.onInput('a', { a: 'guess', rule: { k: 'prop', p: 'empty' } });
    run(30);
    const s = g.snapshot();
    if (!out.result && s.koans.some((k) => k.note === 'cx')) refuted++;
    else if (!out.result && /already shows/.test(s.log.at(-1))) refuted++;
    g.onInput('a', { a: 'guess', rule: secret });
    run(30);
    if (out.result?.reason === 'solved' && out.result.winner === 0) solved++;
  }
  ok(refuted === 12, `"is completely empty" is refuted every time (${refuted}/12)`);
  ok(solved === 12, `guessing the secret rule wins (${solved}/12)`);
}

// counterexamples really are counterexamples
{
  const { g, run } = make({ difficulty: 'medium' });
  const guess = { k: 'count', f: 'circles', op: '>=', n: 1 };
  g.onInput('a', { a: 'guess', rule: guess });
  run(30);
  const cx = g.snapshot().koans.find((k) => k.note === 'cx');
  if (cx) {
    const facts = analyzeKoan(cx.k, g.W, g.H).facts;
    ok(evalRule(g.rule, facts) !== evalRule(guess, facts) && cx.m === (evalRule(g.rule, facts) ? 1 : 0), 'the counterexample separates guess and rule, and is marked truthfully');
  } else ok(true, 'guess was disproven by an existing koan or was right');
}

// stones + mondo
{
  const { g, run } = make({ stones: true }, [{ id: 'a', name: 'A', slot: 0 }, { id: 'b', name: 'B', slot: 1 }]);
  let threw = false;
  try { g.onInput('a', { a: 'guess', rule: { k: 'prop', p: 'empty' } }); } catch { threw = true; }
  ok(threw, 'without a stone you cannot guess');
  g.onInput('a', { a: 'koan', k: { c: [[1, 1, 0]] }, mondo: true });
  ok(g.snapshot().koans.at(-1).m === -1 && g.snapshot().mondo, 'a mondo koan stays hidden while people answer');
  const truth = (() => { const f = analyzeKoan(g.koans.at(-1).k, g.W, g.H).facts; return evalRule(g.rule, f) ? 1 : 0; })();
  g.onInput('a', { a: 'answer', m: truth });
  g.onInput('b', { a: 'answer', m: 1 - truth });
  run(1);
  ok(!g.snapshot().mondo && g.snapshot().stones[0] === 1 && g.snapshot().stones[1] === 0, 'the right answer earns a stone');
  g.onInput('a', { a: 'guess', rule: { k: 'prop', p: 'empty' } });
  ok(g.snapshot().stones[0] === 0, 'a guess costs a stone');
}

// human master
{
  const players = [{ id: 'm', name: 'M', slot: 0 }, { id: 's', name: 'S', slot: 1 }];
  ok(zendo.canStart({ players: [players[1]], bots: [0], settings: { ...defaults, master: 'human' } }) !== null, 'a human master needs a person in seat 1');
  const { g, out } = make({ master: 'human' }, players);
  g.onInput('m', { a: 'koan', k: { c: [[1, 1, 1]] }, mark: 1 });
  g.onInput('s', { a: 'koan', k: { c: [[1, 1, 0]] } });
  ok(g.snapshot().koans[1].m === -1, 'student koans wait for the human master');
  g.onInput('m', { a: 'mark', id: 2, m: 0 });
  ok(g.snapshot().koans[1].m === 0, 'the master marks them');
  g.onInput('m', { a: 'setRule', rule: { k: 'count', f: 'filledCircles', op: '>=', n: 1 }, text: 'needs a filled circle' });
  g.onInput('s', { a: 'koan', k: { c: [[3, 1, 1]] } });
  ok(g.snapshot().koans[2].m === 1 && g.snapshot().auto, 'with a formal rule the machine marks for the master');
  g.onInput('s', { a: 'guess', text: 'something filled' });
  ok(g.snapshot().guess.state === 'checking' || g.snapshot().guess.state === 'judging', 'free-text guess goes to the master');
  g.onInput('m', { a: 'judge', correct: true });
  ok(out.result?.reason === 'solved' && out.result.winner === 1 && out.result.words === 'needs a filled circle', 'master accepts the guess and the rule is revealed');
}

// leaving and giving up
{
  const { g, out } = make({}, [{ id: 'a', name: 'A', slot: 0 }, { id: 'b', name: 'B', slot: 2 }]);
  g.onInput('a', { a: 'giveUp', on: true });
  ok(!out.result, 'one give-up vote is not enough');
  g.onLeave('b');
  ok(out.result?.reason === 'revealed' && out.result.rule.startsWith('A koan follows'), 'when everyone left has given up, the rule is revealed');
}

// bots build koans; the tick never throws
{
  const { g, run } = make({ botPace: 'normal' }, [{ id: 'a', name: 'A', slot: 0 }], [1, 2]);
  const t = performance.now();
  run(120);
  ok(g.snapshot().koans.length >= 5, `bots built koans (${g.snapshot().koans.length - 2} in 2 minutes)`);
  ok(JSON.stringify(g.snapshot()).length < 60000, 'snapshot stays compact');
  console.log('    (simulated 2 min in', Math.round(performance.now() - t), 'ms)');
}
console.log('all zendo tests passed');
