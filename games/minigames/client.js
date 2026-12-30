import { el } from '../../client/dom.js';
import { Hud } from '../../client/hud.js';
import { play } from '../../client/sfx.js';
import { SnapshotBuffer, lerp } from '../../shared/interp.js';
import { Stage, THREE, islet, monkey } from '../../client/stage3d.js';
import { COLORS, GAMES, meta } from './shared.js';
import { PROPS } from './props.js';
import { touchControls } from './pad.js';

const SEA = -5;
const KEYS = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
const PC_HINT = { tap: 'Space', hold: 'hold Space', stick: 'arrow keys or WASD', both: 'arrow keys or WASD, and Space' };

export class MinigamesView {
  constructor(ctx) {
    this.ctx = ctx;
    this.me = ctx.me.slot;
    this.buffer = new SnapshotBuffer(75);
    this.hud = new Hud(ctx, COLORS);
    this.stage = new Stage(this.hud.root, (dt, t) => this.#frame(dt, t), { sea: SEA, shadow: 15 });
    this.stage.aimSun(0, 0);
    for (const [x, z, r] of [[-24, -20, 6], [22, -26, 7], [0, -40, 9], [-34, -4, 5], [34, -8, 5]]) this.stage.scene.add(islet(x, z, r, SEA));
    this.monkeys = new Map();
    this.shade = new THREE.CircleGeometry(0.55, 20).rotateX(-Math.PI / 2);
    this.shade.userData.keep = true;
    if (this.me >= 0) this.#input();
  }

  #input() {
    const held = new Set();
    let sent = '';
    const key = (e) => {
      if (e.target.closest?.('input, select, textarea, button')) return;
      const down = e.type === 'keydown';
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) this.ctx.sendInput({ a: down ? 1 : 0 }); return; }
      if (!KEYS[e.code]) return;
      e.preventDefault();
      if (down) held.add(e.code); else held.delete(e.code);
      let x = 0;
      let y = 0;
      for (const k of held) { x += KEYS[k][0]; y += KEYS[k][1]; }
      const m = [Math.sign(x), Math.sign(y)];
      if (String(m) !== sent) { sent = String(m); this.ctx.sendInput({ m }); }
    };
    const blur = () => { held.clear(); sent = ''; this.ctx.sendInput({ m: [0, 0] }); this.ctx.sendInput({ a: 0 }); };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', blur);
    this.off = () => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); window.removeEventListener('blur', blur); this.touch?.(); };
  }

  onRoom(room) { this.hud.setNames(room); }

  onSnapshot(s) {
    if (!this.s || s.r !== this.s.r) this.#newRound(s);
    const before = this.s;
    this.s = s;
    this.buffer.push(s);
    for (const e of s.ev) setTimeout(() => !this.gone && this.#event(e), 75);
    const out = new Set(s.p.filter((p) => p[5] & 1).map((p) => p[0]));
    this.hud.setTitle(GAMES[s.g].name, `Round ${s.r} of ${s.n}`);
    const rows = Object.keys(s.pt).map(Number);
    if (s.ph === 'result') rows.sort((a, b) => s.pt[b] - s.pt[a]);
    this.hud.setPlayers(rows.map((slot) => ({ slot, value: s.pt[slot], extra: s.gain?.[slot] ? `+${s.gain[slot]}` : '', off: s.ph === 'play' && out.has(slot), on: !!s.win?.includes(slot) })));
    if (s.ph === 'play' && before?.ph === 'intro') { this.hud.hideCard(); this.hud.banner('Go!', '', '#7ef05a', 700); play('ok'); }
    if (s.ph === 'intro' && s.tl <= 3 && before?.tl !== s.tl) play('tick');
  }

  #newRound(s) {
    this.hud.clearBanner();
    this.props?.end?.();
    if (this.world) this.stage.drop(this.world);
    for (const m of this.monkeys.values()) this.stage.drop(m.g);
    this.monkeys.clear();
    this.hud.clearTags();
    this.buffer = new SnapshotBuffer(75);
    this.world = new THREE.Group();
    this.props = PROPS[s.g](this.stage, this.world);
    this.stage.scene.add(this.world);
    this.fresh = true;
    const g = GAMES[s.g];
    this.hud.showCard(el('h2', { style: 'text-align:center;font-size:2.2em;margin:0' }, g.name), el('div', { style: 'text-align:center;font-weight:500;font-size:1.25em' }, g.how),
      this.me >= 0 && !matchMedia('(pointer: coarse)').matches ? el('div', { style: 'text-align:center;font-weight:500;color:#ffd37a;margin-top:.4em' }, PC_HINT[g.control]) : '');
    this.hud.card.style.top = '30%';
    if (this.me >= 0) { this.touch?.(); this.touch = touchControls(this.hud.root, this.ctx.sendInput, g.control); }
  }

  #at = (slot) => this.monkeys.get(slot)?.g.position ?? null;

  #event(e) {
    const { hud, stage } = this;
    this.props.event?.(e, { hud, stage, at: this.#at });
    const p = this.#at(e[1]);
    if (e[0] === 'jump') play('jump');
    if (e[0] === 'home') { play('cup'); if (p) stage.burst(p.x, 1.4, p.z, [hud.color(e[1]), '#ffd23f', '#fff'], 26, 9); }
    if (e[0] === 'out') { play(e[2] === 'fall' ? 'splash' : 'out'); if (p) stage.burst(p.x, Math.max(-3, p.y + 1), p.z, [hud.color(e[1]), '#ffffff'], 16, 8); }
    if (e[0] === 'end') {
      const w = e.slice(1);
      play('win');
      if (w.length === 1) hud.banner(`${hud.name(w[0])} wins!`, '', hud.color(w[0]), 3200);
      else hud.banner(w.length ? 'Shared win!' : 'Everybody out!', w.map((x) => hud.name(x)).join(', '), '#ffd37a', 3200);
    }
  }

  onEnd() {}

  #frame(dt, time) {
    const smp = this.buffer.sample();
    if (!smp || !this.props) return;
    const { a, b, alpha } = smp;
    const { stage } = this;
    const old = new Map(a.p.map((r) => [r[0], r]));
    const show = b.ph === 'intro' || b.ph === 'play';
    for (const [slot, x1, y1, z1, face, flags, speed] of b.p) {
      const o = old.get(slot) ?? [slot, x1, y1, z1];
      let m = this.monkeys.get(slot);
      if (!m) {
        m = { g: monkey(COLORS[slot]), spin: 0 };
        m.shade = new THREE.Mesh(this.shade, new THREE.MeshBasicMaterial({ color: COLORS[slot], transparent: true, opacity: 0.75, depthWrite: false }));
        this.world.add(m.shade);
        stage.scene.add(m.g);
        this.monkeys.set(slot, m);
      }
      const x = lerp(o[1], x1, alpha);
      const y = lerp(o[2], y1, alpha);
      const z = lerp(o[3], z1, alpha);
      const out = flags & 1;
      const { g } = m;
      g.visible = y > SEA - 2;
      g.position.set(x, y, z);
      m.shade.visible = !out && y > -0.2 && !this.props.noShade;
      m.shade.position.set(x, 0.035, z);
      const fixed = b.g === 'rope';
      const want = fixed ? 0 : speed > 0.3 || b.ph === 'play' ? Math.PI / 2 - face : 0;
      const cheer = b.win?.includes(slot) || flags & 2;
      const goal = cheer ? 0 : b.g === 'freeze' ? Math.PI / 2 : want;
      const d = Math.atan2(Math.sin(goal - g.rotation.y), Math.cos(goal - g.rotation.y));
      g.rotation.y += d * Math.min(1, dt * 14);
      m.spin = out ? m.spin + dt * 9 : 0;
      g.rotation.x = m.spin;
      g.userData.pose(dt, { run: speed, air: y > 0.03 || !!out, cheer, dash: !!(flags & 4) });
      const at = !out && show ? stage.project(x, y + 1.95, z) : null;
      const text = this.props.text?.(slot, b.w);
      if (at) this.hud.tag(slot, ...at, text ? `${this.hud.name(slot)}: ${text}` : undefined); else this.hud.tag(slot, 0, 0, null);
    }
    for (const [slot, m] of this.monkeys) if (!b.p.some((p) => p[0] === slot)) { stage.drop(m.g); this.world.remove(m.shade); this.monkeys.delete(slot); this.hud.tag(slot, 0, 0, null); }
    this.props.frame({ a: a.r === b.r ? a.w : b.w, b: b.w, alpha, snap: b }, dt, time, { hud: this.hud, at: this.#at });
    const [pos, look] = this.props.cam;
    const fit = Math.max(1, 1.7 / stage.camera.aspect);
    const near = b.ph === 'intro' ? 0.86 : 1;
    stage.glide(pos.map((v, i) => look[i] + (v - look[i]) * fit * near), look, this.fresh ? Infinity : 2.5, dt);
    this.fresh = false;
  }

  dispose() {
    this.gone = true;
    this.off?.();
    this.stage.dispose();
    this.shade.dispose();
    this.hud.dispose();
  }
}

/** @type {import('../../shared/contracts.js').ClientGame} */
export const minigames = { meta, mount: (ctx) => new MinigamesView(ctx) };
