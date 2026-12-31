import * as THREE from 'three';
export { THREE };

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
export const mat = lambert;

// One renderer is passed on from game to game. Three.js never lets go of a renderer completely, and browsers allow only a
// few WebGL contexts, so making a new one per match would wear out a TV that plays all evening.
let spare = null;
let learned = null; // the resolution a slow device settled on, so that the next game starts with it

/** Renderer, light, sea, camera and the frame loop of a 3D party game. */
export class Stage {
  constructor(root, frame, { sea = -7, sky = '#8fd6e8', fog = [55, 150], shadow = 26 } = {}) {
    this.root = root;
    this.renderer = spare ?? new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    spare = null;
    this.ratio = learned ?? Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    root.prepend(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(sky);
    this.scene.fog = new THREE.Fog(sky, ...fog);
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 400);
    this.look = new THREE.Vector3();
    this.scene.add(this.air = new THREE.HemisphereLight('#fffbe8', '#5fa58f', 1.7));
    this.sun = new THREE.DirectionalLight('#fff0c9', 2.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: 1, far: 120 });
    this.scene.add(this.sun, this.sun.target);
    this.aimSun(0, 0);
    if (sea !== null) {
      this.sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 60, 60).rotateX(-Math.PI / 2), lambert('#2fb3c4', { flatShading: true }));
      this.sea.position.y = sea;
      this.scene.add(this.sea);
      this.waves = Float32Array.from({ length: this.sea.geometry.attributes.position.count }, () => Math.random() * 6.28);
    }
    this.bits = [];
    this.onFrame = frame;
    this.slow = 0;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(root);
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.#frame);
  }

  /** Another world: colours of sky, sea and light. `glow` makes the sea shine by itself (lava). */
  theme({ sky, sea, glow = '#000000', air = '#fffbe8', ground = '#5fa58f', bright = 1.7, sun = '#fff0c9', strong = 2.1, stars = false }) {
    this.scene.background.set(sky);
    this.scene.fog.color.set(sky);
    this.air.color.set(air);
    this.air.groundColor.set(ground);
    this.air.intensity = bright;
    this.sun.color.set(sun);
    this.sun.intensity = strong;
    if (this.sea) {
      this.sea.visible = !!sea;
      this.sea.material = new THREE.MeshLambertMaterial({ color: sea ?? '#000000', emissive: glow, flatShading: true });
    }
    if (stars && !this.stars) {
      const at = Float32Array.from({ length: 2100 }, () => Math.random() - 0.5);
      for (let i = 0; i < at.length; i += 3) { const k = 170 / Math.hypot(at[i], at[i + 1], at[i + 2]); at[i] *= k; at[i + 1] *= k; at[i + 2] *= k; }
      const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3));
      this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, fog: false }));
      this.scene.add(this.stars);
    }
    if (this.stars) this.stars.visible = stars;
  }

  aimSun(x, z) {
    this.sun.position.set(x - 14, 34, z + 12);
    this.sun.target.position.set(x, 0, z);
  }

  resize() {
    const { width, height } = this.root.getBoundingClientRect();
    if (!width || !height) return;
    this.w = width;
    this.h = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  #frame = (now) => {
    this.raf = requestAnimationFrame(this.#frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    // A weak TV: draw fewer pixels rather than fewer frames.
    this.slow = now - this.last > 30 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.ratio > 0.6) {
      this.slow = 0;
      learned = this.ratio *= 0.8;
      if (this.ratio < 1) this.renderer.shadowMap.type = THREE.BasicShadowMap;
      this.renderer.setPixelRatio(this.ratio);
      this.resize();
    }
    this.last = now;
    this.time = now / 1000;
    if (this.sea) {
      const p = this.sea.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(this.time * 0.9 + this.waves[i]) * 0.35);
      p.needsUpdate = true;
    }
    this.onFrame(dt, this.time);
    this.#moveBits(dt);
    this.camera.lookAt(this.look);
    this.renderer.render(this.scene, this.camera);
  };

  /** Eases the camera to a place; k = how quickly (per second). */
  glide(pos, look, k, dt) {
    const a = k === Infinity ? 1 : 1 - Math.exp(-k * dt);
    this.camera.position.lerp(tmp.set(...pos), a);
    this.look.lerp(tmp.set(...look), a);
  }

  /** Pixel position of a point in the world (for name tags); null when it is behind the camera. */
  project(x, y, z) {
    tmp.set(x, y, z).project(this.camera);
    return tmp.z > 1 ? null : [(tmp.x * 0.5 + 0.5) * this.w, (-tmp.y * 0.5 + 0.5) * this.h];
  }

  /** A burst of little pieces. */
  burst(x, y, z, colors, n = 16, speed = 7, size = 0.16) {
    for (let i = 0; i < n && this.bits.length < 260; i++) {
      const m = new THREE.Mesh(BIT, bitMat(colors[i % colors.length]));
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.6);
      m.position.set(x, y, z);
      m.scale.setScalar(size * (0.6 + Math.random()));
      m.userData = { vx: Math.cos(a) * v * 0.7, vy: v * (0.6 + Math.random() * 0.7), vz: Math.sin(a) * v * 0.7, life: 0.7 + Math.random() * 0.6 };
      this.scene.add(m);
      this.bits.push(m);
    }
  }

  #moveBits(dt) {
    this.bits = this.bits.filter((m) => {
      const u = m.userData;
      u.life -= dt;
      u.vy -= 16 * dt;
      m.position.x += u.vx * dt;
      m.position.y += u.vy * dt;
      m.position.z += u.vz * dt;
      m.rotation.x += dt * 9;
      m.rotation.y += dt * 7;
      if (u.life < 0.25) m.scale.multiplyScalar(Math.exp(-dt * 9));
      if (u.life > 0) return true;
      this.scene.remove(m);
      return false;
    });
  }

  /** Removes a group from the scene and frees what it made. Shared geometry is marked with userData.keep. */
  drop(group) {
    this.scene.remove(group);
    free(group);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    free(this.scene);
    this.sun.shadow.map?.dispose();
    this.renderer.domElement.remove();
    this.renderer.renderLists.dispose();
    if (spare) { // two games were open at once: one renderer is enough to keep
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    } else spare = this.renderer;
  }
}
const tmp = new THREE.Vector3();
const free = (root) => root.traverse((o) => {
  if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
  for (const m of [o.material].flat()) if (m && !m.userData.keep) { m.map?.dispose(); m.dispose(); }
});
const keep = (x) => { x.userData.keep = true; return x; };
const BIT = keep(new THREE.TetrahedronGeometry(1));
const bitMats = new Map();
const bitMat = (c) => { if (!bitMats.has(c)) bitMats.set(c, keep(new THREE.MeshBasicMaterial({ color: c }))); return bitMats.get(c); };

