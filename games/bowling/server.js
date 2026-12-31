import { groupBy } from '../../shared/ranking.js';
import { MAX_ANGLE, MAX_X, PINS, freshRack, meta, scoreSheet, sweep } from './shared.js';
import { STEP, newBall, newPin, quiet, stepLane, throwBall } from './physics.js';

const SKILL = { easy: 0.06, normal: 0.028, hard: 0.012 };
const round2 = (v) => Math.round(v * 100) / 100;
const round3 = (v) => Math.round(v * 1000) / 1000;
// What people see is this old: the way to the TV, the TV smoothing the movement, and the press coming back. A press counts for what was seen.
const SEEN = 0.12;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** One lane, one player per turn. Everybody bowls a whole frame (one or two throws), then the next one is up. */
class Bowling {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    this.frames = Number(this.s.frames);
    this.lanes = new Map(); // slot -> lane
    this.slotOf = new Map();
    for (const p of ctx.players) { this.slotOf.set(p.id, p.slot); this.#add(p.slot, false); }
    for (const slot of ctx.bots) this.#add(slot, true);
    this.order = [...this.lanes.keys()].sort((a, b) => a - b);
    this.turn = this.order[0];
    this.phase = 'intro';
    this.timer = 1.8;
    this.acc = 0;
    this.events = [];
    this.finished = false;
  }

