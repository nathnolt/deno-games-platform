import { groupBy } from '../../shared/ranking.js';
import { D, GOLD, HEAD, MAX_SPEED, POCKETS, POCKET_R, R, W, castShot, meta } from './shared.js';

const STEP = 1 / 480;
const SKILL = { easy: 0.05, normal: 0.016, hard: 0.004 };
const MAX_TURNS = 90; // nobody has to sit through an endless game
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export function stepTable(balls, ev) {
  for (const b of balls) {
    if (b.out || (!b.vx && !b.vz && !b.roll)) continue;
    if (b.roll) { // follow or draw: what the spin of the cue ball still adds after a hit
      b.vx += b.roll[0] * 5 * STEP;
      b.vz += b.roll[1] * 5 * STEP;
      b.roll[0] *= 1 - 5 * STEP;
      b.roll[1] *= 1 - 5 * STEP;
      if (Math.hypot(...b.roll) < 0.1) b.roll = null;
    }
    b.x += b.vx * STEP;
    b.z += b.vz * STEP;
    const v = Math.hypot(b.vx, b.vz);
    const k = v ? Math.max(0, v - (2.6 + 0.22 * v) * STEP) / v : 0;
    const stop = v < 0.06 && !b.roll; // with spin left it only pauses, before it comes back
    b.vx = stop ? 0 : b.vx * k;
    b.vz = stop ? 0 : b.vz * k;
    let mouth = false;
    for (const [px, pz] of POCKETS) {
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d < POCKET_R) {
        b.out = true;
        b.vx = b.vz = 0;
        ev('pot', b, null, 1, [px, pz]);
        break;
      }
      if (d < POCKET_R + 0.38) mouth = true;
    }
    if (b.out || mouth) continue;
    const hit = (axis, lim) => {
      if (Math.abs(b[axis]) <= lim - R) return;
      const s = Math.sign(b[axis]);
      b[axis] = s * (lim - R);
      const vk = axis === 'x' ? 'vx' : 'vz';
      if (b[vk] * s > 0) { 
        ev('rail', b, null, Math.abs(b[vk]) / 25);
        if (b.side) { b[axis === 'x' ? 'vz' : 'vx'] += (axis === 'x' ? s : -s) * b.side * Math.abs(b[vk]) * 0.55; b.side *= 0.5; } // side spin: comes off the cushion at another angle
        b[vk] *= -0.8;
      }
    };
    hit('x', W);
    hit('z', D);
  }
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    const a = balls[i];
    const b = balls[j];
    if (a.out || b.out) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (Math.abs(dx) > 2 * R || Math.abs(dz) > 2 * R) continue;
    const d = Math.hypot(dx, dz);
    if (d >= 2 * R || d < 1e-9) continue;
    const nx = dx / d;
    const nz = dz / d;
    const push = (2 * R - d) / 2;
    a.x -= nx * push; a.z -= nz * push;
    b.x += nx * push; b.z += nz * push;
    const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
    if (vn >= 0) continue;
    if (a.top) { const v = Math.hypot(a.vx, a.vz); a.roll = [(a.vx / v) * a.top * v * 0.75, (a.vz / v) * a.top * v * 0.75]; a.top = 0; } // (the cue ball is always the first of a pair)
    const imp = -vn * 0.97;
    a.vx -= imp * nx; a.vz -= imp * nz;
    b.vx += imp * nx; b.vz += imp * nz;
    ev('click', a, b, Math.min(1, -vn / 22));
  }
}

/** One player per turn. Phases: intro -> aim -> roll -> pause -> aim ... -> over. */
class Billiards {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    this.nine = this.s.mode === 'nine';
    const seats = [...ctx.players.map((p) => [p.slot, p.id]), ...ctx.bots.map((slot) => [slot, null])].sort((a, b) => a[0] - b[0]);
    this.players = seats.map(([slot, id]) => ({ slot, id, bot: !id, score: 0, left: false }));
    this.cue = { n: 0, x: HEAD[0], z: HEAD[1], vx: 0, vz: 0, out: false };
    this.balls = [this.cue, ...this.#rack()];
    this.turn = null;
    this.turns = 0;
    this.winner = -1;
    this.dir = 0;
    this.spin = [0, 0];
    this.map = false;
    this.phase = 'intro';
    this.timer = 2.5;
    this.acc = 0;
    this.events = [];
    this.note = null;
    this.finished = false;
  }