// ── monkeys ──
const SPHERE = keep(new THREE.SphereGeometry(1, 20, 14));
const SMALL = keep(new THREE.SphereGeometry(1, 12, 8));
const LIMB = keep(new THREE.CapsuleGeometry(1, 2, 3, 8));
const TAIL = keep(new THREE.TorusGeometry(1, 0.22, 6, 14, 4.4));
const SKIN = keep(lambert('#ffd9a8'));
const DARK = keep(new THREE.MeshBasicMaterial({ color: '#1d1512' }));
const WHITE = keep(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
const part = (geo, m, x, y, z, sx, sy = sx, sz = sx) => {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  o.castShadow = true;
  return o;
};
/** A face looking along +z, on a head of radius 1 around the origin. */
function face(g, fur) {
  const ear = (s) => {
    g.add(part(SPHERE, fur, s * 1.02, 0.12, -0.05, 0.42, 0.44, 0.2), part(SMALL, SKIN, s * 1.06, 0.12, 0.07, 0.27, 0.29, 0.12));
  };
  ear(1);
  ear(-1);
  g.add(
    part(SPHERE, SKIN, 0.3, 0.16, 0.62, 0.42, 0.46, 0.4), part(SPHERE, SKIN, -0.3, 0.16, 0.62, 0.42, 0.46, 0.4), // around the eyes
    part(SPHERE, SKIN, 0, -0.32, 0.68, 0.58, 0.4, 0.46), // muzzle
    part(SMALL, DARK, 0.27, 0.2, 0.99, 0.13, 0.18, 0.08), part(SMALL, DARK, -0.27, 0.2, 0.99, 0.13, 0.18, 0.08),
    part(SMALL, WHITE, 0.31, 0.27, 1.06, 0.045), part(SMALL, WHITE, -0.23, 0.27, 1.06, 0.045),
    part(SMALL, DARK, 0.09, -0.16, 1.12, 0.045), part(SMALL, DARK, -0.09, -0.16, 1.12, 0.045), // nostrils
    part(SMALL, DARK, 0, -0.42, 1.09, 0.24, 0.05, 0.06), // mouth
    part(SMALL, fur, 0, 1.02, 0.1, 0.12, 0.3, 0.12), part(SMALL, fur, 0.14, 0.98, 0.08, 0.1, 0.22, 0.1), // tuft
  );
}

/** A monkey rolled up into a ball of radius r: ears, face, and a tail wrapped around. */
export function monkeyBall(color, r) {
  const g = new THREE.Group();
  const fur = lambert(color);
  g.add(part(SPHERE, fur, 0, 0, 0, 1));
  face(g, fur);
  const tail = part(TAIL, fur, 0, -0.1, -0.2, 0.92, 0.92, 0.6);
  tail.rotation.set(Math.PI / 2, 0, 0.8);
  g.add(tail);
  g.scale.setScalar(r);
  return g;
}

/** A standing monkey about 1.75 units tall, feet at y = 0, looking along +z. pose({ run, air, lie }) moves arms and legs. */
export function monkey(color) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const fur = lambert(color);
  body.add(part(SPHERE, fur, 0, 0.62, 0, 0.38, 0.42, 0.33), part(SPHERE, SKIN, 0, 0.58, 0.13, 0.26, 0.29, 0.24));
  const head = new THREE.Group();
  head.position.set(0, 1.22, 0.03);
  head.scale.setScalar(0.43);
  head.add(part(SPHERE, fur, 0, 0, 0, 1));
  face(head, fur);
  body.add(head);
  const limb = (x, y, len, foot) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(part(LIMB, fur, 0, -len / 2, 0, 0.095, len / 4, 0.095), part(SMALL, SKIN, 0, -len, foot ? 0.07 : 0, 0.13, 0.1, foot ? 0.19 : 0.13));
    body.add(pivot);
    return pivot;
  };
  const arms = [limb(-0.36, 0.88, 0.42), limb(0.36, 0.88, 0.42)];
  const legs = [limb(-0.18, 0.36, 0.3, true), limb(0.18, 0.36, 0.3, true)];
  const tail = part(TAIL, fur, 0, 0.62, -0.5, 0.26, 0.26, 0.26);
  tail.rotation.set(0, Math.PI / 2, 0);
  body.add(tail);
  let phase = Math.random() * 6;
  g.userData.pose = (dt, { run = 0, air = false, cheer = false, dash = false } = {}) => {
    phase += dt * (4 + run * 2.1);
    const s = Math.min(1, run / 4);
    const w = Math.sin(phase) * s;
    legs[0].rotation.x = air ? -0.7 : w * 0.9;
    legs[1].rotation.x = air ? 0.5 : -w * 0.9;
    const up = air || cheer ? 2.6 + (cheer ? Math.sin(phase * 2.4) * 0.35 : 0) : 0;
    arms[0].rotation.set(dash ? -1.5 : -w * 0.9, 0, up ? -up : -0.35 - (1 - s) * Math.sin(phase) * 0.06);
    arms[1].rotation.set(dash ? -1.5 : w * 0.9, 0, up || 0.35 + (1 - s) * Math.sin(phase) * 0.06);
    body.position.y = air ? 0 : Math.abs(Math.sin(phase)) * 0.09 * s + (cheer ? Math.abs(Math.sin(phase * 1.5)) * 0.3 : 0);
    body.rotation.x = dash ? 0.5 : s * 0.16;
    tail.rotation.x = Math.sin(phase * 0.7) * 0.25;
  };
  g.userData.pose(0);
  return g;
}

