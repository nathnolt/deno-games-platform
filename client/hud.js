import { el } from './dom.js';
import { file } from './files.js';

let css = null;
/** The kit's stylesheet, loaded once by the first game that needs it. */
export const loadKitCss = () => (css ??= new Promise((done) => {
  const link = el('link', { rel: 'stylesheet', href: file('/client/kit.css') });
  link.onload = link.onerror = done;
  document.head.append(link);
}));

/** What every party game shows on top of its picture: title, players, whose turn it is, big banners. */
export class Hud {
  tags = new Map();
  constructor(ctx, colors) {
    loadKitCss();
    this.colors = colors;
    this.names = new Map();
    this.root = el('div', { class: 'mk' });
    this.ui = el('div', { class: 'mk-ui' });
    this.title = el('div', { class: 'mk-title mk-chip hidden' });
    this.players = el('div', { class: 'mk-players' });
    this.fill = el('div');
    this.power = el('div', { class: 'mk-power' }, this.fill);
    this.turnName = el('span');
    this.turnHint = el('em');
    this.clock = el('span', { class: 'clock' });
    this.turnBar = el('div', { class: 'mk-turn hidden' }, this.turnName, this.turnHint, this.power, this.clock);
    this.bannerEl = el('div', { class: 'mk-banner' });
    this.card = el('div', { class: 'mk-card hidden' });
    this.tagLayer = el('div');
    this.ui.append(this.tagLayer, this.title, this.players, this.turnBar, this.bannerEl, this.card);
    this.root.append(this.ui);
    ctx.container.style.position = 'relative';
    ctx.container.append(this.root);
    this.me = ctx.me.slot;
    this.setNames(ctx.room);
  }

  setNames(room) {
    for (const p of room?.players ?? []) if (p.slot >= 0) this.names.set(p.slot, p.name);
    this.key = null;
  }
  name(slot) { return this.names.get(slot) ?? `Bot ${slot + 1}`; }
  color(slot) { return this.colors[slot] ?? '#fff6e0'; }

  setTitle(big, small = '') {
    if (this.titleKey === big + small) return;
    this.titleKey = big + small;
    this.title.classList.remove('hidden');
    this.title.replaceChildren(el('b', {}, big), el('span', {}, small));
  }

  /** rows: [{ slot, value, extra?, on?, off? }] in the order to show */
  setPlayers(rows) {
    const key = JSON.stringify(rows);
    if (key === this.key) return;
    this.key = key;
    this.players.replaceChildren(...rows.map((r) => el('div', { class: `mk-player${r.on ? ' on' : ''}${r.off ? ' off' : ''}`, style: `--c:${this.color(r.slot)}` },
      el('span', {}, this.name(r.slot)), r.extra ? el('small', {}, String(r.extra)) : '', el('i', {}, String(r.value ?? '')))));
  }

  /** Whose turn it is. power: 0..1 or null. */
  setTurn(slot, { hint = '', power = null, clock = null } = {}) {
    this.turnBar.classList.toggle('hidden', slot < 0);
    if (slot < 0) return;
    this.turnBar.style.setProperty('--c', this.color(slot));
    this.turnName.textContent = slot === this.me ? 'Your turn' : this.name(slot);
    this.turnHint.textContent = power === null ? hint : '';
    this.power.classList.toggle('hidden', power === null);
    if (power !== null) this.fill.style.transform = `scaleX(${power})`;
    this.clock.textContent = clock === null ? '' : String(clock);
    this.clock.classList.toggle('low', clock !== null && clock <= 5);
  }

  banner(text, small = '', color = '#fff6e0', ms = 1700) {
    clearTimeout(this.bannerTimer);
    const b = this.bannerEl;
    b.classList.remove('show');
    void b.offsetWidth; // restart the animation
    b.style.color = color;
    b.replaceChildren(text, small ? el('small', {}, small) : '');
    b.classList.add('show');
    if (ms) this.bannerTimer = setTimeout(() => b.classList.remove('show'), ms);
  }
  clearBanner() { this.bannerEl.classList.remove('show'); }

  showCard(...nodes) { this.card.replaceChildren(...nodes); this.card.classList.remove('hidden'); }
  hideCard() { this.card.classList.add('hidden'); }

  /** Name tag at (x, y) in pixels of the game area; text null hides it. */
  tag(slot, x, y, text = this.name(slot)) {
    let t = this.tags.get(slot);
    if (!t) {
      t = el('div', { class: 'mk-tag', style: `--c:${this.color(slot)}` });
      this.tagLayer.append(t);
      this.tags.set(slot, t);
    }
    t.classList.toggle('hide', text === null);
    if (text === null) return;
    if (t.textContent !== text) t.textContent = text;
    t.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }
  clearTags() { for (const t of this.tags.values()) t.classList.add('hide'); }

  dispose() {
    clearTimeout(this.bannerTimer);
    this.root.remove();
  }
}
