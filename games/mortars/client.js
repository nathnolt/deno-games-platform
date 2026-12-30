import { el } from '../../client/dom.js';
import { Hud } from '../../client/hud.js';
import { play } from '../../client/sfx.js';
import { SnapshotBuffer, lerp } from '../../shared/interp.js';
import { CELL, COLORS, G, GH, GW, MAX_SHOT, MR, WEAPONS, WH, WW, carve, makeIsland, meta } from './shared.js';
import { controls } from './pad.js';

// Canvas 2D: the whole island is always on screen. The ground is painted once and holes are cut out of the painting.
const PPU = 20; // pixels per world unit of the ground painting (1920 x 1080 for the whole world)
const THEMES = [
  { sky: ['#6cc8e6', '#d8f3e6'], hill: ['#a9ddd6', '#7fc6b8'], dirt: '#a86b3f', dirt2: '#8c5531', grass: '#76c843', grass2: '#4f9e31', sun: '#fff3b8' },
  { sky: ['#ff9a6b', '#ffe3a3'], hill: ['#f2a483', '#d97f73'], dirt: '#8a4f4a', dirt2: '#6e3b3b', grass: '#e8b83a', grass2: '#bd8420', sun: '#fff6d0' },
  { sky: ['#3a4f9a', '#c391c9'], hill: ['#7e74b5', '#5a5596'], dirt: '#5b5480', dirt2: '#473f69', grass: '#58c3a0', grass2: '#33937a', sun: '#fdf2e0' },
];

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
    this.wind = el('div', { class: 'mk-chip mo-wind' });
    this.hud.ui.append(this.arsenal, this.wind);
    if (!document.getElementById('mo-css')) document.head.append(el('style', { id: 'mo-css', textContent: `
      .mo-arms { position: absolute; left: 1em; top: 1em; display: flex; gap: .35em; }
      .mo-arms div { background: #16302fd9; border-radius: .6em; padding: .4em .7em .28em; font-weight: 500; }
      .mo-arms div.on { background: var(--c); color: #14201f; font-weight: 800; }
      .mo-arms div.none { opacity: .4; }
      .mo-wind { position: absolute; left: 50%; top: 1em; transform: translateX(-50%); display: flex; gap: .5em; align-items: center; }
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
    const off = controls(this.hud.root, this.ctx.sendInput, can, !touch);
    const held = new Set();
    let sent = 0;
    const walk = () => {
      const v = (held.has('ArrowRight') || held.has('KeyD') ? 1 : 0) - (held.has('ArrowLeft') || held.has('KeyA') ? 1 : 0);
      if (v !== sent) { sent = v; this.ctx.sendInput({ move: v }); }
    };
    const key = (e) => {
      if (e.target.closest?.('input, select, textarea')) return;
      const down = e.type === 'keydown';
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) { if (down) held.add(e.code); else held.delete(e.code); walk(); } else if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { if (down && !e.repeat) this.ctx.sendInput({ jump: 1 }); } else if (e.code === 'KeyQ' || e.code === 'KeyE') { if (down && !e.repeat) this.ctx.sendInput({ weapon: 1 }); } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    this.off = () => { off(); window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); };
    this.hints = touch ? 'left: walk, right: pull to fire' : 'A D walk, Space jumps, Q weapon, pull back with the mouse to fire';
  }

  onRoom(room) { this.hud.setNames(room); }

  onSnapshot(s) {
    if (!this.map) this.#paint(s.seed);
    while (this.cut < s.cr.length) this.#cut(s.cr[this.cut++]);
    this.s = s;
    this.buffer.push(s);
    for (const e of s.ev) setTimeout(() => !this.gone && this.#event(e, s), 75);
    const hp = {};
    for (const m of s.k) if (m) hp[m[0]] = (hp[m[0]] ?? 0) + m[3];
    this.slots ??= [...new Set(s.k.filter(Boolean).map((m) => m[0]))].sort((a, b) => a - b);
    this.hud.setPlayers(this.slots.map((slot) => ({ slot, value: hp[slot] ? `${hp[slot]}` : 'out', on: slot === s.turn && s.ph !== 'over', off: !hp[slot] })));
    const live = s.ph === 'turn' || s.ph === 'retreat';
    this.hud.setTurn(live ? s.turn : -1, { hint: s.ph === 'retreat' ? 'run for cover' : (s.turn === this.ctx.me.slot && this.hints) || WEAPONS[s.w].name, power: s.a ? s.a[1] : null, clock: s.tl });
    this.wind.style.setProperty('--w', String(Math.max(-1, Math.min(1, s.wd / 13))));
    const key = `${s.turn}|${s.w}|${s.am}|${live}`;
    if (key !== this.armsKey) {
      this.armsKey = key;
      this.arsenal.classList.toggle('hidden', !live);
      this.arsenal.style.setProperty('--c', this.hud.color(s.turn));
      this.arsenal.replaceChildren(...WEAPONS.map((w, i) => el('div', { class: i === s.w ? 'on' : s.am[i] === 0 ? 'none' : '' }, `${w.name}${s.am[i] >= 0 ? ` ${s.am[i]}` : ''}`)));
    }
    if (!this.wind.childElementCount) this.wind.append('Wind', el('i'));
  }

  // ── the ground ──
  #paint(seed) {
    this.map = makeIsland(seed);
    this.theme = THEMES[seed % THEMES.length];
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
      while (y > 6 && !this.map[Math.floor(y / CELL) * GW + Math.floor(x / CELL)]) y -= CELL;
      if (y > 7) this.plants.push({ x, y, h: 3.4 + rnd() * 3, lean: rnd() - 0.5 });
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
  #event([kind, a, b, c], s) {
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
      case 'tide': hud.banner('The water is rising', '', '#bff1ff', 1300); break;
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
    g.fillStyle = T.sun;
    this.#circle(76, 44, 4.2);
    g.fillStyle = '#ffffff70';
    for (let i = 0; i < 6; i++) {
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
    for (const p of this.plants) this.#palm(p, t);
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
      this.#monkey(x, y, m, active ? b : null, t, Math.abs(m[1] - o[1]) > 0.02 && !m[5]);
      // health
      g.fillStyle = '#16302fcc';
      g.fillRect(x - 1.5, y + 2.5, 3, 0.55);
      g.fillStyle = m[3] > 50 ? '#7ef05a' : m[3] > 25 ? '#ffd23f' : '#ff5a4f';
      g.fillRect(x - 1.42, y + 2.58, (2.84 * m[3]) / 100, 0.34);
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

    // the first part of the flight, as a guide (without wind: judging that is the fun)
    const me = b.k[b.m];
    if (b.a && me && b.ph === 'turn') {
      const [ang, pow] = b.a;
      let vx = Math.cos(ang) * pow * MAX_SHOT;
      let vy = -Math.sin(ang) * pow * MAX_SHOT;
      let x = me[1] + Math.cos(ang) * (MR + 0.5);
      let y = me[2] + 0.3 - Math.sin(ang) * (MR + 0.5);
      for (let i = 0; i < 13; i++) {
        g.fillStyle = `hsla(${115 - pow * 115}, 100%, 60%, ${1 - i / 15})`;
        this.#circle(x, y, 0.5 - i * 0.02);
        for (let j = 0; j < 4; j++) { vy -= G * 0.0125; x += vx * 0.0125; y += vy * 0.0125; }
      }
    }
    // things in the air
    b.s.forEach((s, i) => {
      const o = a.s.length === b.s.length ? a.s[i] : s;
      const x = lerp(o[1], s[1], alpha);
      const y = lerp(o[2], s[2], alpha);
      this.trail.push([x, y, now]);
      g.save();
      g.translate(x, y);
      g.rotate(t * 9);
      this.#weapon(s[0], s[3] ? 0.75 : 1);
      g.restore();
      if (WEAPONS[s[0]].fuse) this.#text(String(s[4]), x, y + 1.6, 1.5, '#fff');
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
      g.fillStyle = j ? '#1f93b0e6' : '#5cd0dbaa';
      g.beginPath();
      g.moveTo(left, -8);
      for (let x = left; x <= left + width + 1; x += 1) g.lineTo(x, this.level + 0.3 - j * 0.75 + Math.sin(x * 0.55 + t * (1.5 + j) + j * 2) * 0.3);
      g.lineTo(left + width + 1, -8);
      g.fill();
    }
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

  #monkey(x, y, [slot, , , , faceDir, air], active, t, walking) {
    const { g } = this;
    const c = COLORS[slot];
    g.save();
    g.translate(x, y);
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
    if (active && active.ph === 'turn') { // the weapon in hand, pointing where it will go
      const ang = active.a ? -active.a[0] : faceDir > 0 ? 0.5 : Math.PI - 0.5;
      g.scale(faceDir, 1);
      g.rotate(ang);
      g.strokeStyle = c;
      g.lineWidth = 0.27;
      const pull = active.a ? active.a[1] * 0.5 : 0;
      g.beginPath(); g.moveTo(0, -0.1); g.lineTo(0.95 - pull, 0); g.stroke();
      g.translate(1.25 - pull, 0);
      this.#weapon(active.w, 0.8);
    }
    g.restore();
  }

  #weapon(w, s) {
    const { g } = this;
    if (w === 0) { // coconut
      g.fillStyle = '#6d4427';
      this.#circle(0, 0, 0.6 * s);
      g.fillStyle = '#4c2c17';
      this.#circle(0.18 * s, 0.2 * s, 0.09 * s);
      this.#circle(-0.12 * s, 0.24 * s, 0.09 * s);
      this.#circle(0.06 * s, -0.03 * s, 0.09 * s);
    } else if (w === 1) { // pineapple
      g.fillStyle = '#4fae45';
      for (const a of [-0.5, 0, 0.5]) this.#oval(Math.sin(a) * 0.5 * s, 0.85 * s, 0.13 * s, 0.42 * s, -a);
      g.fillStyle = '#f5b32f';
      this.#oval(0, 0, 0.5 * s, 0.66 * s);
      g.fillStyle = '#c67f14';
      for (const [a, b] of [[0, 0.3], [-0.2, 0], [0.2, 0], [0, -0.3]]) this.#circle(a * s, b * s, 0.07 * s);
    } else { // bananas
      g.strokeStyle = '#ffd23f';
      g.lineCap = 'round';
      g.lineWidth = 0.28 * s;
      for (const a of [-0.35, 0, 0.35]) { g.beginPath(); g.arc(a * s, 0.4 * s, 0.75 * s, -2.3 + a, -0.9 + a); g.stroke(); }
      g.fillStyle = '#7a5a1c';
      this.#circle(0, 0.1 * s, 0.11 * s);
    }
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
