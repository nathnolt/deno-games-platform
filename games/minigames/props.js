// How each little game looks. build(stage, group) -> { frame(w, dt, t, ctx), event(e, ctx), cam: [position, look] }
//   w = the arena part of the snapshot ({ a, b, alpha } so that motion can be smoothed)
import { SMALL, SPHERE, THREE, mat, palm, part, rock } from '../../client/stage3d.js';
import { play } from '../../client/sfx.js';
import { DISC, FIELD, PANIC, ROPE, TILES, TRACK } from './shared.js';

const lerp = (a, b, t) => a + (b - a) * t;
const box = (g, w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
const cyl = (g, r1, r2, h, m, x, y, z, n = 36) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, n), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
const field = (g) => {
  box(g, FIELD.w + 0.6, 1, FIELD.d + 0.6, mat('#f3dba0'), 0, -0.5, 0);
  box(g, FIELD.w + 1.6, 1, FIELD.d + 1.6, mat('#c79a5b'), 0, -0.85, 0);
  const m = mat('#f2cf6b');
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, FIELD.w + 0.8, 8).rotateZ(Math.PI / 2), m); a.position.set(0, 0.2, s * (FIELD.d / 2 + 0.2)); a.castShadow = true;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, FIELD.d + 0.8, 8).rotateX(Math.PI / 2), m); b.position.set(s * (FIELD.w / 2 + 0.2), 0.2, 0); b.castShadow = true;
    g.add(a, b);
  }
};

const GHOST = () => new THREE.MeshLambertMaterial({ color: '#bdeeff', emissive: '#6fd8ff', emissiveIntensity: 0.6, transparent: true, opacity: 0.35, depthWrite: false });
/** While the rope or the log is still a ghost: "too late" or "yes" for everybody, and then it counts. */
function practice(e, { hud, at, stage }) {
  const p = e[0] === 'graze' || e[0] === 'clear' ? at(e[1]) : null;
  if (p) stage.burst(p.x, p.y + 1.2, p.z, e[0] === 'clear' ? ['#7ef05a', '#ffffff'] : ['#6fd8ff', '#ffffff'], e[0] === 'clear' ? 10 : 7, 5, 0.12);
  if (e[0] === 'graze') play('wall', 0.4);
  if (e[0] === 'real') { play('alarm'); hud.banner('Now it is real!', '', '#ff8f2e', 1300); }
}

