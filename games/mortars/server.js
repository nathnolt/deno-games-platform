import { CHARGE, CLASSIC, G, MAX_SHOT, MR, WATER, WEAPONS, WH, WORLDS, WW, carve, makeWorld, meta, solidAt } from './shared.js';

const STEP = 1 / 120;
const SKILL = { easy: { tries: 25, off: 0.09 }, normal: { tries: 70, off: 0.035 }, hard: { tries: 160, off: 0.01 } };
const WIND = { none: 0, normal: 6, storm: 13 };
const WALK = 6.5;
const RETREAT = 3; //        seconds to run for cover after the shot
const BY = Object.fromEntries(WEAPONS.map((w, i) => [w.id, i]));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Phases: intro -> turn -> retreat -> settle (everything lands, explodes, drowns) -> turn ... -> over. */
class Mortars {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    this.world = WORLDS.find((w) => w.id === this.s.world) ?? WORLDS[Math.floor(Math.random() * WORLDS.length)];
    this.g = G * this.world.gravity;
    const seats = [...ctx.players.map((p) => [p.slot, p.id]), ...ctx.bots.map((slot) => [slot, null])].sort((a, b) => a[0] - b[0]);
    const each = this.s.monkeys === 'auto' ? (seats.length <= 2 ? 3 : seats.length <= 5 ? 2 : 1) : Number(this.s.monkeys);
    const ammo = () => WEAPONS.map((w) => (this.s.arsenal === 'mad' ? Infinity : this.s.arsenal === 'classic' && !CLASSIC.includes(w.id) ? 0 : w.ammo));
    this.players = seats.map(([slot, id]) => ({ slot, id, bot: !id, next: 0, ammo: ammo(), weapon: 0, out: false, left: false }));
    this.health = Number(this.s.health) || 100;
    this.seed = Math.floor(Math.random() * 1e6);
    this.map = makeWorld(this.seed, this.world.shape);
    this.craters = [];
    this.water = WATER;
    this.shots = []; // things in the air
    this.crates = [];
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
    this.elev = 0.6;
    this.phase = 'intro';
    this.timer = 3.4;
    this.acc = 0;
    this.events = [];
    this.finished = false;
    this.#reset();
  }

  /** Everything that belongs to one turn. */
  #reset() {
    this.move = 0;
    this.turning = 0; // the aim is being raised (1) or lowered (-1)
    this.turned = 0;
    this.rot = 0; // the aim turns on the screen: -1 = anticlockwise
    this.push = null; // the stick that moves the cross
    this.charge = -1; // -1: not charging, else 0..1
    this.pull = null; // power shown while somebody pulls back (mouse)
    this.shown = false; // has this player aimed yet?
    this.lift = false; // jump button held
    this.fly = 0; // seconds of propeller left
    this.dig = null;
    this.again = 0; // shots left of a weapon that shoots more than once
    this.cursor = null;
    this.plan = null;
    this.jumpAt = -1;
  }

  #surface(x) { // the highest place to stand at x, below a roof if there is one
    let y = WH - 2;
    while (y > this.water && solidAt(this.map, x, y)) y -= 0.25;
    while (y > this.water && !solidAt(this.map, x, y - MR)) y -= 0.25;
    return y + 0.25;
  }

  #land(slot, k, x) {
    let y = this.#surface(x);
    for (let i = 0; i < 40 && y < this.water + 3; i++) { x = 12 + Math.random() * (WW - 24); y = this.#surface(x); } // not in a gorge
    this.monkeys.push({ slot, k, x, y, vx: 0, vy: 0, hp: this.health, face: x < WW / 2 ? 1 : -1, air: true, dead: false });
  }

  #alive = (slot) => this.monkeys.filter((m) => m.slot === slot && !m.dead);
  get #weapon() { return WEAPONS[this.turn.weapon]; }
  /** The direction of the aim on the screen: 0 = right, positive = down. */
  get #angle() { return this.active.face > 0 ? -this.elev : Math.PI + this.elev; }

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
    if (this.turns > this.players.length * this.world.from) { this.water += this.world.rise * Math.min(1, 4 / this.players.length); if (this.turns % this.players.length === 1) this.events.push(['tide']); } // nobody waits forever
    const w = this.world.air === 0 ? 0 : WIND[this.s.wind] ?? 0;
    this.wind = Math.round((Math.random() * 2 - 1) * w * 10) / 10;
    if (!this.turn.ammo[this.turn.weapon]) this.turn.weapon = 0;
    this.#reset();
    this.#cross(); // the weapon of last turn is still in hand
    this.elev = 0.6;
    this.phase = 'turn';
    this.timer = this.s.turnTime;
    if (this.s.crates && this.turns > 1 && this.crates.length < 4 && Math.random() < 0.38) this.#crate();
    this.events.push(['turn', this.turn.slot]);
  }

  #crate() {
    const x = 10 + Math.random() * (WW - 20);
    let y = WH - 1;
    while (y > 20 && solidAt(this.map, x, y)) y -= 0.5; // under the roof of the cave
    const gifts = this.s.arsenal === 'classic' ? [1, 2] : [1, 2, 3, 5, 6, 7, 8, 9, 10, 11];
    this.crates.push({ x, y, w: Math.random() < 0.35 ? -1 : gifts[Math.floor(Math.random() * gifts.length)], air: true });
    this.events.push(['crate', round1(x)]);
  }

  #checkOut() {
    const now = [];
    for (const p of this.players) if (!p.out && !this.#alive(p.slot).length) { p.out = true; now.push(p.slot); }
    if (now.length) this.gone.push(now);
  }

  // ── GameInstance ──
  /**
   * { move: -1 | 0 | 1 }   walk                       { jump: 1 | 0 }  press / let go; twice quickly = high jump backwards
   * { point: angle }       aim there, and stay there  { turn: -1 | 0 | 1 }  lower / stop / raise the aim
   * { fire: 1 | 0 }        press / let go             { cursor: [dx, dy] }  move the cross, in world units
   * { rot: -1..1 }         turn the aim on the screen { push: [x, y] }  keep moving the cross, like a stick
   * { ready: 1 | 0 }       show / hide the aim (the phone's fire mode)
   * { w: index }           take that weapon           { weapon: 1 }  the next one
   * { aim: [angle, power] | null }, { shoot: [angle, power] }  pull back and let go, for a mouse
   */
  onInput(id, data) {
    if (this.turn?.id !== id || (this.phase !== 'turn' && this.phase !== 'retreat') || !data || typeof data !== 'object') return;
    if (finite(data.move)) this.move = clamp(Math.round(data.move), -1, 1);
    if (data.jump === 1) this.#jump();
    if (data.jump === 0) this.lift = false;
    if (this.phase !== 'turn') return;
    if (finite(data.turn)) { this.turning = clamp(Math.round(data.turn), -1, 1); this.turned = 0; if (this.turning) this.shown = true; }
    if (finite(data.rot)) { this.rot = clamp(data.rot, -1, 1); this.turned = 0; if (this.rot) this.shown = true; }
    if (data.ready === 1 || data.ready === 0) { this.shown = data.ready === 1; this.rot = 0; this.push = null; if (this.shown) this.move = 0; }
    if (Array.isArray(data.push) && finite(data.push[0]) && finite(data.push[1])) this.push = [clamp(data.push[0], -1, 1), clamp(data.push[1], -1, 1)];
    if (finite(data.point)) this.#point(data.point);
    if (Number.isInteger(data.w)) this.#take(data.w);
    if (data.weapon === 1) this.#nextWeapon();
    if (Array.isArray(data.cursor) && finite(data.cursor[0]) && finite(data.cursor[1])) this.#moveCursor(data.cursor[0], data.cursor[1]);
    if (data.fire === 1) this.#press();
    if (data.fire === 0) this.#release();
    if (data.aim === null) this.pull = null;
    const pair = data.shoot ?? data.aim;
    if (!Array.isArray(pair) || !finite(pair[0]) || !finite(pair[1])) return;
    this.#point(pair[0]);
    const power = clamp(pair[1], 0, 1);
    if (!data.shoot) { this.pull = power; return; }
    this.pull = null;
    if (power < 0.04) return;
    if (this.#weapon.use === 'power') this.#fire(power);
    else this.#press();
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

  #point(angle) {
    const c = Math.cos(angle);
    const s = -Math.sin(angle);
    if (Math.abs(c) > 0.03) this.active.face = Math.sign(c);
    this.elev = Math.atan2(s, Math.abs(c));
    this.shown = true;
  }

  #take(i) {
    if (!WEAPONS[i] || !this.turn.ammo[i] || this.again || this.charge >= 0 || i === this.turn.weapon) return;
    this.turn.weapon = i;
    this.#cross();
    this.events.push(['weapon', i]);
  }

  /** Weapons that need a place get a cross, some way in front of the monkey at first. */
  #cross() {
    this.cursor = this.#weapon.use === 'target' ? [clamp(this.active.x + (this.active.x < WW / 2 ? 14 : -14), 2, WW - 2), Math.min(WH - 4, this.active.y + 5)] : null; // not above your own head
  }

  #nextWeapon() {
    let i = this.turn.weapon;
    do i = (i + 1) % WEAPONS.length; while (!this.turn.ammo[i]);
    this.#take(i);
  }

  #moveCursor(dx, dy) {
    if (!this.cursor) return;
    this.cursor[0] = clamp(this.cursor[0] + clamp(dx, -30, 30), 2, WW - 2);
    this.cursor[1] = clamp(this.cursor[1] + clamp(dy, -30, 30), 4, WH - 2);
  }

  #jump() {
    const m = this.active;
    this.lift = true;
    if (!m || m.dead) return;
    const now = this.clock ?? 0;
    const f = Math.sqrt(this.world.gravity);
    if (m.air) { // the second press, right after the first: high and backwards
      if (this.fly > 0 || now - this.jumpAt > 0.32) return;
      this.jumpAt = -1;
      m.vy = 18.5 * f;
      m.vx = -m.face * 4.6;
      m.flip = 1;
      this.events.push(['jump']);
      return;
    }
    this.jumpAt = now;
    m.vy = 13.5 * f;
    m.vx = (this.move ? this.move : m.face * 0.55) * 7.5;
    m.air = true;
    m.safe = true; // jumping by yourself hurts less
    this.events.push(['jump']);
  }

  #press() {
    if (this.dig) return void (this.dig = null); // again = stop digging
    const w = this.#weapon;
    if (w.use === 'power') { if (this.charge < 0) { this.charge = 0; this.shown = true; } return; }
    this.#fire(1);
  }

  #release() {
    if (this.charge < 0) return;
    const p = this.charge;
    this.charge = -1;
    this.#fire(Math.max(0.06, p));
  }

  #fire(power) {
    const p = this.turn;
    const m = this.active;
    const w = this.#weapon;
    const angle = this.#angle;
    const cos = Math.cos(angle);
    const sin = -Math.sin(angle);
    const start = { x: m.x + cos * (MR + 0.5), y: m.y + 0.3 + sin * (MR + 0.5) };
    const v = MAX_SHOT * power * (0.6 + 0.4 * this.world.gravity); // on the moon everything would fly away
    this.charge = -1;
    if (w.id === 'mango') {
      const [x, y] = this.cursor;
      if (this.#body(x, y) !== null || y < this.water + 1) return void this.events.push(['no']);
      this.events.push(['poof', round1(m.x), round1(m.y)], ['poof', round1(x), round1(y)]);
      Object.assign(m, { x, y, vx: 0, vy: 0, air: true, safe: true });
    } else if (w.id === 'hat') {
      if (this.fly > 0) return;
      this.fly = 5;
      this.events.push(['fly']);
    } else if (w.id === 'mole') {
      this.dig = { t: 2.1, x: cos, y: sin };
      this.events.push(['dig']);
    } else if (w.id === 'club') {
      this.events.push(['swing']);
      for (const q of this.monkeys) {
        const d = Math.hypot(q.x - m.x, q.y - m.y);
        if (q === m || q.dead || d > 4.6 || ((q.x - m.x) * cos + (q.y - m.y) * sin) / d < 0.25) continue;
        Object.assign(q, { vx: cos * 27, vy: Math.max(7, sin * 27 + 5), air: true, safe: false });
        this.#hurt(q, w.damage);
        this.events.push(['bump']);
      }
    } else if (w.id === 'nuts') {
      let { x, y } = start;
      for (let i = 0; i < 480; i++) {
        x += cos * 0.2;
        y += sin * 0.2;
        if (solidAt(this.map, x, y) || this.monkeys.some((q) => q !== m && !q.dead && Math.hypot(q.x - x, q.y - y) < MR * 0.95)) break;
      }
      this.events.push(['ray', round1(start.x), round1(start.y), round1(x), round1(y)]);
      if (x > -5 && x < WW + 5 && y > this.water && y < WH + 20) this.#explode({ w: p.weapon, x, y });
      this.again = this.again ? this.again - 1 : w.shots - 1;
      if (this.again) return;
    } else if (w.id === 'parrots') {
      const [x] = this.cursor;
      this.events.push(['parrots', round1(x)]);
      for (let i = 0; i < 5; i++) this.shots.push({ w: p.weapon, x: x + (i - 2) * 3.2 - 5, y: WH + 5 + i * 4, vx: 7, vy: -14, age: 0, piece: true });
    } else {
      if (w.id === 'durian') Object.assign(start, { x: m.x + m.face * 0.7, y: m.y });
      this.shots.push({ w: p.weapon, ...start, vx: w.id === 'durian' ? 0 : cos * v, vy: w.id === 'durian' ? 0 : sin * v, age: 0, piece: false });
      this.events.push(['fire', p.weapon]);
    }
    p.ammo[p.weapon]--;
    this.cursor = null;
    if (w.tool) {
      this.turn.weapon = 0; // and now the real one
      this.events.push(['weapon', 0]);
      return;
    }
    this.fly = 0;
    this.phase = 'retreat';
    this.timer = w.id === 'mango' ? 0.8 : w.fuse && !w.bounce ? w.fuse + 0.6 : RETREAT;
  }

  #settle() {
    this.phase = 'settle';
    this.timer = 0.9;
    this.settling = 0;
    const w = this.turn.weapon;
    this.#reset();
    this.turn.weapon = w;
  }

  update(dt) {
    try {
      if (this.finished) return;
      this.timer -= dt;
      this.acc += dt;
      while (this.acc >= STEP) { this.acc -= STEP; this.#step(); }
      const busy = this.shots.length > 0 || this.monkeys.some((m) => !m.dead && m.air) || this.crates.some((c) => c.air && c.y < WH - 6);
      switch (this.phase) {
        case 'intro':
          if (this.timer <= 0) this.#nextTurn();
          break;
        case 'turn':
          if (this.active.dead) return this.#settle();
          if (this.turning) { // slowly at first, then quicker
            this.turned += dt;
            this.elev = clamp(this.elev + this.turning * dt * Math.min(1.9, 0.35 + this.turned * 1.6), -1.45, 1.56);
          }
          if (this.rot) {
            this.turned += dt;
            this.#point(this.#angle + this.rot * dt * Math.min(1.9, 0.3 + this.turned * 1.5));
          }
          if (this.push) this.#moveCursor(this.push[0] * dt * 30, -this.push[1] * dt * 30);
          if (this.charge >= 0) {
            this.charge += dt / CHARGE;
            if (this.charge >= 1) { this.charge = -1; this.#fire(1); break; } // full: it goes by itself
          }
          if (this.turn.bot) this.#botThink(dt);
          if (this.timer <= 0) { if (this.charge >= 0) this.#release(); else this.#settle(); }
          break;
        case 'retreat':
          if (this.turn.bot) this.#botRetreat();
          if (this.timer <= 0 || this.active.dead) this.#settle();
          break;
        case 'settle':
          this.settling += dt;
          if (busy && this.settling < 15) this.timer = Math.max(this.timer, 0.9);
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
    this.clock = (this.clock ?? 0) + STEP;
    const walking = this.phase === 'turn' || this.phase === 'retreat' ? this.active : null;
    if (this.fly > 0 && !this.active.dead) {
      this.fly -= STEP;
      const m = this.active;
      if (this.lift) { m.air = true; m.vy = Math.min(9, m.vy + (this.g + 26) * STEP); }
      if (m.air) { m.vx = clamp(m.vx + this.move * 30 * STEP, -10, 10); if (!this.move) m.vx *= 1 - 1.5 * STEP; if (this.move) m.face = this.move; }
      m.safe = true;
      if (this.fly <= 0) this.events.push(['flat']);
    }
    if (this.dig) this.#digStep();
    for (const m of this.monkeys) {
      if (m.dead) continue;
      if (m === walking && !m.air && this.move && !this.dig) this.#walk(m, this.move);
      if (!m.air && !(this.dig && m === walking) && !this.#ground(m)) { m.air = true; m.safe ??= false; }
      if (m.air && !(this.dig && m === walking)) this.#flyStep(m);
      if (m.y < this.water - 0.2 || m.x < -3 || m.x > WW + 3) {
        m.dead = true;
        this.events.push(['splash', round1(m.x), m.slot]);
      }
      for (const c of [...this.crates]) if (Math.hypot(c.x - m.x, c.y - m.y) < MR + 1.1) this.#open(c, m);
    }
    for (const c of [...this.crates]) {
      if (c.air) {
        c.y -= (solidAt(this.map, c.x, c.y - 1) ? 0 : 8) * STEP;
        if (solidAt(this.map, c.x, c.y - 1)) c.air = false;
      } else if (!solidAt(this.map, c.x, c.y - 1.1)) c.air = true;
      if (c.y < this.water - 0.5) this.crates.splice(this.crates.indexOf(c), 1);
    }
    for (const s of [...this.shots]) this.#flyShot(s);
  }

  #open(c, m) {
    this.crates.splice(this.crates.indexOf(c), 1);
    const p = this.players.find((q) => q.slot === m.slot);
    if (c.w < 0) m.hp = Math.min(199, m.hp + 35);
    else p.ammo[c.w]++;
    this.events.push(['gift', round1(c.x), round1(c.y), c.w, m.slot]);
  }

  #digStep() {
    const d = this.dig;
    const m = this.active;
    d.t -= STEP;
    if (d.t <= 0 || m.dead) return void (this.dig = null);
    d.x = Math.cos(this.#angle); // it can be steered
    d.y = -Math.sin(this.#angle);
    m.x = clamp(m.x + d.x * 7 * STEP, 1.5, WW - 1.5);
    m.y += d.y * 7 * STEP;
    m.air = true;
    m.vx = m.vy = 0;
    m.safe = true;
    if (!d.last || Math.hypot(m.x - d.last[0], m.y - d.last[1]) > 0.9) {
      d.last = [m.x, m.y];
      this.#hole(m.x, m.y + 0.1, MR + 0.45);
    }
  }

  #hole(x, y, r) {
    carve(this.map, x, y, r);
    this.craters.push([round1(x), round1(y), round2(r)]);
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
    for (let up = 0; up <= 0.31; up += 0.05) { // steep but not vertical slopes
      if (this.#body(x, m.y + up) === null) {
        m.x = x;
        m.y += up;
        for (let d = 0; d < 8 && !this.#ground(m); d++) if (this.#body(m.x, m.y - 0.05) === null) m.y -= 0.05; // follow the slope down
        return;
      }
    }
  }

  #flyStep(m) {
    m.vy -= this.g * STEP;
    const nx = m.x + m.vx * STEP;
    const ny = m.y + m.vy * STEP;
    if (this.#body(nx, ny) === null) {
      m.x = nx;
      m.y = ny;
      return;
    }
    const fall = -m.vy;
    const { slip } = this.world;
    if (this.#body(nx, m.y) !== null) m.vx *= -0.35;
    if (this.#body(m.x, ny) !== null) {
      if (m.vy < 0) {
        const limit = m.safe ? 26 : 21;
        if (fall > limit) this.#hurt(m, Math.min(40, Math.round((fall - limit) * 2.4)));
        m.vx *= 0.8 + slip * 0.19;
        if (Math.abs(m.vx) > 4 - slip * 2.6 || fall > 9) { m.vy = fall * 0.22 * (1 - slip * 0.6); m.vx *= 0.7 + slip * 0.28; } else { m.vy = 0; m.vx = 0; m.air = false; m.safe = false; m.flip = 0; }
      } else m.vy = 0;
    }
    for (let k = 0; k < 12 && this.#body(m.x, m.y) !== null; k++) m.y += 0.08; // never stuck in the ground
  }

  #flyShot(s) {
    const w = WEAPONS[s.w];
    s.age += STEP;
    if (w.homing) this.#home(s);
    else s.vy -= this.g * STEP;
    if (w.wind) s.vx += this.wind * STEP;
    s.x += s.vx * STEP;
    s.y += s.vy * STEP;
    if (s.y < this.water || s.x < -15 || s.x > WW + 15 || (w.homing && s.age > 7)) {
      this.shots.splice(this.shots.indexOf(s), 1);
      if (s.y < this.water) this.events.push(['plop', round1(s.x)]);
      return;
    }
    const direct = this.monkeys.some((m) => !m.dead && (m !== this.active || s.age > 0.35 || s.piece) && Math.hypot(m.x - s.x, m.y - s.y) < MR + 0.3);
    if (!w.fuse) {
      if (solidAt(this.map, s.x, s.y) || (direct && s.age > 0.06)) this.#explode(s);
      return;
    }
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
        const k = 1 + w.bounce;
        const keep = w.rolls ? 0.997 : 0.82;
        s.vx = (s.vx - k * vn * nx) * keep;
        s.vy = (s.vy - k * vn * ny) * keep;
      } else { s.x += nx * 0.1; s.y += ny * 0.1; }
    }
    if (s.age >= w.fuse || (w.rolls && direct && s.age > 0.4)) this.#explode(s);
  }

  /** Bees: straight on for a moment, then towards the nearest enemy, around corners if they are lucky. */
  #home(s) {
    if (s.age < 0.45) { s.vy -= this.g * 0.3 * STEP; return; }
    let t = null;
    for (const m of this.monkeys) if (!m.dead && m.slot !== this.turn.slot && (!t || Math.hypot(m.x - s.x, m.y - s.y) < Math.hypot(t.x - s.x, t.y - s.y))) t = m;
    if (!t) return;
    const a = Math.atan2(t.y - s.y, t.x - s.x) + Math.sin(s.age * 9) * 0.45;
    const v = 24;
    s.vx += (Math.cos(a) * v - s.vx) * 3.4 * STEP;
    s.vy += (Math.sin(a) * v - s.vy) * 3.4 * STEP;
  }

  #explode(s) {
    const w = WEAPONS[s.w];
    const i = this.shots.indexOf(s);
    if (i >= 0) this.shots.splice(i, 1);
    this.#hole(s.x, s.y, w.blast * 0.85);
    this.events.push(['boom', round1(s.x), round1(s.y), w.blast]);
    for (const c of [...this.crates]) if (Math.hypot(c.x - s.x, c.y - s.y) < w.blast + 0.6) this.crates.splice(this.crates.indexOf(c), 1);
    for (const m of this.monkeys) {
      if (m.dead) continue;
      const d = Math.hypot(m.x - s.x, m.y - s.y);
      const reach = w.blast + MR;
      if (d > reach) continue;
      const k = 1 - Math.max(0, d - MR) / reach;
      this.#hurt(m, Math.round(w.damage * k));
      const a = Math.atan2(m.y - s.y + 0.8, m.x - s.x);
      const push = k * (0.55 + Math.min(1.15, w.damage / 75));
      m.vx += Math.cos(a) * 20 * push;
      m.vy += Math.abs(Math.sin(a)) * 18 * push + 4 * push;
      m.air = true;
      m.safe = false;
    }
    if (w.split && !s.piece) {
      for (let q = 0; q < w.split; q++) this.shots.push({ w: s.w, x: s.x, y: s.y + 0.6, vx: (q - (w.split - 1) / 2) * 5 + Math.random() * 2 - 1, vy: (13 + Math.random() * 4) * Math.sqrt(this.world.gravity), age: 0, piece: true });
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

  // ── bots: walk a little, then try shots in their head, a few per tick ──
  #safeStep(dir, far = 2.2) { // is there ground to walk on over there?
    const m = this.active;
    for (let y = m.y + 2; y > m.y - 6; y -= 0.5) if (solidAt(this.map, m.x + dir * far, y)) return y > this.water + 1;
    return false;
  }

  #botThink(dt) {
    const skill = SKILL[this.s.botSkill] ?? SKILL.normal;
    const m = this.active;
    this.plan ??= { rate: -Infinity, angle: -1, power: 0.6, weapon: 0, tries: 0, think: 1.4, walk: this.#botWalk() };
    const plan = this.plan;
    if (plan.walk) {
      plan.walk.t -= dt;
      if (plan.walk.t > 0 && this.#safeStep(plan.walk.dir) && !(plan.walk.x !== undefined && Math.abs(plan.walk.x - m.x) < 1)) { this.move = plan.walk.dir; return; }
      this.move = 0;
      plan.walk = null;
    }
    if (m.air) return;
    plan.think -= dt;
    if (plan.tries === 0) this.#botSpecials(m, plan);
    for (let i = 0; i < 6 && plan.tries < skill.tries; i++, plan.tries++) {
      const near = plan.rate > -20 && plan.tries % 2 && WEAPONS[plan.weapon].use === 'power';
      const angle = near ? plan.angle + (Math.random() - 0.5) * 0.15 : -Math.random() * Math.PI;
      const power = clamp(near ? plan.power + (Math.random() - 0.5) * 0.12 : 0.3 + Math.random() * 0.7, 0.15, 1);
      const pick = [1, 2, 5].filter((w) => this.turn.ammo[w] > 0);
      const weapon = near ? plan.weapon : pick.length && Math.random() < 0.4 ? pick[Math.floor(Math.random() * pick.length)] : 0;
      const rate = this.#rate(m, angle, power, weapon);
      if (rate > plan.rate) Object.assign(plan, { rate, angle, power, weapon });
    }
    if (plan.tries < skill.tries || plan.think > 0) return;
    const w = WEAPONS[plan.weapon];
    if (this.turn.weapon !== plan.weapon) this.#take(plan.weapon);
    const off = () => (Math.random() + Math.random() - 1) * skill.off;
    if (!plan.ready) { plan.ready = true; plan.think = 0.5; if (this.cursor) { this.cursor = [clamp(plan.x + off() * 30, 3, WW - 3), 40]; } else this.#point(plan.angle + off()); return; }
    if (w.use !== 'power') { this.#press(); plan.think = 0.7; plan.ready = false; return; }
    if (this.charge < 0) { plan.stop = clamp(plan.power * (1 + off()), 0.1, 0.99); this.charge = 0; } else if (this.charge >= plan.stop) { this.charge = plan.stop; this.#release(); }
  }

  #botWalk() {
    const m = this.active;
    const c = this.crates.find((q) => !q.air && Math.abs(q.x - m.x) < 14 && Math.abs(q.y - m.y) < 6);
    if (c) return { dir: Math.sign(c.x - m.x) || 1, t: 3, x: c.x };
    return Math.random() < 0.5 ? { dir: Math.random() < 0.5 ? -1 : 1, t: 0.4 + Math.random() * 0.8 } : null;
  }

  #botRetreat() {
    const s = this.shots.find((q) => WEAPONS[q.w].fuse && Math.hypot(q.x - this.active.x, q.y - this.active.y) < WEAPONS[q.w].blast + 4);
    const dir = s ? Math.sign(this.active.x - s.x) || 1 : 0;
    this.move = dir && this.#safeStep(dir) ? dir : 0;
  }

  /** Shots that need no ballistics: a clear line, somebody next to me, open sky above somebody. */
  #botSpecials(m, plan) {
    const have = (id) => this.turn.ammo[BY[id]] > 0;
    for (const q of this.monkeys) {
      if (q.dead || q.slot === m.slot) continue;
      const d = Math.hypot(q.x - m.x, q.y - m.y);
      const angle = Math.atan2(-(q.y - m.y), q.x - m.x);
      const offer = (id, rate, extra) => { if (have(id) && rate + Math.random() * 6 > plan.rate) Object.assign(plan, { rate, angle, weapon: BY[id], ...extra }); };
      if (d < 4.2) offer('club', 45);
      if (d < 45) {
        let clear = true;
        for (let t = MR + 1; t < d - MR; t += 0.4) if (solidAt(this.map, m.x + ((q.x - m.x) / d) * t, m.y + 0.3 + ((q.y - m.y) / d) * t)) { clear = false; break; }
        if (clear) offer('nuts', 40);
      }
      if (d > 14 && d < 50) offer('bees', 22, { power: 0.6, angle: -Math.PI / 2 + Math.sign(q.x - m.x) * 0.5 });
      let open = true;
      for (let y = q.y + MR + 0.5; y < WH; y += 0.5) if (solidAt(this.map, q.x, y)) { open = false; break; }
      if (open && Math.abs(q.x - m.x) > 12) offer('parrots', 34, { x: q.x - 1 });
    }
  }

  #rate(me, angle, power, weapon) {
    const w = WEAPONS[weapon];
    const h = 1 / 40;
    const v = MAX_SHOT * power * (0.6 + 0.4 * this.world.gravity);
    let x = me.x + Math.cos(angle) * (MR + 0.5);
    let y = me.y + 0.3 - Math.sin(angle) * (MR + 0.5);
    let vx = Math.cos(angle) * v;
    let vy = -Math.sin(angle) * v;
    for (let t = 0; t < 7; t += h) {
      vy -= this.g * h;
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
    const ev = this.events; // each event goes out exactly once, also those caused by an input between two updates
    this.events = [];
    const p = this.turn;
    const live = this.phase === 'turn';
    return {
      ph: this.phase, turn: p?.slot ?? -1, m: this.active ? this.monkeys.indexOf(this.active) : -1, tl: Math.max(0, Math.ceil(this.timer)),
      a: live && this.shown ? round2(this.#angle) : null, pw: live ? (this.charge >= 0 ? round2(this.charge) : this.pull === null ? null : round2(this.pull)) : null,
      wd: this.wind, wa: round1(this.water), seed: this.seed, wo: this.world.id, cr: this.craters,
      k: this.monkeys.map((m) => (m.dead ? 0 : [m.slot, round2(m.x), round2(m.y), m.hp, m.face, (m.air ? 1 : 0) | (m.flip ? 2 : 0)])),
      s: this.shots.map((s) => [s.w, round2(s.x), round2(s.y), s.piece ? 1 : 0, Math.max(0, Math.ceil((WEAPONS[s.w].fuse ?? 0) - s.age))]),
      c: this.crates.map((c) => [round1(c.x), round1(c.y), c.air ? 1 : 0, c.w < 0 ? 1 : 0]),
      cu: live && this.cursor ? this.cursor.map(round1) : null, fl: round1(Math.max(0, this.fly)), di: this.dig ? 1 : 0,
      w: p?.weapon ?? 0, am: p ? p.ammo.map((n) => (n === Infinity ? -1 : n)) : [],
      bots: this.players.filter((q) => q.bot).map((q) => q.slot), ev,
    };
  }

  padState(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p) return { watching: true };
    const mine = this.turn === p;
    const can = mine && this.phase === 'turn';
    return { can, move: mine && this.phase === 'retreat', out: p.out, w: p.weapon, am: p.ammo.map((n) => (n === Infinity ? -1 : n)), a: can ? round2(this.#angle) : null, fly: can && this.fly > 0, dig: can && !!this.dig };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const mortars = { meta, create: (ctx) => new Mortars(ctx), ranking: (r) => r.order };
