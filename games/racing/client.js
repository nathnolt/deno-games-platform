import { el } from '../../client/dom.js';
import { Hud } from '../../client/hud.js';
import { audio, play } from '../../client/sfx.js';
import { lever } from '../../client/pad-kit.js';
import { SnapshotBuffer, lerp } from '../../shared/interp.js';
import { SMALL, SPHERE, Stage, THREE, mat, monkey, palm, part, rock } from '../../client/stage3d.js';
import { COLORS, LIGHTS, meta } from './shared.js';
import { LANES, PIT, ROAD_W, TRACKS, build, curve, laneOffset, smooth, spot } from './track.js';

const THEMES = {
  table: { sky: '#f3dcb9', ground: ['#c98f56', '#c08549'], edge: '#7a4a26', road: '#34363d', props: 'table' },
  beach: { sky: '#9fdcee', ground: ['#f4dfa6', '#efd696'], edge: '#d1ad66', road: '#3a3d47', props: 'palms' },
  jungle: { sky: '#a7e0c0', ground: ['#6fc255', '#66b74c'], edge: '#8a5a34', road: '#33383a', props: 'jungle' },
  snow: { sky: '#cfe6f7', ground: ['#f4faff', '#e8f2fb'], edge: '#a9c4da', road: '#3d4654', props: 'snow' },
  night: { sky: '#141a3a', ground: ['#2b3566', '#27305d'], edge: '#171d40', road: '#202229', props: 'night' },
};
const nth = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** A strip along the track from offset o1 to o2 (either may be a function of s), at height `up` above the road. */
function strip(g, s0, s1, o1, o2, up, material, step = 0.35) {
  const n = Math.max(2, Math.ceil((s1 - s0) / step));
  const pos = [];
  const uv = [];
  const idx = [];
  const at = (o, s) => (typeof o === 'function' ? o(s) : o);
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const a = spot(g, s, at(o1, s));
    const b = spot(g, s, at(o2, s));
    pos.push(a.x, a.y + up, a.z, b.x, b.y + up, b.z);
    uv.push(0, s, 1, s);
    if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

function buildTrackMesh(g, theme) {
  const group = new THREE.Group();
  const side = (c, extra) => mat(c, { side: THREE.DoubleSide, ...extra });
  const LIFT = 0.16; // the road lies on the ground like a real set
  const W = ROAD_W / 2;
  const tar = side(theme.road);
  const cols = 16; // narrow pieces: one wide one would bend through the lines on it where the road turns and climbs at once
  for (let i = 0; i < cols; i++) group.add(strip(g, 0, g.L, -W + (i * ROAD_W) / cols, -W + ((i + 1) * ROAD_W) / cols, LIFT, tar));
  // the edge: a thin wall down to the ground, or the thickness of a bridge
  const wall = (o) => {
    const n = Math.ceil(g.L / 0.5);
    const pos = [];
    const idx = [];
    for (let i = 0; i <= n; i++) {
      const p = spot(g, (g.L * i) / n, o);
      pos.push(p.x, p.y + LIFT, p.z, p.x, p.y > 0.25 ? p.y - 0.12 : 0, p.z);
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, side('#23252b'));
    m.castShadow = true;
    return m;
  };
  group.add(wall(-W), wall(W));
  // kerbs on the corners
  const c = document.createElement('canvas');
  c.width = 4; c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 32);
  x.fillStyle = '#e2392f'; x.fillRect(0, 0, 4, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.9);
  const kerb = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
  for (let s = 0; s < g.L;) {
    if (!curve(g, s)) { s += 0.2; continue; }
    const from = s;
    while (s < g.L && curve(g, s)) s += 0.2;
    group.add(strip(g, from, s, -W, -W + 0.3, LIFT + 0.012, kerb), strip(g, from, s, W - 0.3, W, LIFT + 0.012, kerb));
  }
  // slots with their two metal rails
  const metal = side('#c9ced6');
  const dark = side('#0b0c0e');
  const slot = (s0, s1, o) => {
    const f = typeof o === 'function' ? o : () => o;
    group.add(strip(g, s0, s1, (s) => f(s) - 0.1, (s) => f(s) + 0.1, LIFT + 0.006, metal), strip(g, s0, s1, (s) => f(s) - 0.035, (s) => f(s) + 0.035, LIFT + 0.014, dark));
  };
  for (let l = 0; l < LANES; l++) slot(0, g.L, laneOffset(l));
  // start and finish
  for (let i = 0; i < 9; i++) for (let k = 0; k < 2; k++) group.add(strip(g, k * 0.4 - 0.4, k * 0.4, -W + (i * ROAD_W) / 9, -W + ((i + 1) * ROAD_W) / 9, LIFT + 0.018, side((i + k) % 2 ? '#ffffff' : '#15161a')));
  // what holds a bridge up
  const post = mat('#e9e3d6');
  for (let s = 0; s < g.L; s += 3) {
    const p = spot(g, s);
    if (p.y < 0.9) continue;
    const under = Array.from({ length: Math.round(g.L / 0.5) }, (_, i) => spot(g, i * 0.5)).some((q) => q.y < 0.6 && Math.hypot(q.x - p.x, q.z - p.z) < ROAD_W / 2 + 0.7);
    if (under) continue;
    for (const o of [-W + 0.4, W - 0.4]) { const q = spot(g, s, o); group.add(part(new THREE.CylinderGeometry(0.2, 0.28, q.y, 8), post, q.x, q.y / 2, q.z, 1)); }
  }
  // the gantry with the lamps
  const p = spot(g, 1.2);
  const gantry = new THREE.Group();
  for (const s of [-1, 1]) gantry.add(part(new THREE.CylinderGeometry(0.14, 0.14, 3.6, 8), mat('#d8dde6'), s * (W + 0.45), 1.8, 0, 1));
  gantry.add(part(new THREE.BoxGeometry(ROAD_W + 1.3, 0.85, 0.4), mat('#1c1f27'), 0, 3.6, 0, 1));
  const lamps = Array.from({ length: LIGHTS }, (_, i) => { const m = part(SPHERE, new THREE.MeshBasicMaterial({ color: '#401210' }), (i - (LIGHTS - 1) / 2) * 0.85, 3.6, 0.22, 0.29, 0.29, 0.14); gantry.add(m); return m; });
  gantry.position.set(p.x, p.y, p.z);
  gantry.rotation.y = Math.PI / 2 - p.h;
  group.add(gantry);
  group.userData.lamps = lamps;
  return group;
}

