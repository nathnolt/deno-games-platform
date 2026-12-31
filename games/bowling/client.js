import { el } from '../../client/dom.js';
import { Hud } from '../../client/hud.js';
import { play } from '../../client/sfx.js';
import { SnapshotBuffer, lerp } from '../../shared/interp.js';
import { SPHERE, Stage, THREE, islet, mat, monkey, monkeyBall, palm, part } from '../../client/stage3d.js';
import { BALL_R, COLORS, LANE_L, LANE_W, PINS, PIN_H, PIN_R, meta, scoreSheet } from './shared.js';
import { STEPS, controls } from './pad.js';

const SEA = -2.2;
const q = new THREE.Quaternion();
const axis = new THREE.Vector3();
const mark = (r, i, all) => (r === 10 && (i === 0 || all[i - 1] === 10 || (i === 2 && all[0] + all[1] === 10)) ? 'X' : i > 0 && all[i - 1] + r === 10 && !(i === 2 && all[0] + all[1] === 10) ? '/' : r === 0 ? '-' : String(r));

function lane() {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) { x.fillStyle = ['#eebd7c', '#e6b06c', '#f2c78a', '#e9b775'][i % 4]; x.fillRect(i * 32, 0, 32, 64); x.fillStyle = '#0001'; x.fillRect(i * 32, (i * 23) % 64, 32, 1.5); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 7);
  t.anisotropy = 8;
  const box = (w, h, d, m, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const len = LANE_L + 5;
  const boards = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W, len).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: t }));
  boards.position.set(0, 0.001, 5 - len / 2);
  boards.receiveShadow = true;
  g.add(boards);
  box(LANE_W, 0.5, len, mat('#b9824f'), 0, -0.26, 5 - len / 2);
  for (const s of [-1, 1]) {
    box(0.7, 0.2, LANE_L, mat('#6d5140'), s * (LANE_W / 2 + 0.35), -0.42, -LANE_L / 2); // gutters
    const r = part(new THREE.CylinderGeometry(0.2, 0.2, LANE_L, 8).rotateX(Math.PI / 2), mat('#f2cf6b'), s * (LANE_W / 2 + 0.85), 0.05, -LANE_L / 2, 1);
    g.add(r);
  }
  box(LANE_W + 7, 0.6, 7, mat('#e9cf94'), 0, -0.32, 5.4); // where everybody waits
  box(LANE_W, 0.02, 0.09, mat('#c2452f'), 0, 0.006, 0);
  for (let i = -2; i <= 2; i++) { // the arrows
    const a = new THREE.Mesh(new THREE.CircleGeometry(0.15, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8a4b2b' }));
    a.position.set(i * 0.55, 0.012, -4.4 - (2 - Math.abs(i)) * 0.5);
    g.add(a);
  }
  for (const s of [-1, 1]) box(0.25, 1.5, 6.5, mat('#8c826d'), s * (LANE_W / 2 + 0.82), 0.3, -LANE_L + 3); // keeps the pins in
  // the temple behind the pins
  const st = mat('#a79c86', { flatShading: true });
  box(LANE_W + 3.6, 1.3, 1, st, 0, 3.4, -LANE_L - 0.4);
  box(LANE_W + 4.6, 0.5, 1.3, mat('#8c826d'), 0, 4.2, -LANE_L - 0.4);
  for (const s of [-1, 1]) box(1.1, 3.5, 1, st, s * (LANE_W / 2 + 1.25), 1.2, -LANE_L - 0.4);
  box(LANE_W + 1.5, 3, 0.2, mat('#22332f'), 0, 1.3, -LANE_L - 1.1);
  for (const s of [-1, 1]) g.add(part(SPHERE, new THREE.MeshBasicMaterial({ color: '#ffd23f' }), s * 1.1, 3.45, -LANE_L + 0.12, 0.3, 0.2, 0.05));
  return g;
}

const pinShape = new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.19, 0.2], [0.2, 0.36], [0.13, 0.6], [0.085, 0.76], [0.12, 0.93], [0.115, 1.03], [0.06, 1.12], [0, 1.15]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
const bandShape = new THREE.CylinderGeometry(0.108, 0.115, 0.1, 14);

