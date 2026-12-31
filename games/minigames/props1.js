// The looks of the little games in arenas1.js. Same shape as in props.js, and also:
//   noShade      no round shadow under the monkeys (they are not on the ground)
//   text(slot, w)   what the label of a monkey says instead of the name; null = the name
//   cam may change from frame to frame
import { SMALL, SPHERE, THREE, banana, islet, mat, palm, part, rock } from '../../client/stage3d.js';
import { play } from '../../client/sfx.js';
import { ARCH, COLORS, CUP, FLAP, RUN, VINES, WALK } from './shared.js';

const lerp = (a, b, t) => a + (b - a) * t;
const box = (g, w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
const cyl = (g, r1, r2, h, m, x, y, z, n = 24) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, n), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
const plain = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 });
const lawn = (g, w, d) => { box(g, w, 1, d, mat('#7fd957'), 0, -0.5, 0); box(g, w + 0.6, 1, d + 0.6, mat('#a86b3f'), 0, -0.9, 0); };

/** The animals of the parade: 0 duck, 1 goose, 2 chick, 3 penguin, 4 pig. They look along +x and are about one unit long. */
function animal(kind) {
  const g = new THREE.Group();
  const eye = mat('#16130f');
  const orange = mat('#ff8f2e');
  const feet = (x = 0) => { for (const s of [-1, 1]) g.add(part(SMALL, orange, x + 0.05, 0.05, s * 0.16, 0.17, 0.05, 0.1)); };
  if (kind === 0 || kind === 1) {
    const m = mat(kind ? '#ffffff' : '#ffd23f');
    g.add(part(SPHERE, m, 0, 0.45, 0, 0.52, 0.36, 0.36), part(SPHERE, m, -0.5, 0.62, 0, 0.2, 0.13, 0.17));
    for (const s of [-1, 1]) g.add(part(SPHERE, kind ? mat('#e6e9ec') : mat('#f2b52b'), -0.08, 0.5, s * 0.3, 0.33, 0.2, 0.09));
    const y = kind ? 1.35 : 0.95;
    if (kind) g.add(part(new THREE.CylinderGeometry(0.12, 0.16, 0.8, 8), m, 0.38, 0.95, 0, 1));
    g.add(part(SPHERE, m, 0.42, y, 0, kind ? 0.22 : 0.29, kind ? 0.2 : 0.28, kind ? 0.2 : 0.27), part(SMALL, orange, 0.75, y - 0.06, 0, 0.2, 0.06, 0.15));
    for (const s of [-1, 1]) g.add(part(SMALL, eye, 0.55, y + 0.08, s * 0.18, 0.05));
    feet();
  } else if (kind === 2) {
    const m = mat('#ffe05a');
    g.add(part(SPHERE, m, 0, 0.42, 0, 0.36, 0.36, 0.34), part(SPHERE, m, 0.1, 0.84, 0, 0.27, 0.26, 0.26), part(new THREE.ConeGeometry(0.07, 0.2, 5).rotateZ(-Math.PI / 2), orange, 0.42, 0.82, 0, 1));
    for (const s of [-1, 1]) g.add(part(SMALL, eye, 0.27, 0.9, s * 0.16, 0.045));
    feet();
  } else if (kind === 3) {
    const m = mat('#27303f');
    g.add(part(SPHERE, m, 0, 0.6, 0, 0.36, 0.56, 0.36), part(SPHERE, mat('#ffffff'), 0.12, 0.56, 0, 0.29, 0.46, 0.29), part(SPHERE, m, 0.04, 1.2, 0, 0.27), part(SPHERE, mat('#ffffff'), 0.16, 1.17, 0, 0.18, 0.18, 0.2), part(SMALL, orange, 0.38, 1.15, 0, 0.14, 0.06, 0.08));
    for (const s of [-1, 1]) g.add(part(SMALL, eye, 0.27, 1.27, s * 0.11, 0.045), part(SPHERE, m, 0, 0.65, s * 0.38, 0.12, 0.34, 0.07));
    feet(0.1);
  } else {
    const m = mat('#ff9fb4');
    g.add(part(SPHERE, m, 0, 0.55, 0, 0.58, 0.42, 0.42), part(SPHERE, m, 0.5, 0.75, 0, 0.32), part(SMALL, mat('#f27f9a'), 0.82, 0.7, 0, 0.1, 0.15, 0.17));
    for (const s of [-1, 1]) {
      g.add(part(SMALL, eye, 0.7, 0.87, s * 0.16, 0.045), part(new THREE.ConeGeometry(0.12, 0.24, 4), m, 0.46, 1.08, s * 0.18, 1));
      for (const x of [-0.3, 0.3]) g.add(part(SMALL, m, x, 0.15, s * 0.22, 0.12, 0.2, 0.12));
    }
  }
  return g;
}

