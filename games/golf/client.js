import { el } from '../../client/dom.js';
import { Hud } from '../../client/hud.js';
import { play } from '../../client/sfx.js';
import { SnapshotBuffer, lerp } from '../../shared/interp.js';
import { SMALL, SPHERE, Stage, THREE, checker, islet, mat, monkeyBall, part, rock } from '../../client/stage3d.js';
import { COLORS, meta } from './shared.js';
import { CUP_R, HOLES, R, WALL_H, floorAt, sliderPos, spinnerAngle, wallsOf } from './course.js';
import { controls } from './pad.js';

const SEA = -5.2;
const TERMS = { '-3': 'Albatross!', '-2': 'Eagle!', '-1': 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' };
const q = new THREE.Quaternion();
const axis = new THREE.Vector3();

/** A sheet that follows the floor (slopes and hills) over a rectangle. */
function sheet(hole, x, z, w, d, material, lift, y = null) {
  const nx = Math.max(1, Math.ceil(w / 0.4));
  const nz = Math.max(1, Math.ceil(d / 0.4));
  const geo = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2).translate(x + w / 2, 0, z + d / 2);
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  const I = 1e-4;
  for (let i = 0; i < p.count; i++) {
    const px = Math.min(x + w - I, Math.max(x + I, p.getX(i)));
    const pz = Math.min(z + d - I, Math.max(z + I, p.getZ(i)));
    p.setY(i, (y ? y(px, pz) : floorAt(hole, px, pz) ?? 0) + lift);
    uv.setXY(i, p.getX(i), p.getZ(i));
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

function buildHole(hole) {
  const g = new THREE.Group();
  const grass = new THREE.MeshLambertMaterial({ map: checker('#7fd957', '#6fcb4c', 1.5) });
  const earth = mat('#b9824f', { flatShading: true });
  const stone = mat('#94653d', { flatShading: true });
  for (const p of hole.pieces) {
    g.add(sheet(hole, p.x, p.z, p.w, p.d, grass, 0));
    // the earth underneath, and rock hanging down into the air
    const box = new THREE.BoxGeometry(p.w, 1.3, p.d).translate(p.x + p.w / 2, -0.66, p.z + p.d / 2);
    const v = box.attributes.position;
    const at = (x, z) => {
      if (p.y2 === undefined) return p.y ?? 0;
      const k = p.dir === 'z' ? (z - p.z) / p.d : (x - p.x) / p.w;
      return p.y + (p.y2 - p.y) * k;
    };
    for (let i = 0; i < v.count; i++) v.setY(i, v.getY(i) + at(v.getX(i), v.getZ(i)));
    const b = new THREE.Mesh(box, earth);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
    const n = Math.max(1, Math.round(p.w / 5));
    for (let i = 0; i < n; i++) {
      const r = Math.min(p.w / n, p.d) * 0.56;
      const deep = 1.6 + ((i * 7) % 5) * 0.5;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, deep, 6).rotateX(Math.PI), stone);
      cone.position.set(p.x + ((i + 0.5) * p.w) / n, at(p.x + ((i + 0.5) * p.w) / n, p.z) - 1.25 - deep / 2, p.z + p.d / 2);
      cone.scale.z = Math.min(1.4, p.d / (2 * r));
      g.add(cone);
    }
  }
  const sand = mat('#f7e2a2');
  const ice = mat('#c8f3ff', { emissive: '#2a5f74', emissiveIntensity: 0.25 });
  for (const z of hole.zones ?? []) {
    if (z.type !== 'boost') { g.add(sheet(hole, z.x, z.z, z.w, z.d, z.type === 'sand' ? sand : ice, 0.02)); continue; }
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#ff9f2e';
    x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#fff1b8';
    x.beginPath();
    for (const [a, b] of [[14, 6], [34, 6], [54, 32], [34, 58], [14, 58], [34, 32]]) x.lineTo(a, b);
    x.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.center.set(0.5, 0.5);
    t.repeat.set(0.75, 0.75);
    t.rotation = Math.atan2(z.az ?? 0, z.ax ?? 0);
    const m = sheet(hole, z.x, z.z, z.w, z.d, new THREE.MeshLambertMaterial({ map: t }), 0.025);
    m.userData.boost = [t, z.ax ?? 0, z.az ?? 0];
    g.add(m);
  }
  // bamboo rails
  const bamboo = mat('#f2cf6b');
  const knot = mat('#c99a3c');
  const rail = new THREE.CylinderGeometry(0.15, 0.15, 1, 7);
  const up = new THREE.Vector3(0, 1, 0);
  for (const w of wallsOf(hole)) {
    if (w.cliff) continue;
    const dir = new THREE.Vector3(w.x2 - w.x1, w.y2 - w.y1, w.z2 - w.z1);
    const len = dir.length();
    dir.normalize();
    for (const h of [WALL_H * 0.32, WALL_H * 0.85]) {
      const m = part(rail, bamboo, (w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2 + h, (w.z1 + w.z2) / 2, 1, len, 1);
      m.quaternion.setFromUnitVectors(up, dir);
      m.receiveShadow = true;
      g.add(m);
    }
    const n = Math.max(1, Math.round(len / 3));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      g.add(part(rail, knot, lerp(w.x1, w.x2, k), lerp(w.y1, w.y2, k) + 0.38, lerp(w.z1, w.z2, k), 1.35, 0.95, 1.35));
    }
  }
  // mushrooms
  g.userData.posts = (hole.posts ?? []).map((p) => {
    const m = new THREE.Group();
    m.add(part(new THREE.CylinderGeometry(p.r * 0.62, p.r * 0.8, 1, 10), mat('#fff2dc'), 0, 0.5, 0, 1), part(new THREE.SphereGeometry(1, 16, 8, 0, 6.3, 0, 1.6), mat('#ff5d73'), 0, 0.8, 0, p.r * 1.25, 0.75, p.r * 1.25));
    for (let i = 0; i < 5; i++) m.add(part(SMALL, mat('#ffffff'), Math.cos(i * 1.26) * p.r * 0.85, 1.28, Math.sin(i * 1.26) * p.r * 0.85, 0.15, 0.08, 0.15));
    m.position.set(p.x, floorAt(hole, p.x, p.z) ?? 0, p.z);
    g.add(m);
    return { m, x: p.x, z: p.z, hit: 0 };
  });
  g.userData.spinners = (hole.spinners ?? []).map((s) => {
    const m = new THREE.Group();
    const log = part(new THREE.CylinderGeometry(0.28, 0.28, s.len * 2, 10).rotateZ(Math.PI / 2), mat('#e2703a'), 0, 0.42, 0, 1);
    m.add(log);
    for (const k of [-1, 1]) for (const f of [0.35, 0.7, 0.98]) m.add(part(new THREE.CylinderGeometry(0.31, 0.31, 0.35, 10).rotateZ(Math.PI / 2), mat('#fff2dc'), k * s.len * f, 0.42, 0, 1));
    m.add(part(new THREE.CylinderGeometry(0.5, 0.65, 1.1, 10), mat('#8a4b2b'), 0, 0.55, 0, 1));
    m.position.set(s.x, floorAt(hole, s.x, s.z) ?? 0, s.z);
    g.add(m);
    return { m, s };
  });
  g.userData.sliders = (hole.sliders ?? []).map((s) => {
    const m = new THREE.Group();
    m.add(part(new THREE.BoxGeometry(s.w, 1.1, s.d), mat('#d9a066'), 0, 0.57, 0, 1));
    for (const k of [-1, 1]) m.add(part(new THREE.BoxGeometry(s.w + 0.1, 1.2, 0.3), mat('#8a4b2b'), 0, 0.6, k * (s.d / 2 - 0.2), 1));
    m.position.y = floorAt(hole, s.x, s.z) ?? 0;
    g.add(m);
    return { m, s };
  });
  // cup and flag
  const [cx, cz] = hole.cup;
  const cy = floorAt(hole, cx, cz);
  const flat = (r, color, lift) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color }));
    m.position.set(cx, cy + lift, cz);
    return m;
  };
  g.add(flat(CUP_R + 0.12, '#ffffff', 0.035), flat(CUP_R, '#1b2a22', 0.045));
  const flag = new THREE.Group();
  flag.add(part(new THREE.CylinderGeometry(0.06, 0.06, 4.6, 6), mat('#ffffff'), 0, 2.3, 0, 1));
  const banana = part(new THREE.TorusGeometry(0.8, 0.24, 8, 12, 2.2), mat('#ffd23f', { emissive: '#a86c00', emissiveIntensity: 0.25 }), 0, 4.5, 0, 1);
  banana.rotation.z = Math.PI + 0.5;
  flag.add(banana);
  flag.position.set(cx, cy, cz);
  g.add(flag);
  g.userData.flag = flag;
  // decoration around the course
  const xs = hole.pieces.flatMap((p) => [p.x, p.x + p.w]);
  const zs = hole.pieces.flatMap((p) => [p.z, p.z + p.d]);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  g.userData.box = box;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const far = 17 + ((i * 37) % 11) * 1.8;
    g.add(islet((box.x0 + box.x1) / 2 + Math.cos(a) * (far + (box.x1 - box.x0) / 2), (box.z0 + box.z1) / 2 + Math.sin(a) * (far + 6), 3 + (i % 3) * 1.6, SEA));
  }
  for (let i = 0; i < 6; i++) { const r = rock(0.8 + (i % 3) * 0.6); r.position.set(box.x0 + i * 6, SEA, box.z1 + 5 + (i % 2) * 4); g.add(r); }
  return g;
}

