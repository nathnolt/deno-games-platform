import { groupBy } from '../../shared/ranking.js';
import { MAX_ANGLE, MAX_X, PINS, freshRack, meta, scoreSheet } from './shared.js';
import { STEP, newBall, newPin, quiet, stepLane, throwBall } from './physics.js';

const SKILL = { easy: 0.06, normal: 0.028, hard: 0.012 };
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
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
    this.timer = 2.5;
    this.acc = 0;
    this.events = [];
    this.finished = false;
  }

  #add(slot, bot) {
    const lane = { slot, bot, rolls: [], state: 'aim', timer: 0, ball: newBall(), pins: PINS.map((_, i) => newPin(i)), aim: null, steer: 0, peel: null, left: false, think: 0 };
    this.lanes.set(slot, lane);
    this.#ready(lane);
  }

  /** A new throw: the ball is back, and the pins too when the frame is over. */
  #ready(l) {
    if (freshRack(l.rolls, this.frames)) l.pins = PINS.map((_, i) => newPin(i));
    else for (const p of l.pins) if (p.fall) p.gone = true;
    l.ball = newBall();
    l.ball.x = (l.x ?? 0) * MAX_X; // where you stood last time
    l.aim = null;
    l.arm = null;
    l.weakAt = undefined;
    l.steer = 0;
    l.state = scoreSheet(l.rolls, this.frames).done ? 'done' : 'aim';
    l.timer = this.s.shotTime;
    l.think = 1 + Math.random() * 0.8;
  }

  // ── GameInstance ──
  onInput(id, data) {
    if (!data || typeof data !== 'object') return;
    const own = this.lanes.get(this.slotOf.get(id));
    if (own && typeof data.gyro === 'boolean') own.gyro = data.gyro; // only for what the TV says and shows
    const l = this.#mine(id);
    if (!l) return;
    if (l.state === 'aim' && (data.arm === null || finite(data.arm))) l.arm = data.arm === null ? null : round2(clamp(data.arm, -3, 3));
    if (l.state === 'aim' && data.weak === true && this.phase === 'play' && l.timer < (l.weakAt ?? Infinity) - 0.5) { l.weakAt = l.timer; this.events.push(['weak', l.slot, 0]); }
    if (finite(data.steer)) l.steer = clamp(data.steer, -1, 1);
    if (finite(data.place) && l.state === 'aim') { l.x = clamp(data.place, -1, 1); l.ball.x = l.x * MAX_X; l.aim = null; }
    if (data.aim === null) l.aim = null;
    const pair = data.shoot ?? data.aim;
    if (l.state !== 'aim' || this.phase !== 'play' || !Array.isArray(pair) || !finite(pair[0]) || !finite(pair[1])) return;
    const angle = clamp(pair[0], -MAX_ANGLE, MAX_ANGLE);
    const power = clamp(pair[1], 0, 1);
    if (data.shoot) this.#throw(l, angle, power);
    else l.aim = [round2(angle * 10) / 10, round2(power)];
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

  #throw(l, angle, power) {
    if (power < 0.03) return void (l.aim = null);
    throwBall(l.ball, angle, power);
    l.aim = null;
    l.arm = null;
    l.steer = 0;
    l.state = 'roll';
    l.timer = 5;
    this.events.push(['throw', l.slot, round2(power)]);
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
        if (l.state === 'roll') stepLane(l.ball, l.pins, l.steer, l.peel, (kind, v) => this.events.push([kind, l.slot, round2(v)]));
      }
    } catch (err) {
      console.error('Bowling update error', err);
    }
  }

  #tickLane(l, dt) {
    if (l.state === 'done') return;
    l.timer -= dt;
    if (l.state === 'aim') {
      if (l.bot) {
        l.think -= dt;
        if (l.think > 0) return;
        const up = l.pins.filter((p) => !p.gone);
        const front = up.reduce((a, b) => (b.z > a.z ? b : a));
        const pocket = up.length === 10 ? (Math.random() < 0.5 ? 0.3 : -0.3) : (Math.random() - 0.5) * 0.3;
        const err = (Math.random() + Math.random() - 1) * (SKILL[this.s.botSkill] ?? SKILL.normal);
        this.#throw(l, clamp(Math.atan2(front.x + pocket - l.ball.x, 0.9 - front.z) + err, -MAX_ANGLE, MAX_ANGLE), 0.55 + Math.random() * 0.4);
      } else if (l.timer <= 0) this.#throw(l, l.aim?.[0] ?? 0, Math.max(0.35, l.aim?.[1] ?? 0)); // out of time: it goes as it is
    } else if (l.state === 'roll') {
      if (quiet(l.ball, l.pins) || l.timer <= 0) this.#count(l);
    } else if (l.state === 'count' && l.timer <= 0) {
      l.peel = null;
      const sheet = scoreSheet(l.rolls, this.frames);
      this.#ready(l); // also marks a finished game
      if (sheet.done || sheet.first) this.#nextTurn();
    }
  }

  #count(l) {
    const fresh = freshRack(l.rolls, this.frames);
    const down = l.pins.filter((p) => p.fall && !p.gone).length;
    const before = l.pins.filter((p) => !p.gone).length;
    l.rolls.push(down);
    l.state = 'count';
    l.timer = 1.5;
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
      ph: this.phase, turn: this.turn, st: l.state, tl: Math.max(0, Math.ceil(l.timer)), a: l.aim, g: l.gyro ? 1 : 0, w: l.arm, // w: how far the arm with the phone has swung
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
    return { can: this.phase === 'play' && l?.state === 'aim', roll: l?.state === 'roll', x: l?.x ?? 0, n: l?.rolls.length ?? 0 };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const bowling = { meta, create: (ctx) => new Bowling(ctx), ranking: (r) => groupBy(r.totals) };