export const PROPS = {
  rope(stage, g) {
    box(g, 21, 1, 7, mat('#7fd957'), 0, -0.5, 0);
    box(g, 21.6, 1, 7.6, mat('#a86b3f'), 0, -0.9, 0);
    const X = 9;
    for (const s of [-1, 1]) { // two totems turn the rope
      const t = new THREE.Group();
      cyl(t, 0.7, 0.8, 1.6, mat('#d2703f'), 0, 0.8, 0, 10); cyl(t, 0.62, 0.7, 1.5, mat('#3d9bb0'), 0, 2.35, 0, 10); cyl(t, 0.55, 0.62, 1.4, mat('#e8b83a'), 0, 3.8, 0, 10);
      for (const y of [1, 2.5, 3.95]) for (const k of [-1, 1]) t.add(part(SPHERE, mat('#fff6e0'), -s * 0.52, y, k * 0.26, 0.17), part(SMALL, mat('#1d1512'), -s * 0.67, y, k * 0.26, 0.08));
      t.position.x = s * (X + 0.6);
      g.add(t);
    }
    const N = 40;
    const solid = mat('#e2483d');
    const ghost = GHOST();
    const rope = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 8, 6), solid, N * 3);
    rope.castShadow = true;
    rope.frustumCulled = false;
    g.add(rope);
    const m4 = new THREE.Matrix4();
    return {
      cam: [[0, 6.6, 15.5], [0, 1.9, 0]],
      frame({ a, b, alpha }) {
        const ang = lerp(a[0], b[0], alpha);
        rope.material = b[2] ? ghost : solid;
        rope.castShadow = !b[2];
        for (let i = 0; i < N * 3; i++) {
          const k = i / (N * 3 - 1);
          const r = ROPE.R * Math.pow(Math.sin(Math.PI * k), 0.62); // flat in the middle, so everybody jumps the same height
          m4.makeTranslation(lerp(-X, X, k), ROPE.y - Math.cos(ang) * r + 0.02, Math.sin(ang) * r);
          rope.setMatrixAt(i, m4);
        }
        rope.instanceMatrix.needsUpdate = true;
      },
      event(e, o) { if (e[0] === 'whip') play('whip', Math.min(1, e[1] / 20)); practice(e, o); },
    };
  },

  tiles(stage, g) {
    const list = [];
    for (let j = 0; j < TILES.m; j++) for (let i = 0; i < TILES.n; i++) {
      const m = box(g, TILES.size * 0.95, 0.5, TILES.size * 0.95, mat((i + j) % 2 ? '#ffc65c' : '#ffad3b'), (i + 0.5 - TILES.n / 2) * TILES.size, -0.25, (j + 0.5 - TILES.m / 2) * TILES.size);
      m.userData.base = m.material.color.clone();
      list.push({ m, y: 0 });
    }
    const hot = new THREE.Color('#ff4b3a');
    return {
      cam: [[0, 14.5, 12.5], [0, -0.6, 0.6]],
      frame({ b }, dt, t) {
        list.forEach(({ m }, i) => {
          const s = b[i];
          const o = list[i];
          if (s === '2') o.y -= dt * (6 + -o.y * 3); else o.y += (0 - o.y) * Math.min(1, dt * 9);
          m.visible = o.y > -9;
          if (o.y < -9) o.y = -9.1;
          m.position.y = -0.25 + o.y;
          m.position.x = (((i % TILES.n) + 0.5 - TILES.n / 2) * TILES.size) + (s === '1' ? Math.sin(t * 55 + i) * 0.06 : 0);
          m.material.color.copy(m.userData.base);
          if (s !== '0') m.material.color.lerp(hot, 0.75);
        });
      },
      event(e) { if (e[0] === 'crack') play('crack'); },
    };
  },

  sumo(stage, g) {
    const top = new THREE.Group();
    cyl(top, 1, 1, 0.6, mat('#fff0c9'), 0, -0.3, 0, 48);
    cyl(top, 0.93, 0.93, 0.02, mat('#ff8f6b'), 0, 0.006, 0, 48);
    cyl(top, 0.86, 0.86, 0.02, mat('#fff0c9'), 0, 0.014, 0, 48);
    cyl(top, 0.2, 0.2, 0.02, mat('#ff8f6b'), 0, 0.016, 0, 32);
    g.add(top);
    cyl(g, 1.3, 2.4, 7, mat('#a86b3f'), 0, -4, 0, 12);
    return {
      cam: [[0, 14.4, 13.6], [0, -0.3, 0.3]],
      frame({ a, b, alpha }) { const r = lerp(a, b, alpha); top.scale.set(r, 1, r); },
      event(e) { if (e[0] === 'dash') play('whip', 0.4); if (e[0] === 'bump') play('boing'); },
    };
  },

  log(stage, g) {
    cyl(g, DISC.log, DISC.log, 0.6, mat('#7fd957'), 0, -0.3, 0, 48);
    cyl(g, DISC.log * 0.62, DISC.log * 0.62, 0.02, mat('#93e26c'), 0, 0.01, 0, 48);
    cyl(g, DISC.log, 2.6, 4.5, mat('#a86b3f'), 0, -2.9, 0, 14);
    cyl(g, 0.8, 1, 1.6, mat('#8a4b2b'), 0, 0.8, 0, 12);
    let solid = -1;
    const own = (c) => { const m = mat(c).clone(); m.emissive ??= new THREE.Color(); return m; }; // it changes: not shared with others
    const arms = [0, 1].map((i) => {
      const p = new THREE.Group();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, DISC.log + 0.3, 12).rotateZ(Math.PI / 2), own(i ? '#ff5d73' : '#e2703a'));
      m.position.set(DISC.log / 2, 0.36, 0);
      m.castShadow = true;
      p.add(m);
      for (let k = 1; k < 4; k++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.4, 12).rotateZ(Math.PI / 2), own('#fff2dc')); s.position.set(k * 2.1, 0.36, 0); p.add(s); }
      p.visible = false;
      g.add(p);
      return p;
    });
    return {
      cam: [[0, 13.8, 13.6], [0, -0.2, 0.3]],
      frame({ a: from, b: to, alpha, time = 0 }) {
        const [a, b] = [from.a, to.a];
        const k = Math.max(0, 1 - to.gh / 1.2); // 0 = ghost, 1 = solid
        if (k !== solid) {
          solid = k;
          arms.forEach((p) => p.traverse((m) => { if (!m.isMesh) return; m.material.transparent = k < 1; m.material.opacity = 0.28 + 0.72 * k; m.material.emissive.set(k < 1 ? '#6fd8ff' : '#000000'); m.material.emissiveIntensity = 0.7 * (1 - k); m.castShadow = k === 1; }));
        }
        arms.forEach((p, i) => { p.visible = i < b.length; if (p.visible) p.rotation.y = -lerp(a[i] ?? b[i], b[i], alpha); });
      },
      event(e, o) { const { hud } = o; practice(e, o); if (e[0] === 'second') { play('alarm'); hud.banner('Two logs!', '', '#ff5d73', 1200); } },
    };
  },

  rain(stage, g) {
    field(g);
    const nuts = Array.from({ length: 26 }, () => {
      const s = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#31201a', transparent: true, depthWrite: false }));
      const n = part(SPHERE, mat('#7a4a2a'), 0, 0, 0, 0.7);
      g.add(s, n);
      return { s, n };
    });
    return {
      cam: [[0, 14, 11.5], [0, -0.5, 0.5]],
      frame({ b }, dt, t) {
        nuts.forEach(({ s, n }, i) => {
          const c = b[i];
          s.visible = n.visible = !!c;
          if (!c) return;
          const [x, z, k, big] = c;
          const r = big ? 1.9 : 1.15;
          s.position.set(x, 0.03, z);
          s.scale.setScalar(r * (0.45 + 0.55 * k));
          s.material.opacity = 0.2 + 0.45 * k;
          n.position.set(x, 0.5 + 17 * (1 - k * k), z);
          n.scale.setScalar(big ? 1.35 : 0.8);
          n.rotation.set(t * 3 + i, t * 2, 0);
        });
      },
      event(e) { if (e[0] === 'thud') { play('wall', 0.8); stage.burst(e[1], 0.3, e[2], ['#7a4a2a', '#fff6e0', '#e8cf94'], 9, 6, 0.16); } },
    };
  },

  bomb(stage, g) {
    field(g);
    for (const [x, z] of [[-10.5, -6], [10.5, -6.3], [-11, 4]]) { const p = palm(4.4); p.position.set(x, -0.4, z); g.add(p); }
    const b1 = new THREE.Group();
    const body = part(SPHERE, mat('#f5b32f'), 0, 0, 0, 0.42, 0.55, 0.42);
    b1.add(body);
    for (let i = 0; i < 5; i++) { const l = part(new THREE.ConeGeometry(0.12, 0.6, 4), mat('#3f9b45'), Math.cos(i * 1.26) * 0.14, 0.72, Math.sin(i * 1.26) * 0.14, 1); l.rotation.set(Math.sin(i * 1.26) * 0.5, 0, -Math.cos(i * 1.26) * 0.5); b1.add(l); }
    const spark = part(SMALL, new THREE.MeshBasicMaterial({ color: '#fff4b0' }), 0, 1.05, 0, 0.16);
    b1.add(spark);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.05, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff4b3a', transparent: true, depthWrite: false }));
    g.add(b1, ring);
    let tick = 0;
    return {
      cam: [[0, 14, 11.5], [0, -0.5, 0.5]],
      frame({ b }, dt, t, { at }) {
        const p = b[0] >= 0 ? at(b[0]) : null;
        b1.visible = ring.visible = !!p;
        if (!p) return;
        const hot = Math.max(0, 1 - b[1] / 5);
        b1.position.set(p.x, p.y + 2.5 + Math.sin(t * 8) * 0.08, p.z);
        b1.scale.setScalar(1 + Math.sin(t * (9 + hot * 26)) * 0.12 * (0.4 + hot));
        body.material.emissive.setRGB(hot * (Math.sin(t * (9 + hot * 26)) > 0 ? 0.9 : 0.1), 0, 0);
        spark.scale.setScalar(0.1 + Math.random() * 0.14);
        ring.position.set(p.x, 0.04, p.z);
        ring.scale.setScalar(1 + Math.sin(t * 9) * 0.1);
        tick -= dt;
        if (tick <= 0) { tick = Math.max(0.12, b[1] * 0.11); play('tick'); }
      },
      event(e, { hud }) {
        if (e[0] === 'got') { play('boing'); }
        if (e[0] === 'boom') { play('boom'); stage.burst(e[1], 1, e[2], ['#fff1b8', '#ff9f2e', '#ff5a4f', '#f5b32f'], 60, 14, 0.26); }
      },
    };
  },

  colors(stage, g) {
    const list = Array.from({ length: PANIC.n * PANIC.m }, (_, k) => {
      const x = ((k % PANIC.n) + 0.5 - PANIC.n / 2) * PANIC.size;
      const z = (Math.floor(k / PANIC.n) + 0.5 - PANIC.m / 2) * PANIC.size;
      return { m: box(g, PANIC.size * 0.96, 0.5, PANIC.size * 0.96, mat('#fff'), x, -0.25, z), y: 0 };
    });
    // a big sign at the back
    const sign = new THREE.Group();
    const face = box(sign, 7, 2.3, 0.3, mat('#fff'), 0, 0, 0);
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const text = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    text.position.z = 0.17;
    sign.add(text);
    for (const s of [-1, 1]) box(sign, 0.3, 4.4, 0.3, mat('#8a4b2b'), s * 2.8, -2.4, -0.1);
    sign.position.set(0, 3.4, -PANIC.m * PANIC.size / 2 - 1.1);
    sign.rotation.x = -0.25;
    g.add(sign);
    let shown = -1;
    return {
      cam: [[0, 14.2, 13.4], [0, 0.1, -0.7]],
      frame({ b }, dt) {
        const [call, drop, left, map] = b;
        if (shown !== call) {
          shown = call;
          face.material.color.set(PANIC.colors[call]);
          const x = c.getContext('2d');
          x.clearRect(0, 0, 512, 160);
          x.font = '800 118px Grandstander, sans-serif';
          x.textAlign = 'center';
          x.textBaseline = 'middle';
          x.fillStyle = '#14201f';
          x.fillText(PANIC.names[call], 256, 90);
          tex.needsUpdate = true;
        }
        list.forEach((o, i) => {
          const gone = drop && Number(map[i]) !== call;
          if (gone) o.y = Math.max(-12, o.y - dt * (5 - o.y * 3)); else o.y += (0 - o.y) * Math.min(1, dt * 11);
          o.m.position.y = -0.25 + o.y;
          o.m.visible = o.y > -11;
          o.m.material.color.set(PANIC.colors[Number(map[i])]);
        });
        sign.position.y = 3.4 + (drop ? 0 : Math.sin((1 - left) * 30) * 0.05 * (1 - left));
      },
      event(e, { hud }) {
        if (e[0] === 'call') { play('turn'); hud.banner(PANIC.names[e[1]], '', PANIC.colors[e[1]], 900); }
        if (e[0] === 'drop') play('fire');
      },
    };
  },

  freeze(stage, g) {
    box(g, 27, 1, 12.6, mat('#7fd957'), 0.6, -0.5, 0);
    box(g, 27.6, 1, 13.2, mat('#a86b3f'), 0.6, -0.9, 0);
    for (let i = -4; i < 4; i++) box(g, 21, 0.02, 0.06, mat('#93e26c'), -0.8, 0.01, (i + 1) * 1.35);
    box(g, 0.35, 0.03, 11.6, mat('#ffffff'), TRACK.from + 1, 0.012, 0);
    for (let i = 0; i < 12; i++) for (let k = 0; k < 2; k++) box(g, 0.4, 0.03, 0.96, mat((i + k) % 2 ? '#1d2a28' : '#ffffff'), TRACK.to + k * 0.4, 0.014, (i - 5.5) * 0.96);
    // the gorilla: big, grey and easily annoyed
    const go = new THREE.Group();
    const fur = mat('#5b6472');
    const skin = mat('#8f98a5');
    go.add(part(SPHERE, fur, 0, 1.9, 0, 1.65, 1.9, 1.45), part(SPHERE, skin, 0, 1.85, 0.5, 1.15, 1.35, 1.05));
    const head = new THREE.Group();
    head.position.set(0, 4.05, 0.25);
    head.add(part(SPHERE, fur, 0, 0, 0, 1.12, 1.05, 1), part(SPHERE, fur, 0, 0.75, -0.1, 0.72, 0.6, 0.7), part(SPHERE, skin, 0, -0.25, 0.62, 0.82, 0.55, 0.5), part(SPHERE, skin, 0, 0.2, 0.66, 0.8, 0.36, 0.38), part(SPHERE, fur, 0, 0.46, 0.8, 0.8, 0.16, 0.3));
    const eyes = [-1, 1].map((s) => { const w = part(SPHERE, new THREE.MeshBasicMaterial({ color: '#ffffff' }), s * 0.32, 0.2, 1, 0.21, 0.21, 0.12); const p = part(SMALL, new THREE.MeshBasicMaterial({ color: '#c02a1c' }), s * 0.32, 0.18, 1.11, 0.1); head.add(w, p); return [w, p]; });
    for (const s of [-1, 1]) { go.add(part(SPHERE, fur, s * 1.7, 1.7, 0.3, 0.55, 1.35, 0.55), part(SPHERE, skin, s * 1.75, 0.45, 0.5, 0.5, 0.42, 0.5), part(SPHERE, skin, s * 0.8, 0.2, 0.9, 0.5, 0.25, 0.7)); head.add(part(SMALL, skin, s * 1.08, 0.05, 0, 0.2, 0.26, 0.14)); }
    go.add(head);
    go.position.set(12.2, 0, 0);
    g.add(go);
    for (let i = 0; i < 3; i++) { const r = rock(0.7 + i * 0.2); r.position.set(12.8, 0, (i - 1) * 5.2 + (i === 1 ? 7 : 0)); g.add(r); }
    const cone = new THREE.Mesh(new THREE.PlaneGeometry(21, 11.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3b2a', transparent: true, opacity: 0, depthWrite: false }));
    cone.position.set(-1, 0.03, 0);
    g.add(cone);
    let turn = 0;
    return {
      cam: [[0.8, 14.6, 18.6], [0.8, 0.4, 0]],
      frame({ b }, dt, t) {
        turn += ((b === 2 ? 1 : b === 1 ? 0.3 : 0) - turn) * Math.min(1, dt * (b === 2 ? 22 : 7));
        go.rotation.y = Math.PI / 2 - turn * Math.PI; // from looking away (right) to looking at everybody (left)
        head.rotation.x = b === 0 ? 0.35 + Math.sin(t * 1.6) * 0.09 : 0;
        head.position.x = b === 1 ? Math.sin(t * 40) * 0.05 : 0;
        for (const [w, p] of eyes) { w.scale.y = b === 0 ? 0.03 : 0.21; p.visible = b !== 0; }
        go.scale.y = 1 + Math.sin(t * (b === 0 ? 1.6 : 6)) * 0.018;
        cone.material.opacity += ((b === 2 ? 0.26 : 0) - cone.material.opacity) * Math.min(1, dt * 16);
      },
      event(e, { hud }) {
        if (e[0] === 'look') { play('alarm'); hud.banner('Freeze!', '', '#ff6a5a', 800); }
        if (e[0] === 'snore') play('snore');
        if (e[0] === 'stir') play('tick');
      },
    };
  },
};
