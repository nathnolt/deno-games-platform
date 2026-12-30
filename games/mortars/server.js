import { G, MAX_SHOT, MR, WATER, WEAPONS, WH, WW, carve, makeIsland, meta, solidAt } from './shared.js';

const STEP = 1 / 120;
const SKILL = { easy: { tries: 25, off: 0.09 }, normal: { tries: 70, off: 0.035 }, hard: { tries: 160, off: 0.01 } };
const WIND = { none: 0, normal: 6, storm: 13 };
const WALK = 6.5;
const RETREAT = 3; //        seconds to run for cover after the shot
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Phases: intro -> turn -> retreat -> settle (everything lands, explodes, drowns) -> turn ... -> over. */
class Mortars {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    const seats = [...ctx.players.map((p) => [p.slot, p.id]), ...ctx.bots.map((slot) => [slot, null])].sort((a, b) => a[0] - b[0]);
    const each = this.s.monkeys === 'auto' ? (seats.length <= 2 ? 3 : seats.length <= 5 ? 2 : 1) : Number(this.s.monkeys);
    this.players = seats.map(([slot, id]) => ({ slot, id, bot: !id, next: 0, ammo: WEAPONS.map((w) => w.ammo), weapon: 0, out: false, left: false }));
    this.seed = Math.floor(Math.random() * 1e6);
    this.map = makeIsland(this.seed);
    this.craters = [];
    this.water = WATER;
    this.shots = []; // things in the air
    this.monkeys = [];
    const total = seats.length * each;
    const places = Array.from({ length: total }, (_, i) => 12 + ((i + 0.5) * (WW - 24)) / total);
    for (let i = places.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [places[i], places[j]] = [places[j], places[i]]; }
    for (let k = 0; k < each; k++) for (const p of this.players) this.#land(p.slot, k, places.pop());
    this.gone = []; // slots in the order they were knocked out: [[first, tied], [next], ...]
    this.turn = null;
    this.active = null;
    this.turns = 0;
    this.wind = 0;
    this.phase = 'intro';
    this.timer = 3;
    this.acc = 0;
    this.events = [];
    this.finished = false;
  }

  #land(slot, k, x) {
    let y = WH - 2;
    while (y > this.water && !solidAt(this.map, x, y - MR)) y -= 0.25;
    this.monkeys.push({ slot, k, x, y: y + 0.25, vx: 0, vy: 0, hp: 100, face: x < WW / 2 ? 1 : -1, air: true, dead: false });
  }

  #alive = (slot) => this.monkeys.filter((m) => m.slot === slot && !m.dead);

  #nextTurn() {
    this.#checkOut();
    const on = this.players.filter((p) => !p.out);
    if (on.length <= 1) {
      this.phase = 'over';
      this.timer = 3;
      this.events.push(['win', on[0]?.slot ?? -1]);
      return;
    }
    let k = this.players.indexOf(this.turn);
    do k = (k + 1) % this.players.length; while (this.players[k].out);
    this.turn = this.players[k];
    const mine = this.#alive(this.turn.slot);
    this.active = mine[this.turn.next++ % mine.length];
    this.turns++;
    if (this.turns > this.players.length * 7) { this.water += 1.6; this.events.push(['tide']); } // nobody waits forever
    const w = WIND[this.s.wind] ?? 0;
    this.wind = Math.round((Math.random() * 2 - 1) * w * 10) / 10;
    if (!this.turn.ammo[this.turn.weapon]) this.turn.weapon = 0;
    this.phase = 'turn';
    this.timer = this.s.turnTime;
    this.move = 0;
    this.aim = null;
    this.plan = null;
    this.events.push(['turn', this.turn.slot]);
  }

  #checkOut() {
    const now = [];
    for (const p of this.players) if (!p.out && !this.#alive(p.slot).length) { p.out = true; now.push(p.slot); }
    if (now.length) this.gone.push(now);
  }

  // ── GameInstance ──
  /** Angles are directions on the TV: 0 = right, positive = downwards (so straight up is -pi/2). */
  onInput(id, data) {
    if (this.turn?.id !== id || (this.phase !== 'turn' && this.phase !== 'retreat') || !data || typeof data !== 'object') return;
    if (finite(data.move)) this.move = Math.max(-1, Math.min(1, data.move));
    if (data.jump === 1) this.#jump();
    if (this.phase !== 'turn') return;
    if (data.weapon === 1) this.#switchWeapon();
    if (data.aim === null) this.aim = null;
    const pair = data.shoot ?? data.aim;
    if (!Array.isArray(pair) || !finite(pair[0]) || !finite(pair[1])) return;
    const angle = pair[0] % (Math.PI * 2);
    const power = Math.max(0, Math.min(1, pair[1]));
    if (data.shoot) this.#fire(angle, power);
    else {
      this.aim = [round2(angle), round2(power)];
      if (Math.abs(Math.cos(angle)) > 0.05) this.active.face = Math.sign(Math.cos(angle));
    }
  }

  onLeave(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p || p.left) return;
    p.left = true;
    p.id = null;
    for (const m of this.#alive(p.slot)) { m.dead = true; this.events.push(['ghost', round1(m.x), round1(m.y), m.slot]); }
    if (!this.players.some((q) => q.id)) return this.#finish();
    if (this.turn === p && (this.phase === 'turn' || this.phase === 'retreat')) this.#settle();
    else if (this.phase !== 'intro') this.#checkOut();
  }

  #switchWeapon() {
    const p = this.turn;
    do p.weapon = (p.weapon + 1) % WEAPONS.length; while (!p.ammo[p.weapon]);
    this.events.push(['weapon', p.weapon]);
  }

  #jump() {
    const m = this.active;
    if (!m || m.dead || m.air) return;
    m.vy = 13.5;
    m.vx = (Math.abs(this.move) > 0.2 ? Math.sign(this.move) : 0) * 7.5;
    m.air = true;
    this.events.push(['jump']);
  }

  #fire(angle, power) {
    if (power < 0.04) return void (this.aim = null);
    const p = this.turn;
    const m = this.active;
    const v = MAX_SHOT * power;
    p.ammo[p.weapon]--;
    this.shots.push({ w: p.weapon, x: m.x + Math.cos(angle) * (MR + 0.5), y: m.y + 0.3 - Math.sin(angle) * (MR + 0.5), vx: Math.cos(angle) * v, vy: -Math.sin(angle) * v, age: 0, piece: false });
    this.aim = null;
    this.phase = 'retreat';
    this.timer = RETREAT;
    this.events.push(['fire', p.weapon]);
  }

  #settle() {
    this.phase = 'settle';
    this.timer = 0.9;
    this.move = 0;
    this.aim = null;
  }

  update(dt) {
    try {
      this.events = [];
      if (this.finished) return;
      this.timer -= dt;
      this.acc += dt;
      while (this.acc >= STEP) { this.acc -= STEP; this.#step(); }
      const busy = this.shots.length > 0 || this.monkeys.some((m) => !m.dead && m.air);
      switch (this.phase) {
        case 'intro':
          if (this.timer <= 0) this.#nextTurn();
          break;
        case 'turn':
          if (this.active.dead) return this.#settle();
          if (this.turn.bot) this.#botThink(dt);
          if (this.timer <= 0) this.#settle();
          break;
        case 'retreat':
          if (this.turn.bot) this.move = 0;
          if (this.timer <= 0 || this.active.dead) this.#settle();
          break;
        case 'settle':
          if (busy) this.timer = Math.max(this.timer, 0.9);
          else if (this.timer <= 0) this.#nextTurn();
          break;
        case 'over':
          if (this.timer <= 0) this.#finish();
          break;
      }
    } catch (err) {
      console.error('Mortars update error', err);
    }
  }

  #step() {
    const walking = this.phase === 'turn' || this.phase === 'retreat' ? this.active : null;
    for (const m of this.monkeys) {
      if (m.dead) continue;
      if (m === walking && !m.air && Math.abs(this.move) > 0.2) this.#walk(m, Math.sign(this.move));
      if (!m.air && !this.#ground(m)) m.air = true;
      if (m.air) this.#fly(m);
      if (m.y < this.water - 0.2 || m.x < -3 || m.x > WW + 3) {
        m.dead = true;
        this.events.push(['splash', round1(m.x), m.slot]);
      }
    }
    for (const s of [...this.shots]) this.#flyShot(s);
  }

  #ground = (m) => solidAt(this.map, m.x, m.y - MR - 0.12) || solidAt(this.map, m.x - MR * 0.5, m.y - MR * 0.86 - 0.12) || solidAt(this.map, m.x + MR * 0.5, m.y - MR * 0.86 - 0.12);
  #body(x, y) { // does a monkey at (x, y) overlap the ground?
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      if (solidAt(this.map, x + Math.cos(a) * MR * 0.8, y + Math.sin(a) * MR * 0.96)) return a;
    }
    return null;
  }

  #walk(m, dir) {
    m.face = dir;
    const x = m.x + dir * WALK * STEP;
    for (let up = 0; up <= 0.26; up += 0.05) { // steep but not vertical slopes
      if (this.#body(x, m.y + up) === null) {
        m.x = x;
        m.y += up;
        for (let d = 0; d < 8 && !this.#ground(m); d++) if (this.#body(m.x, m.y - 0.05) === null) m.y -= 0.05; // follow the slope down
        return;
      }
    }
  }

  #fly(m) {
    m.vy -= G * STEP;
    const nx = m.x + m.vx * STEP;
    const ny = m.y + m.vy * STEP;
    if (this.#body(nx, ny) === null) {
      m.x = nx;
      m.y = ny;
      return;
    }
    const fall = -m.vy;
    if (this.#body(nx, m.y) !== null) m.vx *= -0.35;
    if (this.#body(m.x, ny) !== null) {
      if (m.vy < 0) {
        if (fall > 21) this.#hurt(m, Math.min(40, Math.round((fall - 21) * 2.4)));
        m.vx *= 0.8;
        if (Math.abs(m.vx) > 4 || fall > 9) { m.vy = fall * 0.22; m.vx *= 0.7; } else { m.vy = 0; m.vx = 0; m.air = false; }
      } else m.vy = 0;
    }
    for (let k = 0; k < 12 && this.#body(m.x, m.y) !== null; k++) m.y += 0.08; // never stuck in the ground
  }

  #flyShot(s) {
    const w = WEAPONS[s.w];
    s.age += STEP;
    s.vy -= G * STEP;
    if (w.wind) s.vx += this.wind * STEP;
    s.x += s.vx * STEP;
    s.y += s.vy * STEP;
    if (s.y < this.water || s.x < -15 || s.x > WW + 15) {
      this.shots.splice(this.shots.indexOf(s), 1);
      if (s.y < this.water) this.events.push(['plop', round1(s.x)]);
      return;
    }
    if (w.fuse) {
      if (solidAt(this.map, s.x, s.y)) { // bounce: find out which way is out
        let nx = 0;
        let ny = 0;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          if (!solidAt(this.map, s.x + Math.cos(a) * 0.9, s.y + Math.sin(a) * 0.9)) { nx += Math.cos(a); ny += Math.sin(a); }
        }
        const n = Math.hypot(nx, ny) || 1;
        nx /= n;
        ny = ny / n || (nx ? 0 : 1);
        s.x -= s.vx * STEP;
        s.y -= s.vy * STEP;
        const vn = s.vx * nx + s.vy * ny;
        if (vn < 0) {
          if (vn < -3) this.events.push(['bounce']);
          s.vx = (s.vx - 1.5 * vn * nx) * 0.82;
          s.vy = (s.vy - 1.5 * vn * ny) * 0.82;
        } else { s.x += nx * 0.1; s.y += ny * 0.1; }
      }
      if (s.age >= w.fuse) this.#explode(s);
      return;
    }
    const direct = this.monkeys.some((m) => !m.dead && (m !== this.active || s.age > 0.35 || s.piece) && Math.hypot(m.x - s.x, m.y - s.y) < MR + 0.3);
    if (solidAt(this.map, s.x, s.y) || (direct && s.age > 0.06)) this.#explode(s);
  }

  #explode(s) {
    const w = WEAPONS[s.w];
    this.shots.splice(this.shots.indexOf(s), 1);
    carve(this.map, s.x, s.y, w.blast * 0.85);
    this.craters.push([round1(s.x), round1(s.y), round2(w.blast * 0.85)]);
    this.events.push(['boom', round1(s.x), round1(s.y), w.blast]);
    for (const m of this.monkeys) {
      if (m.dead) continue;
      const d = Math.hypot(m.x - s.x, m.y - s.y);
      const reach = w.blast + MR;
      if (d > reach) continue;
      const k = 1 - Math.max(0, d - MR) / reach;
      this.#hurt(m, Math.round(w.damage * k));
      const a = Math.atan2(m.y - s.y + 0.8, m.x - s.x);
      m.vx += Math.cos(a) * 20 * k;
      m.vy += Math.abs(Math.sin(a)) * 18 * k + 4 * k;
      m.air = true;
    }
    if (w.split && !s.piece) {
      for (let i = 0; i < w.split; i++) this.shots.push({ w: s.w, x: s.x, y: s.y + 0.6, vx: (i - (w.split - 1) / 2) * 5 + Math.random() * 2 - 1, vy: 13 + Math.random() * 4, age: 0, piece: true });
    }
  }

  #hurt(m, hp) {
    if (hp <= 0 || m.dead) return;
    m.hp = Math.max(0, m.hp - hp);
    this.events.push(['hurt', round1(m.x), round1(m.y), hp]);
    if (m.hp > 0) return;
    m.dead = true;
    this.events.push(['ghost', round1(m.x), round1(m.y), m.slot]);
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const left = this.players.filter((p) => !p.out && !p.left).map((p) => p.slot);
    this.ctx.end({ winner: left.length === 1 ? left[0] : -1, order: [...(left.length ? [left] : []), ...[...this.gone].reverse()] });
  }

  // ── bots: try shots in their head, a few per tick ──
  #botThink(dt) {
    const skill = SKILL[this.s.botSkill] ?? SKILL.normal;
    const m = this.active;
    this.plan ??= { rate: -Infinity, angle: -1, power: 0.6, weapon: 0, tries: 0, think: 1.6 };
    const plan = this.plan;
    plan.think -= dt;
    for (let i = 0; i < 6 && plan.tries < skill.tries; i++, plan.tries++) {
      const near = plan.rate > -20 && plan.tries % 2;
      const angle = near ? plan.angle + (Math.random() - 0.5) * 0.15 : -Math.random() * Math.PI;
      const power = Math.max(0.15, Math.min(1, near ? plan.power + (Math.random() - 0.5) * 0.12 : 0.3 + Math.random() * 0.7));
      const weapon = near ? plan.weapon : this.turn.ammo[2] > 0 && Math.random() < 0.3 ? 2 : this.turn.ammo[1] > 0 && Math.random() < 0.3 ? 1 : 0;
      const rate = this.#rate(m, angle, power, weapon);
      if (rate > plan.rate) Object.assign(plan, { rate, angle, power, weapon });
    }
    if (plan.tries < skill.tries) return;
    this.turn.weapon = plan.weapon;
    m.face = Math.cos(plan.angle) >= 0 ? 1 : -1;
    const k = Math.max(0, Math.min(1, 1 - plan.think / 1));
    this.aim = k > 0.05 ? [round2(plan.angle), round2(plan.power * k)] : null;
    if (plan.think > -0.4) return;
    const off = () => (Math.random() + Math.random() - 1) * skill.off;
    this.#fire(plan.angle + off(), Math.min(1, plan.power * (1 + off())));
  }

  #rate(me, angle, power, weapon) {
    const w = WEAPONS[weapon];
    const h = 1 / 40;
    let x = me.x + Math.cos(angle) * (MR + 0.5);
    let y = me.y + 0.3 - Math.sin(angle) * (MR + 0.5);
    let vx = Math.cos(angle) * power * MAX_SHOT;
    let vy = -Math.sin(angle) * power * MAX_SHOT;
    for (let t = 0; t < 6; t += h) {
      vy -= G * h;
      if (w.wind) vx += this.wind * h;
      x += vx * h;
      y += vy * h;
      if (y < this.water || x < -5 || x > WW + 5) return -60;
      if (solidAt(this.map, x, y)) break;
    }
    let rate = 0;
    let nearest = 99;
    for (const m of this.monkeys) {
      if (m.dead) continue;
      const d = Math.hypot(m.x - x, m.y - y);
      const hit = Math.max(0, 1 - Math.max(0, d - MR) / (w.blast + MR)) * w.damage;
      if (m.slot === me.slot) rate -= hit * 2;
      else { rate += hit + (hit >= m.hp ? 30 : 0); nearest = Math.min(nearest, d); }
    }
    return rate > 0 ? rate : rate - nearest;
  }

  snapshot() {
    const p = this.turn;
    return {
      ph: this.phase, turn: p?.slot ?? -1, m: this.active ? this.monkeys.indexOf(this.active) : -1, tl: Math.max(0, Math.ceil(this.timer)),
      a: this.aim, wd: this.wind, wa: round1(this.water), seed: this.seed, cr: this.craters,
      k: this.monkeys.map((m) => (m.dead ? 0 : [m.slot, round2(m.x), round2(m.y), m.hp, m.face, m.air ? 1 : 0])),
      s: this.shots.map((s) => [s.w, round2(s.x), round2(s.y), s.piece ? 1 : 0, Math.max(0, Math.ceil((WEAPONS[s.w].fuse ?? 0) - s.age))]),
      w: p?.weapon ?? 0, am: p ? p.ammo.map((n) => (n === Infinity ? -1 : n)) : [],
      bots: this.players.filter((q) => q.bot).map((q) => q.slot), ev: this.events,
    };
  }

  padState(id) {
    const mine = this.turn?.id === id;
    return { can: mine && this.phase === 'turn', move: mine && this.phase === 'retreat' };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const mortars = { meta, create: (ctx) => new Mortars(ctx), ranking: (r) => r.order };