/** Is (x, z) clear of the road by `far`? */
const clear = (g, x, z, far) => { for (let s = 0; s < g.L; s += 0.8) { const p = spot(g, s); if (Math.hypot(p.x - x, p.z - z) < far + ROAD_W / 2) return false; } return true; };

function scenery(g, theme) {
  const group = new THREE.Group();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const box = (w, h, d, c, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  // the ground: a slab, so that the whole set looks like something you could put on a shelf
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const x = cv.getContext('2d');
  x.fillStyle = theme.ground[0]; x.fillRect(0, 0, 256, 128);
  if (theme.props === 'table') for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? theme.ground[1] : '#d29a60'; x.fillRect(0, i * 16, 256, 15); x.fillStyle = '#0000000e'; for (let k = 0; k < 5; k++) x.fillRect(rnd() * 256, i * 16 + rnd() * 14, 30 + rnd() * 80, 1); }
  else for (let i = 0; i < 90; i++) { x.fillStyle = theme.ground[1]; x.beginPath(); x.ellipse(rnd() * 256, rnd() * 128, 4 + rnd() * 16, 2 + rnd() * 7, 0, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(56, 32).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: t }));
  top.receiveShadow = true;
  group.add(top);
  box(56, 1.6, 32, theme.edge, 0, -0.82, 0);
  const place = (make, count, far, tries = 60) => {
    for (let i = 0, n = 0; i < tries && n < count; i++) {
      const px = (rnd() - 0.5) * 52;
      const pz = (rnd() - 0.5) * 28;
      if (!clear(g, px, pz, far)) continue;
      const m = make();
      m.position.x = px;
      m.position.z = pz;
      m.rotation.y = rnd() * 6;
      group.add(m);
      n++;
    }
  };
  // Tall things in front of the track would hide cars.
  const low = (h) => () => { const p = palm(h); return p; };
  if (theme.props === 'palms' || theme.props === 'jungle') { place(low(2.6), theme.props === 'jungle' ? 12 : 8, 1.5, 140); place(() => rock(0.5 + rnd() * 0.5), 9, 0.7, 120); }
  if (theme.props === 'snow') {
    place(() => { const f = new THREE.Group(); f.add(part(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 6), mat('#7a5233'), 0, 0.35, 0, 1)); for (let i = 0; i < 3; i++) f.add(part(new THREE.ConeGeometry(1 - i * 0.24, 1.1, 8), mat(i % 2 ? '#e9f5ff' : '#2f7d5a', { flatShading: true }), 0, 1 + i * 0.65, 0, 1)); return f; }, 14, 1.1, 200);
    place(() => rock(0.6), 5, 0.8);
  }
  if (theme.props === 'night') place(() => { const f = new THREE.Group(); f.add(part(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6), mat('#8d97c4'), 0, 2.1, 0, 1), part(SPHERE, new THREE.MeshBasicMaterial({ color: '#fff3c2' }), 0, 4.3, 0, 0.3)); return f; }, 12, 0.6, 160);
  if (theme.props === 'table') { // the set is really on a kitchen table
    const mug = new THREE.Group();
    mug.add(part(new THREE.CylinderGeometry(1.5, 1.35, 2.8, 24), mat('#3d9bb0'), 0, 1.4, 0, 1), part(new THREE.CylinderGeometry(1.32, 1.32, 0.05, 24), mat('#4a2a17'), 0, 2.79, 0, 1));
    const ear = part(new THREE.TorusGeometry(0.75, 0.2, 8, 16), mat('#3d9bb0'), 1.6, 1.4, 0, 1);
    mug.add(ear);
    mug.position.set(12, 0, -1.5);
    group.add(mug);
    box(5.2, 0.55, 3.6, '#c9463d', -10, 0.28, 0, 0.35); box(4.8, 0.5, 3.4, '#f4e9d2', -10.1, 0.8, 0.1, 0.12); box(5, 0.5, 3.5, '#3f6fb5', -9.9, 1.3, 0, 0.5);
    for (const [px, pz, c, ry] of [[6, -4.2, '#ffc93c', 0.4], [14.2, 3.4, '#3ecf6b', 1], [-4.6, -3.4, '#ff5a4f', 0.2]]) { box(1.1, 1.1, 1.1, c, px, 0.55, pz, ry); }
    const pencil = part(new THREE.CylinderGeometry(0.16, 0.16, 6, 6).rotateZ(Math.PI / 2), mat('#ffb52e'), 0.5, 0.17, -3.6, 1);
    pencil.rotation.y = 0.3;
    group.add(pencil);
  }
  // people in the stands, at the back
  box(14, 0.7, 1.2, '#b9c0cc', 0, 0.35, -14.7);
  box(14, 1.4, 1, '#a6aebc', 0, 0.7, -15.6);
  const fans = [];
  for (let i = 0; i < 12; i++) { const m = monkey(COLORS[(i * 5) % 8]); m.scale.setScalar(0.72); m.position.set(-6 + i * 1.1, i % 2 ? 1.4 : 0.7, i % 2 ? -15.6 : -14.7); group.add(m); fans.push(m); }
  group.userData.fans = fans;
  return group;
}

