import { groupBy } from '../../shared/ranking.js';
import { ARENAS } from './arenas.js';
import { GAMES, GAME_IDS, POINTS, PR, meta } from './shared.js';

const STEP = 1 / 120;
const SPEED = 6.6;
const GRAVITY = 30;
const JUMP = 9.6;
const ROUND_MAX = 100; // seconds; whoever is left then shares the win
const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** Phases: intro (title and how-to) -> play -> result (points) -> next round ... */
class Minigames {
  constructor(ctx, ids = GAME_IDS) {
    this.ctx = ctx;
    this.ids = ids; // the games of this collection
    this.s = ctx.settings;
    const seats = [...ctx.players.map((p) => [p.slot, p.id]), ...ctx.bots.map((slot) => [slot, null])].sort((a, b) => a[0] - b[0]);
    this.players = seats.map(([slot, id]) => ({ slot, id, bot: !id, points: 0, left: false }));
    this.skill = { easy: 1.7, normal: 1, hard: 0.5 }[this.s.botSkill] ?? 1;
    this.queue = [];
    this.round = 0;
    this.events = [];
    this.acc = 0;
    this.finished = false;
    this.#nextRound();
  }

  #nextRound() {
    if (this.s.only !== 'mix') this.id = this.s.only;
    else {
      if (!this.queue.length) { // every game once before any comes back
        this.queue = this.ids.filter((g) => g !== this.id).sort(() => Math.random() - 0.5);
        if (this.id) this.queue.unshift(this.id);
      }
      this.id = this.queue.pop();
    }
    this.round++;
    this.arena = ARENAS[this.id];
    this.phase = 'intro';
    this.timer = 4;
    this.ending = undefined;
    this.fallen = []; // out since the last step, by a step or by a press: they share a place
    this.places = []; // groups, last one standing at the end
    this.homes = [];
    this.gained = {};
    const on = this.players.filter((p) => !p.left).sort(() => Math.random() - 0.5); // nobody always has the best place
    for (const p of on) Object.assign(p, { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, kx: 0, kz: 0, ix: 0, iz: 0, act: false, hold: false, out: false, home: false, cool: 0, dash: 0, fast: 1, face: 0, wait: 0, when: null, seen: null, lag: 0, goal: null });
    this.g = {
      players: on, t: 0, rnd: Math.random, skill: this.skill, w: null,
      press: (p) => { p.hold = true; this.arena.press(this.g, p); }, release: (p) => { p.hold = false; this.arena.release?.(this.g, p); },
      ev: (...e) => this.events.push(e),
      out: (p, how) => this.#out(p, how),
      home: (p) => { this.homes.push(p.slot); this.events.push(['home', p.slot]); },
    };
    this.arena.start(this.g);
  }

  #out(p, how) {
    if (p.out) return;
    p.out = true;
    p.air = true;
    this.fallen.push(p.slot);
    this.events.push(['out', p.slot, how]);
  }

  // ── GameInstance ──
  onInput(id, data) {
    const p = this.players.find((q) => q.id === id);
    if (!p || p.left || !data || typeof data !== 'object') return;
    if (Array.isArray(data.m) && num(data.m[0]) && num(data.m[1])) {
      const n = Math.max(1, Math.hypot(data.m[0], data.m[1]));
      p.ix = data.m[0] / n;
      p.iz = data.m[1] / n;
    }
    if (this.arena.press) { // the arena decides what the button does
      if (this.phase !== 'play' || this.ending !== undefined || p.out) { if (data.a === 0) p.hold = false; return; }
      if (data.a === 1 && !p.hold) this.g.press(p);
      if (data.a === 0 && p.hold) this.g.release(p);
      return;
    }
    if (data.a === 1) { p.act = true; p.hold = true; p.late = 0.12; }
    if (data.a === 0) p.hold = false;
  }

  onLeave(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p || p.left) return;
    p.left = true;
    p.id = null;
    p.out = true;
    this.g.players = this.g.players.filter((q) => q !== p);
    if (!this.players.some((q) => q.id)) this.#finish();
  }

  update(dt) {
    try {
      if (this.finished) return;
      if (this.phase !== 'play') {
        this.timer -= dt;
        if (this.phase === 'intro' && this.arena.warm) { // a harmless rehearsal
          this.acc += dt;
          this.fallen = [];
          while (this.acc >= STEP) { this.acc -= STEP; this.arena.step(this.g, STEP); for (const p of this.g.players) this.#move(p, STEP); }
        }
        if (this.timer > 0) return;
        if (this.phase === 'intro') { this.phase = 'play'; this.g.playing = true; for (const p of this.g.players) { p.act = false; } }
        else if (this.round >= this.s.rounds) this.#finish();
        else this.#nextRound();
        return;
      }
      this.acc += dt;
      while (this.acc >= STEP && this.phase === 'play') { this.acc -= STEP; this.#step(STEP); }
    } catch (err) {
      console.error('Minigames update error', err);
    }
  }

  #step(dt) {
    const { g, arena } = this;
    g.t += dt;
    if (this.ending !== undefined) { // decided: whoever fell keeps falling, the winner is safe
      this.fallen = [];
      for (const p of g.players) if (p.out) this.#move(p, dt);
      this.ending -= dt;
      if (this.ending <= 0) { this.ending = undefined; this.#endRound(); }
      return;
    }
    for (const p of g.players) if (p.bot && !p.out && !p.home) arena.bot(g, p, dt);
    arena.step(g, dt);
    arena.after?.(g);
    for (const p of g.players) this.#move(p, dt);
    if (!arena.fixed && !arena.own) this.#bumps();
    if (this.fallen.length) this.places.push(this.fallen);
    this.fallen = [];

    const up = g.players.filter((p) => !p.out);
    const over = arena.race ? up.every((p) => p.home) : up.length <= (g.players.length > 1 ? 1 : 0);
    if (over || g.t > (arena.max ?? ROUND_MAX)) {
      this.ending = 0.9; // let the last fall be seen
      for (const p of up) p.vx = p.vz = 0;
    }
  }

  #move(p, dt) {
    const { g, arena } = this;
    if (arena.own && !p.out) return;
    p.cool -= dt;
    p.dash -= dt;
    p.late = (p.late ?? 0) - dt; // a press just before landing still counts
    if (p.act && !p.out && !p.home) {
      if (arena.dash) {
        if (p.cool <= 0) {
          const n = Math.hypot(p.ix, p.iz) || 1;
          const [dx, dz] = Math.hypot(p.ix, p.iz) > 0.1 ? [p.ix / n, p.iz / n] : [Math.cos(p.face), Math.sin(p.face)];
          p.kx += dx * 11;
          p.kz += dz * 11;
          p.cool = 1.1;
          p.dash = 0.3;
          this.events.push(['dash', p.slot]);
        }
        p.act = false;
      } else if (p.y === 0) {
        p.vy = JUMP;
        p.y = 0.001;
        p.act = false;
        this.events.push(['jump', p.slot]);
      } else if (p.late <= 0) p.act = false;
    }
    if (!arena.fixed && !p.out) {
      const grip = Math.min(1, dt * (p.y > 0 ? 5 : 11));
      p.vx += (p.ix * SPEED * p.fast - p.vx) * grip;
      p.vz += (p.iz * SPEED * p.fast - p.vz) * grip;
      if (Math.hypot(p.ix, p.iz) > 0.1) p.face = Math.atan2(p.iz, p.ix);
    } else if (p.out) p.vx = p.vz = 0;
    p.x += ((arena.fixed ? 0 : p.vx) + p.kx) * dt; // k = knocked by something, fades out
    p.z += ((arena.fixed ? 0 : p.vz) + p.kz) * dt;
    const fade = Math.exp(-dt * (p.out ? 0.6 : 3.4));
    p.kx *= fade;
    p.kz *= fade;

    const ground = !p.out && p.y > -0.4 && (arena.floor ? arena.floor(g, p.x, p.z) : true);
    if (p.y !== 0 || !ground) {
      p.vy -= GRAVITY * dt;
      p.y += p.vy * dt;
      if (ground && p.y <= 0 && p.vy <= 0) p.y = p.vy = 0;
      if (p.y < -1.2) this.#out(p, 'fall');
      if (p.y < -30) { p.y = -30; p.vy = 0; }
    }
  }

  #bumps() {
    const list = this.g.players.filter((p) => !p.out);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d >= PR * 2 || Math.abs(a.y - b.y) > 1) continue;
      const nx = d ? dx / d : 1;
      const nz = d ? dz / d : 0;
      const push = (PR * 2 - d) / 2;
      a.x -= nx * push; a.z -= nz * push;
      b.x += nx * push; b.z += nz * push;
      const vn = (b.vx + b.kx - a.vx - a.kx) * nx + (b.vz + b.kz - a.vz - a.kz) * nz;
      if (vn >= -1) continue;
      const k = this.arena.dash ? 1.05 : 0.45;
      const wa = a.dash > 0 && b.dash <= 0 ? 0.35 : 1; // who charges stands firm
      const wb = b.dash > 0 && a.dash <= 0 ? 0.35 : 1;
      a.kx += vn * nx * k * wa; a.kz += vn * nz * k * wa;
      b.kx -= vn * nx * k * wb; b.kz -= vn * nz * k * wb;
      if (vn < -5) this.events.push(['bump', a.slot, b.slot]);
    }
  }

  #endRound() {
    const up = this.g.players.filter((p) => !p.out && !p.home).map((p) => p.slot);
    // best first: got home (in order), still standing, then the fallen, latest first
    const order = [...this.homes.map((s) => [s]), ...(up.length ? [up] : []), ...[...this.places].reverse()];
    let place = 0;
    for (const group of order) {
      for (const slot of group) {
        const p = this.players.find((q) => q.slot === slot);
        this.gained[slot] = POINTS[place] ?? 0;
        p.points += this.gained[slot];
      }
      place += group.length;
    }
    this.winners = order[0] ?? [];
    this.phase = 'result';
    this.timer = 4.5;
    this.events.push(['end', ...this.winners]);
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    this.ctx.end({ totals: Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, p.points])) });
  }

  snapshot() {
    const ev = this.events; // each event goes out exactly once, also those caused by an input between two updates
    this.events = [];
    return {
      ph: this.phase, g: this.id, r: this.round, n: this.s.rounds, tl: Math.max(0, Math.ceil(this.timer)),
      p: this.g.players.map((p) => [p.slot, r2(p.x), r2(p.y), r2(p.z), r2(p.face), (p.out ? 1 : 0) | (p.home ? 2 : 0) | (p.dash > 0 ? 4 : 0), r2(Math.hypot(p.vx, p.vz))]),
      w: this.arena.snap(this.g),
      pt: Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, p.points])),
      gain: this.phase === 'result' ? this.gained : null, win: this.phase === 'result' ? this.winners : null,
      bots: this.players.filter((p) => p.bot).map((p) => p.slot), ev,
    };
  }

  padState(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p) return { watching: true };
    return { g: this.id, out: !!p.out && this.phase === 'play', play: this.phase === 'play', ghost: this.g.w?.ghost > 0, ...(this.phase === 'play' && !p.out ? this.arena.pad?.(this.g, p) : { on: false }) };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const collection = (ids) => (ctx) => new Minigames(ctx, ids);
export const minigames = { meta, create: (ctx) => new Minigames(ctx), ranking: (r) => groupBy(r.totals) };