class GolfView {
  constructor(ctx) {
    this.ctx = ctx;
    this.buffer = new SnapshotBuffer(75);
    this.hud = new Hud(ctx, COLORS);
    this.stage = new Stage(this.hud.root, (dt, t) => this.#frame(dt, t), { sea: SEA });
    this.balls = new Map(); // slot -> { g, x, y, z, up }
    this.par = [];
    // the aiming arrow: a row of dots on the grass
    this.dots = Array.from({ length: 16 }, () => { const m = part(SPHERE, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }), 0, 0, 0, 0.14); m.castShadow = false; m.visible = false; this.stage.scene.add(m); return m; });
    this.halo = new THREE.Mesh(new THREE.RingGeometry(R * 1.5, R * 1.9, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
    this.halo.visible = false;
    this.stage.scene.add(this.halo);
    if (ctx.me.slot >= 0) this.off = controls(this.hud.root, ctx.sendInput, () => this.s?.ph === 'aim' && this.s.turn === ctx.me.slot);
  }

  onRoom(room) { this.hud.setNames(room); }

  onSnapshot(s) {
    if (!this.s || s.i !== this.s.i) this.#newHole(s);
    this.s = s;
    this.buffer.push(s);
    for (const e of s.ev) setTimeout(() => !this.gone && this.#event(e, s), 75);
    const { hud } = this;
    hud.setTitle(this.hole.name, `Hole ${s.i + 1} of ${s.n}, par ${this.hole.par}`);
    const total = (slot) => (s.sc[slot] ?? []).reduce((a, b) => a + b, 0);
    const done = new Set(s.b.filter((b) => b[4]).map((b) => b[0]));
    hud.setPlayers(Object.keys(s.st).map(Number).map((slot) => ({ slot, on: s.turn === slot && s.ph !== 'result', off: done.has(slot), value: s.st[slot] || '', extra: s.i ? `total ${total(slot)}` : '' })));
    const aiming = s.ph === 'aim';
    hud.setTurn(aiming ? s.turn : -1, { hint: 'pull back and let go', power: s.a ? s.a[1] : null, clock: s.tl });
    if (s.ph === 'result' && !this.carded) { this.carded = true; this.#card(s); }
  }

  #newHole(s) {
    this.hole = HOLES[s.h];
    this.carded = false;
    this.hud.hideCard();
    if (this.course) this.stage.drop(this.course);
    this.course = buildHole(this.hole);
    this.stage.scene.add(this.course);
    for (const b of this.balls.values()) this.stage.drop(b.g);
    this.balls.clear();
    this.hud.clearTags();
    const { box } = this.course.userData;
    this.stage.aimSun((box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2);
    this.introAt = performance.now();
    this.holesPlayed = (this.holesPlayed ?? []).concat(s.h).filter((h, i, a) => a.indexOf(h) === i);
    this.hud.banner(this.hole.name, `Par ${this.hole.par}`, '#ffd37a', 3200);
  }

  #event([kind, slot, v, w], s) {
    const b = this.balls.get(slot);
    const pos = b ? [b.g.position.x, b.g.position.y, b.g.position.z] : [0, 0, 0];
    switch (kind) {
      case 'turn': play('turn'); break;
      case 'putt': play('hit', v); break;
      case 'wall': play('wall', v); break;
      case 'land': play('wall', v * 0.7); break;
      case 'bump': play('click', v); this.stage.burst(...pos, ['#fff6e0', this.hud.color(slot)], 8, 4); break;
      case 'post': {
        play('boing');
        const p = this.course.userData.posts.reduce((a, c) => (Math.hypot(c.x - pos[0], c.z - pos[2]) < Math.hypot(a.x - pos[0], a.z - pos[2]) ? c : a));
        p.hit = 1;
        break;
      }
      case 'splash': play('splash'); this.stage.burst(v, SEA + 0.3, w, ['#ffffff', '#bff1ff', '#2fb3c4'], 26, 9, 0.2); break;
      case 'cup': {
        play('cup');
        const [x, z] = this.hole.cup;
        this.stage.burst(x, floorAt(this.hole, x, z) + 0.5, z, [this.hud.color(slot), '#ffd23f', '#ffffff'], 40, 11, 0.2);
        this.hud.banner(v === 1 ? 'Hole in one!' : TERMS[v - this.hole.par] ?? `In with ${v}`, this.hud.name(slot), this.hud.color(slot), 1900);
        break;
      }
      case 'out': this.hud.banner('Out of strokes', this.hud.name(slot), this.hud.color(slot)); play('out'); break;
    }
  }

  #card(s) {
    const holes = this.holesPlayed;
    const rows = Object.entries(s.sc).map(([slot, v]) => ({ slot: Number(slot), v, t: v.reduce((a, b) => a + b, 0) })).sort((a, b) => a.t - b.t);
    this.hud.showCard(
      el('h2', {}, s.i + 1 < s.n ? 'Scorecard' : 'Final scores'),
      el('table', {},
        el('tr', {}, el('th', {}, 'Par'), ...holes.map((h) => el('th', {}, String(HOLES[h].par))), el('th', {}, '')),
        ...rows.map((r) => el('tr', { style: `--c:${this.hud.color(r.slot)}` }, el('td', {}, el('i', { class: 'mk-dot' }), this.hud.name(r.slot)), ...r.v.map((v) => el('td', {}, String(v))), el('td', {}, String(r.t))))),
    );
  }

  onEnd() { this.hud.setTurn(-1); play('win'); }

  #frame(dt, time) {
    const smp = this.buffer.sample();
    if (!smp || !this.course) return;
    const { a, b, alpha } = smp;
    if (a.i !== this.s.i) return;
    const { stage } = this;
    const t = lerp(a.t, b.t, alpha);
    const u = this.course.userData;
    for (const { m, s } of u.spinners) m.rotation.y = -spinnerAngle(s, t);
    for (const { m, s } of u.sliders) { const p = sliderPos(s, t); m.position.x = p.x; m.position.z = p.z; }
    for (const p of u.posts) { p.hit = Math.max(0, p.hit - dt * 3.5); const k = Math.sin(p.hit * 12) * p.hit * 0.3; p.m.scale.set(1 + k, 1 - k, 1 + k); }
    u.flag.rotation.y = time * 1.2;
    this.course.children.forEach((c) => { const bo = c.userData.boost; if (bo) bo[0].offset.x = -(time * 1.1) % 1; });

    const old = new Map(a.b.map((r) => [r[0], r]));
    for (const r of b.b) {
      const [slot, x1, y1, z1, done] = r;
      const o = old.get(slot) ?? r;
      const jump = Math.hypot(x1 - o[1], z1 - o[3]) > 3; // put back on the course
      const k = jump ? 1 : alpha;
      const x = lerp(o[1], x1, k);
      const y = lerp(o[2], y1, k);
      const z = lerp(o[3], z1, k);
      let v = this.balls.get(slot);
      if (!v) {
        v = { g: new THREE.Group(), m: monkeyBall(COLORS[slot], R), x, z, sink: 0 };
        v.g.add(v.m);
        stage.scene.add(v.g);
        this.balls.set(slot, v);
      }
      const dx = x - v.x;
      const dz = z - v.z;
      const d = Math.hypot(dx, dz);
      v.x = x;
      v.z = z;
      if (d > 0.004 && d < 2) v.m.quaternion.premultiply(q.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), d / R));
      else { // resting: turn to look at the camera
        const look = Math.atan2(stage.camera.position.x - x, stage.camera.position.z - z);
        v.m.quaternion.slerp(q.setFromAxisAngle(axis.set(0, 1, 0), look), 1 - Math.exp(-dt * 6));
      }
      v.sink = done ? Math.min(1, v.sink + dt * 2.4) : 0;
      v.g.position.set(x, y - v.sink * 1.5, z);
      v.g.visible = v.sink < 1;
      const at = !done && b.ph !== 'intro' && b.ph !== 'result' ? stage.project(x, y + 0.85, z) : null;
      if (at) this.hud.tag(slot, ...at); else this.hud.tag(slot, 0, 0, null);
    }
    for (const [slot, v] of this.balls) if (!b.b.some((r) => r[0] === slot)) { stage.drop(v.g); this.balls.delete(slot); this.hud.tag(slot, 0, 0, null); }
    this.#aimLine(b, time);
    this.#camera(b, dt);
  }

  #aimLine(s, time) {
    const me = this.balls.get(s.turn);
    const on = s.ph === 'aim' && me;
    this.halo.visible = !!on;
    if (on) {
      const p = me.g.position;
      this.halo.position.set(p.x, p.y - R + 0.06, p.z);
      this.halo.scale.setScalar(1 + Math.sin(time * 5) * 0.12);
      this.halo.material.color.set(COLORS[s.turn]);
    }
    const n = on && s.a ? 3 + Math.round(s.a[1] * (this.dots.length - 3)) : 0;
    this.dots.forEach((m, i) => {
      m.visible = i < n;
      if (!m.visible) return;
      const d = 0.95 + i * 0.62;
      const ang = s.yaw + s.a[0];
      const x = me.x + Math.cos(ang) * d;
      const z = me.z + Math.sin(ang) * d;
      m.position.set(x, (floorAt(this.hole, x, z) ?? me.g.position.y - R) + 0.22, z);
      m.material.color.setHSL(0.33 - 0.33 * (i / this.dots.length), 1, 0.58);
      m.scale.setScalar(i === n - 1 ? 0.3 : 0.15);
    });
  }

  #camera(s, dt) {
    const { stage } = this;
    const { box } = this.course.userData;
    const cx = (box.x0 + box.x1) / 2;
    const cz = (box.z0 + box.z1) / 2;
    const wide = Math.max((box.x1 - box.x0) / Math.min(1.78, stage.camera.aspect), (box.z1 - box.z0) * 1.05);
    if (s.ph === 'intro' || s.ph === 'result' || s.turn < 0) {
      const k = s.ph === 'intro' ? Math.min(1, (performance.now() - this.introAt) / 4200) : 0;
      if (k < 0.45 && s.ph === 'intro') { // first a look at the cup, then the whole hole
        const [x, z] = this.hole.cup;
        const y = floorAt(this.hole, x, z);
        stage.glide([x - 7 + k * 6, y + 5, z + 8], [x, y + 1, z], k < 0.02 ? Infinity : 4, dt);
      } else stage.glide([cx, wide * 1.12, cz + wide * 0.98], [cx, 0, cz + 0.8], 2.6, dt);
      return;
    }
    const b = this.balls.get(s.turn);
    if (!b) return;
    const p = b.g.position;
    const yaw = s.yaw; // fixed for the whole turn: "forward" on the phone never moves under your thumb
    const back = s.ph === 'aim' ? 8.2 : 10;
    const high = s.ph === 'aim' ? 5 : 6.2;
    const floor = floorAt(this.hole, p.x, p.z) ?? 0;
    const y = Math.max(floor, p.y - R, -1);
    stage.glide([p.x - Math.cos(yaw) * back, y + high, p.z - Math.sin(yaw) * back], [p.x + Math.cos(yaw) * 4, y + 0.4, p.z + Math.sin(yaw) * 4], s.ph === 'aim' ? 3.4 : 4.5, dt);
  }

  dispose() {
    this.gone = true;
    this.off?.();
    this.stage.dispose();
    this.hud.dispose();
  }
}

/** @type {import('../../shared/contracts.js').ClientGame} */
export const golf = { meta, mount: (ctx) => new GolfView(ctx) };
