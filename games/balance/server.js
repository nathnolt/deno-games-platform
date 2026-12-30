// SERVER: the room's game. The authoritative physics simulation (planck.js = Box2D for JavaScript) lives in sim.js, which the debug menu's
// local game (a private copy that runs in the browser) uses too: this file plugs planck into it and adds the hands that phones move in TV mode.
//
// planck is loaded straight from npm by Deno (no deno.json change needed). It needs no extra permissions.
import * as planck from 'npm:planck@1';
import { PHASE, SLOT_GAP, inDrop, levels, meta } from './shared.js';
import { BalanceGame, usePlanck } from './sim.js';

usePlanck(planck);

export { clipBelow } from './sim.js';

const SPEED = 40; //    of a hand, units per second with the stick all the way
const TABLE_Y = -1; //  an empty hand below this is at the table: it jumps to the nearest block there
const LOW = -7;
const NEAR = 1.19; //   the table is closer to the viewer than the tower: its places look this much further apart
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * TV mode: a phone has no pointer, so its player gets a hand here, moved by a stick.
 *   { m: [x, y] }  stick, y down    { grab: 1 }  take the block under the hand / let it go    { spin: -1 | 1 }  turn it 45 degrees
 *   { level: i }, { again: 1 }      choose a level, start it again
 * Everything goes through the same inputs a mouse uses.
 */
class Balance extends BalanceGame {
  hands = new Map(); // player id -> { x, y, mx, my, rot, on, no }

  #hand(id) {
    let h = this.hands.get(id);
    if (!h) this.hands.set(id, (h = { x: ((this.players.get(id)?.slot ?? 0) - 3.5) * 5, y: LOW, mx: 0, my: 0, rot: 0, on: null, no: 0 }));
    return h;
  }

  onInput(id, d) {
    const p = this.players.get(id);
    if (!p || !d || typeof d !== 'object') return super.onInput(id, d);
    if (Array.isArray(d.m) && num(d.m[0]) && num(d.m[1])) {
      const h = this.#hand(id);
      h.mx = clamp(d.m[0], -1, 1);
      h.my = clamp(d.m[1], -1, 1);
    } else if (d.grab === 1) this.#grab(id, p, this.#hand(id));
    else if (d.spin === 1 || d.spin === -1) {
      const h = this.#hand(id);
      if (p.held) { h.rot += d.spin * 45; super.onInput(id, { rot: h.rot }); }
    } else if (Number.isInteger(d.level)) { this.#hand(id); super.onInput(id, { start: d.level }); }
    else if (d.again === 1) super.onInput(id, { restart: true });
    else super.onInput(id, d);
  }

  onLeave(id) {
    super.onLeave(id);
    this.hands.delete(id);
  }

  #grab(id, p, h) {
    if (this.phase !== PHASE.PLAY) return;
    if (!p.held) {
      const item = h.on === null ? null : this.table.find((t) => t?.id === h.on);
      if (!item) return void h.no++;
      h.rot = 0;
      super.onInput(id, { pick: item.id, x: h.x, y: h.y, rot: 0 });
      return;
    }
    const at = p.held.rec.body.getPosition();
    if (!inDrop(levels[this.levelIdx], at.x, at.y)) super.onInput(id, { cancel: true }); // down at the table: put it back
    else if (p.held.rec.bad) h.no++; // no room here: keep it, instead of losing it to the table
    else super.onInput(id, { drop: true });
  }

  update(dt) {
    if (this.hands.size) this.#move(dt);
    const was = [this.phase, this.levelIdx];
    super.update(dt);
    if (!this.hands.size) return;
    if (was[0] === PHASE.WON && this.phase === PHASE.MENU && levels[was[1] + 1]) this.#start(was[1] + 1); // on with the next level
    this.lostFor = this.phase === PHASE.LOST ? (this.lostFor ?? 0) + dt : 0;
    if (this.lostFor > 3.5) { this.lostFor = 0; this.#start(this.levelIdx); }
  }

  #start(i) { const id = this.hands.keys().next().value; if (id) super.onInput(id, { start: i }); }

  #move(dt) {
    let top = 8;
    for (const r of this.recs.values()) if (!r.static && !r.held) top = Math.max(top, r.body.getPosition().y);
    const waiting = this.table.filter(Boolean);
    const places = waiting.length + this.queue.filter((q) => q.slot >= 0).length;
    for (const [id, h] of this.hands) {
      const p = this.players.get(id);
      if (!p) { this.hands.delete(id); continue; }
      const push = Math.hypot(h.mx, h.my); // gentle near the middle, quick at the edge
      h.x = clamp(h.x + h.mx * push * SPEED * dt, -34, 34);
      h.y = clamp(h.y - h.my * push * SPEED * dt, LOW, top + 24);
      h.on = null;
      if (this.phase !== PHASE.PLAY) { p.cur = null; continue; }
      if (p.held) super.onInput(id, { x: h.x, y: h.y });
      else if (h.y < TABLE_Y) {
        let best = Infinity;
        waiting.forEach((t) => {
          if (t.heldBy) return;
          const d = Math.abs((t.slot - (places - 1) / 2) * SLOT_GAP * NEAR - h.x);
          if (d < best) { best = d; h.on = t.id; }
        });
      }
      p.cur = [Math.round(h.x * 100) / 100, Math.round(h.y * 100) / 100, p.held ? 2 : h.on === null ? 0 : 1, ...(h.on === null ? [] : [h.on])];
    }
  }

  padState(id) {
    const p = this.players.get(id);
    if (!p) return { watching: true };
    const h = this.hands.get(id);
    return { ph: this.phase, lv: this.levelIdx, held: !!p.held, bad: !!p.held?.rec.bad, on: h?.on ?? null, no: h?.no ?? 0 };
  }
}

/** @type {import('../../shared/contracts.js').ServerGame} */
export const balance = { meta, create: (ctx) => new Balance(ctx) };
