import { Hud } from '../../client/hud.js';
import { play } from '../../client/sfx.js';
import { SnapshotBuffer, lerp } from '../../shared/interp.js';
import { Stage, THREE, islet, mat, monkeyBall, part } from '../../client/stage3d.js';
import { BALL_COLORS, COLORS, D, GOLD, POCKETS, POCKET_R, R, W, castShot, meta } from './shared.js';
import { controls } from './pad.js';

const SEA = -9;
const q = new THREE.Quaternion();
const axis = new THREE.Vector3();
const NOTES = { scratch: ['Monkey overboard!', 'the ball goes back'], wrong: ['Wrong ball first', 'next player'], miss: ['No ball hit', 'next player'], time: ['Too late', 'next player'] };

function ballTexture(n) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = BALL_COLORS[n];
  x.fillRect(0, 0, 256, 128);
  if (n === GOLD) { x.fillStyle = '#fffaf0'; x.fillRect(0, 0, 256, 34); x.fillRect(0, 94, 256, 34); }
  for (const cx of [64, 192]) {
    x.fillStyle = '#fffaf0';
    x.beginPath();
    x.ellipse(cx, 64, 25, 27, 0, 0, 7);
    x.fill();
    x.fillStyle = '#1d1a17';
    x.font = '800 38px Grandstander, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(String(n), cx, 67);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function table() {
  const g = new THREE.Group();
  const cloth = mat('#1f9d78');
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(W * 2 + 1, 0.6, D * 2 + 1), cloth, 0, -0.3, 0);
  // cushions with mitred ends, between the pockets
  const cushion = mat('#178063');
  const wood = mat('#a5673a');
  const cu = (x, z, len, rot) => {
    const s = new THREE.Shape();
    const c = 0.55;
    s.moveTo(-len / 2, 0); s.lineTo(len / 2, 0); s.lineTo(len / 2 - c, 0.62); s.lineTo(-len / 2 + c, 0.62); s.closePath();
    const o = add(new THREE.ExtrudeGeometry(s, { depth: 0.42, bevelEnabled: false }).rotateX(-Math.PI / 2), cushion, x, 0, z);
    o.rotation.y = rot;
  };
  const a = W - POCKET_R - 0.35 - 0.1;
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) cu(k * (a / 2 + 0.95), s * (D + 0.62), a - 0.55, s > 0 ? 0 : Math.PI);
    cu(s * (W + 0.62), 0, D * 2 - POCKET_R * 2 - 0.5, s > 0 ? Math.PI / 2 : -Math.PI / 2);
    add(new THREE.BoxGeometry(W * 2 + 3.6, 0.95, 1.05), wood, 0, 0.02, s * (D + 1.2));
    add(new THREE.BoxGeometry(1.05, 0.95, D * 2 + 1.4), wood, s * (W + 1.25), 0.02, 0);
    for (let i = -3; i <= 3; i++) if (i) add(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 8), mat('#ffe9b0'), (i * W) / 4, 0.5, s * (D + 1.2)).castShadow = false;
  }
  const black = new THREE.MeshBasicMaterial({ color: '#0d1513' });
  for (const [x, z] of POCKETS) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(POCKET_R, POCKET_R, 0.5, 28), black);
    m.position.set(x, -0.22, z);
    m.scale.y = 1;
    m.position.y = 0.51 - 0.25;
    g.add(m);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(POCKET_R + 0.05, 0.09, 6, 28).rotateX(Math.PI / 2), mat('#6b3f22'));
    lip.position.set(x, 0.5, z);
    g.add(lip);
    // on the cloth side the hole is level with the cloth
    m.scale.y = 0.02 / 0.5;
    m.position.y = 0.012;
    const rim = new THREE.Mesh(new THREE.CircleGeometry(POCKET_R, 28).rotateX(-Math.PI / 2), black);
    rim.position.set(x + Math.sign(x) * 0.02, 0.507, z + Math.sign(z) * 0.02);
    rim.renderOrder = 1;
    g.add(rim);
    lip.visible = false;
  }
  add(new THREE.BoxGeometry(W * 2 + 2.6, 1.6, D * 2 + 2.6), mat('#7d4a28'), 0, -1.3, 0);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new THREE.CylinderGeometry(0.7, 0.5, 6.5, 8), mat('#7d4a28'), sx * (W - 0.5), -5, sz * (D - 0.3));
  return g;
}

