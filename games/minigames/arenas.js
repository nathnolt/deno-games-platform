// The rules of each little game (server side, but harmless to read). A game is an object with
//   start(g)          g = { players, t, rnd, out(p), ev(kind, ...), skill } ; put players in place, set up g.w (its own state)
//   step(g, dt)       once per physics step, before the monkeys are moved
//   floor(g, x, z)    is there ground here?  (default: yes)
//   bot(g, p, dt)     fill in p.ix, p.iz, p.act like a person would
//   snap(g)           what the clients need to draw it
// Movement, jumping, falling and bumping into each other are done by server.js.
import { DISC, FIELD, PANIC, PR, ROPE, TILES, TRACK } from './shared.js';

const TAU = Math.PI * 2;
const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ring = (list, r) => list.forEach((p, i) => { const a = (i / list.length) * TAU + Math.PI / 2; p.x = Math.cos(a) * r; p.z = Math.sin(a) * r * 0.9; });
const steer = (p, x, z, stop = 0.25) => {
  const d = Math.hypot(x - p.x, z - p.z);
  p.ix = d > stop ? (x - p.x) / d : 0;
  p.iz = d > stop ? (z - p.z) / d : 0;
};
const keepIn = (g) => {
  for (const p of g.players) {
    p.x = clamp(p.x, -FIELD.w / 2 + PR, FIELD.w / 2 - PR);
    p.z = clamp(p.z, -FIELD.d / 2 + PR, FIELD.d / 2 - PR);
  }
};
/** Somebody who is out leaves in an arc, clear of the floor. */
const fling = (p, x, z, v) => { const d = Math.hypot(x, z) || 1; p.kx = (x / d) * v; p.kz = (z / d) * v; p.vy = 12; p.y = 0.05; };
const angleGap = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export const ARENAS = {
  rope: {
    fixed: true, // nobody walks
    start(g) {
      g.players.forEach((p, i) => { p.x = (i - (g.players.length - 1) / 2) * 1.75; p.z = 0; p.face = 1; });
      g.w = { a: Math.PI * 0.6, v: 2.3, n: 0, ghost: 4 }; // the rope is on the ground when a = 0 (mod 2 pi); ghost: turns that do not count yet
    },
    warm: true, // already turns while the title is shown
    step(g, dt) {
      const w = g.w;
      const before = Math.floor(w.a / TAU);
      w.a += w.v * dt;
      if (Math.floor(w.a / TAU) === before) return;
      if (w.ghost) { // practice: tells you whether you would have made it
        g.ev('whip', 0);
        for (const p of g.players) g.ev(p.y < 0.42 ? 'graze' : 'clear', p.slot);
        if (g.playing && --w.ghost === 0) g.ev('real');
        return;
      }
      w.n++;
      g.ev('whip', w.n);
      for (const p of g.players) if (!p.out && p.y < 0.42) { fling(p, 0, 1, 11); g.out(p, 'trip'); }
      w.v = Math.min(11, 2.5 + w.n * 0.24) * (w.n > 5 ? 0.86 + g.rnd() * 0.3 : 1); // never quite the same rhythm twice
    },
    bot(g, p) {
      const eta = (TAU - (g.w.a % TAU)) / g.w.v;
      p.when ??= 0.2 + (g.rnd() + g.rnd() - 1) * (0.1 + g.w.n * 0.011) * g.skill;
      if (eta < p.when && p.y === 0) { p.act = true; p.when = null; }
    },
    snap: (g) => [r2(g.w.a), g.w.n, g.w.ghost],
  },

  tiles: {
    start(g) {
      // left: seconds a tile still holds once stepped on; 9 = untouched, 0 = gone. back: seconds until a hole closes again
      g.w = { left: new Float32Array(TILES.n * TILES.m).fill(9), back: new Float32Array(TILES.n * TILES.m) };
      g.players.forEach((p, i) => { p.x = ((i % 4) - 1.5) * 3.6; p.z = i < 4 ? -2.2 : 2.2; });
    },
    at(x, z) {
      const i = Math.floor(x / TILES.size + TILES.n / 2);
      const j = Math.floor(z / TILES.size + TILES.m / 2);
      return i < 0 || j < 0 || i >= TILES.n || j >= TILES.m ? -1 : j * TILES.n + i;
    },
    floor(g, x, z) {
      const k = this.at(x, z);
      return k >= 0 && g.w.left[k] > 0;
    },
    step(g, dt) {
      const { left, back } = g.w;
      const hold = Math.max(0.3, 0.95 - g.t * 0.014);
      const gone = 2.5 + g.t * 0.32; // holes close quickly at first, later hardly at all
      for (const p of g.players) {
        const k = this.at(p.x, p.z);
        if (!p.out && p.y === 0 && k >= 0 && left[k] === 9) left[k] = hold;
      }
      if (g.rnd() < dt * g.t * 0.06) { const k = Math.floor(g.rnd() * left.length); if (left[k] === 9) left[k] = 0.8; }
      for (let k = 0; k < left.length; k++) if (left[k] > 0 && left[k] < 9) { left[k] = Math.max(0, left[k] - dt); if (!left[k]) { back[k] = gone; g.ev('crack'); } } else if (left[k] === 0 && (back[k] -= dt) <= 0) left[k] = 9;
    },
    bot(g, p, dt) {
      p.wait = (p.wait ?? 0) - dt;
      if (p.wait > 0 || p.y > 0) { if (p.goal) steer(p, p.goal[0], p.goal[1], 0.15); return; }
      p.wait = 0.1 + g.rnd() * 0.2 * g.skill;
      let best = -1e9;
      let to = [0, 0];
      for (let j = 0; j < TILES.m; j++) for (let i = 0; i < TILES.n; i++) {
        const k = j * TILES.n + i;
        if (g.w.left[k] < 9) continue;
        const x = (i + 0.5 - TILES.n / 2) * TILES.size;
        const z = (j + 0.5 - TILES.m / 2) * TILES.size;
        const d = Math.hypot(x - p.x, z - p.z);
        let free = 0;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (i + a >= 0 && i + a < TILES.n && j + b >= 0 && j + b < TILES.m && g.w.left[(j + b) * TILES.n + i + a] === 9) free++;
        const rate = free * 0.7 - d * 1.4 - (d > 2.6 ? 2 : 0) + g.rnd() * g.skill;
        if (rate > best) { best = rate; to = [x, z]; }
      }
      p.goal = to;
      steer(p, to[0], to[1], 0.15);
      const ahead = this.at(p.x + p.ix * 1.1, p.z + p.iz * 1.1);
      if (Math.hypot(to[0] - p.x, to[1] - p.z) > 2 && (ahead < 0 || !g.w.left[ahead])) p.act = true;
    },
    snap: (g) => Array.from(g.w.left, (v) => (v === 9 ? 0 : v > 0 ? 1 : 2)).join(''),
  },

  sumo: {
    dash: true, // the button charges instead of jumping
    start(g) { g.w = { r: DISC.sumo }; ring(g.players, 5); },
    floor: (g, x, z) => Math.hypot(x, z) < g.w.r,
    step(g, dt) { if (g.t > 8) g.w.r = Math.max(2.2, g.w.r - dt * 0.13); },
    bot(g, p, dt) {
      p.wait = (p.wait ?? 0) - dt;
      if (p.wait > 0) return;
      p.wait = 0.1 + g.rnd() * 0.25 * g.skill;
      const me = Math.hypot(p.x, p.z);
      const foes = g.players.filter((q) => q !== p && !q.out).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      if (me > g.w.r - 1.8 || !foes.length) return steer(p, 0, 0);
      steer(p, foes[0].x, foes[0].z, 0);
      if (Math.hypot(foes[0].x - p.x, foes[0].z - p.z) < 3.2 && g.rnd() < 0.5) p.act = true;
    },
    snap: (g) => r2(g.w.r),
  },

  log: {
    warm: true,
    start(g) { g.w = { a: [Math.PI / 2 + Math.PI / g.players.length], v: [1.3], ghost: 7, t: 0 }; ring(g.players, 5.4); }, // ghost: seconds of practice; the last one while it turns solid
    floor: (_, x, z) => Math.hypot(x, z) < DISC.log,
    step(g, dt) {
      const w = g.w;
      if (w.ghost > 0) {
        if (g.playing) { const was = w.ghost; w.ghost = Math.max(0, w.ghost - dt); if (was > 1.2 && w.ghost <= 1.2) g.ev('real'); }
      } else w.t += dt;
      w.v[0] = Math.min(4.6, 1.3 + w.t * 0.055);
      if (w.t > 20 && w.a.length === 1) { w.a.push(w.a[0] + Math.PI); w.v.push(0); g.ev('second'); }
      if (w.a.length === 2) w.v[1] = -w.v[0] * 0.62; // the other way round
      w.a.forEach((_, i) => (w.a[i] += w.v[i] * dt));
      for (const p of g.players) {
        p.told = (p.told ?? 0) - dt;
        const d = Math.hypot(p.x, p.z);
        if (d < 1.6 && d > 0) { p.x *= 1.6 / d; p.z *= 1.6 / d; } // the post in the middle
        if (p.out || p.y > 0.55 || p.y < -0.3) continue;
        for (let i = 0; i < w.a.length; i++) {
          const gap = angleGap(w.a[i], Math.atan2(p.z, p.x));
          if (Math.abs(Math.sin(gap)) * d > PR * 0.55 + 0.3 || Math.cos(gap) < 0) continue;
          if (w.ghost > 0) { if (!(p.told > 0)) { p.told = 1; g.ev('graze', p.slot); } break; }
          const s = Math.sign(w.v[i]);
          const a = Math.atan2(p.z, p.x);
          p.kx = -Math.sin(a) * s * 15 + Math.cos(a) * 9;
          p.kz = Math.cos(a) * s * 15 + Math.sin(a) * 9;
          p.vy = 9;
          p.y = 0.05;
          g.out(p, 'smack');
          break;
        }
      }
    },
    bot(g, p) {
      p.ix = p.iz = 0;
      const d = Math.hypot(p.x, p.z);
      if (d > 6.4 || d < 4) steer(p, (p.x / d) * 5.4, (p.z / d) * 5.4);
      p.when ??= 0.2 + (g.rnd() + g.rnd() - 1) * (0.07 + g.t * 0.003) * g.skill;
      for (let i = 0; i < g.w.a.length; i++) {
        const gap = angleGap(Math.atan2(p.z, p.x), g.w.a[i]) * Math.sign(g.w.v[i]);
        const eta = gap / Math.abs(g.w.v[i]);
        if (gap > 0 && eta < p.when && p.y === 0) { p.act = true; p.when = null; return; }
      }
    },
    snap: (g) => ({ a: g.w.a.map(r2), gh: r2(g.w.ghost) }),
  },

  rain: {
    start(g) { g.w = { c: [], next: 0.6 }; ring(g.players, 3.4); },
    step(g, dt) {
      const w = g.w;
      keepIn(g);
      w.next -= dt;
      if (w.next <= 0) {
        w.next = 1 / Math.min(13, 1.5 + g.t * 0.24);
        const alive = g.players.filter((p) => !p.out);
        const aimed = g.rnd() < 0.4 && alive.length ? alive[Math.floor(g.rnd() * alive.length)] : null; // standing still is no plan
        w.c.push({ x: aimed?.x ?? (g.rnd() - 0.5) * (FIELD.w - 1), z: aimed?.z ?? (g.rnd() - 0.5) * (FIELD.d - 1), k: 0, big: g.rnd() < 0.15 });
      }
      for (const c of [...w.c]) {
        c.k += dt / 1.25;
        if (c.k < 1) continue;
        w.c.splice(w.c.indexOf(c), 1);
        g.ev('thud', r2(c.x), r2(c.z));
        for (const p of g.players) if (!p.out && Math.hypot(p.x - c.x, p.z - c.z) < (c.big ? 1.9 : 1.15) + PR * 0.5) { fling(p, p.x || 1, p.z, 15); g.out(p, 'bonk'); }
      }
    },
    bot(g, p) {
      let fx = -p.x * 0.05;
      let fz = -p.z * 0.08;
      for (const c of g.w.c) {
        const d = Math.hypot(p.x - c.x, p.z - c.z) || 0.01;
        const reach = (c.big ? 2.9 : 2.2) - 0.3 * g.skill;
        if (d < reach && c.k > 0.15 * g.skill) { fx += ((p.x - c.x) / d) * (reach - d) * 3; fz += ((p.z - c.z) / d) * (reach - d) * 3; }
      }
      const n = Math.hypot(fx, fz);
      p.ix = n > 0.25 ? fx / n : 0;
      p.iz = n > 0.25 ? fz / n : 0;
    },
    snap: (g) => g.w.c.map((c) => [r2(c.x), r2(c.z), r2(c.k), c.big ? 1 : 0]),
  },

  bomb: {
    start(g) { ring(g.players, 3.8); g.w = { on: null, fuse: 0, wait: 1, cool: 0 }; },
    step(g, dt) {
      const w = g.w;
      keepIn(g);
      const alive = g.players.filter((p) => !p.out);
      if (!w.on || w.on.out) {
        w.on = null;
        w.wait -= dt;
        if (w.wait <= 0 && alive.length) {
          w.on = alive[Math.floor(g.rnd() * alive.length)];
          w.fuse = 4.5 + g.rnd() * 4.5;
          w.cool = 0.6;
          g.ev('got', w.on.slot);
        }
        return;
      }
      w.fuse -= dt;
      w.cool -= dt;
      w.on.fast = 1.16;
      if (w.cool <= 0) {
        const t = alive.find((p) => p !== w.on && Math.hypot(p.x - w.on.x, p.z - w.on.z) < PR * 2 + 0.22);
        if (t) { w.on.fast = 1; w.on = t; w.cool = 0.55; g.ev('got', t.slot); }
      }
      if (w.fuse > 0) return;
      const p = w.on;
      g.ev('boom', r2(p.x), r2(p.z));
      p.fast = 1;
      p.vy = 16;
      p.y = 0.05;
      g.out(p, 'boom');
      w.on = null;
      w.wait = 0.9;
    },
    bot(g, p, dt) {
      p.wait = (p.wait ?? 0) - dt;
      if (p.wait > 0) return;
      p.wait = 0.08 + g.rnd() * 0.2 * g.skill;
      const b = g.w.on;
      if (!b) { p.ix = p.iz = 0; return; }
      if (b === p) {
        const t = g.players.filter((q) => q !== p && !q.out).sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z))[0];
        if (t) steer(p, t.x, t.z, 0);
        return;
      }
      const d = Math.hypot(p.x - b.x, p.z - b.z) || 1;
      if (d > 6) return steer(p, p.x * 0.6, p.z * 0.6);
      let best = -1e9;
      for (let i = 0; i < 12; i++) { // the direction that ends furthest from the carrier, walls included
        const a = (i / 12) * TAU;
        const x = clamp(p.x + Math.cos(a) * 2.5, -FIELD.w / 2 + PR, FIELD.w / 2 - PR);
        const z = clamp(p.z + Math.sin(a) * 2.5, -FIELD.d / 2 + PR, FIELD.d / 2 - PR);
        const rate = Math.hypot(x - b.x, z - b.z) - Math.hypot(x, z) * 0.12 + g.rnd() * 0.5 * g.skill;
        if (rate > best) { best = rate; p.ix = Math.cos(a); p.iz = Math.sin(a); }
      }
    },
    snap: (g) => [g.w.on?.slot ?? -1, r2(Math.max(0, g.w.fuse))],
  },

  colors: {
    start(g) { ring(g.players, 3); g.w = { n: 0 }; this.next(g); },
    next(g) {
      const w = g.w;
      const total = PANIC.n * PANIC.m;
      w.call = Math.floor(g.rnd() * PANIC.colors.length);
      w.map = Array.from({ length: total }, () => Math.floor(g.rnd() * PANIC.colors.length));
      const want = w.n < 4 ? 5 : w.n < 8 ? 3 : 2; // fewer and fewer safe places
      const safe = w.map.flatMap((c, i) => (c === w.call ? [i] : []));
      while (safe.length > want) w.map[safe.splice(Math.floor(g.rnd() * safe.length), 1)[0]] = (w.call + 1 + Math.floor(g.rnd() * (PANIC.colors.length - 1))) % PANIC.colors.length;
      while (safe.length < want) { const i = Math.floor(g.rnd() * total); if (w.map[i] !== w.call) { w.map[i] = w.call; safe.push(i); } }
      w.total = Math.max(1.25, 4 - w.n * 0.27);
      w.left = w.total;
      w.drop = false;
      g.ev('call', w.call);
    },
    at(x, z) {
      const i = Math.floor(x / PANIC.size + PANIC.n / 2);
      const j = Math.floor(z / PANIC.size + PANIC.m / 2);
      return i < 0 || j < 0 || i >= PANIC.n || j >= PANIC.m ? -1 : j * PANIC.n + i;
    },
    floor(g, x, z) {
      const k = this.at(x, z);
      return k >= 0 && (!g.w.drop || g.w.map[k] === g.w.call);
    },
    step(g, dt) {
      const w = g.w;
      w.left -= dt;
      if (w.left > 0) return;
      if (w.drop) { w.n++; this.next(g); } else { w.drop = true; w.left = 1.7; g.ev('drop'); }
    },
    bot(g, p, dt) {
      if (g.w.drop) { if (p.goal) steer(p, p.goal[0], p.goal[1]); return; }
      if (p.seen !== g.w.n) { p.seen = g.w.n; p.lag = 0.3 + g.rnd() * 0.75 * g.skill; p.goal = null; }
      p.lag -= dt;
      if (p.lag > 0) return;
      if (!p.goal) {
        let best = 1e9;
        g.w.map.forEach((c, i) => {
          if (c !== g.w.call) return;
          const x = ((i % PANIC.n) + 0.5 - PANIC.n / 2) * PANIC.size;
          const z = (Math.floor(i / PANIC.n) + 0.5 - PANIC.m / 2) * PANIC.size;
          const d = Math.hypot(x - p.x, z - p.z) + g.rnd() * 1.5 * g.skill;
          if (d < best) { best = d; p.goal = [x + g.rnd() - 0.5, z + g.rnd() - 0.5]; }
        });
      }
      steer(p, p.goal[0], p.goal[1]);
    },
    snap: (g) => [g.w.call, g.w.drop ? 1 : 0, r2(Math.max(0, g.w.left / (g.w.drop ? 1.7 : g.w.total))), g.w.map.join('')],
  },

  freeze: {
    fixed: true,
    race: true, // getting there counts, not only surviving
    start(g) {
      g.players.forEach((p, i) => { p.x = TRACK.from; p.z = (i - (g.players.length - 1) / 2) * 1.35; p.face = 1; p.run = 0; });
      g.w = { look: 0, left: 2.5, warn: false }; // look: 0 asleep, 1 stirring, 2 watching
    },
    step(g, dt) {
      const w = g.w;
      w.left -= dt;
      if (w.left <= 0) {
        w.look = (w.look + 1) % 3;
        w.left = w.look === 0 ? 1.1 + g.rnd() * 2.6 : w.look === 1 ? 0.4 + g.rnd() * 0.35 : 1 + g.rnd() * 1.2;
        g.ev(['snore', 'stir', 'look'][w.look]);
        w.grace = 0.16; // for reaction time and network delay
      }
      w.grace -= dt;
      for (const p of g.players) {
        if (p.out || p.home) continue;
        p.run += ((p.hold ? 3.1 : 0) - p.run) * Math.min(1, dt * (p.hold ? 5 : 11));
        p.x += p.run * dt;
        p.vx = p.run;
        if (w.look === 2 && w.grace <= 0 && p.run > 0.7) { p.vy = 14; p.kx = -17; p.y = 0.05; g.out(p, 'caught'); }
        if (p.x >= TRACK.to) { p.home = true; p.vx = 0; g.home(p); }
      }
    },
    bot(g, p, dt) {
      if (p.seen !== g.w.look) { p.seen = g.w.look; p.lag = g.rnd() * 0.34 * g.skill; }
      p.lag -= dt;
      if (p.lag <= 0) p.hold = g.w.look === 0;
    },
    snap: (g) => g.w.look,
  },
};