  #rack() {
    const spots = [];
    const G = 2 * R + 0.012;
    for (const [col, n] of [1, 2, 3, 2, 1].entries()) for (let i = 0; i < n; i++) spots.push([W / 2 - 1.5 + col * G * 0.87, (i - (n - 1) / 2) * G]);
    // the 1 in front, the 9 in the middle, the others anywhere
    const others = [2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5);
    return spots.map(([x, z], i) => ({ n: i === 0 ? 1 : i === 4 ? 9 : others.pop(), x, z, vx: 0, vz: 0, out: false }));
  }

  get #lowest() {
    return Math.min(...this.balls.filter((b) => b.n && !b.out).map((b) => b.n));
  }

  #nextTurn(same) {
    const on = this.players.filter((p) => !p.left);
    if (!on.length) return this.#finish();
    if (!same || !this.turn || this.turn.left) {
      const from = this.players.indexOf(this.turn);
      let k = from;
      do k = (k + 1) % this.players.length; while (this.players[k].left);
      this.turn = this.players[k];
    }
    if (++this.turns > MAX_TURNS) return this.#over(-1);
    if (this.cue.out) this.#respot(this.cue, HEAD[0], HEAD[1]);
    this.phase = 'aim';
    this.timer = this.s.shotTime;
    this.aim = null;
    this.spin = [0, 0]; // where the cue hits the ball: [right, up], -1..1
    this.map = false;
    this.dir = this.#face();
    this.plan = null;
    this.think = 1.1 + Math.random();
    this.events.push(['turn', this.turn.slot]);
  }

  /** Puts a ball back at (x, z), or at the nearest free place along the table. */
  #respot(b, x, z) {
    for (let k = 0; k < 80; k++) {
      const px = x + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25;
      if (Math.abs(px) < W - R && !this.balls.some((o) => o !== b && !o.out && Math.hypot(o.x - px, o.z - z) < 2 * R + 0.02)) {
        x = px;
        break;
      }
    }
    Object.assign(b, { x, z, vx: 0, vz: 0, out: false, roll: null });
  }

  // ── GameInstance ──
  /** aim / shoot: [angle, power], the angle seen from behind the cue ball: 0 = straight on. turn: turns that direction (and the camera). */
  onInput(id, data) {
    if (this.phase !== 'aim' || this.turn?.id !== id || !data || typeof data !== 'object') return;
    if (finite(data.turn)) { this.dir = (this.dir + Math.max(-0.5, Math.min(0.5, data.turn))) % (Math.PI * 2); this.aim = null; }
    if (Array.isArray(data.spin) && finite(data.spin[0]) && finite(data.spin[1])) { const n = Math.max(1, Math.hypot(...data.spin)); this.spin = [round2(data.spin[0] / n), round2(data.spin[1] / n)]; }
    if (data.map === 1 || data.map === 0) this.map = data.map === 1;
    if (data.aim === null) this.aim = null;
    const pair = data.shoot ?? data.aim;
    if (!Array.isArray(pair) || !finite(pair[0]) || !finite(pair[1])) return;
    const angle = (this.dir + pair[0]) % (Math.PI * 2);
    const power = Math.max(0, Math.min(1, pair[1]));
    if (data.shoot) this.#shoot(angle, power);
    else this.aim = [Math.round(angle * 1000) / 1000, round2(power)];
  }

  onLeave(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p || p.left) return;
    p.left = true;
    p.id = null;
    if (!this.players.some((q) => q.id)) return this.#finish();
    if (this.turn === p && this.phase === 'aim') this.#nextTurn(false);
  }

  #shoot(angle, power) {
    if (power < 0.03) return void (this.aim = null);
    this.target = this.#lowest;
    this.first = null;
    this.potted = [];
    this.aim = null;
    this.cue.vx = Math.cos(angle) * power * MAX_SPEED;
    this.cue.vz = Math.sin(angle) * power * MAX_SPEED;
    this.cue.side = this.spin[0];
    this.cue.top = this.spin[1];
    this.cue.roll = null;
    this.dir = angle;
    this.map = false;
    this.phase = 'roll';
    this.timer = 15;
    this.events.push(['hit', this.turn.slot, round2(power)]);
  }

  #ev = (kind, a, b, v, at) => {
    if (kind === 'click' && this.first === null && (a === this.cue || b === this.cue)) this.first = a === this.cue ? b.n : a.n;
    if (kind === 'pot') {
      this.potted.push(a.n);
      this.events.push(['pot', a.n, at[0], at[1]]);
    } else if (this.events.length < 14) this.events.push([kind, round2(Math.min(1, v))]);
  };

  update(dt) {
    try {
      if (this.finished) return;
      this.timer -= dt;
      if (this.phase === 'roll') {
        this.acc = Math.min(this.acc + dt, 0.1);
        while (this.acc >= STEP) {
          this.acc -= STEP;
          stepTable(this.balls, this.#ev);
        }
        if (this.timer <= 0) for (const b of this.balls) { b.vx = b.vz = 0; b.roll = null; }
        if (this.balls.every((b) => b.out || (!b.vx && !b.vz && !b.roll))) this.#judge();
        return;
      }
      if (this.phase === 'aim' && this.turn.bot) this.#botThink(dt);
      if (this.timer > 0) return;
      if (this.phase === 'intro') this.#nextTurn(false);
      else if (this.phase === 'pause') this.#nextTurn(this.again);
      else if (this.phase === 'over') this.#finish();
      else if (this.phase === 'aim') { // out of time
        if (this.aim) this.#shoot(this.aim[0], Math.max(0.1, this.aim[1]));
        else {
          this.note = ['time', this.turn.slot];
          this.events.push(['note', ...this.note]);
          this.#nextTurn(false);
        }
      }
    } catch (err) {
      console.error('Billiards update error', err);
    }
  }

  /** The balls have stopped: what was that shot worth? */
  #judge() {
    const p = this.turn;
    const scratch = this.potted.includes(0);
    const good = this.potted.filter((n) => n);
    const wrong = this.nine && this.first !== this.target;
    const foul = scratch || this.first === null || wrong;
    this.again = !foul && good.length > 0;
    let what = foul ? (scratch ? 'scratch' : this.first === null ? 'miss' : 'wrong') : good.length ? 'good' : null;
    if (this.nine) {
      if (!foul) p.score += good.length;
      if (good.includes(9)) {
        if (!foul) return this.#over(p.slot);
        this.#respot(this.balls.find((b) => b.n === 9), W / 2, 0);
      }
    } else {
      p.score += good.reduce((a, n) => a + (n === GOLD ? 3 : 1), 0);
      if (scratch) p.score = Math.max(0, p.score - 1);
      if (!this.balls.some((b) => b.n && !b.out)) return this.#over(-1);
      if (what === 'miss') what = null;
    }
    if (what) this.events.push(['note', what, p.slot]);
    this.phase = 'pause';
    this.timer = what ? 1.4 : 0.5;
  }

  #over(winner) {
    this.winner = winner;
    this.phase = 'over';
    this.timer = 2.5;
    this.events.push(['end', winner]);
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const totals = Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, p.score + (p.slot === this.winner ? 100 : 0)]));
    this.ctx.end({ totals, winner: this.winner, mode: this.s.mode, scores: Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, p.score])) });
  }

  // ── bots: look for the straightest way to send a legal ball into a pocket ──
  #botThink(dt) {
    this.plan ??= this.#findShot();
    this.think -= dt;
    const k = Math.max(0, Math.min(1, 1 - this.think / 0.9));
    this.dir += Math.atan2(Math.sin(this.plan.angle - this.dir), Math.cos(this.plan.angle - this.dir)) * Math.min(1, dt * 5);
    this.aim = k > 0.3 ? [Math.round(this.plan.angle * 1000) / 1000, round2(this.plan.power * k)] : null;
    if (this.think > -0.4) return;
    const err = (Math.random() + Math.random() - 1) * (SKILL[this.s.botSkill] ?? SKILL.normal);
    this.#shoot(this.plan.angle + err, this.plan.power);
  }

  #findShot() {
    const c = this.cue;
    const others = this.balls.filter((b) => b.n && !b.out);
    const legal = this.nine ? others.filter((b) => b.n === this.#lowest) : others;
    const near = legal.reduce((a, b) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a));
    let best = { rate: -1, angle: Math.atan2(near.z - c.z, near.x - c.x), power: this.turns < 2 ? 1 : 0.5 }; // nothing better: just hit it
    if (this.turns < 2) return best; // the break
    for (const b of legal) for (const [px, pz] of POCKETS) {
      const toPocket = Math.atan2(pz - b.z, px - b.x);
      const gx = b.x - Math.cos(toPocket) * 2 * R;
      const gz = b.z - Math.sin(toPocket) * 2 * R;
      const angle = Math.atan2(gz - c.z, gx - c.x);
      const cut = Math.cos(toPocket - angle);
      if (cut < 0.25) continue;
      const hit = castShot(c.x, c.z, angle, others);
      if (others[hit.ball] !== b) continue; // something in the way
      if (castShot(b.x, b.z, toPocket, others.filter((o) => o !== b)).ball >= 0) continue;
      const far = Math.hypot(px - b.x, pz - b.z);
      const way = Math.hypot(gx - c.x, gz - c.z);
      const rate = cut * cut / (1 + far * 0.12 + way * 0.05);
      if (rate > best.rate) best = { rate, angle, power: Math.min(0.9, 0.22 + (far / cut + way) * 0.017) };
    }
    return best;
  }

  snapshot() {
    const ev = this.events; // each event goes out exactly once, also those caused by an input between two updates
    this.events = [];
    return {
      ph: this.phase, turn: this.turn?.slot ?? -1, tl: Math.max(0, Math.ceil(this.timer)), a: this.aim, d: Math.round(this.dir * 1000) / 1000, sp: this.spin, mp: this.map && this.phase === 'aim' ? 1 : 0, low: this.nine ? this.#lowest : 0,
      b: this.balls.filter((b) => !b.out).map((b) => [b.n, round2(b.x), round2(b.z)]),
      sc: Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, p.score])),
      bots: this.players.filter((p) => p.bot).map((p) => p.slot), w: this.winner, ev,
    };
  }

  padState(id) {
    return { can: this.phase === 'aim' && this.turn?.id === id };
  }

  /** Where a turn starts looking: at the ball that has to be hit, or the nearest one. */
  #face() {
    const c = this.cue;
    const on = this.balls.filter((b) => b.n && !b.out && (!this.nine || b.n === this.#lowest));
    if (!on.length) return this.dir;
    const t = on.reduce((m, b) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(m.x - c.x, m.z - c.z) ? b : m));
    return Math.atan2(t.z - c.z, t.x - c.x);
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const billiards = { meta, create: (ctx) => new Billiards(ctx), ranking: (r) => groupBy(r.totals) };