/** A little racing car with its monkey, nose towards +x, about 1.7 long. */
function car(color) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const paint = mat(color);
  const black = mat('#17181c');
  const white = mat('#fff6e6');
  const b = (w, h, d, m, x, y, z) => { const o = part(new THREE.BoxGeometry(w, h, d), m, x, y, z, 1); body.add(o); return o; };
  b(1.3, 0.2, 0.5, paint, 0, 0.24, 0);
  body.add(part(SPHERE, paint, 0.42, 0.28, 0, 0.5, 0.17, 0.2));
  b(0.12, 0.05, 0.86, white, 0.82, 0.16, 0);
  b(0.72, 0.2, 0.72, paint, -0.18, 0.25, 0);
  b(0.2, 0.05, 0.86, white, -0.78, 0.62, 0);
  for (const s of [-1, 1]) b(0.2, 0.3, 0.04, paint, -0.78, 0.5, s * 0.41);
  const wheels = [];
  for (const [x, r] of [[0.52, 0.19], [-0.52, 0.23]]) for (const s of [-1, 1]) {
    const w = part(new THREE.CylinderGeometry(r, r, 0.2, 12).rotateX(Math.PI / 2), black, x, r, s * 0.42, 1);
    w.add(part(new THREE.BoxGeometry(r * 1.1, 0.05, 0.21), white, 0, 0, 0, 1));
    body.add(w);
    wheels.push([w, r]);
  }
  // the driver: a head in a helmet of the same colour
  const skin = mat('#ffd9a8');
  body.add(part(SPHERE, paint, -0.16, 0.6, 0, 0.27), part(SPHERE, skin, -0.02, 0.57, 0, 0.17, 0.17, 0.2), part(SMALL, black, 0.13, 0.61, 0.08, 0.035), part(SMALL, black, 0.13, 0.61, -0.08, 0.035));
  for (const s of [-1, 1]) body.add(part(SPHERE, skin, -0.16, 0.62, s * 0.29, 0.08, 0.1, 0.06));
  g.userData = { body, wheels };
  g.scale.setScalar(0.82); // eight of them fit side by side
  return g;
}

