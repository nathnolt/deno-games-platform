import { el } from '../../client/dom.js';
import { Hud } from '../../client/hud.js';
import { play } from '../../client/sfx.js';
import { SnapshotBuffer, lerp } from '../../shared/interp.js';
import { CELL, COLORS, G, GH, GW, MAX_SHOT, MR, WEAPONS, WH, WORLDS, WW, carve, makeWorld, meta } from './shared.js';
import { drawWeapon } from './art.js';
import { controls } from './pad.js';

// Canvas 2D: the whole island is always on screen. The ground is painted once and holes are cut out of the painting.
const PPU = 20; // pixels per world unit of the ground painting (1920 x 1080 for the whole world)
const THEMES = {
  jungle: { sky: ['#6cc8e6', '#d8f3e6'], hill: ['#a9ddd6', '#7fc6b8'], dirt: '#a86b3f', dirt2: '#8c5531', grass: '#76c843', grass2: '#4f9e31', sun: '#fff3b8', plant: 'palm' },
  canyon: { sky: ['#ff9a6b', '#ffe3a3'], hill: ['#f2a483', '#d97f73'], dirt: '#b3563a', dirt2: '#93412d', grass: '#f0b052', grass2: '#cf8436', sun: '#fff6d0', plant: 'cactus' },
  ice: { sky: ['#8fb9e8', '#eef8ff'], hill: ['#cfe2f3', '#b3cfe8'], dirt: '#6f93bb', dirt2: '#5a7da6', grass: '#ffffff', grass2: '#cfe6fa', sun: '#ffffff', plant: 'pine', bits: 'snow' },
  volcano: { sky: ['#3b1c33', '#e2583a'], hill: ['#6b2c3c', '#4d2033'], dirt: '#4b3b45', dirt2: '#392c36', grass: '#7a6470', grass2: '#5b4853', sun: '#ffb45e', plant: 'dead', bits: 'ember', sea: ['#ffb02ecc', '#ff5a1fee'] },
  moon: { sky: ['#0b0d26', '#2b2f63'], hill: ['#343a70', '#262b57'], dirt: '#9a9cb0', dirt2: '#82849a', grass: '#d9dbe8', grass2: '#b6b9cc', sun: '#6fb7ff', plant: null, bits: 'stars', sea: ['#7a5cff55', '#3a2a8fcc'] },
  cave: { sky: ['#1b1838', '#3d2f63'], hill: ['#352a5a', '#2a2149'], dirt: '#5b5480', dirt2: '#473f69', grass: '#58c3a0', grass2: '#33937a', sun: null, plant: 'crystal', bits: 'glow', sea: ['#5ce0d9aa', '#1c6f9ae6'] },
};

