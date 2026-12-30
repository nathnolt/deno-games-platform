import { groupBy } from '../../shared/ranking.js';
import { INTRO, ITEMS, MAX_STROKES, RESULT, meta } from './shared.js';
import { CLUBS, HOLES, STEP, collideBalls, distanceField, facing, floorAt, isLava, makeBall, rateShot, shoot, stepBall, teeBall, tourOf, worldOf } from './course.js';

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
    this.tour = tourOf(this.s.world, this.s.holes);
    this.skill = SKILL[this.s.botSkill] ?? SKILL.normal;
    const seats = [...ctx.players.map((p) => [p.slot, p.id]), ...ctx.bots.map((slot) => [slot, null])].sort((a, b) => a[0] - b[0]);
    this.players = seats.map(([slot, id]) => ({ slot, id, bot: !id, ball: null, last: null, strokes: 0, done: false, scores: [], left: false, item: -1 }));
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
    this.boxes = this.s.items ? this.#placeBoxes() : [];
    for (const p of this.players) if (this.s.items && p.item < 0) p.item = this.#gift(p); // everybody starts a hole with something
    for (const p of this.players) Object.assign(p, { ball: null, strokes: 0, done: p.left }); // a ball appears on the tee when its first turn comes
    // whoever is ahead tees off first
    this.order = this.players.filter((p) => !p.left).sort((a, b) => this.#total(a) - this.#total(b) || a.slot - b.slot);
  }

  #gift = (p) => Math.floor(Math.random() * (p.bot ? 3 : ITEMS.length));

  /** Three boxes, on open ground. */
  #placeBoxes() {
    const h = this.hole;
    const out = [];
    const [w, d] = [Math.max(...h.pieces.map((p) => p.x + p.w)), Math.max(...h.pieces.map((p) => p.z + p.d))];
    const things = [[...h.cup, 2.5], [...h.tee, 4], ...(h.posts ?? []).map((q) => [q.x, q.z, q.r + 1]), ...(h.spinners ?? []).map((q) => [q.x, q.z, 1.6]), ...(h.sliders ?? []).map((q) => [q.x, q.z, 2]),
      ...(h.jets ?? []).map((q) => [q.x, q.z, q.r + 0.8]), ...(h.portals ?? []).flatMap((q) => [[...q.a, 1.8], [...q.b, 1.8]])];
    for (let n = 0; n < 300 && out.length < 3; n++) {
      const x = Math.random() * w;
      const z = Math.random() * d;
      const clear = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => floorAt(h, x + a, z + b) !== null && !isLava(h, x + a, z + b));
      if (clear && [...things, ...out.map((o) => [...o, 5])].every(([a, b, r]) => Math.hypot(a - x, b - z) > r)) out.push([round2(x), round2(z)]);
    }
    return out;
  }

  /** The power-up of the player whose turn it is. */
  #use() {
    const p = this.turn;
    const item = ITEMS[p.item];
    const rolling = this.phase === 'roll' && !p.done && p.ball.moving;
    if (!item || !(rolling ? item.when !== 'aim' : this.phase === 'aim' && item.when !== 'roll')) return;
    const b = p.ball;
    if (item.when === 'aim') this.armed = p.item;
    else if (item.id === 'boom') {
      for (const q of this.players) {
        if (q === p || !q.ball || q.done) continue;
        const dx = q.ball.x - b.x;
        const dz = q.ball.z - b.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > 8) continue;
        const v = 6 + 13 * (1 - d / 8);
        Object.assign(q.ball, { vx: (dx / d) * v, vz: (dz / d) * v, vy: 5, moving: true, still: 0 });
      }
    } else if (item.id === 'hop') {
      if (b.vy > 3) return; // already in the air
      b.vy = 2.1 * Math.sqrt(worldOf(this.hole).g);
    } else if (item.id === 'brake') { b.vx *= 0.06; b.vz *= 0.06; } else if (item.id === 'rocket') {
      const v = Math.hypot(b.vx, b.vz) || 1;
      const to = Math.min(24, v + 13);
      b.vx *= to / v;
      b.vz *= to / v;
    }
    this.events.push(['use', p.slot, p.item]);
    p.item = -1;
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
    this.club = 0;
    this.map = false;
    this.armed = -1;
    this.plan = null;
    this.think = 0.8 + Math.random() * 0.8;
    this.phase = 'aim';
    this.timer = this.s.shotTime;
    this.events.push(['turn', next.slot, 0]);
  }

  // ── GameInstance ──
  /** Angles are relative to where the camera looks: 0 = straight ahead, positive = to the right. A phone needs to know nothing else. */
  onInput(id, data) {
    if (data?.use === 1 && this.turn?.id === id) return this.#use();
    if (this.phase !== 'aim' || this.turn?.id !== id || !data || typeof data !== 'object') return;
    if (finite(data.yaw)) this.yaw = (this.yaw + Math.max(-0.5, Math.min(0.5, data.yaw))) % (Math.PI * 2); // turn, and the camera with it
    if (CLUBS[data.club]) this.club = data.club;
    if (data.map === 1 || data.map === 0) this.map = data.map === 1;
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
    if (ITEMS[this.armed]?.id !== 'free') p.strokes++;
    p.ball.magnet = ITEMS[this.armed]?.id === 'magnet';
    this.armed = -1;
    this.map = false;
    shoot(p.ball, this.yaw + angle, power, this.club, worldOf(this.hole).g);
    this.aim = null;
    this.phase = 'roll';
    this.timer = 14; // nothing rolls longer than this
    this.events.push(['putt', p.slot, round2(power)]);
  }

  update(dt) {
    try {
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
        if (p.ball) p.ball.magnet = false;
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
      } else if (p.ball.moving && p.item < 0) {
        const k = this.boxes.findIndex(([x, z]) => Math.hypot(x - p.ball.x, z - p.ball.z) < 1.15);
        if (k < 0) continue;
        const [x, z] = this.boxes.splice(k, 1)[0];
        p.item = this.#gift(p);
        this.events.push(['box', p.slot, p.item, x, z]);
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
    if (!this.plan) {
      const it = ITEMS[this.turn.item]?.id;
      if (it === 'boom' ? this.players.some((q) => q !== this.turn && q.ball && !q.done && Math.hypot(q.ball.x - b.x, q.ball.z - b.z) < 5) : it && Math.random() < 0.6) this.#use();
      b.magnet = ITEMS[this.armed]?.id === 'magnet'; // so that the tries below know about it
    }
    this.plan ??= { best: Infinity, angle: 0, power: 0.5, tries: 0, club: 0 };
    const plan = this.plan;
    if (plan.tries < this.skill.tries) {
      const dist = distanceField(this.hole)(b.x, b.z);
      const near = Math.sqrt(4 * dist + 0.4) / 23 + dist * 0.012 + 0.12;
      const local = plan.best < Infinity && plan.tries % 3 === 2;
      const angle = local ? plan.angle + (Math.random() - 0.5) * 0.2 : plan.tries < 4 || Math.random() < 0.4 ? this.yaw + (Math.random() - 0.5) * 0.12 : Math.random() * Math.PI * 2;
      const power = Math.max(0.08, Math.min(1, local ? plan.power + (Math.random() - 0.5) * 0.2 : near * (0.8 + Math.random() * 0.7)));
      const club = local ? plan.club : dist > 9 && Math.random() < 0.3 ? 1 + Math.floor(Math.random() * 3) : 0;
      const score = rateShot(this.hole, b, angle, power, this.clock + 1, club) + (club ? 1.5 : 0);
      if (score < plan.best) Object.assign(plan, { best: score, angle, power, club });
      plan.tries++;
    }
    this.think -= dt;
    // Show the aim growing, so that people can see what the bot is up to.
    const k = Math.max(0, Math.min(1, 1 - this.think / 0.8));
    const rel = Math.atan2(Math.sin(plan.angle - this.yaw), Math.cos(plan.angle - this.yaw));
    this.aim = k > 0.05 ? [round2(rel), round2(plan.power * k)] : null;
    this.club = plan.club;
    if (this.think > -0.4 || plan.tries < this.skill.tries) return;
    const off = () => Math.random() + Math.random() - 1;
    this.#shoot(rel + off() * this.skill.angle, Math.max(0.05, Math.min(1, plan.power * (1 + off() * this.skill.power))));
  }

  snapshot() {
    const ev = this.events; // each event goes out exactly once, also those caused by an input between two updates
    this.events = [];
    return {
      ph: this.phase, i: this.index, h: this.tour[this.index], n: this.tour.length, tl: Math.max(0, Math.ceil(this.timer)), t: round2(this.clock),
      turn: this.turn?.slot ?? -1, yaw: Math.round((this.yaw ?? 0) * 1000) / 1000, a: this.aim, cl: this.club ?? 0, mp: this.map && this.phase === 'aim' ? 1 : 0,
      b: this.players.filter((p) => p.ball && !p.left).map((p) => [p.slot, round2(p.ball.x), round2(p.ball.y), round2(p.ball.z), p.done ? 1 : 0]),
      st: Object.fromEntries(this.players.filter((p) => !p.left).map((p) => [p.slot, p.strokes])),
      bx: this.boxes, it: Object.fromEntries(this.players.filter((p) => p.item >= 0 && !p.left).map((p) => [p.slot, p.item])), ar: this.armed ?? -1,
      sc: this.#scores(), bots: this.players.filter((p) => p.bot).map((p) => p.slot), ev,
    };
  }

  /** TV mode: what this person's phone needs to know. The TV shows everything else. */
  padState(id) {
    const mine = this.turn?.id === id;
    const p = mine ? this.turn : this.players.find((q) => q.id === id);
    return { can: this.phase === 'aim' && mine, roll: this.phase === 'roll' && mine && !p.done, it: this.s.items ? p?.item ?? -1 : null, ar: mine ? this.armed ?? -1 : -1, cl: mine ? this.club ?? 0 : 0 };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const golf = { meta, create: (ctx) => new Golf(ctx), ranking: (r) => groupBy(r.totals, true) };