// ── scenery ──
const LEAF = keep(new THREE.ConeGeometry(0.42, 2.5, 4, 1).translate(0, 1.25, 0).scale(1, 1, 0.28));
const TRUNK = keep(new THREE.CylinderGeometry(0.17, 0.26, 1, 7));
const M_LEAF = [keep(lambert('#2f9a4d', { flatShading: true })), keep(lambert('#57b84a', { flatShading: true }))];
const M_TRUNK = keep(lambert('#a9764a', { flatShading: true }));
const M_SAND = keep(lambert('#f5dda0', { flatShading: true }));
const M_ROCK = keep(lambert('#8b7a68', { flatShading: true }));
export function palm(h = 4) {
  const g = new THREE.Group();
  const lean = (Math.random() - 0.5) * 0.35;
  for (let i = 0; i < 5; i++) {
    const t = part(TRUNK, M_TRUNK, lean * i * i * 0.18, (h / 5) * (i + 0.5), 0, 1 - i * 0.09, h / 5 + 0.05, 1 - i * 0.09);
    t.rotation.z = -lean * i * 0.4;
    g.add(t);
  }
  for (let i = 0; i < 8; i++) {
    const leaf = part(LEAF, M_LEAF[i % 2], lean * 2.9, h, 0, 1);
    leaf.rotation.set(0, (i / 8) * Math.PI * 2, 0);
    leaf.rotateX(1.75 + (i % 2) * 0.35);
    g.add(leaf);
  }
  return g;
}
const ISLET = keep(new THREE.IcosahedronGeometry(1, 1));
const STONE = keep(new THREE.DodecahedronGeometry(1, 0));
/** A little island with palms, standing in the sea at (x, z). */
export function islet(x, z, r, sea) {
  const g = new THREE.Group();
  g.add(part(ISLET, M_SAND, 0, 0, 0, r, r * 0.35, r * 0.8));
  for (let i = 0; i < Math.max(1, r / 2); i++) {
    const p = palm(3.5 + Math.random() * 2.5);
    p.position.set((Math.random() - 0.5) * r, r * 0.24, (Math.random() - 0.5) * r * 0.7);
    p.rotation.y = Math.random() * 6;
    g.add(p);
  }
  g.position.set(x, sea, z);
  return g;
}
export function rock(r) {
  const o = part(STONE, M_ROCK, 0, 0, 0, r, r * 0.8, r);
  o.rotation.set(Math.random() * 3, Math.random() * 3, 0);
  return o;
}
/** Two-tone squares; `size` = world units per square when uv = world position. */
export function checker(a, b, size = 2) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = a;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = b;
  g.fillRect(0, 0, 32, 32);
  g.fillRect(32, 32, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / (size * 2), 1 / (size * 2));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Along the banana, from the stem to the tip: [angle on the curve, thickness, colour]