class MortarsView {
  constructor(ctx) {
    this.ctx = ctx;
    this.buffer = new SnapshotBuffer(75);
    this.hud = new Hud(ctx, COLORS);
    this.canvas = document.createElement('canvas');
    this.hud.root.prepend(this.canvas);
    this.g = this.canvas.getContext('2d');
    this.ground = document.createElement('canvas');
    this.ground.width = WW * PPU;
    this.ground.height = WH * PPU;
    this.bits = [];
    this.texts = [];
    this.shake = 0;
    this.trail = [];
    this.arsenal = el('div', { class: 'mo-arms hidden' });
    this.icons = WEAPONS.map((w) => { const c = document.createElement('canvas'); c.width = c.height = 64; drawWeapon(c.getContext('2d'), w.id, 32, 34, 22); return c; });
    this.wind = el('div', { class: 'mk-chip mo-wind' });
    this.hud.ui.append(this.arsenal, this.wind);
    if (!document.getElementById('mo-css')) document.head.append(el('style', { id: 'mo-css', textContent: `
      .mo-arms { position: absolute; left: 1em; top: 1em; display: flex; gap: .3em; }
      .mo-arms div { background: #16302fd9; border-radius: .6em; padding: .25em; position: relative; display: flex; align-items: center; }
      .mo-arms canvas { width: 2em; height: 2em; display: block; }
      .mo-arms div.on { background: var(--c); color: #14201f; padding-right: .8em; gap: .3em; }
      .mo-arms div.none { display: none; }
      .mo-arms i { position: absolute; right: .25em; bottom: .05em; font-style: normal; font-size: .75em; }
      .mo-arms div.on i { position: static; margin-left: .3em; }
      .mo-wind { position: absolute; left: 1.15em; top: 4em; display: flex; gap: .5em; align-items: center; }
      .mo-wind i { display: block; width: 7em; height: .55em; background: #0004; border-radius: .3em; position: relative; }
      .mo-wind i::after { content: ''; position: absolute; top: 0; bottom: 0; border-radius: .3em; background: #ffd37a; left: calc(50% + min(0%, var(--w) * 50%)); width: calc(max(var(--w), 0 - var(--w)) * 50%); }` }));
    this.resizer = new ResizeObserver(() => this.#resize());
    this.resizer.observe(this.hud.root);
    this.#resize();
    if (ctx.me.slot >= 0) this.#input();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.#frame);
  }

  #input() {
    const mine = () => this.s?.turn === this.ctx.me.slot && (this.s.ph === 'turn' || this.s.ph === 'retreat');
    const can = () => mine() && this.s.ph === 'turn';
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    const pull = controls(this.hud.root, this.ctx.sendInput, () => can() && !this.s.cu, !touch); // with a cross a click means: there
    // weapons with a cross: it follows the mouse, a click fires
    const point = (e) => {
      const cu = this.s?.cu;
      if (!cu || !can() || !this.k) return;
      const r = this.canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) * this.dpr - this.ox) / this.k;
      const y = WH - ((e.clientY - r.top) * this.dpr - this.oy) / this.k;
      this.ctx.sendInput({ cursor: [x - cu[0], y - cu[1]] });
    };
    const click = () => { if (this.s?.cu && can()) this.ctx.sendInput({ fire: 1 }); };
    this.hud.root.addEventListener('pointermove', point);
    this.hud.root.addEventListener('click', click);
    const off = () => { pull(); this.hud.root.removeEventListener('pointermove', point); this.hud.root.removeEventListener('click', click); };
    const held = new Set();
    let sent = 0;
    const walk = () => {
      const v = (held.has('ArrowRight') || held.has('KeyD') ? 1 : 0) - (held.has('ArrowLeft') || held.has('KeyA') ? 1 : 0);
      if (v !== sent) { sent = v; this.ctx.sendInput({ move: v }); }
    };
    const key = (e) => {
      if (e.target.closest?.('input, select, textarea')) return;
      const down = e.type === 'keydown';
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) { if (down) held.add(e.code); else held.delete(e.code); walk(); } else if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { if (!e.repeat) this.ctx.sendInput({ jump: down ? 1 : 0 }); } else if (e.code === 'KeyQ' || e.code === 'KeyE') { if (down && !e.repeat) this.ctx.sendInput({ weapon: 1 }); } else if (/^(Digit|Numpad)[0-9]$/.test(e.code)) { if (down) this.ctx.sendInput({ w: (Number(e.code.at(-1)) + 9) % 10 }); } else if (e.code === 'KeyF' || e.code === 'Enter') { if (!e.repeat) this.ctx.sendInput({ fire: down ? 1 : 0 }); } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    this.off = () => { off(); window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); };
    this.hints = touch ? 'left: walk, right: pull to fire' : 'A D walk, Space jumps, 1 to 0 or Q weapon, pull back with the mouse and let go';
  }

  onRoom(room) { this.hud.setNames(room); }

  onSnapshot(s) {
    if (!this.map) this.#paint(s);
    while (this.cut < s.cr.length) this.#cut(s.cr[this.cut++]);
    this.s = s;
    this.buffer.push(s);
    for (const e of s.ev) setTimeout(() => !this.gone && this.#event(e, s), 75);
    const hp = {};
    for (const m of s.k) if (m) hp[m[0]] = (hp[m[0]] ?? 0) + m[3];
    this.slots ??= [...new Set(s.k.filter(Boolean).map((m) => m[0]))].sort((a, b) => a - b);
    this.hud.setPlayers(this.slots.map((slot) => ({ slot, value: hp[slot] ? `${hp[slot]}` : 'out', on: slot === s.turn && s.ph !== 'over', off: !hp[slot] })));
    const live = s.ph === 'turn' || s.ph === 'retreat';
    this.hud.setTurn(live ? s.turn : -1, { hint: s.ph === 'retreat' ? 'run for cover' : s.di ? 'digging' : s.fl ? `flying ${Math.ceil(s.fl)}` : (s.turn === this.ctx.me.slot && this.hints) || WEAPONS[s.w].tip, power: s.pw, clock: s.tl });
    this.wind.style.setProperty('--w', String(Math.max(-1, Math.min(1, s.wd / 13))));
    const key = `${s.turn}|${s.w}|${s.am}|${live}`;
    if (key !== this.armsKey) {
      this.armsKey = key;
      this.arsenal.classList.toggle('hidden', !live);
      this.arsenal.style.setProperty('--c', this.hud.color(s.turn));
      this.arsenal.replaceChildren(...WEAPONS.map((w, i) => el('div', { class: i === s.w ? 'on' : s.am[i] === 0 ? 'none' : '' }, this.icons[i], i === s.w ? w.name : '', s.am[i] > 0 ? el('i', {}, String(s.am[i])) : '')));
    }
    if (!this.wind.childElementCount) this.wind.append('Wind', el('i'));
  }

  // ── the ground ──
  #paint({ seed, wo }) {
    this.world = WORLDS.find((w) => w.id === wo);
    this.map = makeWorld(seed, this.world.shape);
    this.theme = THEMES[wo];
    this.hud.banner(this.world.name, '', '#ffd37a', 2600);
    if (this.world.air === 0) this.wind.classList.add('hidden');
    this.cut = 0;
    const T = this.theme;
    // Blur the cells, scale them up smoothly and cut at half height: round shapes from square cells.
    const W = this.ground.width;
    const H = this.ground.height;
    const small = document.createElement('canvas');
    small.width = GW;
    small.height = GH;
    const sg = small.getContext('2d');
    const img = sg.createImageData(GW, GH);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      let sum = 0;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) sum += this.map[Math.max(0, Math.min(GH - 1, j + b)) * GW + Math.max(0, Math.min(GW - 1, i + a))];
      img.data[((GH - 1 - j) * GW + i) * 4 + 3] = (sum / 25) * 255;
    }
    sg.putImageData(img, 0, 0);
    const mask = document.createElement('canvas');
    mask.width = W;
    mask.height = H;
    const mg = mask.getContext('2d', { willReadFrequently: true });
    mg.imageSmoothingQuality = 'high';
    mg.drawImage(small, 0, 0, W, H);
    const px = mg.getImageData(0, 0, W, H);
    for (let i = 3; i < px.data.length; i += 4) px.data[i] = Math.max(0, Math.min(255, (px.data[i] - 108) * 7));
    mg.putImageData(px, 0, 0);
    const shape = (dy, color) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const x = c.getContext('2d');
      x.drawImage(mask, 0, dy);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = color;
      x.fillRect(0, 0, W, H);
      return c;
    };
    const g = this.ground.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.drawImage(shape(0, T.dirt), 0, 0);
    g.globalCompositeOperation = 'source-atop';
    let r = seed + 1;
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 420; i++) { // stones in the earth
      g.fillStyle = rnd() < 0.6 ? T.dirt2 : '#ffffff18';
      g.beginPath();
      g.ellipse(rnd() * W, rnd() * H, 5 + rnd() * 22, 4 + rnd() * 10, rnd() * 3, 0, 7);
      g.fill();
    }
    // grass wherever there is air above: the shape minus itself moved down
    const grass = (thick, color) => {
      const c = shape(0, color);
      const x = c.getContext('2d');
      x.globalCompositeOperation = 'destination-out';
      x.drawImage(shape(thick, '#000'), 0, 0);
      g.drawImage(c, 0, 0);
    };
    grass(19, T.grass2);
    grass(12, T.grass);
    g.globalCompositeOperation = 'source-over';
    this.plants = [];
    for (let k = 0; k < 11; k++) {
      const x = 9 + rnd() * (WW - 18);
      let y = WH - 14;
      while (y > 6 && this.map[Math.floor(y / CELL) * GW + Math.floor(x / CELL)]) y -= CELL;
      while (y > 6 && !this.map[Math.floor(y / CELL) * GW + Math.floor(x / CELL)]) y -= CELL;
      if (y > 7) this.plants.push({ x, y, h: 3.4 + rnd() * 3, lean: rnd() - 0.5, c: rnd() });
    }
  }

  #cut([x, y, r]) {
    carve(this.map, x, y, r);
    const g = this.ground.getContext('2d');
    const px = x * PPU;
    const py = (WH - y) * PPU;
    g.globalCompositeOperation = 'source-atop'; // scorched rim, then the hole
    g.fillStyle = '#2b1a1488';
    g.beginPath();
    g.arc(px, py, r * PPU + 9, 0, 7);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    g.beginPath();
    g.arc(px, py, r * PPU, 0, 7);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    this.plants = this.plants.filter((p) => Math.hypot(p.x - x, p.y - y) > r + 0.4);
  }

  // ── what happens ──
  #event([kind, a, b, c, d], s) {
    const { hud } = this;
    switch (kind) {
      case 'turn': play('turn'); hud.banner(hud.name(a), '', hud.color(a), 1100); this.trail = []; break;
      case 'weapon': play('move'); break;
      case 'jump': play('jump'); break;
      case 'fire': play('fire'); this.trail = []; break;
      case 'bounce': play('wall', 0.6); break;
      case 'plop': play('splash'); this.#puff(a, s.wa, ['#ffffff', '#bff1ff'], 12, 9); break;
      case 'boom':
        play('boom');
        this.shake = Math.min(1, this.shake + c / 5);
        this.#puff(a, b, ['#fff1b8', '#ff9f2e', '#ff5a4f', '#5b4a42'], 34, 17, 0.55);
        this.#puff(a, b, [this.theme.dirt, this.theme.dirt2, this.theme.grass], 22, 21, 0.35);
        this.flash = { x: a, y: b, r: c, t: performance.now() };
        break;
      case 'hurt': this.texts.push({ x: a, y: b + 2, s: `-${c}`, t: performance.now() }); break;
      case 'ghost': play('out'); this.#puff(a, b, [hud.color(c), '#ffffff'], 26, 12, 0.4); hud.banner(`${hud.name(c)} lost a monkey`, '', hud.color(c), 1300); break;
      case 'splash': play('splash'); this.#puff(a, s.wa, ['#ffffff', '#bff1ff', '#2fb3c4'], 26, 15, 0.4); hud.banner('Splash!', hud.name(b), hud.color(b), 1300); break;
      case 'ray': play('hit', 1); play('crack'); this.ray = { p: [a, b, c, d], t: performance.now() }; break;
      case 'swing': play('whip', 1); this.swing = performance.now(); break;
      case 'bump': play('boing'); this.shake = 0.5; break;
      case 'poof': play('cup'); this.#puff(a, b, ['#ff9f2e', '#ffd23f', '#ffffff'], 24, 11, 0.35); break;
      case 'no': play('out'); break;
      case 'dig': play('snore'); break;
      case 'fly': play('whip', 0.7); break;
      case 'parrots': play('alarm'); this.flock = { x: a, t: performance.now() }; break;
      case 'crate': play('join'); break;
      case 'gift': play('cup'); this.#puff(a, b, ['#ffd23f', '#ffffff', hud.color(d)], 18, 9, 0.3); this.texts.push({ x: a, y: b + 2.4, s: c < 0 ? '+35' : WEAPONS[c].name, t: performance.now() }); break;
      case 'tide': hud.banner(this.world.fluid === 'lava' ? 'The lava is rising' : this.world.fluid === 'void' ? 'The void is rising' : 'The water is rising', '', '#bff1ff', 1300); break;
      case 'win': if (a >= 0) hud.banner(`${hud.name(a)} wins!`, '', hud.color(a), 0); else hud.banner('Nobody left', '', '#fff6e0', 0); play('win'); break;
    }
  }

  #puff(x, y, colors, n, speed, size = 0.3) {
    for (let i = 0; i < n && this.bits.length < 260; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * Math.random();
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + speed * 0.4, r: size * (0.5 + Math.random()), life: 0.5 + Math.random() * 0.7, c: colors[i % colors.length] });
    }
  }

  onEnd() { this.hud.setTurn(-1); }

  #resize() {
    const { width, height } = this.hud.root.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    // fill the screen; the island keeps its shape, extra space becomes sky or sea
    this.k = Math.min(this.canvas.width / WW, this.canvas.height / WH);
    this.ox = (this.canvas.width - WW * this.k) / 2;
    this.oy = this.canvas.height - WH * this.k;
    this.dpr = dpr;
  }

  // ── drawing (world units, y up) ──
  #frame = (now) => {
    this.raf = requestAnimationFrame(this.#frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const smp = this.buffer.sample();
    if (!smp || !this.map) return;
    const { a, b, alpha } = smp;
    const t = now / 1000;
    const { g, k, theme: T } = this;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, ch);
    sky.addColorStop(0, T.sky[0]);
    sky.addColorStop(1, T.sky[1]);
    g.fillStyle = sky;
    g.fillRect(0, 0, cw, ch);
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const sx = (Math.random() - 0.5) * this.shake * k * 0.9;
    const sy = (Math.random() - 0.5) * this.shake * k * 0.9;
    g.setTransform(k, 0, 0, -k, this.ox + sx, this.oy + WH * k + sy);
    const left = -this.ox / k;
    const width = cw / k;
    // sun, clouds, far hills
    if (T.bits === 'stars') { g.fillStyle = '#ffffff'; for (let i = 0; i < 70; i++) { g.globalAlpha = 0.35 + 0.35 * Math.sin(t * 1.3 + i); this.#circle(left + ((i * 37.7) % width), 14 + ((i * 23.3) % 42), 0.09 + (i % 4) * 0.05); } g.globalAlpha = 1; }
    if (T.sun) { g.fillStyle = T.sun; this.#circle(76, 44, T.bits === 'stars' ? 5.4 : 4.2); if (T.bits === 'stars') { g.fillStyle = '#7fd88a'; this.#oval(74.6, 45.4, 2, 1.3, 0.5); this.#oval(77.8, 42.4, 1.6, 1, -0.4); } }
    g.fillStyle = '#ffffff70';
    for (let i = 0; i < (this.world.air === 0 ? 0 : 6); i++) {
      const x = ((i * 23 + t * (0.5 + b.wd * 0.16) + 500) % (width + 24)) + left - 12;
      const y = 38 + ((i * 17) % 13);
      g.beginPath();
      g.ellipse(x, y, 5, 1.1, 0, 0, 7);
      g.ellipse(x + 1.5, y + 1, 2.6, 1.5, 0, 0, 7);
      g.fill();
    }
    for (const [j, c] of T.hill.entries()) {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(left, 0);
      for (let x = left; x <= left + width + 2; x += 2) g.lineTo(x, 15 - j * 5 + Math.sin(x * 0.11 + j * 2 + b.seed) * 4 + Math.sin(x * 0.047 + j) * 5);
      g.lineTo(left + width + 2, 0);
      g.fill();
    }
    for (const p of this.plants) this.#plant(p, t);
    // the ground (its picture is upside down for this coordinate system)
    g.save();
    g.scale(1, -1);
    g.drawImage(this.ground, 0, -WH, WW, WH);
    g.restore();

    // monkeys
    const spots = new Map(); // where each player's name goes: over the active monkey, or the first one
    b.k.forEach((m, i) => {
      if (!m) return;
      const o = a.k[i] || m;
      const x = lerp(o[1], m[1], alpha);
      const y = lerp(o[2], m[2], alpha);
      const active = i === b.m && (b.ph === 'turn' || b.ph === 'retreat');
      this.#monkey(x, y, m, active ? b : null, t, Math.abs(m[1] - o[1]) > 0.02 && !(m[5] & 1));
      // health
      g.fillStyle = '#16302fcc';
      g.fillRect(x - 1.5, y + 2.5, 3, 0.55);
      g.fillStyle = m[3] > 50 ? '#7ef05a' : m[3] > 25 ? '#ffd23f' : '#ff5a4f';
      g.fillRect(x - 1.42, y + 2.58, 2.84 * Math.min(1, m[3] / 150), 0.34);
      if (active) {
        g.fillStyle = COLORS[m[0]];
        const h = y + 6.6 + Math.sin(t * 6) * 0.35;
        g.beginPath(); g.moveTo(x, h - 1); g.lineTo(x - 0.9, h + 0.5); g.lineTo(x + 0.9, h + 0.5); g.fill();
      }
      if (active || !spots.has(m[0])) spots.set(m[0], [x, y + 3.2]);
    });
    for (const slot of this.slots ?? []) {
      const p = spots.get(slot);
      if (p) this.hud.tag(slot, (this.ox + p[0] * k) / this.dpr, (this.oy + (WH - p[1]) * k) / this.dpr); else this.hud.tag(slot, 0, 0, null);
    }

    // aiming: a needle that stays, and the start of the flight while there is power (without wind: judging that is the fun)
    const me = b.k[b.m];
    if (b.a !== null && me && b.ph === 'turn') {
      const w = WEAPONS[b.w];
      const cos = Math.cos(b.a);
      const sin = -Math.sin(b.a);
      const from = [me[1] + cos * (MR + 0.5), me[2] + 0.3 + sin * (MR + 0.5)];
      if (w.use === 'power' && b.pw !== null) {
        const v = MAX_SHOT * b.pw * (0.6 + 0.4 * this.world.gravity);
        let [x, y] = from;
        const vx = cos * v;
        let vy = sin * v;
        for (let i = 0; i < 13; i++) {
          g.fillStyle = `hsla(${115 - b.pw * 115}, 100%, 60%, ${1 - i / 15})`;
          this.#circle(x, y, 0.5 - i * 0.02);
          for (let j = 0; j < 4; j++) { vy -= G * this.world.gravity * 0.0125; x += vx * 0.0125; y += vy * 0.0125; }
        }
      } else if (w.use === 'power' || w.use === 'aim') {
        const far = w.id === 'nuts' ? 26 : w.id === 'club' ? 3.4 : 9;
        g.strokeStyle = '#ffffffd0';
        g.lineWidth = 0.28;
        g.setLineDash([0.9, 0.7]);
        g.beginPath(); g.moveTo(from[0], from[1]); g.lineTo(from[0] + cos * far, from[1] + sin * far); g.stroke();
        g.setLineDash([]);
        this.#cross(from[0] + cos * far, from[1] + sin * far, 0.8, '#ffffff', t);
      }
    }
    if (b.cu) {
      const q = a.cu ?? b.cu;
      this.#cross(lerp(q[0], b.cu[0], alpha), lerp(q[1], b.cu[1], alpha), 1.7, COLORS[b.turn] ?? '#fff', t);
      if (WEAPONS[b.w].id === 'parrots') { g.strokeStyle = '#ffffff80'; g.lineWidth = 0.2; g.setLineDash([1, 1]); g.beginPath(); g.moveTo(b.cu[0], WH + 5); g.lineTo(b.cu[0], this.level ?? 0); g.stroke(); g.setLineDash([]); }
    }
    for (const c of b.c) this.#crate(c, t);
    if (this.ray) {
      const q = (now - this.ray.t) / 220;
      if (q > 1) this.ray = null;
      else { g.strokeStyle = `rgba(255,236,170,${1 - q})`; g.lineWidth = 0.35 * (1 - q) + 0.08; g.beginPath(); g.moveTo(this.ray.p[0], this.ray.p[1]); g.lineTo(this.ray.p[2], this.ray.p[3]); g.stroke(); }
    }
    if (this.flock) {
      const q = (now - this.flock.t) / 1700;
      if (q > 1) this.flock = null;
      else for (let i = 0; i < 5; i++) this.#parrot(this.flock.x - 40 + q * 80 - i * 3.4, 47 + (i % 2) * 2.4 + Math.sin(t * 5 + i), i, t);
    }
    // things in the air
    b.s.forEach((s, i) => {
      const o = a.s.length === b.s.length ? a.s[i] : s;
      const x = lerp(o[1], s[1], alpha);
      const y = lerp(o[2], s[2], alpha);
      this.trail.push([x, y, now]);
      g.save();
      g.translate(x, y);
      const id = WEAPONS[s[0]].id;
      if (id !== 'bees' && id !== 'durian') g.rotate(-t * 7 * Math.sign(s[1] - o[1] || 1));
      g.scale(1, -1);
      drawWeapon(g, id === 'parrots' ? 'coconut' : id, 0, 0, s[3] ? 0.62 : id === 'melon' ? 1.05 : id === 'durian' ? 1.15 : 0.85, t);
      g.restore();
      if (WEAPONS[s[0]].fuse) this.#text(String(s[4]), x, y + 1.8, 1.6, '#fff');
    });
    this.trail = this.trail.filter((p) => now - p[2] < 500);
    for (const [x, y, at] of this.trail) { const q = 1 - (now - at) / 500; g.fillStyle = `rgba(255,255,255,${q * 0.5})`; this.#circle(x, y, 0.28 * q + 0.05); }
    if (this.flash) {
      const q = (now - this.flash.t) / 260;
      if (q > 1) this.flash = null;
      else { g.fillStyle = `rgba(255,244,196,${1 - q})`; this.#circle(this.flash.x, this.flash.y, this.flash.r * (0.6 + q * 0.7)); }
    }
    this.bits = this.bits.filter((p) => {
      p.life -= dt;
      p.vy -= 26 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      g.fillStyle = p.c;
      g.globalAlpha = Math.min(1, p.life * 3);
      this.#circle(p.x, p.y, p.r);
      return p.life > 0;
    });
    g.globalAlpha = 1;
    // the sea in front
    this.level = lerp(this.level ?? b.wa, b.wa, 1 - Math.exp(-dt * 1.6));
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (T.sea ?? ['#5cd0dbaa', '#1f93b0e6'])[j];
      g.beginPath();
      g.moveTo(left, -8);
      for (let x = left; x <= left + width + 1; x += 1) g.lineTo(x, this.level + 0.3 - j * 0.75 + Math.sin(x * 0.55 + t * (1.5 + j) + j * 2) * 0.3);
      g.lineTo(left + width + 1, -8);
      g.fill();
    }
    this.#weather(T, t, left, width);
    this.texts = this.texts.filter((p) => {
      const q = (now - p.t) / 1300;
      if (q < 1) { g.globalAlpha = Math.min(1, 3 - q * 3); this.#text(p.s, p.x, p.y + q * 4, 2.1, '#ffef9a'); }
      return q < 1;
    });
    g.globalAlpha = 1;
  };

  #circle(x, y, r) { this.g.beginPath(); this.g.arc(x, y, Math.max(0.01, r), 0, 7); this.g.fill(); }
  #oval(x, y, rx, ry, rot = 0) { this.g.beginPath(); this.g.ellipse(x, y, rx, ry, rot, 0, 7); this.g.fill(); }
  #text(s, x, y, size, color) {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.scale(1, -1);
    g.font = `800 ${size}px Grandstander, sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = size * 0.22;
    g.lineJoin = 'round';
    g.strokeStyle = '#16302f';
    g.strokeText(s, 0, 0);
    g.fillStyle = color;
    g.fillText(s, 0, 0);
    g.restore();
  }

  #cross(x, y, r, color, t) {
    const { g } = this;
    for (const [w, c] of [[0.55, '#16302f'], [0.28, color]]) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.arc(x, y, r * (1 + Math.sin(t * 6) * 0.07), 0, 7);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + a * r * 0.5, y + b * r * 0.5); g.lineTo(x + a * r * 1.45, y + b * r * 1.45); }
      g.stroke();
    }
  }

  #crate([x, y, air, life], t) {
    const { g } = this;
    const sway = air ? Math.sin(t * 2.4 + x) * 0.12 : 0;
    g.save();
    g.translate(x, y);
    g.rotate(sway);
    if (air) { // a parachute made of a leaf
      g.fillStyle = '#ffd23f';
      g.beginPath(); g.arc(0, 3.6, 2.4, 0, Math.PI); g.fill();
      g.fillStyle = '#ff5d73';
      g.beginPath(); g.moveTo(-0.8, 3.6); g.quadraticCurveTo(0, 8.4, 0.8, 3.6); g.fill();
      g.strokeStyle = '#fff6e0'; g.lineWidth = 0.12;
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 2.3, 3.6); g.lineTo(s * 0.7, 0.9); g.stroke(); }
    }
    g.fillStyle = life ? '#fff6e0' : '#c98a4b';
    g.fillRect(-1.05, -1.05, 2.1, 2.1);
    g.strokeStyle = life ? '#e2392f' : '#7a4a26';
    g.lineWidth = 0.22;
    g.strokeRect(-0.95, -0.95, 1.9, 1.9);
    if (life) { g.fillStyle = '#e2392f'; g.fillRect(-0.2, -0.65, 0.4, 1.3); g.fillRect(-0.65, -0.2, 1.3, 0.4); } else { g.beginPath(); g.moveTo(-0.9, -0.9); g.lineTo(0.9, 0.9); g.moveTo(0.9, -0.9); g.lineTo(-0.9, 0.9); g.stroke(); }
    g.restore();
  }

  #parrot(x, y, i, t) {
    const { g } = this;
    const c = ['#ff5a4f', '#3d9bff', '#3ecf6b', '#ffc93c', '#b06bff'][i];
    const flap = Math.sin(t * 22 + i) * 1.1;
    g.fillStyle = c;
    this.#oval(x, y, 1.3, 0.7);
    g.beginPath(); g.moveTo(x - 1, y); g.lineTo(x - 2.7, y - 0.5); g.lineTo(x - 2.5, y + 0.4); g.fill();
    this.#circle(x + 1.2, y + 0.5, 0.62);
    g.fillStyle = '#fff6e0';
    this.#circle(x + 1.35, y + 0.65, 0.24);
    g.fillStyle = '#14201f';
    this.#circle(x + 1.4, y + 0.65, 0.11);
    g.fillStyle = '#ff9f2e';
    g.beginPath(); g.moveTo(x + 1.7, y + 0.7); g.lineTo(x + 2.35, y + 0.3); g.lineTo(x + 1.65, y + 0.1); g.fill();
    g.fillStyle = '#ffffffb0';
    g.beginPath(); g.moveTo(x + 0.5, y + 0.2); g.lineTo(x - 0.8, y + 0.2); g.lineTo(x - 0.6, y + 0.4 + flap * 1.5); g.fill();
  }

  /** Snow, embers, glowing dust. */
  #weather(T, t, left, width) {
    if (!T.bits || T.bits === 'stars') return;
    const { g } = this;
    const up = T.bits !== 'snow';
    g.fillStyle = { snow: '#ffffff', ember: '#ffb02e', glow: '#8ff5dc' }[T.bits];
    for (let i = 0; i < 46; i++) {
      const v = 1.5 + (i % 5);
      const y = ((i * 17.3 + t * v * (up ? 1 : -1.6)) % 56 + 56) % 56;
      const x = left + (((i * 29.7 + Math.sin(t * 0.7 + i) * 2 + t * (this.s?.wd ?? 0) * 0.5) % width) + width) % width;
      g.globalAlpha = up ? 0.65 * (1 - y / 56) * (0.6 + 0.4 * Math.sin(t * 3 + i)) : 0.8;
      this.#circle(x, y, 0.13 + (i % 3) * 0.07);
    }
    g.globalAlpha = 1;
  }

  #plant(p, t) {
    const { g, theme: { plant } } = this;
    const { x, y, h, lean, c } = p;
    if (plant === 'palm') return this.#palm(p, t);
    g.lineCap = 'round';
    if (plant === 'cactus') {
      g.strokeStyle = '#4f8f4a';
      g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(x, y - 0.3); g.lineTo(x, y + h * 0.75); g.stroke();
      g.lineWidth = 0.75;
      for (const s of [-1, 1]) { const at = y + h * (s > 0 ? 0.3 : 0.4); g.beginPath(); g.moveTo(x, at); g.quadraticCurveTo(x + s * 1.3, at, x + s * 1.3, at + h * 0.27); g.stroke(); }
    } else if (plant === 'pine') {
      g.fillStyle = '#7a5233';
      g.fillRect(x - 0.2, y - 0.4, 0.4, 1.4);
      for (let i = 0; i < 3; i++) { const b = y + 0.7 + i * h * 0.24; const w = 1.7 - i * 0.42; g.fillStyle = '#3c7f6d'; g.beginPath(); g.moveTo(x - w, b); g.lineTo(x + w, b); g.lineTo(x, b + h * 0.42); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(x - w * 0.45, b + h * 0.23); g.lineTo(x + w * 0.45, b + h * 0.23); g.lineTo(x, b + h * 0.42); g.fill(); }
    } else if (plant === 'dead') {
      g.strokeStyle = '#2b2029';
      g.lineWidth = 0.42;
      g.beginPath(); g.moveTo(x, y - 0.3); g.lineTo(x + lean, y + h * 0.8);
      for (const [k, s] of [[0.4, 1], [0.55, -1], [0.7, 1]]) { g.moveTo(x + lean * k, y + h * 0.8 * k); g.lineTo(x + lean * k + s * 1.4, y + h * 0.8 * k + 1.2); }
      g.stroke();
    } else if (plant === 'crystal') {
      for (const [dx, k, w] of [[-0.8, 0.45, 0.5], [0.75, 0.55, 0.5], [0, 0.85, 0.7]]) {
        const top = h * k * 0.8;
        g.fillStyle = ['#7ee8e0', '#c79bff', '#ff9ed2'][Math.floor(c * 3)];
        g.globalAlpha = 0.75 + Math.sin(t * 1.6 + x) * 0.2;
        g.beginPath(); g.moveTo(x + dx - w, y - 0.3); g.lineTo(x + dx * 1.5 - w * 0.7, y + top * 0.75); g.lineTo(x + dx * 1.7, y + top); g.lineTo(x + dx * 1.5 + w * 0.7, y + top * 0.7); g.lineTo(x + dx + w, y - 0.3); g.fill();
        g.fillStyle = '#ffffff55';
        g.beginPath(); g.moveTo(x + dx, y - 0.3); g.lineTo(x + dx * 1.7, y + top); g.lineTo(x + dx * 1.5 + w * 0.7, y + top * 0.7); g.lineTo(x + dx + w, y - 0.3); g.fill();
      }
      g.globalAlpha = 1;
    }
  }

  #palm({ x, y, h, lean }, t) {
    const { g } = this;
    const sway = Math.sin(t * 1.1 + x) * 0.15 + (this.s?.wd ?? 0) * 0.03;
    const tx = x + lean * 2 + sway;
    g.strokeStyle = '#9a6b42';
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(x, y - 0.3);
    g.quadraticCurveTo(x + lean * 0.4, y + h * 0.6, tx, y + h);
    g.stroke();
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI - 0.0;
      g.strokeStyle = i % 2 ? '#3f9b45' : '#5cb84f';
      g.lineWidth = 0.55;
      g.beginPath();
      g.moveTo(tx, y + h);
      g.quadraticCurveTo(tx + Math.cos(a) * 1.7, y + h + 1.1 + Math.sin(a) * 0.7, tx + Math.cos(a) * 3 + sway, y + h - 0.7 + Math.sin(a) * 1.5);
      g.stroke();
    }
  }

  #monkey(x, y, [slot, , , , faceDir, flags], active, t, walking) {
    const air = flags & 1;
    const { g } = this;
    const c = COLORS[slot];
    g.save();
    g.translate(x, y);
    if (flags & 2) g.rotate(-faceDir * ((t * 11) % 6.28) * -1); // a high jump is a somersault
    g.scale(faceDir * MR, MR);
    const w = walking ? Math.sin(t * 16) : 0;
    g.strokeStyle = c; // tail
    g.lineWidth = 0.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-0.5, -0.4);
    g.quadraticCurveTo(-1.6, -0.5, -1.4, 0.4 + Math.sin(t * 3 + x) * 0.2);
    g.stroke();
    g.fillStyle = '#f0c48e'; // feet
    this.#oval(-0.3 + w * 0.3, -0.88 + (air ? -0.1 : Math.max(0, w) * 0.2), 0.32, 0.17);
    this.#oval(0.36 - w * 0.3, -0.88 + (air ? 0.15 : Math.max(0, -w) * 0.2), 0.32, 0.17);
    g.fillStyle = c;
    this.#oval(0, -0.38, 0.58, 0.55);
    g.fillStyle = '#ffd9a8';
    this.#oval(0.14, -0.4, 0.36, 0.38);
    g.fillStyle = c; // head
    this.#circle(-0.72, 0.5, 0.33);
    this.#circle(0, 0.45, 0.78);
    g.fillStyle = '#ffd9a8';
    this.#circle(-0.72, 0.5, 0.19);
    this.#oval(0.3, 0.55, 0.46, 0.42);
    this.#oval(0.36, 0.2, 0.52, 0.33);
    g.fillStyle = '#1d1512';
    const blink = (t * 0.7 + x) % 3 < 0.09 ? 0.03 : 0.15;
    this.#oval(0.14, 0.6, 0.09, blink);
    this.#oval(0.54, 0.6, 0.09, blink);
    this.#oval(0.42, 0.13, 0.2, 0.05);
    if (active?.fl) { // the propeller hat
      g.fillStyle = '#e2392f'; this.#oval(0, 1.12, 0.5, 0.26);
      g.fillStyle = '#ffd23f'; g.fillRect(-0.05, 1.3, 0.1, 0.35);
      g.fillStyle = '#ffffffd0'; this.#oval(0, 1.66, 1.15 * Math.abs(Math.cos(t * 30)) + 0.12, 0.1);
    }
    if (active && active.ph === 'turn') { // the weapon in hand, pointing where it will go
      const w = WEAPONS[active.w];
      const ang = active.a !== null && w.use !== 'target' ? -active.a : faceDir > 0 ? 0.5 : Math.PI - 0.5;
      g.scale(faceDir, 1);
      g.rotate(ang);
      g.strokeStyle = c;
      g.lineWidth = 0.27;
      const since = (performance.now() - (this.swing ?? -1e9)) / 260;
      if (w.id === 'club' && since < 1) g.rotate((0.5 - since) * 2.6 * faceDir);
      const pull = active.pw ? active.pw * 0.5 : 0;
      g.beginPath(); g.moveTo(0, -0.1); g.lineTo(0.95 - pull, 0); g.stroke();
      g.translate(1.3 - pull, 0);
      if (w.id === 'nuts' || w.id === 'club' || w.id === 'mole') g.scale(1, Math.cos(ang) < 0 ? 1 : -1); // these have an upper side
      else { g.rotate(-ang); g.scale(1, -1); }
      drawWeapon(g, w.id, w.id === 'club' ? 0.7 : 0, 0, w.id === 'club' ? 0.95 : 0.62, t);
    }
    g.restore();
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.resizer.disconnect();
    this.off?.();
    this.hud.dispose();
  }
}

/** @type {import('../../shared/contracts.js').ClientGame} */
export const mortars = { meta, mount: (ctx) => new MortarsView(ctx) };