function thing(kind) { // 0 banana, 1 lemon, 2 pineapple, 3 coconut, 4 duck
  const g = new THREE.Group();
  if (kind === 0) { const b = banana(0.95); b.position.y = 0.15; b.rotation.z = -0.35; g.add(b); }
  if (kind === 1) g.add(part(SPHERE, mat('#ffe14a'), 0, 0.2, 0, 0.85, 0.62, 0.62), part(SMALL, mat('#ffe14a'), 0.85, 0.2, 0, 0.22, 0.16, 0.16), part(SMALL, mat('#4fae45'), -0.86, 0.25, 0, 0.2, 0.12, 0.12));
  if (kind === 2) { g.add(part(SPHERE, mat('#f5a32f', { flatShading: true }), 0, 0.1, 0, 0.62, 0.8, 0.62)); for (let i = 0; i < 6; i++) { const l = part(new THREE.ConeGeometry(0.16, 0.8, 4), mat('#3f9b45'), Math.cos(i * 1.05) * 0.2, 1.1, Math.sin(i * 1.05) * 0.2, 1); l.rotation.set(Math.sin(i * 1.05) * 0.5, 0, -Math.cos(i * 1.05) * 0.5); g.add(l); } }
  if (kind === 3) { g.add(part(SPHERE, mat('#6d4427'), 0, 0.1, 0, 0.75)); for (const [x, y] of [[-0.2, 0.3], [0.2, 0.3], [0, 0]]) g.add(part(SMALL, mat('#2f1a0d'), x, y, 0.68, 0.11)); }
  if (kind === 4) { const d = animal(0); d.scale.setScalar(1.5); d.position.y = -0.6; d.rotation.y = -0.7; g.add(d); }
  return g;
}

