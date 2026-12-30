// More little games: the vines, and everything that is played with one button. Same shape as in arenas.js, and also:
//   own: true               the arena places the players itself (nobody walks, jumps or bumps); whoever is out falls as usual
//   press(g, p), release(g, p)   the button; bots use g.press(p) and g.release(p)
//   pad(g, p)               what the phone shows: { b: text on the button, on: is it my turn to press, n: a number }
//   max                     seconds before the round is stopped (default: see server.js)
import { ARCH, CUP, FLAP, LEAP, PR, VINES, WALK } from './shared.js';

const TAU = Math.PI * 2;
const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tri = (t) => { const k = ((t % 2) + 2) % 2; return k < 1 ? k : 2 - k; };
const alive = (g) => g.players.filter((p) => !p.out);
const gap = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const row = (g, step, z = 0) => g.players.forEach((p, i) => { p.x = (i - (g.players.length - 1) / 2) * step; p.z = z; });
/** Somebody who is out is thrown out of the picture. */
const toss = (g, p, how, x = 0, z = 9) => { p.kx = x; p.kz = z; p.vy = 12; p.y = Math.max(p.y, 0.05); g.out(p, how); };
const spread = (g) => (g.rnd() + g.rnd() - 1);

/** The worst go: err(p) is how wrong everybody was. Nobody goes when all were equally good (or bad). Alone, `limit` decides. */
function judge(g, err, { most = 1, limit = 0 }) {
  const up = alive(g);
  if (up.length === 1 && g.players.length === 1) { if (err(up[0]) > limit) toss(g, up[0], 'wrong'); return; }
  const sorted = [...up].sort((a, b) => err(b) - err(a));
  const best = err(sorted.at(-1));
  const cut = err(sorted[Math.min(most, sorted.length) - 1]);
  for (const p of sorted) if (err(p) > best && err(p) >= cut) toss(g, p, 'wrong');
}