class BilliardsView {
  constructor(ctx) {
    this.ctx = ctx;
    this.nine = ctx.room.settings.mode === 'nine';
    this.buffer = new SnapshotBuffer(75);
    this.hud = new Hud(ctx, COLORS);
    this.stage = new Stage(this.hud.root, (dt, t) => this.#frame(dt, t), { sea: SEA, sky: '#ffd9a0', fog: [50, 170], shadow: 18 });
    this.stage.aimSun(0, 0);
    const { scene } = this.stage;
    scene.add(table());
    for (const [x, z, r] of [[-26, -26, 7], [24, -30, 8], [2, -44, 10], [-36, -4, 6], [36, -8, 6]]) scene.add(islet(x, z, r, SEA));
    this.balls = new Map();
    this.falls = [];
    const line = (color, opacity) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); m.visible = false; scene.add(m); return m; };
    this.line = line('#ffffff', 0.85);
    this.line2 = line('#ffe28a', 0.8);
    this.ghost = new THREE.Mesh(new THREE.RingGeometry(R * 0.86, R, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }));
    this.halo = new THREE.Mesh(new THREE.RingGeometry(R * 1.35, R * 1.7, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }));
    this.target = new THREE.Mesh(new THREE.RingGeometry(R * 1.2, R * 1.45, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe28a', transparent: true, depthWrite: false }));
    this.ghost.visible = this.halo.visible = this.target.visible = false;
    // the cue: a long bamboo stick
    this.stick = new THREE.Group();
    this.stick.add(part(new THREE.CylinderGeometry(0.09, 0.17, 9, 8).rotateX(Math.PI / 2), mat('#f2cf6b'), 0, 0, 5.2, 1), part(new THREE.CylinderGeometry(0.095, 0.095, 0.3, 8).rotateX(Math.PI / 2), mat('#3478d4'), 0, 0, 0.75, 1));
    this.stick.visible = false;
    scene.add(this.ghost, this.halo, this.target, this.stick);
    const held = new Set();
    const spin = [0, 0];
    const timer = setInterval(() => {
      if (ctx.me.slot < 0 || this.s?.ph !== 'aim' || this.s.turn !== ctx.me.slot) return;
      const d = held.has('d') - held.has('a');
      if (d) ctx.sendInput({ turn: d * (held.has('fine') ? 0.0025 : 0.03) });
    }, 33);
    const keys = (e) => {
      const k = { KeyA: 'a', ArrowLeft: 'a', KeyD: 'd', ArrowRight: 'd', ShiftLeft: 'fine', ShiftRight: 'fine' }[e.code];
      if (k) { if (e.type === 'keydown') held.add(k); else held.delete(k); }
      if (ctx.me.slot < 0 || e.type !== 'keydown') return;
      if (this.s?.sp && !this.s.sp[0] && !this.s.sp[1]) spin.fill(0);
      const s = { KeyW: [1, 0.2], ArrowUp: [1, 0.2], KeyS: [1, -0.2], ArrowDown: [1, -0.2], KeyZ: [0, -0.2], KeyX: [0, 0.2] }[e.code];
      if (s) { spin[s[0]] = Math.max(-1, Math.min(1, spin[s[0]] + s[1])); ctx.sendInput({ spin }); e.preventDefault(); }
      if (e.code === 'KeyM' && !e.repeat) ctx.sendInput({ map: this.s?.mp ? 0 : 1 });
    };
    addEventListener('keydown', keys);
    addEventListener('keyup', keys);
    this.offKeys = () => { clearInterval(timer); removeEventListener('keydown', keys); removeEventListener('keyup', keys); };
    if (ctx.me.slot >= 0) this.off = controls(this.hud.root, ctx.sendInput, () => this.s?.ph === 'aim' && this.s.turn === ctx.me.slot);
    this.hud.setTitle(this.nine ? 'Nine-ball' : 'Points race', this.nine ? 'Hit the lowest ball first. Pot the 9 to win' : 'Every ball is a point, the gold 9 is three');
    this.hud.banner('Monkey Billiards', this.nine ? 'Pot the 9 to win' : 'Pot the most', '#ffd37a', 2300);
  }

  onRoom(room) { this.hud.setNames(room); }

  onSnapshot(s) {
    this.s = s;
    this.buffer.push(s);
    for (const e of s.ev) setTimeout(() => !this.gone && this.#event(e, s), 75);
    this.hud.setPlayers(Object.keys(s.sc).map(Number).map((slot) => ({ slot, value: s.sc[slot], on: slot === s.turn && s.ph !== 'over' })));
    this.hud.setTurn(s.ph === 'aim' ? s.turn : -1, { hint: `${this.nine ? `aim for the ${s.low}` : 'aim'}${s.turn === this.ctx.me.slot ? '. A D turn (Shift: fine), W S spin, M map, pull back and let go' : ''}`, power: s.a ? s.a[1] : null, clock: s.tl });
  }

  #event([kind, a, b, c], s) {
    const { hud, stage } = this;
    switch (kind) {
      case 'turn': play('turn'); break;
      case 'hit': play('hit', b); this.struck = performance.now(); break;
      case 'click': play('click', a); break;
      case 'rail': play('wall', a); break;
      case 'pot': {
        play(a ? 'cup' : 'out');
        stage.burst(b, 0.5, c, a ? [BALL_COLORS[a], '#ffffff', '#ffd23f'] : ['#8b97b5'], 22, 7);
        const v = this.balls.get(a);
        if (v) { v.tx = b; v.tz = c; this.balls.delete(a); this.falls.push(v); }
        break;
      }
      case 'note':
        if (a === 'good') hud.banner('Nice shot!', hud.name(b), hud.color(b), 1200);
        else { hud.banner(...NOTES[a], '#fff6e0', 1400); play('out'); }
        break;
      case 'end':
        if (a >= 0) { hud.banner(`${hud.name(a)} wins!`, '', hud.color(a), 0); play('win'); } else hud.banner('Table cleared', '', '#ffd37a', 0);
        break;
    }
  }

  onEnd() { this.hud.setTurn(-1); }

  #frame(dt, time) {
    const smp = this.buffer.sample();
    if (!smp) return;
    const { a, b, alpha } = smp;
    const { stage } = this;
    const old = new Map(a.b.map((r) => [r[0], r]));
    const list = [];
    for (const [n, x1, z1] of b.b) {
      const o = old.get(n) ?? [n, x1, z1];
      const k = Math.hypot(x1 - o[1], z1 - o[2]) > 4 ? 1 : alpha;
      const x = lerp(o[1], x1, k);
      const z = lerp(o[2], z1, k);
      list.push({ n, x, z });
      let v = this.balls.get(n);
      const slot = n === 0 ? Math.max(0, b.turn) : -1;
      if (v && n === 0 && v.slot !== slot) { stage.drop(v.g); v = null; } // the monkey on the table is whoever is playing
      if (!v) {
        const m = n === 0 ? monkeyBall(COLORS[slot], R) : part(new THREE.SphereGeometry(R, 24, 16), new THREE.MeshPhongMaterial({ map: ballTexture(n), shininess: 70, specular: '#555555' }), 0, 0, 0, 1);
        v = { g: new THREE.Group(), m, x, z, slot };
        if (n) m.quaternion.setFromEuler(new THREE.Euler(-0.9, -Math.PI / 2 + (n % 3) * 0.3, 0));
        v.g.add(m);
        stage.scene.add(v.g);
        this.balls.set(n, v);
      }
      const dx = x - v.x;
      const dz = z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.003 && d < 3) v.m.quaternion.premultiply(q.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), d / R));
      else if (n === 0) v.m.quaternion.slerp(q.setFromAxisAngle(axis.set(1, 0, 0), -0.75), 1 - Math.exp(-dt * 6)); // look up at the camera
      v.x = x;
      v.z = z;
      v.g.position.set(x, R, z);
    }
    for (const [n, v] of this.balls) if (!b.b.some((r) => r[0] === n)) { v.lost = (v.lost ?? 0) + dt; if (v.lost > 0.4) { stage.drop(v.g); this.balls.delete(n); } } else v.lost = 0;
    this.falls = this.falls.filter((v) => {
      v.k = (v.k ?? 0) + dt * 3.4;
      v.g.position.x = lerp(v.g.position.x, v.tx, 0.25);
      v.g.position.z = lerp(v.g.position.z, v.tz, 0.25);
      v.g.scale.setScalar(Math.max(0.01, 1 - v.k));
      if (v.k < 1) return true;
      stage.drop(v.g);
      return false;
    });

    const cue = list.find((l) => l.n === 0);
    const aiming = b.ph === 'aim' && cue;
    this.halo.visible = !!aiming;
    if (aiming) { this.halo.position.set(cue.x, 0.03, cue.z); this.halo.material.color.set(COLORS[b.turn]); this.halo.scale.setScalar(1 + Math.sin(time * 5) * 0.1); }
    const low = b.low && list.find((l) => l.n === b.low);
    this.target.visible = !!(aiming && low);
    if (this.target.visible) { this.target.position.set(low.x, 0.03, low.z); this.target.scale.setScalar(1 + Math.sin(time * 4) * 0.06); }
    const now = b.a ?? [b.d, 0]; // the direction is always shown
    const show = aiming;
    this.line.visible = this.ghost.visible = !!show;
    this.line2.visible = false;
    if (show) {
      this.lastAim = now;
      const others = list.filter((l) => l.n);
      const hit = castShot(cue.x, cue.z, now[0], others);
      const set = (m, x, z, ang, len) => { m.position.set(x, 0.035, z); m.rotation.y = -ang - Math.PI / 2; m.scale.z = len; };
      set(this.line, cue.x, cue.z, now[0], Math.max(0.01, Math.hypot(hit.x - cue.x, hit.z - cue.z)));
      this.ghost.position.set(hit.x, 0.04, hit.z);
      if (hit.ball >= 0) {
        const o = others[hit.ball];
        this.line2.visible = true;
        const ang = Math.atan2(o.z - hit.z, o.x - hit.x);
        const len = this.ctx.room.settings.guide ? Math.max(1.5, Math.hypot(castShot(o.x, o.z, ang, others.filter((k) => k !== o)).x - o.x, castShot(o.x, o.z, ang, others.filter((k) => k !== o)).z - o.z)) : 1.8;
        set(this.line2, o.x, o.z, ang, len);
      }
    }
    const since = (performance.now() - (this.struck ?? -1e9)) / 1000;
    this.stick.visible = !!show || (since < 0.35 && !!this.lastAim && !!cue);
    if (this.stick.visible && cue) {
      const [ang, pow] = show ? now : this.lastAim;
      if (show) this.stickAt = [cue.x, cue.z];
      const pull = show ? 0.3 + pow * 2.6 : -0.2;
      const [side, top] = b.sp ?? [0, 0]; // the cue points at the place where it will hit
      this.stick.position.set(this.stickAt[0] - Math.cos(ang) * pull - Math.sin(ang) * side * R * 0.6, 0.75 + top * R * 0.55, this.stickAt[1] - Math.sin(ang) * pull + Math.cos(ang) * side * R * 0.6);
      this.stick.rotation.set(0, -ang - Math.PI / 2, 0);
      this.stick.rotateX(-0.09);
    }
    // aiming: low, right behind the cue ball. Rolling: higher, from the same side, with the whole table in view. Map: from above.
    const fit = Math.max(1, 1.62 / stage.camera.aspect);
    const [dx, dz] = [Math.cos(b.d), Math.sin(b.d)];
    if (b.mp || b.ph === 'intro' || b.ph === 'over') stage.glide([0, b.mp ? 27 * fit : 22 * fit, b.mp ? 0.6 : 14.6 * fit], [0, 0, b.mp ? 0 : 0.75], this.started ? 4 : Infinity, dt);
    else if (aiming) stage.glide([cue.x - dx * 9.6, 5.9, cue.z - dz * 9.6], [cue.x + dx * 3.4, 0, cue.z + dz * 3.4], this.started ? 5 : Infinity, dt);
    else stage.glide([-dx * (13 + 6 * Math.abs(dx)) * fit, 14.5 * fit, -dz * (13 + 6 * Math.abs(dx)) * fit], [dx, 0, dz], 1.8, dt);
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
export const billiards = { meta, mount: (ctx) => new BilliardsView(ctx) };