  #add(slot, bot) {
    const lane = { slot, bot, rolls: [], state: 'aim', timer: 0, ball: newBall(), pins: PINS.map((_, i) => newPin(i)), step: 0, t: 0, angle: 0, power: 0, goal: null, peel: null, left: false, think: 0 };
    this.lanes.set(slot, lane);
    this.#ready(lane);
  }

  /** A new throw: the ball is back, and the pins too when the frame is over. */
  #ready(l) {
    if (freshRack(l.rolls, this.frames)) l.pins = PINS.map((_, i) => newPin(i));
    else for (const p of l.pins) if (p.fall) p.gone = true;
    l.ball = newBall();
    l.step = l.t = l.angle = l.power = 0;
    l.goal = null;
    this.#move(l);
    l.state = scoreSheet(l.rolls, this.frames).done ? 'done' : 'aim';
    l.timer = this.s.shotTime;
    l.think = 0.4 + Math.random() * 0.3;
  }

  /** Where the thing that moves is, `ago` seconds back: first the ball itself, then the direction, then the power. */
  #at(l, ago = 0) {
    const k = sweep(Math.max(0, l.t - ago), l.step, this.s.pace);
    return l.step === 2 ? k : (k * 2 - 1) * (l.step ? MAX_ANGLE : MAX_X);
  }
  #put(l, v) {
    if (l.step === 0) l.ball.x = v;
    else if (l.step === 1) l.angle = v;
    else l.power = v;
  }
  #move(l) { this.#put(l, this.#at(l)); }

  /** That is where it stays: on to the next one, or away it goes. */
  #stop(l, v) {
    this.#put(l, v);
    if (l.step === 2) return this.#throw(l);
    l.step++;
    l.t = 0;
    this.#move(l);
    this.events.push(['set', l.slot, l.step]);
  }

  // ── GameInstance ──
  onInput(id, data) {
    const l = this.#mine(id);
    if (!l || data?.press !== 1 || l.state !== 'aim' || this.phase !== 'play') return;
    if (l.t < 0.15) return; // a thumb that bounces, or two at once
    this.#stop(l, this.#at(l, SEEN));
  }

  onLeave(id) {
    const l = this.lanes.get(this.slotOf.get(id));
    if (!l) return;
    this.slotOf.delete(id);
    l.left = true;
    l.state = 'done';
    if (!this.slotOf.size) return this.#finish();
    if (this.turn === l.slot) this.#nextTurn();
  }

  /** The score of the person whose turn it is; undefined for everybody else. */
  #mine(id) {
    return this.slotOf.get(id) === this.turn ? this.lanes.get(this.turn) : undefined;
  }

  #nextTurn() {
    const from = this.order.indexOf(this.turn);
    for (let k = 1; k <= this.order.length; k++) {
      const l = this.lanes.get(this.order[(from + k) % this.order.length]);
      if (l.state === 'done') continue;
      this.turn = l.slot;
      this.#ready(l);
      this.events.push(['turn', l.slot, 0]);
      return;
    }
    this.phase = 'over';
    this.timer = 2;
  }

  #throw(l) {
    throwBall(l.ball, l.angle, l.power);
    l.state = 'roll';
    l.timer = 5;
    this.events.push(['throw', l.slot, round2(l.power)]);
  }

  update(dt) {
    try {
      if (this.finished) return;
      if (this.phase !== 'play') {
        this.timer -= dt;
        if (this.timer > 0) return;
        if (this.phase === 'over') return this.#finish();
        this.phase = 'play';
      }
      const l = this.lanes.get(this.turn);
      this.#tickLane(l, dt);
      this.acc += dt;
      while (this.acc >= STEP) {
        this.acc -= STEP;
        if (l.state === 'roll') stepLane(l.ball, l.pins, l.peel, (kind, v) => this.events.push([kind, l.slot, round2(v)]));
      }
    } catch (err) {
      console.error('Bowling update error', err);
    }
  }

  #tickLane(l, dt) {
    if (l.state === 'done') return;
    l.timer -= dt;
    if (l.state === 'aim') {
      if (l.bot && (l.think -= dt) > 0) return;
      const before = this.#at(l);
      l.t += dt;
      this.#move(l);
      if (l.bot) { // knows where it wants to stop, and presses when it comes by
        l.goal ??= this.#wish(l);
        const now = this.#at(l);
        if (l.t > 0.2 && (before - l.goal) * (now - l.goal) <= 0) { const v = l.goal; l.goal = null; this.#stop(l, v); }
      } else if (l.timer <= 0) { // out of time: it goes as it is
        if (l.step < 2) l.power = 0.5;
        if (l.step < 1) l.angle = 0;
        this.#throw(l);
      }
    } else if (l.state === 'roll') {
      if (quiet(l.ball, l.pins) || l.timer <= 0) this.#count(l);
    } else if (l.state === 'count' && l.timer <= 0) {
      l.peel = null;
      const sheet = scoreSheet(l.rolls, this.frames);
      this.#ready(l); // also marks a finished game
      if (sheet.done || sheet.first) this.#nextTurn();
    }
  }

  #wish(l) {
    if (l.step === 0) return (Math.random() - 0.5) * MAX_X;
    if (l.step === 2) return 0.55 + Math.random() * 0.4;
    const up = l.pins.filter((p) => !p.gone);
    const front = up.reduce((a, b) => (b.z > a.z ? b : a));
    const pocket = up.length === 10 ? (Math.random() < 0.5 ? 0.3 : -0.3) : (Math.random() - 0.5) * 0.3;
    const err = (Math.random() + Math.random() - 1) * (SKILL[this.s.botSkill] ?? SKILL.normal);
    return clamp(Math.atan2(front.x + pocket - l.ball.x, 0.9 - front.z) + err, -MAX_ANGLE * 0.98, MAX_ANGLE * 0.98);
  }

  #count(l) {
    const fresh = freshRack(l.rolls, this.frames);
    const down = l.pins.filter((p) => p.fall && !p.gone).length;
    const before = l.pins.filter((p) => !p.gone).length;
    l.rolls.push(down);
    l.state = 'count';
    l.timer = 1.1;
    const kind = down === before ? (fresh ? 'strike' : 'spare') : 'pins';
    this.events.push([kind, l.slot, down]);
    if (kind === 'strike' && this.s.peels) this.#throwPeel(l);
  }

  /** The peel lands on the lane of whoever is ahead of you (or right behind you, when you lead). */
  #throwPeel(from) {
    const rivals = [...this.lanes.values()].filter((l) => l !== from && l.state !== 'done' && !l.peel);
    if (!rivals.length) return;
    const total = (l) => scoreSheet(l.rolls, this.frames).total;
    const target = rivals.reduce((a, b) => (total(b) > total(a) ? b : a));
    target.peel = { x: round2((Math.random() - 0.5) * 1.6), z: round2(-5 - Math.random() * 4), push: (Math.random() < 0.5 ? -1 : 1) * 2.4 };
    this.events.push(['peel', from.slot, target.slot]);
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const totals = {};
    for (const l of this.lanes.values()) if (!l.left) totals[l.slot] = scoreSheet(l.rolls, this.frames).total;
    this.ctx.end({ totals });
  }

  snapshot() {
    const ev = this.events; // each event goes out exactly once, also those caused by an input between two updates
    this.events = [];
    const l = this.lanes.get(this.turn);
    return {
      ph: this.phase, turn: this.turn, st: l.state, tl: Math.max(0, Math.ceil(l.timer)), q: l.step, a: [round3(l.angle), round2(l.power)], // q: what is moving now: place, direction, power
      b: [round2(l.ball.x), round2(l.ball.y), round2(l.ball.z)],
      m: l.pins.reduce((m, p) => m | (p.gone ? 0 : 1 << p.i), 0), // pins on the lane
      p: l.pins.filter((p) => p.fall && !p.gone).map((p) => [p.i, round2(p.x), round2(p.z), round2(p.fall), round2(p.dir)]), // fallen or falling
      k: l.peel ? [l.peel.x, l.peel.z] : null,
      r: Object.fromEntries([...this.lanes.values()].filter((q) => !q.left).map((q) => [q.slot, q.rolls])),
      bots: [...this.lanes.values()].filter((q) => q.bot).map((q) => q.slot), ev,
    };
  }

  padState(id) {
    const l = this.#mine(id);
    return { can: this.phase === 'play' && l?.state === 'aim', roll: l?.state === 'roll', step: l?.step ?? 0 };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const bowling = { meta, create: (ctx) => new Bowling(ctx), ranking: (r) => groupBy(r.totals) };