export const ARENAS1 = {
  /** Everybody runs on and leaves a vine behind. Touch any vine or the hedge and you are out; a jump goes over one. */
  trails: {
    own: true,
    start(g) {
      g.w = { cell: new Uint8Array(VINES.n * VINES.m), when: new Float32Array(VINES.n * VINES.m), v: 3 };
      const n = g.players.length;
      g.players.forEach((p, i) => {
        const a = (i / n) * TAU + 0.4;
        Object.assign(p, { x: Math.cos(a) * VINES.w * 0.3, z: Math.sin(a) * VINES.d * 0.3, dir: a + Math.PI / 2, ready: 0, laid: null });
        p.face = p.dir;
      });
    },
    at: (x, z) => {
      const i = Math.floor((x + VINES.w / 2) / VINES.c);
      const j = Math.floor((z + VINES.d / 2) / VINES.c);
      return i < 0 || j < 0 || i >= VINES.n || j >= VINES.m ? -1 : j * VINES.n + i;
    },
    /** Is something in the way at (x, z)? Your own newest piece does not count. */
    hit(g, p, x, z, now = g.t) {
      const k = this.at(x, z);
      if (k < 0) return true;
      return g.w.cell[k] > 0 && !(g.w.cell[k] === p.slot + 1 && now - g.w.when[k] < 0.4);
    },
    press(g, p) {
      if (p.y > 0 || p.ready > 0) return;
      p.vy = 9.6;
      p.y = 0.001;
      p.ready = 2.2;
      g.ev('jump', p.slot);
    },
    step(g, dt) {
      const w = g.w;
      w.v = Math.min(6, 3 + g.t * 0.06) * clamp((g.t - 0.9) / 0.8, 0, 1); // a moment to see where you are
      for (const p of alive(g)) {
        p.ready -= dt;
        if (Math.hypot(p.ix, p.iz) > 0.25) p.dir += clamp(gap(Math.atan2(p.iz, p.ix), p.dir), -4.4 * dt, 4.4 * dt);
        p.face = p.dir;
        p.vx = Math.cos(p.dir) * w.v;
        p.vz = Math.sin(p.dir) * w.v;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        if (p.y > 0) { p.vy -= 30 * dt; p.y = Math.max(0, p.y + p.vy * dt); }
        const edge = Math.abs(p.x) > VINES.w / 2 - 0.35 || Math.abs(p.z) > VINES.d / 2 - 0.35;
        const nose = [p.x + Math.cos(p.dir) * 0.34, p.z + Math.sin(p.dir) * 0.34];
        if (edge || (p.y < 0.45 && this.hit(g, p, ...nose))) { p.vx = p.vz = 0; toss(g, p, 'vine', Math.cos(p.dir) * -6, Math.sin(p.dir) * -6); continue; }
        if (p.y > 0) { p.laid = null; continue; }
        const back = [p.x - Math.cos(p.dir) * 0.3, p.z - Math.sin(p.dir) * 0.3];
        for (const [a, b] of [[0, 0], [0.11, 0], [-0.11, 0], [0, 0.11], [0, -0.11]]) {
          const k = this.at(back[0] + a, back[1] + b);
          if (k >= 0 && !w.cell[k]) { w.cell[k] = p.slot + 1; w.when[k] = g.t; }
        }
      }
      const up = alive(g);
      for (const p of up) for (const q of up) { // two heads: a bump, nobody is out for that
        const d = Math.hypot(p.x - q.x, p.z - q.z);
        if (p.slot >= q.slot || d > 0.8 || Math.abs(p.y - q.y) > 0.7) continue;
        const a = Math.atan2(q.z - p.z, q.x - p.x);
        p.dir = a + Math.PI + 0.5;
        q.dir = a - 0.5;
        g.ev('bump', p.slot, q.slot);
      }
    },
    bot(g, p, dt) {
      p.wait = (p.wait ?? 0) - dt;
      if (p.wait > 0) return;
      p.wait = 0.07 + g.rnd() * 0.09 * g.skill;
      let best = -1;
      const near = alive(g).filter((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 6);
      const free = (a) => { let d = 0.5; while (d < 7 && !near.some((q) => Math.hypot(p.x + Math.cos(a) * d - q.x - Math.cos(q.dir) * d, p.z + Math.sin(a) * d - q.z - Math.sin(q.dir) * d) < 1.3) && !this.hit(g, p, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d) && !this.hit(g, p, p.x + Math.cos(a + 0.12) * d, p.z + Math.sin(a + 0.12) * d)) d += 0.25; return d; };
      for (let i = -4; i <= 4; i++) {
        const a = p.dir + i * 0.42;
        const rate = free(a) - Math.abs(i) * 0.22 + g.rnd() * 0.8 * g.skill;
        if (rate > best) { best = rate; p.ix = Math.cos(a); p.iz = Math.sin(a); }
      }
      if (best < 1.6 && p.ready <= 0 && g.rnd() < 0.8 / g.skill) g.press(p);
    },
    snap: (g) => r2(g.w.v),
    pad: (g, p) => ({ on: !(p.ready > 0) }),
  },

  /** One after another: press = the bow swings, press = that angle, press = the power swings, press = shoot. One hit and you are out. */
  archers: {
    own: true,
    max: 260,
    start(g) {
      const n = g.players.length;
      g.players.forEach((p, i) => {
        p.x = p.tx = ((i + 0.5) / n - 0.5) * ARCH.w + (g.rnd() - 0.5) * 1.4;
        p.y = p.h = 0.4 + g.rnd() * 5.6;
        p.z = 0;
        p.face = p.x < 0 ? 0 : Math.PI;
        p.hp = n <= 2 ? 2 : 1;
      });
      g.w = { p: g.players[Math.floor(g.rnd() * n)], st: 0, left: 7, t: 0, a: 0, pw: 0, arrow: null, turns: 0 };
      g.w.p.fresh = true;
    },
    next(g) {
      const w = g.w;
      const all = g.players;
      let i = all.indexOf(w.p);
      if (!alive(g).length) return;
      do i = (i + 1) % all.length; while (all[i].out);
      Object.assign(w, { p: all[i], st: 0, left: 7, t: 0, a: 0, pw: 0, arrow: null });
      if (++w.turns % Math.max(2, alive(g).length) === 0) for (const p of alive(g)) { p.tx *= 0.88; p.h += (3 - p.h) * 0.15; } // closer and closer, so it ends
      g.ev('turn', w.p.slot);
    },
    press(g, p) {
      const w = g.w;
      if (w.p !== p || w.st > 3) return;
      w.st++;
      w.t = 0;
      w.left = w.st === 2 ? 5 : 9;
      if (w.st < 4) return void g.ev('click', w.st);
      const v = 7 + 21 * w.pw;
      w.arrow = { x: p.x + Math.cos(w.a) * 0.9, y: p.y + 0.95 + Math.sin(w.a) * 0.9, vx: Math.cos(w.a) * v, vy: Math.sin(w.a) * v, t: 0 };
      g.ev('shoot', p.slot);
    },
    step(g, dt) {
      const w = g.w;
      for (const p of alive(g)) { p.x += (p.tx - p.x) * Math.min(1, dt * 2); if (!p.hop) p.y += (p.h - p.y) * Math.min(1, dt * 4); }
      if (!g.players.includes(w.p) || (w.p.out && w.st < 4)) return this.next(g);
      w.t += dt;
      w.left -= dt;
      const right = w.p.x < 0;
      if (w.st === 1) { const k = -0.3 + (Math.PI + 0.6) * tri(w.t / 1.9); w.a = right ? k : Math.PI - k; w.p.face = Math.cos(w.a) >= 0 ? 0 : Math.PI; }
      if (w.st === 3) w.pw = tri(w.t / 1.05);
      if (w.st < 4 && w.left <= 0) g.press(w.p); // somebody is asleep: it goes on by itself
      if (w.st === 5) { if (w.left <= 0) this.next(g); return; }
      const s = w.arrow;
      if (!s) return;
      const end = (left) => { w.st = 5; w.left = left; w.stuck = [r2(s.x), r2(s.y), r2(Math.atan2(s.vy, s.vx))]; w.arrow = null; };
      s.t += dt;
      s.vy -= ARCH.g * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      for (const p of alive(g)) {
        if ((p === w.p && s.t < 0.5) || Math.hypot(s.x - p.x, s.y - p.y - 0.8) > 0.85) continue;
        g.ev('hit', p.slot, r2(s.x), r2(s.y));
        const push = Math.sign(s.vx) || 1;
        end(1.5);
        if (--p.hp <= 0) toss(g, p, 'arrow', push * 9, 5);
        return;
      }
      if (g.players.some((p) => !p.gone && Math.abs(s.x - p.x) < ARCH.r && s.y < p.h - 0.05) && s.y > ARCH.sea) { g.ev('stick', r2(s.x), r2(s.y)); return end(0.8); }
      if (s.y < ARCH.sea || Math.abs(s.x) > 30) { g.ev('miss', r2(s.x)); end(0.5); }
    },
    bot(g, p, dt) {
      const w = g.w;
      if (w.p !== p || w.st > 3) return;
      if (w.st === 0 && !p.goal) { // tries shots in its head
        const foes = alive(g).filter((q) => q !== p);
        const t = foes[Math.floor(g.rnd() * foes.length)];
        if (!t) return;
        let best = 1e9;
        for (let i = 0; i < 90; i++) {
          const up = 0.15 + g.rnd() * 1.1;
          const a = t.x > p.x ? up : Math.PI - up;
          const pw = 0.15 + g.rnd() * 0.85;
          const v = 7 + 21 * pw;
          let [x, y, vy] = [p.x + Math.cos(a) * 0.9, p.y + 0.95 + Math.sin(a) * 0.9, Math.sin(a) * v];
          let near = 1e9;
          for (let k = 0; k < 90; k++) { vy -= ARCH.g / 30; x += (Math.cos(a) * v) / 30; y += vy / 30; near = Math.min(near, Math.hypot(x - t.x, y - t.y - 0.8)); if (y < ARCH.sea) break; }
          if (near < best) { best = near; p.goal = [a + spread(g) * 0.09 * g.skill, clamp(pw + spread(g) * 0.09 * g.skill, 0.05, 0.98)]; }
        }
        p.wait = 0.5 + g.rnd() * 0.5;
      }
      p.wait -= dt;
      if (p.wait > 0 || !p.goal) return;
      if (w.st === 1 && Math.abs(gap(w.a, p.goal[0])) > 0.025) return;
      if (w.st === 3 && Math.abs(w.pw - p.goal[1]) > 0.02) return;
      const st = w.st;
      g.press(p);
      p.wait = st === 1 ? 0.35 : 0.05;
      if (st === 3) p.goal = null;
    },
    snap: (g) => ({ s: g.w.p.slot, st: g.w.st, a: r2(g.w.a), pw: r2(g.w.pw), l: Math.ceil(g.w.left), ar: g.w.arrow ? [r2(g.w.arrow.x), r2(g.w.arrow.y), r2(Math.atan2(g.w.arrow.vy, g.w.arrow.vx))] : null, sk: g.w.stuck ?? null, h: g.players.map((p) => [p.slot, r2(p.tx), r2(p.h), p.hp]) }),
    pad: (g, p) => (g.w.p === p && g.w.st < 4 ? { on: true, b: ['Start aiming', 'This angle!', 'Start charging', 'Shoot!'][g.w.st] } : { on: false, b: 'Wait for your turn' }),
  },

  /** Count one kind of animal in a parade: one press each. Whoever is furthest off goes. */
  ducks: {
    own: true,
    max: 150,
    start(g) { row(g, 1.9, WALK.z); g.players.forEach((p) => { p.face = -Math.PI / 2; }); g.w = { wave: 0 }; this.wave(g); },
    wave(g) {
      const w = g.w;
      w.wave++;
      w.kind = w.wave <= 2 ? 0 : Math.floor(g.rnd() * WALK.kinds.length);
      w.st = 0;
      w.left = 2.1;
      const total = Math.min(26, 7 + w.wave * 3);
      w.n = clamp(Math.round(total * (0.3 + g.rnd() * 0.35)), 3, 14);
      const twin = WALK.twins[w.kind];
      const list = Array.from({ length: total }, (_, i) => (i < w.n ? w.kind : g.rnd() < 0.5 ? twin : (w.kind + 1 + Math.floor(g.rnd() * (WALK.kinds.length - 1))) % WALK.kinds.length));
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(g.rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      const span = 3.6 + total * 0.17;
      w.list = list.map((k, i) => ({ k, z: -3.4 + ((i * 2.37) % 1 + g.rnd() * 0.3) * 5.6, v: (5.6 + g.rnd() * 2.4) * (1 + w.wave * 0.07), at: (i / total) * span + g.rnd() * 0.3, dir: w.wave > 2 && g.rnd() < 0.35 ? -1 : 1 }));
      w.end = Math.max(...w.list.map((a) => a.at + (WALK.x * 2) / a.v));
      w.t = 0;
      for (const p of alive(g)) { p.count = 0; p.goal = null; }
      g.ev('call', w.kind);
    },
    press(g, p) {
      if (g.w.st !== 1 && g.w.st !== 2) return;
      p.count++;
      p.hop = 0.2;
      g.ev('tick', p.slot);
    },
    step(g, dt) {
      const w = g.w;
      for (const p of g.players) if (!p.out) { p.hop = Math.max(0, (p.hop ?? 0) - dt); p.y = Math.sin((p.hop / 0.2) * Math.PI) * 0.4; }
      w.left -= dt;
      if (w.st === 1) w.t += dt;
      if (w.st === 1 ? w.t < w.end : w.left > 0) return;
      w.st = (w.st + 1) % 4;
      if (w.st === 1) w.t = 0;
      else if (w.st === 2) w.left = 1;
      else if (w.st === 3) { w.left = 3.6; w.shown = false; g.ev('count', w.n); } else this.wave(g);
    },
    after(g) { // half-way through the reveal, when everybody has seen the numbers
      const w = g.w;
      if (w.st !== 3 || w.shown || w.left > 1.9) return;
      w.shown = true;
      judge(g, (p) => Math.abs(p.count - w.n), { most: w.wave > 4 ? 9 : alive(g).length > 4 ? 3 : 1 }); // later on only the best stay
    },
    bot(g, p) {
      const w = g.w;
      if (w.st !== 1 && w.st !== 2) return;
      p.goal ??= Math.max(0, w.n + Math.round(spread(g) * (0.5 + w.n * 0.16) * g.skill));
      const seen = w.list.filter((a) => a.k === w.kind && (w.t - a.at) * a.v > WALK.x).length;
      if (p.count < p.goal && (p.count < seen || w.st === 2) && g.rnd() < 0.05) g.press(p);
      if (w.st === 2 && w.left < 0.2) p.count = p.goal;
    },
    snap: (g) => {
      const w = g.w;
      return { k: w.kind, st: w.st, v: w.wave, n: w.st === 3 ? w.n : 0, c: w.st === 3 ? g.players.map((p) => [p.slot, p.count]) : null,
        a: w.st === 1 ? w.list.flatMap((a, i) => { const x = ((w.t - a.at) * a.v - WALK.x) * a.dir; return Math.abs(x) > WALK.x ? [] : [[i, a.k, r2(x), r2(a.z), a.dir]]; }) : [] };
    },
    pad: (g, p) => ({ on: g.w.st === 1 || g.w.st === 2, b: g.w.st === 0 ? `Count the ${WALK.kinds[g.w.kind]}` : g.w.st === 3 ? 'Let\'s see' : `One more ${WALK.one[g.w.kind]}`, n: p.count }),
  },

  /** A press is a flap. Through the gaps, and not onto the ground. */
  flap: {
    own: true,
    start(g) {
      g.players.forEach((p, i) => { p.x = -7.5 + i * 1.15; p.y = 4.2; p.z = 0; p.face = 0; p.vy = 0; });
      g.w = { v: 4.6, next: 9, c: [], n: 0 };
    },
    press(g, p) { p.vy = 8.6; p.go = true; g.ev('flap', p.slot); },
    step(g, dt) {
      const w = g.w;
      w.v = Math.min(9.5, 4.6 + g.t * 0.07);
      w.next -= w.v * dt;
      if (w.next <= 0) {
        const last = w.c.at(-1)?.y ?? 5;
        w.n++;
        w.next = Math.max(6.6, 8.6 - w.n * 0.05);
        w.c.push({ x: FLAP.x, y: clamp(last + (g.rnd() - 0.5) * 6.4, 2.6, FLAP.top - 2.4), h: Math.max(3, 4.5 - w.n * 0.06) });
      }
      for (const c of w.c) c.x -= w.v * dt;
      if (w.c[0]?.x < -FLAP.x) w.c.shift();
      for (const p of alive(g)) {
        if (!p.go && g.t < 1.6) { p.y = 4.2 + Math.sin(g.t * 5 + p.slot) * 0.15; continue; } // a moment to get ready
        p.vy = Math.max(-13, p.vy - 25 * dt);
        p.y += p.vy * dt;
        if (p.y > FLAP.top - 1.3) { p.y = FLAP.top - 1.3; p.vy = Math.min(0, p.vy); }
        const mid = p.y + 0.7;
        const hit = w.c.some((c) => Math.abs(c.x - p.x) < FLAP.r + 0.42 && (mid - 0.5 < c.y - c.h / 2 || mid + 0.5 > c.y + c.h / 2));
        if (hit || p.y < 0) toss(g, p, hit ? 'smack' : 'fall', -7, 6);
      }
    },
    bot(g, p) {
      const c = g.w.c.find((q) => q.x + FLAP.r + 0.5 > p.x);
      if (p.seen !== c) { p.seen = c; p.lag = spread(g) * 0.62 * g.skill; }
      const to = (c && c.x - p.x < 7 ? c.y - 0.95 : 4) + p.lag;
      if (p.y < to && p.vy < 1 && g.rnd() < 0.16) g.press(p);
    },
    snap: (g) => ({ c: g.w.c.map((c) => [r2(c.x), r2(c.y), r2(c.h)]), v: r2(g.w.v) }),
    pad: () => ({ on: true }),
  },

  /** Hold to pour, let go at the line. The furthest from it goes. */
  fill: {
    own: true,
    start(g) { row(g, 2.3); g.players.forEach((p) => { p.face = Math.PI / 2; p.z = -1.5; }); g.w = { wave: 0 }; this.wave(g); },
    wave(g) {
      const w = g.w;
      w.wave++;
      Object.assign(w, { st: 0, left: 1.5, line: 0.35 + g.rnd() * 0.55, v: (0.3 + g.rnd() * 0.3) * (1 + w.wave * 0.09), hide: w.wave > 2 && g.rnd() < 0.55 });
      for (const p of g.players) Object.assign(p, { lv: 0, pour: false, fin: false, goal: null });
    },
    press(g, p) { if (g.w.st === 1 && !p.fin) { p.pour = true; g.ev('pour', p.slot); } },
    release(g, p) { if (p.pour) { p.pour = false; p.fin = true; g.ev('plip', p.slot); } },
    step(g, dt) {
      const w = g.w;
      w.left -= dt;
      const up = alive(g);
      if (w.st === 1) {
        for (const p of up) {
          if (!p.pour) continue;
          p.lv += w.v * (0.75 + p.lv * 0.6) * dt;
          if (p.lv > 1.03) { p.lv = 1.12; p.pour = false; p.fin = true; g.ev('spill', p.slot); }
        }
        if (up.every((p) => p.fin)) w.left = Math.min(w.left, 0.3);
      }
      if (w.left > 0) return;
      if (w.st === 0) { w.st = 1; w.left = 6.5; g.ev('pour0'); } else if (w.st === 1) {
        w.st = 2;
        w.left = 3.4;
        w.shown = false;
        for (const p of up) p.pour = false;
        g.ev('look');
      } else this.wave(g);
    },
    after(g) {
      const w = g.w;
      if (w.st !== 2 || w.shown || w.left > 1.9) return;
      w.shown = true;
      judge(g, (p) => (p.lv > 1.03 || p.lv === 0 ? 9 : r2(Math.abs(p.lv - w.line) * 100)), { most: alive(g).length > 5 ? 2 : 1, limit: 7 });
    },
    bot(g, p) {
      const w = g.w;
      if (w.st !== 1 || p.fin) return;
      if (!p.goal) p.goal = [w.left - 0.2 - g.rnd() * 1.2, clamp(w.line + spread(g) * (w.hide ? 0.2 : 0.12) * g.skill, 0.05, 1.08)];
      if (!p.pour && w.left < p.goal[0]) g.press(p);
      if (p.pour && p.lv >= p.goal[1]) g.release(p);
    },
    snap: (g) => ({ st: g.w.st, line: r2(g.w.line), hide: g.w.hide && g.w.st < 2 ? 1 : 0, l: Math.ceil(g.w.left), c: g.players.filter((p) => !p.out).map((p) => [p.slot, r2(p.lv), p.pour ? 1 : 0, r2(p.x)]) }),
    pad: (g, p) => ({ on: g.w.st === 1 && !p.fin, b: p.fin ? 'Done' : g.w.st === 1 ? 'Hold to pour' : 'Get ready' }),
  },

  /** Hold for a longer jump, let go. Too short or too far is wet. */
  leap: {
    own: true,
    start(g) {
      g.players.forEach((p, i) => { p.x = 0; p.z = (i - (g.players.length - 1) / 2) * 1.55; p.face = 0; });
      g.w = { x: 0, n: 0, st: 0, left: 1.2 };
      this.wave(g);
    },
    wave(g) {
      const w = g.w;
      w.n++;
      Object.assign(w, { st: 0, left: w.n === 1 ? 1.2 : 0.7, d: 2.4 + g.rnd() * (LEAP.max - 3), r: Math.max(0.12, 1.15 - w.n * 0.12) });
      for (const p of alive(g)) Object.assign(p, { x: w.x, y: 0, ch: 0, on: false, fly: null, miss: false, goal: null, home0: true });
    },
    press(g, p) { if (g.w.st === 1 && !p.fly && !p.on) { p.on = true; p.ch = 0; } },
    release(g, p) {
      if (!p.on) return;
      p.on = false;
      p.fly = { t: 0, d: LEAP.min + p.ch * (LEAP.max - LEAP.min) };
      g.ev('jump', p.slot);
    },
    step(g, dt) {
      const w = g.w;
      w.left -= dt;
      const up = alive(g);
      for (const p of up) {
        if (p.on) { p.ch += dt / LEAP.time; if (p.ch >= 1) { p.ch = 1; g.release(p); } }
        const f = p.fly;
        if (!f || f.done) { if (p.miss) p.y = Math.max(-4.5, p.y - dt * 9); continue; }
        f.t += dt / 0.62;
        p.x = w.x + f.d * Math.min(1, f.t);
        p.y = Math.sin(Math.min(1, f.t) * Math.PI) * (1 + f.d * 0.28);
        if (f.t < 1) continue;
        f.done = true;
        p.y = 0;
        p.miss = Math.abs(f.d - w.d) > w.r + 0.2;
        g.ev(p.miss ? 'wet' : 'land', p.slot);
      }
      if (w.st === 1 && up.every((p) => p.fly?.done)) w.left = Math.min(w.left, 0);
      if (w.left > 0) return;
      if (w.st === 0) { w.st = 1; w.left = 5.5; return; }
      if (w.st === 1) {
        for (const p of up) if (p.on) g.release(p); else if (!p.fly) { p.fly = { t: 0, d: LEAP.min }; }
        if (up.some((p) => !p.fly.done)) { w.left = 0.05; return; }
        w.st = 2;
        w.left = 1;
        return;
      }
      const good = up.filter((p) => !p.miss);
      if (good.length || g.players.length === 1) { for (const p of up) if (p.miss) g.out(p, 'fall'); if (good.length) w.x += w.d; } else g.ev('again');
      this.wave(g);
    },
    bot(g, p) {
      const w = g.w;
      if (w.st !== 1 || p.fly) return;
      p.goal ??= [5.2 - g.rnd() * 1.3, clamp((w.d - LEAP.min) / (LEAP.max - LEAP.min) + spread(g) * 0.23 * g.skill, 0, 1)];
      if (!p.on && w.left < p.goal[0]) g.press(p);
      if (p.on && p.ch >= p.goal[1]) g.release(p);
    },
    snap: (g) => ({ x: r2(g.w.x), d: r2(g.w.d), r: r2(g.w.r), st: g.w.st, l: Math.ceil(g.w.left), c: g.players.filter((p) => !p.out && p.on).map((p) => [p.slot, r2(p.ch)]) }),
    pad: (g, p) => ({ on: g.w.st === 1 && !p.fly, b: p.fly ? 'Hop!' : g.w.st === 1 ? 'Hold, then let go' : 'Get ready' }),
  },

  /** Something pops up. A banana: press at once, the slowest goes. Anything else: hands off. */
  snatch: {
    own: true,
    start(g) { row(g, 1.9, 2.6); g.players.forEach((p) => { p.face = -Math.PI / 2; }); g.w = { wave: 0 }; this.wait(g, 1); },
    wait(g, extra = 0) { Object.assign(g.w, { st: 0, left: 0.9 + extra + g.rnd() * 2.6, k: 0, t: 0 }); for (const p of g.players) { p.rt = 0; p.goal = null; } },
    press(g, p) {
      const w = g.w;
      if (p.rt || w.st === 2) return;
      if (w.st === 1 && w.k === 0) { p.rt = Math.max(0.001, w.t); p.hop = 0.25; g.ev('tick', p.slot); return; }
      if (w.st === 0 && w.left > 90) return;
      g.ev('early', p.slot);
      toss(g, p, 'early');
    },
    step(g, dt) {
      const w = g.w;
      for (const p of g.players) if (!p.out) { p.hop = Math.max(0, (p.hop ?? 0) - dt); p.y = Math.sin((p.hop / 0.25) * Math.PI) * 0.7; }
      w.left -= dt;
      w.t += dt;
      const up = alive(g);
      if (w.st === 1 && w.k === 0 && up.length && up.every((p) => p.rt)) w.left = Math.min(w.left, 0);
      if (w.left > 0) return;
      if (w.st === 0) { w.st = 1; w.t = 0; w.k = g.rnd() < 0.42 ? 1 + Math.floor(g.rnd() * 4) : 0; w.left = w.k ? 1.1 : 1.6; g.ev('pop', w.k); return; }
      if (w.st === 1 && w.k) return this.wait(g);
      if (w.st === 1) {
        w.st = 2;
        w.left = 2.4;
        w.wave++;
        w.rt = up.map((p) => [p.slot, p.rt ? Math.round(p.rt * 1000) : 0]);
        judge(g, (p) => p.rt || 9, { most: up.length > 5 ? 2 : 1, limit: Math.max(0.25, 0.6 - w.wave * 0.03) });
        return;
      }
      this.wait(g);
    },
    bot(g, p) {
      const w = g.w;
      if (w.st !== 1 || p.rt) return;
      p.goal ??= w.k ? (g.rnd() < 0.05 * g.skill ? 0.3 + g.rnd() * 0.3 : 99) : 0.24 + g.rnd() * 0.3 * g.skill;
      if (w.t > p.goal) g.press(p);
    },
    snap: (g) => ({ st: g.w.st, k: g.w.k, rt: g.w.st === 2 ? g.w.rt : null }),
    pad: () => ({ on: true, b: 'Mine!' }),
  },
};