class RacingView {
  constructor(ctx) {
    this.ctx = ctx;
    this.buffer = new SnapshotBuffer(75);
    this.hud = new Hud(ctx, COLORS);
    this.stage = new Stage(this.hud.root, (dt, t) => this.#frame(dt, t), { sea: null, sky: '#d8e6ee', fog: [90, 220], shadow: 27 });
    this.stage.aimSun(0, 0);
    this.cars = new Map();
    this.lights = el('div', { class: 'rc-lights hidden' }, ...Array.from({ length: LIGHTS }, () => el('i')));
    this.hud.ui.append(this.lights);
    if (!document.getElementById('rc-css')) document.head.append(el('style', { id: 'rc-css', textContent: `
      .rc-lights { position: absolute; left: 50%; top: 9%; transform: translateX(-50%); display: flex; gap: .5em; background: #111319e6; border-radius: 1em; padding: .6em .8em; }
      .rc-lights i { width: 2.6em; height: 2.6em; border-radius: 50%; background: #3a1513; }
      .rc-lights i.on { background: #ff3224; box-shadow: 0 0 1.2em #ff3224; }
      .rc-lever { position: absolute; left: 1em; bottom: 1em; width: 6.5em; height: min(44vh, 22em); background: #16302fd9; border-radius: 1em; pointer-events: auto; }
      .rc-lever .zone { position: absolute; inset: 0; display: block; touch-action: none; cursor: pointer; container-type: normal; }
      .rc-lever .slot { position: absolute; left: 1.7em; right: 1.7em; top: 1.9em; bottom: 1.9em; width: auto; height: auto; border: .2em solid #ffffffb3; border-radius: .8em; background: #0004; pointer-events: none; }
      .rc-lever .fill { position: absolute; left: 0; right: 0; bottom: 0; background: #ffffff66; border-radius: .6em; }
      .rc-lever .grip { position: absolute; left: -.7em; right: -.7em; height: 2em; margin: 0 0 -1em; border-radius: .7em; background: #fff; color: #14201f; display: grid; place-content: center; font-size: 1em; padding: .1em 0 0; }
      .rc-lever.hot .fill { background: #ff3b2e; }` }));
    if (ctx.me.slot >= 0) this.#keys();
  }

  /** On a computer the slider is on the screen: drag it, or hold the arrows up and down. It stays where it is, like on the phone. */
  #keys() {
    const send = this.ctx.sendInput;
    const speed = lever({ change: (g) => send({ g }), label: 'Speed' });
    const box = el('div', { class: 'rc-lever' }, speed.root);
    this.hud.ui.append(box);
    this.speed = speed;
    const held = new Set();
    let at = 0;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const dir = held.has('up') - held.has('down');
      if (!dir) return void (at = speed.value());
      at = Math.max(0, Math.min(1, at + dir * dt * 2.4));
      if (Math.abs(at - speed.value()) >= 0.02 || at === 0 || at === 1) speed.set(at);
    }, 25);
    const keys = { ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down' };
    const key = (e) => {
      if (e.target.closest?.('input, select, textarea, button') || !keys[e.code]) return;
      if (e.type === 'keyup') held.delete(keys[e.code]);
      else if (!e.repeat) { held.add(keys[e.code]); at = Math.max(0, Math.min(1, speed.value() + (keys[e.code] === 'up' ? 0.06 : -0.06))); speed.set(at); } // a tap is a small step
      e.preventDefault();
    };
    const blur = () => held.clear();
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    this.off = () => { clearInterval(timer); speed.off(); window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); window.removeEventListener('blur', blur); };
    this.hint = 'drag the slider, or hold the up and down arrows';
  }

  onRoom(room) { this.hud.setNames(room); }

  #setup(s) {
    this.track = TRACKS.find((t) => t.id === s.tr);
    this.g = build(this.track);
    const theme = THEMES[this.track.theme];
    const { scene } = this.stage;
    scene.background.set(theme.sky);
    scene.fog.color.set(theme.sky);
    if (this.track.theme === 'night') { this.stage.sun.intensity = 1.1; this.stage.sun.color.set('#bcc8ff'); }
    this.road = buildTrackMesh(this.g, theme);
    this.props = scenery(this.g, theme);
    scene.add(this.road, this.props);
    // every car's own lane, in its own colour: people find themselves, and see that it stays theirs
    for (const c of s.c) scene.add(strip(this.g, 0, this.g.L, c[2] - 0.15, c[2] + 0.15, 0.17, new THREE.MeshBasicMaterial({ color: COLORS[c[0]], transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })));
    this.laps = this.ctx.room.settings.laps;
    this.fuel = this.ctx.room.settings.fuel;
    if (this.fuel) { const p = strip(this.g, -PIT[0], -PIT[1], -ROAD_W / 2 + 0.32, ROAD_W / 2 - 0.32, 0.168, new THREE.MeshBasicMaterial({ color: '#36c46a', transparent: true, opacity: 0.55, side: THREE.DoubleSide })); scene.add(p); }
    this.hud.banner(this.track.name, this.hint && this.ctx.me.slot >= 0 && !matchMedia('(pointer: coarse)').matches ? this.hint : `${this.laps} laps${this.fuel ? ', stop on green for fuel' : ''}`, '#ffd37a', 3000);
    this.born = performance.now();
  }

  onSnapshot(s) {
    if (!this.track) this.#setup(s);
    this.s = s;
    this.buffer.push(s);
    for (const e of s.ev) setTimeout(() => !this.gone && this.#event(e, s), 75);
    const by = new Map(s.c.map((c) => [c[0], c]));
    const lead = by.get(s.ord[0]);
    this.speed?.root.parentElement.classList.toggle('hot', !!((by.get(this.ctx.me.slot)?.[5] ?? 0) & 128));
    const lap = Math.min(this.laps, Math.max(1, (lead?.[6] ?? 0) + 1));
    this.hud.setTitle(`Lap ${lap} of ${this.laps}`, s.rec ? `best ${s.rec[1].toFixed(2)} s, ${this.hud.name(s.rec[0])}` : this.track.name);
    this.hud.setPlayers(s.ord.map((slot, i) => { const c = by.get(slot); return { slot, value: i + 1, extra: c[5] & 2 ? 'finished' : c[5] & 1 ? 'off!' : this.fuel ? `fuel ${c[7]}` : '', on: !!(c[5] & 2), off: !!(c[5] & 1) }; }));
    const lamps = s.ph === 'lights';
    this.lights.classList.toggle('hidden', !lamps);
    [...this.lights.children].forEach((l, i) => l.classList.toggle('on', i < s.lm));
    this.road.userData.lamps.forEach((l, i) => l.material.color.set(lamps && i < s.lm ? '#ff3224' : s.ph === 'race' && !this.gonePast ? '#46e06a' : '#401210'));
    if (s.tl && s.ph === 'race') this.hud.setTitle(`${s.tl} s left`, 'the winner is home');
  }

  #event([kind, a, b], s) {
    const { hud, stage } = this;
    const c = this.cars.get(a)?.g.position;
    switch (kind) {
      case 'lamp': play('tick'); play('move'); break;
      case 'go': play('win'); hud.banner('Go!', '', '#7ef05a', 900); setTimeout(() => (this.gonePast = true), 2500); break;
      case 'off': play('fire'); play('out'); if (c) stage.burst(c.x, c.y + 0.4, c.z, [hud.color(a), '#ffd23f', '#ffffff'], 22, 9, 0.14); break;
      case 'back': play('ok'); break;
      case 'full': play('cup'); break;
      case 'record': hud.banner('Best lap', `${hud.name(a)}, ${b.toFixed(2)} s`, hud.color(a), 1300); play('cup'); break;
      case 'last': hud.banner('Last lap', '', '#ffd37a', 1300); play('alarm'); break;
      case 'finish':
        if (b === 1) { hud.banner(`${hud.name(a)} wins!`, '', hud.color(a), 2600); play('win'); this.party = performance.now() + 6000; const p = spot(this.g, 0); stage.burst(p.x, p.y + 2, p.z, [hud.color(a), '#ffd23f', '#ffffff'], 70, 13, 0.2); } else { hud.banner(nth(b), hud.name(a), hud.color(a), 1100); play('cup'); }
        break;
    }
  }

  onEnd() { this.#engines(false); }

  #frame(dt, time) {
    const smp = this.buffer.sample();
    if (!smp || !this.g) return;
    const { a, b, alpha } = smp;
    const { stage, g } = this;
    const old = new Map(a.c.map((r) => [r[0], r]));
    for (const r of b.c) {
      const [slot, d1, o1, v, slide, flags, , , fly] = r;
      const o = old.get(slot) ?? r;
      let m = this.cars.get(slot);
      if (!m) { m = { g: car(COLORS[slot]), tilt: 0 }; stage.scene.add(m.g); this.cars.set(slot, m); }
      const { body, wheels } = m.g.userData;
      if (fly) {
        const q = o[8] || fly;
        m.g.position.set(lerp(q[0], fly[0], alpha), lerp(q[1], fly[1], alpha) + 0.2, lerp(q[2], fly[2], alpha));
        m.g.rotation.y = -lerp(q[3], fly[3], alpha);
        m.tilt += dt * 9 * (fly[1] > 0.05 ? 1 : 0);
        body.rotation.set(fly[1] > 0.05 ? m.tilt : Math.PI, 0, 0);
        body.position.y = fly[1] > 0.05 ? 0 : 0.75;
      } else {
        const same = Math.abs(d1 - o[1]) < 4;
        const p = spot(g, same ? lerp(o[1], d1, alpha) : d1, same ? lerp(o[2], o1, alpha) : o1);
        const q = spot(g, d1 + 0.6, o1);
        m.g.position.set(p.x, p.y + 0.17, p.z);
        const drift = slide * 0.75; // the tail hangs out before the car lets go
        m.g.rotation.y = -(p.h - drift);
        const up = Math.atan2(q.y - p.y, 0.6);
        body.rotation.set(0, 0, up);
        body.position.set(0, 0, 0);
        m.tilt = 0;
        if (Math.abs(slide) > 0.45 && Math.random() < dt * 26) stage.burst(p.x, p.y + 0.3, p.z, ['#ffffff', '#d9dde4'], 1, 1.6, 0.11);
      }
      m.g.visible = !(flags & 16) || Math.sin(time * 28) > -0.2;
      for (const [w, rad] of wheels) w.rotation.z -= (v * dt) / rad;
      if (!m.warn) { // a red "!" over a car that is too fast for the next corner
        m.warn = new THREE.Group();
        const red = new THREE.MeshBasicMaterial({ color: '#ff2f22' });
        m.warn.add(part(new THREE.CylinderGeometry(0.2, 0.1, 0.85, 8), red, 0, 0.75, 0, 1), part(new THREE.SphereGeometry(0.13, 8, 6), red, 0, 0.12, 0, 1));
        m.g.add(m.warn);
      }
      m.warn.visible = !!(flags & 128) && !fly;
      if (m.warn.visible) { m.warn.position.y = 1.35 + Math.abs(Math.sin(time * 12)) * 0.25; m.warn.scale.setScalar(1.25); }
      m.v = v;
      const at = stage.project(m.g.position.x, m.g.position.y + 1.1, m.g.position.z);
      if (at) this.hud.tag(slot, ...at); else this.hud.tag(slot, 0, 0, null);
    }
    for (const [slot, m] of this.cars) if (!b.c.some((r) => r[0] === slot)) { stage.drop(m.g); this.cars.delete(slot); this.hud.tag(slot, 0, 0, null); }
    this.props.userData.fans.forEach((f, i) => f.userData.pose(dt * (0.7 + (i % 3) * 0.2), { cheer: performance.now() < (this.party ?? 0) || (i * 7 + Math.floor(time * 0.7)) % 9 === 0 }));
    this.#engines(b.ph === 'race', b);
    // the whole track is always in the picture
    const fit = Math.max(1, 1.72 / stage.camera.aspect);
    const k = Math.min(1, (performance.now() - this.born) / 3300);
    const far = [Math.sin(time * 0.12) * 0.8, 32.6 * fit, 23.9 * fit];
    if (k < 1) { // the camera starts at the grid
      const p = spot(g, -3);
      const e = smooth(k);
      stage.glide([lerp(p.x + 6, far[0], e), lerp(4, far[1], e), lerp(p.z + 8, far[2], e)], [lerp(p.x, 0, e), lerp(0.5, 0, e), lerp(p.z, 1, e)], Infinity, dt);
    } else stage.glide(far, [0, 0, 1], 3, dt);
  }

  /** The whine of little electric motors: one quiet tone per car. */
  #engines(on, s) {
    const { ctx } = audio;
    if (!on || !ctx || ctx.state !== 'running') {
      if (this.hum) { for (const h of this.hum.values()) h.o.stop(); this.hum = null; }
      return;
    }
    this.hum ??= new Map();
    for (const c of s.c) {
      let h = this.hum.get(c[0]);
      if (!h) {
        const o = ctx.createOscillator();
        const f = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        o.type = 'sawtooth';
        f.type = 'lowpass';
        gain.gain.value = 0;
        o.connect(f).connect(gain).connect(ctx.destination);
        o.start();
        h = { o, f, gain };
        this.hum.set(c[0], h);
      }
      const v = c[5] & 1 ? 0 : c[3];
      const t = ctx.currentTime;
      h.o.frequency.setTargetAtTime(70 + c[0] * 4 + v * 23, t, 0.05);
      h.f.frequency.setTargetAtTime(250 + v * 60, t, 0.05);
      h.gain.gain.setTargetAtTime(v > 0.3 ? 0.006 + v * 0.0006 : 0, t, 0.06);
    }
  }

  dispose() {
    this.gone = true;
    this.#engines(false);
    this.off?.();
    this.stage.dispose();
    this.hud.dispose();
  }
}

/** @type {import('../../shared/contracts.js').ClientGame} */
export const racing = { meta, mount: (ctx) => new RacingView(ctx) };
