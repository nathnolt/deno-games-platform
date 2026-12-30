import { groupBy } from '../../shared/ranking.js';
import { BRAKE, CAR_L, GAS, GRIP, LAMP, LIGHTS, TOP, meta } from './shared.js';
import { CHANGE_L, LANES, PIT, TRACKS, build, curve, laneOffset, smooth, spot } from './track.js';

const STEP = 1 / 120;
const SKILL = { easy: 0.8, normal: 0.9, hard: 0.97 };
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const OFF = 1.4; //      seconds until a car that flew off is put back
const LAST = 30; //      seconds for the others once somebody has finished

/** Phases: intro -> lights -> race -> over. */
class Racing {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    this.track = TRACKS.find((t) => t.id === this.s.track) ?? TRACKS[Math.floor(Math.random() * TRACKS.length)];
    this.g = build(this.track);
    this.grip = GRIP[this.s.magnets] ?? GRIP.normal;
    const seats = [...ctx.players.map((p) => [p.slot, p.id]), ...ctx.bots.map((slot) => [slot, null])];
    for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; } // the grid is drawn by lot
    this.cars = seats.map(([slot, id], i) => {
      const lane = i % LANES;
      return {
        slot, id, bot: !id, left: false, lane, from: lane, o: laneOffset(lane), move: 1,
        d: -1.3 - Math.floor(i / LANES) * 2.6 - (i % LANES) * 0.25, // distance driven; the line is at 0
        v: 0, gas: 0, want: 0, slide: 0, off: 0, fly: null, fuel: 100, ghost: 0, done: 0, lap: 0, lapAt: 0, best: 0, think: 0,
        pace: (SKILL[this.s.botSkill] ?? SKILL.normal) + Math.random() * 0.05,
      };
    });
    this.phase = 'intro';
    this.timer = 3.4;
    this.clock = 0;
    this.lamps = 0;
    this.events = [];
    this.acc = 0;
    this.finishers = 0;
    this.finished = false;
  }

  // ── GameInstance ──
  onInput(id, data) {
    const c = this.cars.find((q) => q.id === id);
    if (!c || c.left || !data || typeof data !== 'object') return;
    if (num(data.g)) c.gas = Math.max(0, Math.min(1, data.g));
    if (data.l === 1 || data.l === -1) c.want = c.want === data.l ? 0 : data.l; // the same arrow again: changed my mind
  }

  onLeave(id) {
    const c = this.cars.find((q) => q.id === id);
    if (!c) return;
    c.left = true;
    c.id = null;
    if (!this.cars.some((q) => q.id)) this.#finish();
  }

  update(dt) {
    try {
      if (this.finished) return;
      this.timer -= dt;
      if (this.phase === 'intro') {
        if (this.timer <= 0) { this.phase = 'lights'; this.timer = LAMP; }
        return;
      }
      if (this.phase === 'lights') {
        if (this.timer > 0) return;
        if (this.lamps < LIGHTS) {
          this.lamps++;
          this.events.push(['lamp', this.lamps]);
          this.timer = this.lamps < LIGHTS ? LAMP : 0.5 + Math.random() * 1.1; // nobody can count it out
        } else {
          this.lamps = 0;
          this.phase = 'race';
          this.timer = Infinity;
          this.events.push(['go']);
        }
        return;
      }
      if (this.phase === 'over' && this.timer <= 0) return this.#finish();
      this.acc += dt;
      while (this.acc >= STEP) { this.acc -= STEP; this.#step(STEP); }
      if (this.phase === 'race') {
        const on = this.cars.filter((c) => !c.left);
        if (on.every((c) => c.done) || this.timer <= 0 || this.clock > 1200) {
          this.phase = 'over';
          this.timer = 3.5;
        }
      }
    } catch (err) {
      console.error('Racing update error', err);
    }
  }

  #step(dt) {
    this.clock += dt;
    const { g } = this;
    const on = this.cars.filter((c) => !c.left);
    for (const c of on) {
      c.ghost = Math.max(0, c.ghost - dt);
      if (c.off) { this.#flying(c, dt); continue; }
      if (c.bot || c.done) this.#drive(c, dt);
      const k = curve(g, c.d);
      // o is to the right; turning right (k > 0) makes the right-hand lanes the short ones
      const stretch = 1 - k * c.o;
      const r = k ? Math.max(3.1, stretch / Math.abs(k)) : Infinity; // the inside of a hairpin is not worse than this
      const dry = this.s.fuel && c.fuel <= 0;
      let top = TOP * (dry ? 0.35 : 1);
      const ahead = on.find((q) => q !== c && !q.off && Math.abs(q.o - c.o) < 0.5 && (q.d - c.d + g.L * 99) % g.L < 5.5 && (q.d - c.d + g.L * 99) % g.L > CAR_L);
      c.tow = !!ahead && !k;
      if (c.tow) top *= 1.09; // slipstream: a chance to get past
      const gas = c.gas;
      if (gas * top > c.v) c.v += GAS * gas * (1 - c.v / (top * 1.02)) * dt + 0.6 * gas * dt;
      else c.v -= BRAKE * Math.min(1, (c.v - gas * top) / 3 + 0.25) * dt;
      c.v = Math.max(0, c.v);
      if (this.s.fuel) {
        c.fuel = Math.max(0, c.fuel - gas * dt * 2.9);
        const toLine = (g.L - (((c.d % g.L) + g.L) % g.L)) % g.L;
        const pit = c.v < 0.6 && toLine < PIT[0] && toLine > PIT[1];
        if (pit && c.fuel < 100) { c.fuel = Math.min(100, c.fuel + 34 * dt); if (c.fuel === 100) this.events.push(['full', c.slot]); }
        c.pit = pit;
      }
      // the corner
      const over = r === Infinity ? 0 : (c.v * c.v) / r / this.grip;
      if (over > 1) { c.slide += (over - 1) * 3 * dt; c.v -= (over - 1) * 10 * dt; } // the tail swings out and that costs speed; only much too fast for too long is the end
      else c.slide = Math.max(0, c.slide - dt * (k ? 1.6 : 3.2) * (1.05 - over));
      if (k) c.side = -Math.sign(k);
      if (c.slide > 1) { this.#leaveSlot(c); continue; }
      c.hot = !c.done && this.#tooFast(c);
      const before = c.d;
      c.d += (c.v * dt) / stretch;
      this.#lanes(c, before);
      this.#laps(c, before);
    }
    this.#bumps(on.filter((c) => !c.off));
  }

  /** Would this speed throw the car out of the next corner, even when braking now? */
  #tooFast(c) {
    if (c.v < 6) return false;
    for (let d = 0; d < c.v * 0.85; d += 0.5) {
      const k = curve(this.g, c.d + d);
      if (k && c.v * c.v > this.grip * Math.max(3.1, (1 - k * c.o) / Math.abs(k)) * 1.12 + 2 * BRAKE * 0.6 * Math.max(0, d - c.v * 0.3)) return true; // 0.3 s to react
    }
    return false;
  }

  #lanes(c, before) {
    const { g } = this;
    if (c.move < 1) {
      c.move = Math.min(1, c.move + (c.d - before) / CHANGE_L);
      c.o = laneOffset(c.from) + (laneOffset(c.lane) - laneOffset(c.from)) * smooth(c.move);
      return;
    }
    if (!c.want) return;
    const to = c.lane + c.want;
    if (to < 0 || to >= LANES) { c.want = 0; return; }
    const a = ((before % g.L) + g.L) % g.L;
    const hit = g.crossings.some((x) => { const d = (x - a + g.L) % g.L; return d <= c.d - before; });
    if (!hit) return;
    // somebody right beside you? then the points do not switch
    if (this.cars.some((q) => q !== c && !q.left && !q.off && q.lane === to && Math.abs(((q.d - c.d + g.L * 99.5) % g.L) - g.L / 2) < CAR_L * 0.95)) { this.events.push(['blocked', c.slot]); return; }
    c.from = c.lane;
    c.lane = to;
    c.move = 0;
    c.want = 0;
    this.events.push(['lane', c.slot]);
  }

  #laps(c, before) {
    const lap = Math.floor(c.d / this.g.L);
    if (c.d < 0 || lap === Math.floor(before / this.g.L) || c.done) { if (before < 0 && c.d >= 0) c.lapAt = this.clock; return; }
    if (before < 0) { c.lapAt = this.clock; return; }
    const time = this.clock - c.lapAt;
    c.lapAt = this.clock;
    c.lap = lap;
    if (!c.best || time < c.best) c.best = time;
    const record = !this.record || time < this.record.t;
    if (record) this.record = { t: time, slot: c.slot };
    if (lap >= this.s.laps) {
      c.done = ++this.finishers;
      this.events.push(['finish', c.slot, c.done]);
      if (this.finishers === 1) this.timer = LAST;
    } else {
      this.events.push(['lap', c.slot, lap]);
      if (record && lap > 1) this.events.push(['record', c.slot, r2(time)]);
      if (lap === this.s.laps - 1 && !this.lastLap) { this.lastLap = true; this.events.push(['last', c.slot]); }
    }
  }

  /** Two cars in one slot: the one behind pushes. */
  #bumps(on) {
    const { L } = this.g;
    for (const a of on) for (const b of on) {
      if (a === b || a.ghost || b.ghost || Math.abs(a.o - b.o) > 0.62) continue;
      const gap = (((b.d - a.d) % L) + L) % L; // b is this far ahead of a
      if (gap >= CAR_L || gap > L / 2) continue;
      const push = CAR_L - gap;
      a.d -= push * 0.7;
      b.d += push * 0.3;
      const dv = a.v - b.v;
      if (dv <= 0) continue;
      a.v -= dv * 0.75;
      b.v += dv * 0.45;
      if (dv > 3) this.events.push(['bump', a.slot, b.slot, r1(dv)]);
    }
  }

  #leaveSlot(c) {
    const p = spot(this.g, c.d, c.o);
    const out = c.side; // -1 = to the left
    c.off = OFF;
    c.want = 0;
    c.fly = {
      x: p.x, y: p.y, z: p.z, h: p.h,
      vx: Math.cos(p.h) * c.v * 0.8 - Math.sin(p.h) * out * c.v * 0.42, vz: Math.sin(p.h) * c.v * 0.8 + Math.cos(p.h) * out * c.v * 0.42,
      vy: 2.5 + c.v * 0.12, w: out * (3 + Math.random() * 4),
    };
    c.v = 0;
    c.slide = 0;
    this.events.push(['off', c.slot]);
  }

  #flying(c, dt) {
    const f = c.fly;
    c.off -= dt;
    f.vy -= 22 * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.z += f.vz * dt;
    f.h += f.w * dt;
    if (f.y < 0 && f.vy < 0) { f.y = 0; f.vy *= -0.35; f.vx *= 0.55; f.vz *= 0.55; f.w *= 0.6; }
    if (c.off > 0) return;
    // back in the same slot, as soon as there is room
    c.off = 0;
    c.fly = null;
    c.ghost = 1.2;
    if (c.move < 1) { c.move = 1; c.o = laneOffset(c.lane); }
    this.events.push(['back', c.slot]);
  }

  // ── bots, and everybody after the finish ──
  #drive(c, dt) {
    const { g } = this;
    if (c.done) { c.gas = c.v > 6 ? 0 : 0.35; return; }
    let safe = TOP;
    for (let d = 0; d < 13; d += 0.5) {
      const k = curve(g, c.d + d);
      if (!k) continue;
      const v = Math.sqrt((this.grip * (1 - k * c.o)) / Math.abs(k)) * (c.pace + 0.06) * (c.rash > 0 ? 1.2 : 1);
      safe = Math.min(safe, Math.sqrt(v * v + 2 * BRAKE * 0.62 * d * c.pace));
    }
    const toLine = (g.L - (((c.d % g.L) + g.L) % g.L)) % g.L;
    if (this.s.fuel && c.d > 0 && (c.fuel < 24 || c.pit) && c.fuel < 97) { // to the pits: stop before the line
      const left = toLine - (PIT[0] + PIT[1]) / 2;
      if (toLine < 24) safe = Math.min(safe, left > 0 ? Math.sqrt(2 * 7 * left) * 0.9 : toLine > PIT[1] ? 0 : safe);
    }
    c.gas = c.v < safe - 0.15 ? 1 : c.v < safe + 0.3 ? 0.5 : 0;
    if (c.slide > 0.5) c.gas = 0;
    c.rash = (c.rash ?? 0) - dt;
    c.think -= dt;
    if (c.think > 0) return;
    if (Math.random() < 0.025) c.rash = 1.1; // too brave for a moment
    c.think = 0.35 + Math.random() * 0.5;
    const near = (lane) => this.cars.filter((q) => q !== c && !q.left && !q.off && q.lane === lane).map((q) => (((q.d - c.d) % g.L) + g.L) % g.L).reduce((a, b) => Math.min(a, b), 99);
    c.want = 0;
    const mine = near(c.lane);
    if (mine < 6.5) {
      const options = [-1, 1].filter((w) => c.lane + w >= 0 && c.lane + w < LANES && near(c.lane + w) > mine + 1.5);
      if (options.length) c.want = options[Math.floor(Math.random() * options.length)];
    } else if (Math.random() < 0.1) c.want = Math.random() < 0.5 ? -1 : 1;
  }

  #order = () => this.cars.filter((c) => !c.left).sort((a, b) => (a.done || 99) - (b.done || 99) || b.d - a.d);

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const order = this.#order();
    this.ctx.end({ order: order.map((c) => c.slot), best: Object.fromEntries(order.map((c) => [c.slot, r2(c.best)])), track: this.track.id });
  }

  snapshot() {
    const ev = this.events; // each event goes out exactly once, also those caused by an input between two updates
    this.events = [];
    return {
      ph: this.phase, tr: this.track.id, lm: this.lamps, tl: this.timer < 99 ? Math.max(0, Math.ceil(this.timer)) : 0, rec: this.record ? [this.record.slot, r2(this.record.t)] : null,
      ord: this.#order().map((c) => c.slot),
      c: this.cars.filter((c) => !c.left).map((c) => [
        c.slot, r2(c.d), r2(c.o), r1(c.v), r2(c.slide * (c.side ?? 1)),
        (c.off ? 1 : 0) | (c.done ? 2 : 0) | (c.want < 0 ? 4 : 0) | (c.want > 0 ? 8 : 0) | (c.ghost ? 16 : 0) | (c.pit ? 32 : 0) | (c.tow ? 64 : 0) | (c.hot ? 128 : 0),
        c.lap, Math.round(c.fuel), c.fly ? [r2(c.fly.x), r2(c.fly.y), r2(c.fly.z), r2(c.fly.h)] : 0]),
      bots: this.cars.filter((c) => c.bot).map((c) => c.slot), ev,
    };
  }

  padState(id) {
    const c = this.cars.find((q) => q.id === id);
    if (!c) return { watching: true };
    return { on: this.phase !== 'intro' && !c.done, off: !!c.off, done: c.done, want: c.want, hot: !!c.hot && !c.off, low: this.s.fuel ? (c.fuel <= 0 ? 2 : c.fuel < 25 ? 1 : 0) : 0 };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const racing = { meta, create: (ctx) => new Racing(ctx), ranking: (r) => groupBy(Object.fromEntries(r.order.map((slot, i) => [slot, -i]))) };