export const PROPS1 = {
  trails(stage, g) {
    lawn(g, VINES.w + 1.4, VINES.d + 1.4);
    const hedge = mat('#2f7d3f', { flatShading: true });
    for (const s of [-1, 1]) {
      for (let i = 0; i <= 22; i++) g.add(part(SPHERE, hedge, (i / 22 - 0.5) * (VINES.w + 0.6), 0.25, s * (VINES.d / 2 + 0.3), 0.62, 0.5 + (i % 3) * 0.12, 0.42));
      for (let i = 0; i <= 12; i++) g.add(part(SPHERE, hedge, s * (VINES.w / 2 + 0.3), 0.25, (i / 12 - 0.5) * (VINES.d + 0.6), 0.42, 0.5 + (i % 3) * 0.12, 0.62));
    }
    const MAX = 7000;
    const vines = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshLambertMaterial({ flatShading: true }), MAX);
    vines.castShadow = true;
    vines.frustumCulled = false;
    vines.count = 0;
    g.add(vines);
    const m4 = new THREE.Matrix4();
    const c = new THREE.Color();
    const last = new Map();
    let seen = null;
    const put = (slot, x, z) => {
      if (vines.count >= MAX) return;
      m4.makeRotationY(vines.count * 1.3).setPosition(x, 0.16, z);
      vines.setMatrixAt(vines.count, m4);
      vines.setColorAt(vines.count, c.set(COLORS[slot]).multiplyScalar(vines.count % 3 ? 0.92 : 0.7));
      vines.count++;
      vines.instanceMatrix.needsUpdate = true;
      vines.instanceColor.needsUpdate = true;
    };
    return {
      cam: [[0, 16.5, 11.6], [0, -0.6, 0.7]],
      frame({ snap }) { // a vine grows where the monkeys have been, also between two pictures
        if (snap === seen || snap.ph !== 'play') return;
        seen = snap;
        for (const [slot, x, y, z, face, flags] of snap.p) {
          const on = y < 0.02 && !(flags & 1);
          const at = [x - Math.cos(face) * 0.3, z - Math.sin(face) * 0.3];
          const old = last.get(slot);
          if (on && old) {
            const d = Math.hypot(at[0] - old[0], at[1] - old[1]);
            const n = Math.min(60, Math.floor(d / 0.2));
            for (let i = 1; i <= n; i++) put(slot, lerp(old[0], at[0], i / n), lerp(old[1], at[1], i / n));
            if (!n) continue;
          }
          if (on) last.set(slot, at); else last.delete(slot);
        }
      },
      event(e) { if (e[0] === 'bump') play('boing'); },
    };
  },

  archers(stage, g) {
    for (const [x, z, r] of [[-20, -16, 6], [19, -18, 7], [2, -26, 8]]) g.add(islet(x, z, r, -5));
    const posts = new Map();
    const bow = new THREE.Group();
    const wood = mat('#8a4b2b');
    const arc = part(new THREE.TorusGeometry(0.75, 0.07, 6, 18, 2.4), wood, 0, 0, 0, 1);
    arc.rotation.z = -1.2;
    bow.add(arc, part(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 4), plain('#ffffff'), 0.27, 0, 0, 1));
    const arrow = () => { const a = new THREE.Group(); a.add(part(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6).rotateZ(Math.PI / 2), mat('#f2cf6b'), -0.4, 0, 0, 1), part(new THREE.ConeGeometry(0.13, 0.32, 6).rotateZ(-Math.PI / 2), mat('#3b4250'), 0.45, 0, 0, 1)); for (const s of [0, 1]) { const f = part(new THREE.BoxGeometry(0.4, 0.3, 0.02), mat('#ff5a4f'), -1.05, 0, 0, 1); f.rotation.x = s * 1.57; a.add(f); } return a; };
    const nocked = arrow();
    bow.add(nocked);
    const flying = arrow();
    flying.scale.setScalar(1.35);
    const dots = Array.from({ length: 12 }, () => { const d = part(SPHERE, plain('#ffffff', 0.9), 0, 0, 0, 0.12); d.castShadow = false; g.add(d); return d; });
    g.add(bow, flying);
    let hud = null;
    return {
      noShade: true,
      cam: [[0, 7, 27], [0, 3.6, 0]],
      frame({ a, b, alpha, snap }, dt, t, ctx) {
        hud = ctx.hud;
        for (const [slot, x, h] of b.h) {
          let p = posts.get(slot);
          if (!p) {
            p = new THREE.Group();
            cyl(p, ARCH.r, ARCH.r * 0.8, 12, mat('#a86b3f', { flatShading: true }), 0, -6.3, 0, 9);
            cyl(p, ARCH.r + 0.1, ARCH.r + 0.05, 0.35, mat('#7fd957'), 0, -0.17, 0, 18);
            p.position.set(x, h, 0);
            g.add(p);
            posts.set(slot, p);
          }
          p.position.x += (x - p.position.x) * Math.min(1, dt * 2);
          p.position.y += (h - p.position.y) * Math.min(1, dt * 4);
        }
        const me = ctx.at(b.s);
        const on = snap.ph === 'play' && b.st < 4 && !!me;
        const same = a.s === b.s && a.st === b.st;
        const ang = b.st === 0 ? (me?.x < 0 ? 0.5 : Math.PI - 0.5) : same ? lerp(a.a, b.a, alpha) : b.a;
        const pw = same ? lerp(a.pw, b.pw, alpha) : b.pw;
        bow.visible = on;
        if (on) {
          bow.position.set(me.x + Math.cos(ang) * 0.55, me.y + 0.95 + Math.sin(ang) * 0.55, 0.45);
          bow.rotation.z = ang;
          nocked.position.x = 0.7 - (b.st === 3 ? pw * 0.7 : 0);
        }
        const len = b.st === 3 ? 0.35 + pw * 0.65 : 1;
        dots.forEach((d, i) => {
          d.visible = on && b.st > 0 && i < Math.round(len * dots.length);
          const far = 1.7 + i * 0.5;
          if (d.visible) { d.position.set(me.x + Math.cos(ang) * far, me.y + 0.95 + Math.sin(ang) * far, 0); d.material.color.setHSL(b.st === 3 ? 0.33 - 0.33 * (i / dots.length) : 0.14, 1, b.st === 2 ? 0.8 : 0.6); d.scale.setScalar(0.1 + (b.st === 3 ? i * 0.008 : 0.02)); }
        });
        flying.visible = !!b.ar;
        if (b.ar) { const o = a.ar ?? b.ar; flying.position.set(lerp(o[0], b.ar[0], alpha), lerp(o[1], b.ar[1], alpha), 0); flying.rotation.z = b.ar[2]; }
        hud.setTurn(on ? b.s : -1, { hint: ['get ready', 'press for the angle', 'press to charge', ''][b.st], power: b.st === 3 ? pw : null, clock: b.l });
      },
      event(e, { stage: st, at, hud: h }) {
        if (e[0] === 'turn') play('turn');
        if (e[0] === 'click') play('ok');
        if (e[0] === 'shoot') play('whip', 1);
        if (e[0] === 'hit') { play('hit', 1); st.burst(e[2], e[3], 0, [COLORS[e[1]], '#ffffff', '#ffd23f'], 30, 10); const p = at(e[1]); if (p) h.banner('Hit!', h.name(e[1]), h.color(e[1]), 1100); }
        if (e[0] === 'stick') { play('wall', 0.7); const a = arrow(); a.scale.setScalar(1.35); a.position.set(e[1], e[2], 0); a.rotation.z = flying.rotation.z; g.add(a); }
        if (e[0] === 'miss') play('splash');
      },
      end: () => hud?.setTurn(-1),
    };
  },

  ducks(stage, g) {
    lawn(g, 30, 14.4);
    box(g, 30, 0.04, 7, mat('#f3dba0'), 0, 0.01, -0.6);
    for (const x of [-13.6, 13.6]) for (let i = 0; i < 5; i++) g.add(part(SPHERE, mat('#2f7d3f', { flatShading: true }), x, 0.6, -4 + i * 1.8, 1.1, 1.3, 1));
    for (const x of [-9, 8]) { const p = palm(4); p.position.set(x, 0, -6); g.add(p); }
    const pool = new Map();
    let kind = 0;
    let sign = null;
    let wave = 0;
    return {
      cam: [[0, 9.4, 15.2], [0, 0.4, 0.4]],
      text: (slot, w) => { const c = w.c?.find((q) => q[0] === slot); return c ? String(c[1]) : null; },
      frame({ a, b, alpha, snap }, dt, t, { hud }) {
        if (snap.ph === 'play' && b.st === 0 && b.v !== wave) { // which animal this time
          wave = b.v;
          kind = b.k;
          if (sign) stage.drop(sign);
          sign = animal(kind);
          sign.scale.setScalar(2.6);
          sign.position.set(0, 1.4, 0);
          g.add(sign);
          play('turn');
          hud.banner(`Count the ${WALK.kinds[kind]}!`, '', '#ffd37a', 1900);
        }
        const old = new Map((a.a ?? []).map((q) => [q[0], q]));
        const live = new Set();
        for (const [i, k, x, z, dir] of b.a) {
          live.add(i);
          let m = pool.get(i);
          if (!m) { m = animal(k); pool.set(i, m); g.add(m); }
          const o = old.get(i);
          m.position.set(o ? lerp(o[2], x, alpha) : x, Math.abs(Math.sin(t * 9 + i)) * 0.12, z);
          m.rotation.set(Math.sin(t * 9 + i) * 0.1, dir > 0 ? 0 : Math.PI, 0);
        }
        for (const [i, m] of pool) if (!live.has(i)) { stage.drop(m); pool.delete(i); }
        if (sign) { sign.visible = b.st === 0; sign.rotation.y = t * 1.6; sign.position.y = 1.4 + Math.sin(t * 5) * 0.15; }
      },
      event(e, { hud }) {
        if (e[0] === 'tick') play('tick');
        if (e[0] === 'count') { play('cup'); hud.banner(`${e[1]} ${WALK.kinds[kind]}`, '', '#fff6e0', 2600); }
      },
    };
  },

  flap(stage, g) {
    box(g, 44, 1.4, 5, mat('#7fd957'), 0, -0.72, 0);
    box(g, 44, 1, 5.4, mat('#a86b3f'), 0, -1.5, 0);
    for (const [x, z, r] of [[-16, -14, 5], [12, -18, 7]]) g.add(islet(x, z, r, -5));
    const cane = mat('#f2cf6b');
    const knot = mat('#b9853a');
    const leaf = mat('#57b84a', { flatShading: true });
    const pillars = [];
    const pillar = () => {
      const p = new THREE.Group();
      p.up = new THREE.Group();
      p.down = new THREE.Group();
      for (const q of [p.up, p.down]) {
        const s = q === p.up ? 1 : -1;
        cyl(q, FLAP.r, FLAP.r, 12, cane, 0, s * 6, 0, 14);
        for (let i = 0; i < 6; i++) cyl(q, FLAP.r + 0.08, FLAP.r + 0.08, 0.18, knot, 0, s * (0.9 + i * 2), 0, 14);
        cyl(q, FLAP.r * 0.8, FLAP.r * 0.8, 0.06, mat('#7a5320'), 0, s * -0.01, 0, 14);
        for (let i = 0; i < 3; i++) { const l = part(new THREE.ConeGeometry(0.22, 1.5, 4), leaf, (i - 1) * 0.75, s * 1.7, 0.75, 1); l.rotation.z = (i - 1) * -0.9; q.add(l); }
        p.add(q);
      }
      g.add(p);
      return p;
    };
    return {
      noShade: true,
      cam: [[-0.4, 5.4, 17.5], [-0.4, 4.7, 0]],
      frame({ a, b, alpha }) {
        while (pillars.length < b.c.length) pillars.push(pillar());
        pillars.forEach((p, i) => {
          const c = b.c[i];
          p.visible = !!c;
          if (!c) return;
          const o = a.c.find((q) => q[1] === c[1] && q[2] === c[2]);
          p.position.x = o ? lerp(o[0], c[0], alpha) : c[0];
          p.up.position.y = c[1] + c[2] / 2;
          p.down.position.y = c[1] - c[2] / 2;
        });
      },
      event(e, { at, stage: st }) { if (e[0] === 'flap') { play('jump'); const p = at(e[1]); if (p) st.burst(p.x, p.y + 0.2, 0.3, ['#ffffff'], 3, 2.5, 0.1); } },
    };
  },

  fill(stage, g) {
    lawn(g, 24, 9);
    const table = mat('#c98a4b');
    box(g, 21, 0.35, 2.2, table, 0, 0.55, 0.9);
    for (const x of [-9.5, 9.5]) box(g, 0.5, 0.6, 1.8, mat('#8a4b2b'), x, 0.2, 0.9);
    const cups = new Map();
    const glass = new THREE.MeshLambertMaterial({ color: '#e8fbff', transparent: true, opacity: 0.42, depthWrite: false });
    const cup = (slot) => {
      const c = new THREE.Group();
      c.juice = part(new THREE.CylinderGeometry(0.62, 0.5, 1, 20).translate(0, 0.5, 0), mat('#ff9f2e', { emissive: '#7a3a00', emissiveIntensity: 0.35 }), 0, 0, 0, 1);
      c.wall = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.6, CUP.h, 20, 1, true), glass);
      c.wall.position.y = CUP.h / 2;
      c.line = part(new THREE.TorusGeometry(0.73, 0.045, 6, 28).rotateX(Math.PI / 2), plain('#ff2f4a'), 0, 0, 0, 1);
      c.cover = part(new THREE.CylinderGeometry(0.82, 0.72, CUP.h * 0.98, 20), mat('#8a4b2b'), 0, CUP.h / 2, 0, 1);
      c.stream = part(new THREE.CylinderGeometry(0.1, 0.08, 1, 8).translate(0, 0.5, 0), mat('#ffb04a'), 0, 0, 0, 1);
      c.jug = new THREE.Group();
      c.jug.add(part(SPHERE, mat(COLORS[slot]), 0, 0, 0, 0.42, 0.5, 0.42), part(new THREE.CylinderGeometry(0.16, 0.2, 0.4, 10), mat(COLORS[slot]), 0, 0.55, 0, 1));
      c.add(c.juice, c.wall, c.line, c.cover, c.stream, c.jug);
      c.position.set(0, 0.73, 0.9);
      g.add(c);
      return c;
    };
    return {
      cam: [[0, 4.6, 12.6], [0, 1.9, 0]],
      text: (slot, w) => { if (w.st !== 2) return null; const c = w.c.find((q) => q[0] === slot); return !c ? null : c[1] > 1.03 ? 'spilled' : c[1] === 0 ? 'empty' : `${c[1] > w.line ? '+' : ''}${Math.round((c[1] - w.line) * 100)}`; },
      frame({ a, b, alpha }, dt, t) {
        const old = new Map(a.c.map((q) => [q[0], q]));
        const live = new Set(b.c.map((q) => q[0]));
        for (const [slot, c] of cups) if (!live.has(slot)) { stage.drop(c); cups.delete(slot); }
        for (const [slot, lv1, pour, x] of b.c) {
          let c = cups.get(slot);
          if (!c) cups.set(slot, (c = cup(slot)));
          const o = old.get(slot);
          const lv = Math.min(1, o && o[1] <= lv1 ? lerp(o[1], lv1, alpha) : lv1);
          c.position.x = x;
          c.juice.visible = lv > 0.005;
          c.juice.scale.set(1, Math.max(0.01, lv * CUP.h), 1);
          c.line.position.y = b.line * CUP.h;
          c.line.visible = b.st > 0 || Math.sin(t * 14) > 0;
          c.cover.visible = !!b.hide;
          c.cover.material.transparent = true;
          c.cover.scale.y = b.line - 0.02; // hidden up to just under the line: you have to feel it
          c.cover.position.y = (CUP.h * (b.line - 0.02)) / 2;
          c.stream.visible = !!pour;
          c.stream.position.y = lv * CUP.h;
          c.stream.scale.y = Math.max(0.05, CUP.h + 0.75 - lv * CUP.h);
          c.jug.position.set(-0.42, CUP.h + 0.95, 0);
          c.jug.rotation.z += ((pour ? -1.9 : -0.2) - c.jug.rotation.z) * Math.min(1, dt * 14);
          c.jug.visible = b.st < 2;
        }
      },
      event(e, { hud, stage: st }) {
        if (e[0] === 'pour0') hud.banner('Pour!', '', '#7ef05a', 700);
        if (e[0] === 'pour0') play('ok');
        if (e[0] === 'plip') play('move');
        if (e[0] === 'spill') { play('splash'); const c = cups.get(e[1]); if (c) st.burst(c.position.x, 2.8, 1, ['#ff9f2e', '#ffc36b'], 18, 6); }
        if (e[0] === 'look') { play('turn'); hud.banner('Who is closest?', '', '#ffd37a', 1300); }
      },
    };
  },

  run(stage, g) {
    const L = 64; // as much of the track as there is; what leaves on the left comes back on the right
    const wood = [mat('#d99a4e'), mat('#ff9a2e'), mat('#e5484d')]; // low, middle, high: seen from far away
    const slat = mat('#7a4a1c');
    const thorn = mat('#a24fd6', { flatShading: true, emissive: '#4a1470', emissiveIntensity: 0.5 });
    const tip = new THREE.MeshBasicMaterial({ color: '#ff3d8b' });
    const beam = mat('#5b3a22', { flatShading: true });
    const spike = new THREE.ConeGeometry(0.42, 1.1, 5).rotateX(Math.PI);
    let deep = 0;
    let lanes = [];
    let track = null;
    let stone = null;
    const scenery = [];
    const things = new Map(); // id -> what stands or hangs there
    const flying = [];
    const build = (snap) => {
      lanes = snap.p.map((p) => [p[0], p[3]]);
      deep = lanes.length * RUN.lane + 1;
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const x = c.getContext('2d');
      x.fillStyle = '#8fdf60'; x.fillRect(0, 0, 64, 64);
      x.fillStyle = '#7ccf50'; x.fillRect(0, 0, 32, 64);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.repeat.set(L / 5, 1);
      t.colorSpace = THREE.SRGBColorSpace;
      track = new THREE.Mesh(new THREE.PlaneGeometry(L, deep + 6).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: t }));
      track.position.z = -2.2;
      track.receiveShadow = true;
      g.add(track);
      box(g, L, 0.9, deep + 5.8, mat('#a86b3f'), 0, -0.5, -2.2);
      for (let i = 0; i < 9; i++) {
        const o = i % 3 === 2 ? rock(0.7 + Math.random() * 0.6) : palm(3.4 + Math.random() * 1.6);
        o.position.z = -deep / 2 - 2 - Math.random() * 1.6;
        o.userData.at = (i / 9) * L;
        scenery.push(o);
        g.add(o);
      }
      stone = new THREE.Group();
      const s = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, deep + 0.6, 11).rotateX(Math.PI / 2), mat('#8f8a86', { flatShading: true }));
      s.castShadow = true;
      stone.add(s);
      for (let i = 0; i < 11; i++) for (const z of [-0.3, 0, 0.3]) stone.add(part(SMALL, mat('#6d6763', { flatShading: true }), Math.cos(i * 0.571) * 2.2, Math.sin(i * 0.571) * 2.2, z * deep + (i % 2) * 0.4, 0.42));
      stone.position.y = 2.3;
      g.add(stone);
    };
    const thing = (kind) => {
      const o = new THREE.Group();
      const [lo, hi] = RUN.kinds[kind];
      o.piles = new Map();
      if (lo) {
        const level = Math.round(lo / 0.65) - 1;
        for (const [slot, z] of lanes) {
          const pile = new THREE.Group();
          for (let i = 0; i <= level; i++) {
            const h = lo / (level + 1);
            box(pile, 0.62, h - 0.03, RUN.lane - 0.12, wood[level], 0, h * (i + 0.5), 0);
            box(pile, 0.66, 0.09, RUN.lane - 0.08, slat, 0, h * (i + 0.5), 0);
          }
          pile.position.z = z;
          o.piles.set(slot, pile);
          o.add(pile);
        }
      }
      if (hi) {
        const top = hi + 1.15;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, deep + 1.4, 7).rotateX(Math.PI / 2), beam);
        b.position.y = top;
        b.castShadow = true;
        o.add(b);
        for (const s of [-1, 1]) cyl(o, 0.12, 0.15, top, beam, 0, top / 2, s * (deep / 2 + 0.55), 7);
        for (let i = 0, n = lanes.length * 2 + 1; i < n; i++) {
          const z = (i / (n - 1) - 0.5) * (deep - 0.5);
          o.add(part(spike, thorn, 0, hi + 0.55, z, 1), part(spike, tip, 0, hi + 0.2, z, 0.42));
        }
      }
      return o;
    };
    return {
      cam: [[0.3, 9, 18.4], [0.3, 2.5, 0]],
      frame({ a, b, alpha, snap }, dt) {
        if (!track) build(snap);
        const s = lerp(a.s, b.s, alpha);
        track.material.map.offset.x = (s / 5) % 1;
        for (const o of scenery) o.position.x = ((((o.userData.at - s) % L) + L) % L) - L / 2;
        stone.position.x = lerp(a.e, b.e, alpha) - 1.9;
        stone.rotation.z = -s / 2.3;
        const old = new Map(a.o.map((o) => [o[0], o[2]]));
        for (const [id, kind, x] of b.o) {
          let o = things.get(id);
          if (!o) { o = thing(kind); things.set(id, o); g.add(o); }
          o.position.x = lerp(old.get(id) ?? x, x, alpha);
        }
        for (const [id, o] of things) if (!b.o.some((q) => q[0] === id)) { things.delete(id); stage.drop(o); g.remove(o); }
        for (let i = flying.length - 1; i >= 0; i--) { // crates that somebody ran into
          const f = flying[i];
          f.vy -= 24 * dt;
          f.o.position.x += f.vx * dt;
          f.o.position.y += f.vy * dt;
          f.o.rotation.z -= dt * 7;
          if (f.o.position.y < -8) { f.o.visible = false; flying.splice(i, 1); }
        }
      },
      event(e, { at, stage: st }) {
        if (e[0] !== 'crash') return;
        play('hit', 0.8);
        const p = at(e[1]);
        if (p) st.burst(p.x + 0.4, p.y + (e[3] ? 1.7 : 0.6), p.z, e[3] ? ['#7b3fa0', '#ff5fa2', '#ffffff'] : ['#d99a4e', '#7a4a1c', '#ffffff'], 12, 6);
        const pile = e[3] ? null : things.get(e[2])?.piles.get(e[1]);
        if (pile) flying.push({ o: pile, vx: 7, vy: 8 });
      },
    };
  },

  snatch(stage, g) {
    lawn(g, 22, 12);
    const barrel = new THREE.Group();
    cyl(barrel, 1.35, 1.15, 2, mat('#b5703a', { flatShading: true }), 0, 1, 0, 14);
    for (const y of [0.4, 1.6]) cyl(barrel, 1.38, 1.34, 0.18, mat('#5b6472'), 0, y, 0, 14);
    cyl(barrel, 1.15, 1.15, 0.05, mat('#2a1a10'), 0, 2, 0, 14);
    barrel.position.set(0, 0, -2);
    g.add(barrel);
    for (const x of [-8, 8]) { const p = palm(4.2); p.position.set(x, 0, -4); g.add(p); }
    const r = rock(1.2);
    r.position.set(-5, 0, -4);
    g.add(r);
    const things = [0, 1, 2, 3, 4].map((k) => { const m = thing(k); m.visible = false; m.scale.setScalar(1.7); g.add(m); return m; });
    let since = 0;
    let was = -1;
    return {
      cam: [[0, 6.6, 12.8], [0, 1.9, -0.4]],
      text: (slot, w) => { const q = w.rt?.find((c) => c[0] === slot); return q ? (q[1] ? `${(q[1] / 1000).toFixed(2)} s` : 'asleep') : null; },
      frame({ b }, dt, t) {
        const k = b.st === 1 || (b.st === 2 && !b.k) ? b.k : -1;
        if (k !== was) { since = 0; was = k; }
        since += dt;
        things.forEach((m, i) => { m.visible = i === k; });
        if (k >= 0) { things[k].position.set(0, 1.5 + Math.min(1, since * 9) * 2.6, -2); things[k].rotation.y = Math.sin(t * 3) * 0.5; }
        barrel.rotation.z = b.st === 0 ? Math.sin(t * 27) * 0.025 : 0;
      },
      event(e, { hud, stage: st }) {
        if (e[0] === 'pop') { play('boing'); st.burst(0, 3, -1.6, ['#ffffff', '#ffd23f'], 8, 6); }
        if (e[0] === 'tick') play('hit', 0.5);
        if (e[0] === 'early') hud.banner('Too soon!', hud.name(e[1]), hud.color(e[1]), 1100);
      },
    };
  },
};