class BowlingView {
  constructor(ctx) {
    this.ctx = ctx;
    this.buffer = new SnapshotBuffer(75);
    this.hud = new Hud(ctx, COLORS);
    this.stage = new Stage(this.hud.root, (dt, t) => this.#frame(dt, t), { sea: SEA, shadow: 13 });
    this.stage.aimSun(0, -7);
    const { scene } = this.stage;
    scene.add(lane());
    for (const [x, z, r] of [[-15, -14, 5], [14, -20, 6], [-22, -32, 7], [20, -4, 4.5], [5, -44, 9], [-14, 3, 3.5]]) scene.add(islet(x, z, r, SEA));
    for (const [x, z] of [[-4.6, 7], [4.8, 7.2]]) { const p = palm(4.6); p.position.set(x, 0, z); scene.add(p); }
    const white = mat('#fffaf0');
    const red = mat('#e2483d');
    this.pins = PINS.map(() => {
      const g = new THREE.Group();
      g.add(part(pinShape, white, 0, 0, 0, 1), part(bandShape, red, 0, 0.74, 0, 1));
      scene.add(g);
      return g;
    });
    this.peel = new THREE.Group();
    for (let i = 0; i < 4; i++) { const p = part(new THREE.SphereGeometry(1, 8, 6), mat('#ffd23f'), Math.cos(i * 1.57) * 0.24, 0.05, Math.sin(i * 1.57) * 0.24, 0.27, 0.06, 0.12); p.rotation.y = -i * 1.57; this.peel.add(p); }
    this.peel.add(part(SPHERE, mat('#7a5a1c'), 0, 0.16, 0, 0.07, 0.13, 0.07));
    scene.add(this.peel);
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.75, depthWrite: false }));
    this.head = new THREE.Mesh(new THREE.CircleGeometry(0.42, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), this.line.material);
    this.sides = new THREE.Group(); // two arrows beside the ball: it goes from side to side
    const gold = new THREE.MeshBasicMaterial({ color: '#ffd23f' });
    for (const d of [-1, 1]) { const o = new THREE.Mesh(new THREE.CircleGeometry(0.26, 3).rotateZ(d < 0 ? Math.PI : 0), gold); o.position.x = d * 0.95; this.sides.add(o); }
    this.meter = new THREE.Group(); // the power, standing beside the ball
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 2.42).translate(0, 1.15, 0), new THREE.MeshBasicMaterial({ color: '#14201f' }));
    this.fill = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 2.26).translate(0, 1.13, 0), new THREE.MeshBasicMaterial({ color: '#5fe08a' }));
    this.fill.position.set(0, 0.02, 0.02);
    this.meter.add(back, this.fill);
    scene.add(this.line, this.head, this.sides, this.meter);
    this.crowd = new Map();
    this.balls = new Map();
    this.sheet = el('div', { class: 'bw-sheet' });
    this.hud.ui.append(this.sheet);
    if (!document.getElementById('bw-css')) document.head.append(el('style', { id: 'bw-css', textContent: `
      .bw-sheet { position: absolute; left: 1em; bottom: 1em; background: #16302fd9; border-radius: .7em; padding: .5em .7em .35em; }
      .bw-sheet b { display: block; margin-bottom: .25em; }
      .bw-frames { display: flex; gap: .25em; }
      .bw-frames div { background: #0003; border-radius: .35em; min-width: 2.7em; text-align: center; padding: .2em .3em .1em; font-weight: 500; }
      .bw-frames div.now { background: var(--c); color: #14201f; }
      .bw-frames strong { display: block; min-height: 1.15em; }` }));
    if (ctx.me.slot >= 0) {
      const mine = () => this.s?.ph === 'play' && this.s.turn === ctx.me.slot && this.s.st === 'aim';
      const keys = (e) => { if (e.code !== 'Space' && e.code !== 'Enter') return; e.preventDefault(); if (!e.repeat && mine()) ctx.sendInput({ press: 1 }); };
      addEventListener('keydown', keys);
      this.offKeys = () => removeEventListener('keydown', keys);
      this.off = controls(this.hud.root, ctx.sendInput, mine);
    }
    this.hud.banner('Monkey Bowling', `${ctx.room.settings.frames} frames`, '#ffd37a', 2300);
  }

  onRoom(room) { this.hud.setNames(room); }

  onSnapshot(s) {
    this.s = s;
    this.buffer.push(s);
    for (const e of s.ev) setTimeout(() => !this.gone && this.#event(e), 75);
    const frames = Number(this.ctx.room.settings.frames);
    const slots = Object.keys(s.r).map(Number);
    const total = (slot) => scoreSheet(s.r[slot], frames).total;
    this.hud.setPlayers(slots.map((slot) => ({ slot, value: total(slot), on: slot === s.turn && s.ph === 'play' })));
    const aim = s.ph === 'play' && s.st === 'aim';
    this.hud.setTurn(s.ph === 'play' && s.st !== 'done' ? s.turn : -1, { hint: aim ? `${s.q + 1}. ${STEPS[s.q]}${s.turn === this.ctx.me.slot ? ': click or space' : ''}` : '', clock: aim ? s.tl : null });
    const key = `${s.turn}:${s.r[s.turn]}`;
    if (key !== this.sheetKey) { this.sheetKey = key; this.#sheet(s, frames); }
  }

  #sheet(s, frames) {
    if (!s.r[s.turn]) return;
    const sheet = scoreSheet(s.r[s.turn], frames);
    const now = sheet.frames.findIndex((f, i) => f.total === null && (f.rolls.length === 0 || (i === frames - 1 ? !sheet.done : f.rolls[0] !== 10 && f.rolls.length < 2)));
    this.sheet.style.setProperty('--c', this.hud.color(s.turn));
    this.sheet.replaceChildren(el('b', {}, this.hud.name(s.turn)), el('div', { class: 'bw-frames' },
      ...sheet.frames.map((f, i) => el('div', { class: i === now ? 'now' : '' }, f.rolls.map((r, k) => mark(r, k, f.rolls)).join(' ') || '\u00a0', el('strong', {}, f.total === null ? '' : String(f.total))))));
  }

  #event([kind, a, b]) {
    const { hud, stage } = this;
    switch (kind) {
      case 'turn': play('turn'); break;
      case 'set': play('ok'); break;
      case 'throw': play('fire'); break;
      case 'pin': play('pin', b); break;
      case 'gutter': play('out'); hud.banner('Gutter ball', '', '#cfe4de'); break;
      case 'slip': play('boing'); hud.banner('Slipped!', '', '#ffd23f', 1100); break;
      case 'strike':
      case 'spare':
        play(kind === 'strike' ? 'win' : 'cup');
        hud.banner(kind === 'strike' ? 'Strike!' : 'Spare!', hud.name(a), hud.color(a));
        stage.burst(0, 1, -15, [hud.color(a), '#ffd23f', '#ffffff'], 50, 12, 0.2);
        this.cheer = performance.now() + 1700;
        break;
      case 'pins': if (b) hud.banner(String(b), b === 1 ? 'pin' : 'pins', '#fff6e0', 1000); break;
      case 'peel': setTimeout(() => !this.gone && hud.banner('Banana peel!', `waiting for ${hud.name(b)}`, '#ffd23f', 1500), 1300); break;
    }
  }

  onEnd() { this.hud.setTurn(-1); play('win'); }

  #frame(dt, time) {
    const smp = this.buffer.sample();
    if (!smp) return;
    const { a, b, alpha } = smp;
    const { stage } = this;
    // spectators: everybody whose turn it is not
    const slots = Object.keys(b.r).map(Number);
    const waiting = slots.filter((s) => s !== b.turn);
    for (const [slot, m] of this.crowd) if (!slots.includes(slot)) { stage.drop(m); this.crowd.delete(slot); }
    waiting.forEach((slot, i) => {
      let m = this.crowd.get(slot);
      if (!m) { m = monkey(COLORS[slot]); stage.scene.add(m); this.crowd.set(slot, m); }
      const side = i % 2 ? 1 : -1;
      m.visible = true;
      m.position.set(side * (LANE_W / 2 + 1.75 + (i % 4 > 1 ? 1.1 : 0)), 0, 2.6 - Math.floor(i / 4) * 0.2 - (i % 4 > 1 ? 0.5 : 0));
      m.rotation.y = Math.PI + side * 0.5;
      m.userData.pose(dt, { cheer: performance.now() < (this.cheer ?? 0) });
    });
    const up = this.crowd.get(b.turn);
    if (up) up.visible = false;

    // the ball
    let v = this.balls.get(b.turn);
    if (!v) { v = { g: new THREE.Group(), m: monkeyBall(COLORS[b.turn], BALL_R), x: 0, z: 0 }; v.g.add(v.m); stage.scene.add(v.g); this.balls.set(b.turn, v); }
    for (const [slot, o] of this.balls) o.g.visible = slot === b.turn && b.b[2] > -LANE_L - 0.8;
    const same = a.turn === b.turn && Math.abs(b.b[2] - a.b[2]) < 3;
    const [x, y, z] = b.b.map((n, i) => (same ? lerp(a.b[i], n, alpha) : n));
    const dx = x - v.x;
    const dz = z - v.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.004 && d < 2) v.m.quaternion.premultiply(q.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), d / BALL_R));
    else if (b.st === 'aim') v.m.quaternion.slerp(q.setFromAxisAngle(axis.set(0, 1, 0), Math.sin(time) * 0.4), 1 - Math.exp(-dt * 6));
    v.x = x;
    v.z = z;
    v.g.position.set(x, y + BALL_R + (b.st === 'aim' && b.q === 0 ? Math.abs(Math.sin(time * 9)) * 0.1 : 0), z);

    // the pins
    const downA = new Map(a.p.map((p) => [p[0], p]));
    const down = new Map(b.p.map((p) => [p[0], p]));
    this.pins.forEach((g, i) => {
      g.visible = !!(b.m & (1 << i));
      if (!g.visible) return;
      const p = down.get(i);
      if (!p) { g.position.set(PINS[i].x, 0, PINS[i].z); g.quaternion.identity(); return; }
      const o = (same && downA.get(i)) || p;
      const fall = lerp(o[3], p[3], alpha);
      const tilt = Math.min(1, fall * fall * 1.05) * Math.PI / 2;
      g.position.set(lerp(o[1], p[1], alpha), Math.sin(tilt) * PIN_R * 0.95 + Math.sin(fall * Math.PI) * 0.25, lerp(o[2], p[2], alpha));
      g.quaternion.setFromAxisAngle(axis.set(Math.sin(p[4]), 0, -Math.cos(p[4])), tilt);
    });
    this.peel.visible = !!b.k;
    if (b.k) this.peel.position.set(b.k[0], 0.02, b.k[1]);

    // aiming: what still moves is bright, what has been chosen stays
    const aim = b.ph === 'play' && b.st === 'aim';
    this.line.visible = this.head.visible = aim;
    this.meter.visible = aim && b.q === 2;
    this.sides.visible = aim && b.q === 0;
    if (aim) {
      const step = same && a.q === b.q && a.st === 'aim';
      const ang = b.q === 0 ? 0 : step ? lerp(a.a[0], b.a[0], alpha) : b.a[0];
      const pow = step ? lerp(a.a[1], b.a[1], alpha) : b.a[1];
      const len = b.q === 0 ? 2.4 : 10.5;
      this.line.position.set(x, 0.02, 0.4);
      this.line.rotation.y = -ang;
      this.line.scale.z = len;
      this.head.position.set(x + Math.sin(ang) * len, 0.02, 0.4 - Math.cos(ang) * len);
      this.head.rotation.y = -ang;
      this.line.material.color.set(b.q === 1 ? '#0fd3ff' : '#ffffff');
      this.sides.position.set(x, BALL_R, 0.9);
      this.meter.position.set(x + (x > 0.35 ? -1.25 : 1.25), 0.15, 0.9);
      this.fill.scale.y = Math.max(0.001, pow);
      this.fill.material.color.setHSL(0.33 - 0.33 * pow, 0.95, 0.52);
    }
    // camera: behind the ball, and along with it
    if (b.st === 'aim' || b.ph !== 'play') stage.glide([x * 0.55, 3, 7.6], [x * 0.3, 0.4, -6], this.started ? 3 : Infinity, dt);
    else stage.glide([x * 0.3, 3, Math.max(-7.6, z + 5.8)], [x * 0.3, 0.2, Math.max(-15.5, z - 6)], 5, dt);
    this.started = true;
  }

  dispose() {
    this.gone = true;
    this.off?.();
    this.offKeys?.();
    this.stage.dispose();
    this.hud.dispose();
  }
}

/** @type {import('../../shared/contracts.js').ClientGame} */
export const bowling = { meta, mount: (ctx) => new BowlingView(ctx) };
