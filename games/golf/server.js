import { groupBy } from '../../shared/ranking.js';
import { INTRO, MAX_STROKES, RESULT, meta } from './shared.js';
import { HOLES, STEP, TOURS, collideBalls, distanceField, facing, makeBall, rateShot, shoot, stepBall, teeBall } from './course.js';

const SKILL = { easy: { tries: 10, angle: 0.1, power: 0.12 }, normal: { tries: 26, angle: 0.035, power: 0.05 }, hard: { tries: 60, angle: 0.008, power: 0.012 } };
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * One player per turn, everybody one putt at a time in seat order.
 * Phases: intro (the camera shows the hole) -> aim -> roll -> aim ... -> result (scorecard) -> next hole.
 */
class Golf {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    this.tour = TOURS[this.s.holes] ?? TOURS[3];
    this.skill = SKILL[this.s.botSkill] ?? SKILL.normal;
    const seats = [...ctx.players.map((p) => [p.slot, p.id]), ...ctx.bots.map((slot) => [slot, null])].sort((a, b) => a[0] - b[0]);
    this.players = seats.map(([slot, id]) => ({ slot, id, bot: !id, ball: null, last: null, strokes: 0, done: false, scores: [], left: false }));
    this.turn = null;
    this.index = -1;
    this.acc = 0;
    this.events = [];
    this.finished = false;
    this.#nextHole();
  }

  #nextHole() {
    this.index++;
    this.hole = HOLES[this.tour[this.index]];
    this.phase = 'intro';
    this.timer = INTRO;
    this.clock = 0; // moves the obstacles
    this.turn = null;
    for (const p of this.players) Object.assign(p, { ball: null, strokes: 0, done: p.left }); // a ball appears on the tee when its first turn comes
    // whoever is ahead tees off first
    this.order = this.players.filter((p) => !p.left).sort((a, b) => this.#total(a) - this.#total(b) || a.slot - b.slot);
  }

  /** The next player who still has to get in, going round in order. */
  #nextTurn() {
    const n = this.order.length;
    const from = this.turn ? this.order.indexOf(this.turn) : -1;
    let next = null;
    for (let k = 1; k <= n && !next; k++) {
      const p = this.order[(from + k) % n];
      if (!p.done) next = p;
    }
    if (!next) return this.#endHole();
    this.turn = next;
    if (!next.ball) next.ball = teeBall(this.hole);
    next.last = { x: next.ball.x, z: next.ball.z };
    this.yaw = facing(this.hole, next.ball.x, next.ball.z);
    this.aim = null;
    this.plan = null;
    this.think = 0.8 + Math.random() * 0.8;
    this.phase = 'aim';
    this.timer = this.s.shotTime;
    this.events.push(['turn', next.slot, 0]);
  }

  // ── GameInstance ──
  /** Angles are relative to where the camera looks: 0 = straight ahead, positive = to the right. A phone needs to know nothing else. */
  onInput(id, data) {
    if (this.phase !== 'aim' || this.turn?.id !== id || !data || typeof data !== 'object') return;
    if (data.aim === null) this.aim = null;
    const pair = data.shoot ?? data.aim;
    if (!Array.isArray(pair) || !finite(pair[0]) || !finite(pair[1])) return;
    const angle = pair[0] % (Math.PI * 2);
    const power = Math.max(0, Math.min(1, pair[1]));
    if (data.shoot) this.#shoot(angle, power);
    else this.aim = [Math.round(angle * 1000) / 1000, round2(power)];
  }

  onLeave(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p || p.left) return;
    p.left = p.done = true;
    p.id = null;
    if (!this.players.some((q) => q.id)) return this.#finish();
    if (this.turn === p && this.phase === 'aim') this.#nextTurn();
  }

  #shoot(angle, power) {
    if (power < 0.03) return void (this.aim = null);
    const p = this.turn;
    p.strokes++;
    shoot(p.ball, this.yaw + angle, power);
    this.aim = null;
    this.phase = 'roll';
    this.timer = 14; // nothing rolls longer than this
    this.events.push(['putt', p.slot, round2(power)]);
  }

  update(dt) {
    try {
      this.events = [];
      if (this.finished) return;
      this.timer -= dt;
      this.acc += dt;
      while (this.acc >= STEP) {
        this.acc -= STEP;
        this.clock += STEP;
        if (this.phase !== 'intro' && this.phase !== 'result') this.#step(); // in 'aim' too: a windmill can still push somebody
      }
      if (this.timer <= 0) {
        if (this.phase === 'intro') this.#nextTurn();
        else if (this.phase === 'result') {
          if (this.index + 1 >= this.tour.length) this.#finish();
          else this.#nextHole();
        } else if (this.phase === 'pause') this.#nextTurn();
        else if (this.phase === 'aim') this.#shoot(this.aim?.[0] ?? 0, Math.max(0.12, this.aim?.[1] ?? 0)); // out of time: it goes as it is
        else if (this.phase === 'roll') for (const p of this.players) if (p.ball?.moving) Object.assign(p.ball, { moving: false, vx: 0, vy: 0, vz: 0 });
      }
      if (this.phase === 'aim' && this.turn.bot) this.#botThink(dt);
      if (this.phase === 'roll' && !this.players.some((p) => !p.done && p.ball?.moving)) {
        const p = this.turn;
        if (!p.done && p.strokes >= MAX_STROKES) {
          p.done = true;
          p.scores[this.index] = MAX_STROKES + 1;
          this.events.push(['out', p.slot, 0]);
        }
        this.phase = 'pause';
        this.timer = p.done ? 1.6 : 0.6;
      }
    } catch (err) {
      console.error('Golf update error', err);
    }
  }

  #step() {
    const list = this.players.filter((p) => p.ball && !p.done);
    for (const p of list) {
      const r = stepBall(this.hole, p.ball, this.clock, (kind, v) => this.events.push([kind, p.slot, round2(Math.min(1, v / 15))]));
      if (r === 'cup') { // also when somebody else knocks you in: lucky you
        p.done = true;
        p.scores[this.index] = Math.max(1, p.strokes);
        this.events.push(['cup', p.slot, p.strokes]);
      } else if (r === 'fall') {
        this.events.push(['splash', p.slot, round2(p.ball.x), round2(p.ball.z)]);
        p.ball = makeBall(this.hole, p.last.x, p.last.z);
      }
    }
    if (!this.s.bump) return;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      if (a.done || b.done || (!a.ball.moving && !b.ball.moving)) continue;
      const v = collideBalls(a.ball, b.ball);
      if (v > 0.5) this.events.push(['bump', a.slot, round2(Math.min(1, v / 12))]);
    }
  }

  #endHole() {
    for (const p of this.players) p.scores[this.index] ??= p.left ? null : MAX_STROKES + 1;
    this.phase = 'result';
    this.timer = RESULT;
    this.turn = null;
    this.events.push(['end', -1, 0]);
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const totals = Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, this.#total(p)]));
    this.ctx.end({ totals, scores: this.#scores() });
  }

  #total(p) { return p.scores.reduce((a, b) => a + (b ?? 0), 0); }
  #scores() { return Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, p.scores.map((v) => v ?? 0)])); }

  // ── bots: try a few putts in a copy of the world each tick, remember the best ──
  #botThink(dt) {
    const b = this.turn.ball;
    this.plan ??= { best: Infinity, angle: 0, power: 0.5, tries: 0 };
    const plan = this.plan;
    if (plan.tries < this.skill.tries) {
      const dist = distanceField(this.hole)(b.x, b.z);
      const near = Math.sqrt(4 * dist + 0.4) / 23 + dist * 0.012 + 0.12;
      const local = plan.best < Infinity && plan.tries % 3 === 2;
      const angle = local ? plan.angle + (Math.random() - 0.5) * 0.2 : plan.tries < 4 || Math.random() < 0.4 ? this.yaw + (Math.random() - 0.5) * 0.12 : Math.random() * Math.PI * 2;
      const power = Math.max(0.08, Math.min(1, local ? plan.power + (Math.random() - 0.5) * 0.2 : near * (0.8 + Math.random() * 0.7)));
      const score = rateShot(this.hole, b, angle, power, this.clock + 1);
      if (score < plan.best) Object.assign(plan, { best: score, angle, power });
      plan.tries++;
    }
    this.think -= dt;
    // Show the aim growing, so that people can see what the bot is up to.
    const k = Math.max(0, Math.min(1, 1 - this.think / 0.8));
    const rel = Math.atan2(Math.sin(plan.angle - this.yaw), Math.cos(plan.angle - this.yaw));
    this.aim = k > 0.05 ? [round2(rel), round2(plan.power * k)] : null;
    if (this.think > -0.4 || plan.tries < this.skill.tries) return;
    const off = () => Math.random() + Math.random() - 1;
    this.#shoot(rel + off() * this.skill.angle, Math.max(0.05, Math.min(1, plan.power * (1 + off() * this.skill.power))));
  }

  snapshot() {
    return {
      ph: this.phase, i: this.index, h: this.tour[this.index], n: this.tour.length, tl: Math.max(0, Math.ceil(this.timer)), t: round2(this.clock),
      turn: this.turn?.slot ?? -1, yaw: round2(this.yaw ?? 0), a: this.aim,
      b: this.players.filter((p) => p.ball && !p.left).map((p) => [p.slot, round2(p.ball.x), round2(p.ball.y), round2(p.ball.z), p.done ? 1 : 0]),
      st: Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, p.strokes])),
      sc: this.#scores(), bots: this.players.filter((p) => p.bot).map((p) => p.slot), ev: this.events,
    };
  }

  /** TV mode: what this person's phone needs to know. The TV shows everything else. */
  padState(id) {
    return { can: this.phase === 'aim' && this.turn?.id === id };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const golf = { meta, create: (ctx) => new Golf(ctx), ranking: (r) => groupBy(r.totals, true) };