const BANANA = [
  [-1.72, 0, '#5a3d14'], [-1.72, 0.12, '#5a3d14'], [-1.66, 0.125, '#7a5a1c'], [-1.56, 0.09, '#a8ae3c'], [-1.4, 0.095, '#c3c23f'], [-1.22, 0.17, '#e6d341'],
  [-0.95, 0.28, '#ffdc3c'], [-0.55, 0.35, '#ffd93a'], [0, 0.37, '#ffd736'], [0.5, 0.345, '#ffd93a'], [0.88, 0.26, '#ffdc3c'], [1.14, 0.14, '#f0cb38'],
  [1.24, 0.085, '#6b4a16'], [1.31, 0.075, '#2e1f0c'], [1.31, 0, '#2e1f0c'],
];
let bananaShape = null;
/** One banana, about 2.4 wide, lying on its back like a smile; the stem is on the left. */
export function banana(size = 1) {
  if (!bananaShape) {
    const SIDES = 20;
    const rings = [];
    for (let i = 0; i < BANANA.length - 1; i++) { // smooth between the points of the list, except at the flat ends
      const [a, b] = [BANANA[i], BANANA[i + 1]];
      const n = a[0] === b[0] || b[0] - a[0] < 0.11 ? 1 : 5;
      for (let k = 0; k < n; k++) {
        const u = k / n;
        const [p, q] = [BANANA[i - 1] ?? a, BANANA[i + 2] ?? b];
        const cubic = 0.5 * (2 * a[1] + (b[1] - p[1]) * u + (2 * p[1] - 5 * a[1] + 4 * b[1] - q[1]) * u * u + (3 * a[1] - p[1] - 3 * b[1] + q[1]) * u ** 3);
        rings.push([a[0] + (b[0] - a[0]) * u, n === 1 ? a[1] : cubic, new THREE.Color(a[2]).lerp(new THREE.Color(b[2]), u)]);
      }
    }
    rings.push([BANANA.at(-1)[0], 0, new THREE.Color(BANANA.at(-1)[2])]);
    const pos = [];
    const col = [];
    const idx = [];
    const edge = new THREE.Color('#c98f1e');
    const c = new THREE.Color();
    rings.forEach(([a, r, color], i) => {
      const [x, y] = [Math.sin(a) * 1.18, 0.55 - Math.cos(a) * 1.02];
      for (let k = 0; k <= SIDES; k++) {
        const t = (k / SIDES) * Math.PI * 2;
        const ridge = Math.cos(t * 5); // a banana has five soft edges
        const w = r * (1 + 0.07 * ridge);
        pos.push(x + Math.sin(a) * Math.cos(t) * w, y - Math.cos(a) * Math.cos(t) * w, Math.sin(t) * w);
        c.copy(color).lerp(edge, r > 0.2 && ridge > 0.95 ? 0.4 : 0);
        col.push(c.r, c.g, c.b);
        if (i && k) { const [p, q] = [(i - 1) * (SIDES + 1) + k, i * (SIDES + 1) + k]; idx.push(p - 1, q - 1, p, p, q - 1, q); }
      }
    });
    bananaShape = new THREE.BufferGeometry();
    bananaShape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bananaShape.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    bananaShape.setIndex(idx);
    bananaShape.computeVertexNormals();
    bananaShape.userData.keep = true; // the next game uses it again
  }
  return part(bananaShape, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#6e4a00', emissiveIntensity: 0.35 }), 0, 0, 0, size);
}
export { part, SPHERE, SMALL };
