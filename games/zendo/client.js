import { COLORS, hasHumanMaster, MACHINE, masterSeat, meta } from './shared.js';
import { analyzeKoan, emptyKoan, FILL_SCALE, interiorPoint, normalizeKoan, pointInPoly, randomKoan } from './geometry.js';
import { CMP_OPS, COUNT_OPS, FEATURES, MAX_N, PROPS, randomRule, ruleText, sanitizeRule } from './rules.js';

// ── tiny DOM helper (same idea as client/dom.js, kept local so the game folder is self-contained) ──────
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (k in node && k !== 'list') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c instanceof Node ? c : String(c));
  return node;
}
const select = (options, value) =>
  h('select', {}, options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));

// ── drawing a koan as SVG markup (numbers only, so innerHTML is safe) ─────────────────────────────────
const INK = '#1b2230';
const PAPER = '#fbfaf5';
const PAD = 0.42;

function ring(pts) {
  return 'M' + pts.map(([x, y]) => `${+x.toFixed(4)} ${+y.toFixed(4)}`).join('L') + 'Z';
}

function koanMarkup(geo, W, H, { tint = false } = {}) {
  const out = [];
  // graph paper: fine lines every half square, the koan's own squares a bit stronger, then the outline
  for (let x = -0.5; x <= W + 0.5; x += 0.5) out.push(`<line x1="${x}" y1="${-PAD}" x2="${x}" y2="${H + PAD}" class="zd-fine"/>`);
  for (let y = -0.5; y <= H + 0.5; y += 0.5) out.push(`<line x1="${-PAD}" y1="${y}" x2="${W + PAD}" y2="${y}" class="zd-fine"/>`);
  for (let x = 0; x <= W; x++) out.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" class="zd-sq"/>`);
  for (let y = 0; y <= H; y++) out.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" class="zd-sq"/>`);
  out.push(`<rect x="${-PAD * 0.7}" y="${-PAD * 0.7}" width="${W + PAD * 1.4}" height="${H + PAD * 1.4}" class="zd-frame"/>`);
  for (const f of geo.faces) {
    if (!f.filled && !tint) continue;
    out.push(`<path d="${ring(f.pts)}${f.holes.map(ring).join('')}" fill-rule="evenodd" class="${f.filled ? 'zd-face-on' : 'zd-face'}"/>`);
  }
  for (const [x1, y1, x2, y2] of geo.lines) out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="zd-ink"/>`);
  for (const [x, y] of geo.vertices) out.push(`<circle cx="${x}" cy="${y}" r="0.075" fill="${INK}"/>`);
  for (const c of geo.circles)
    out.push(`<circle cx="${c.x}" cy="${c.y}" r="0.2" ${c.filled ? `fill="${INK}"` : `fill="${PAPER}" stroke="${INK}" stroke-width="0.055"`}/>`);
  return out.join('');
}

function koanSVG(k, W, H, opts = {}) {
  const { geo } = analyzeKoan(k, W, H, { symmetry: false });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-PAD} ${-PAD} ${W + 2 * PAD} ${H + 2 * PAD}" class="zd-paper">${koanMarkup(geo, W, H, opts)}</svg>`;
}

function stone(m) {
  return h('span', { class: `zd-stone ${m === 1 ? 'zd-white' : m === 0 ? 'zd-black' : 'zd-unknown'}`, title: m === 1 ? 'Follows the rule' : m === 0 ? 'Does not follow the rule' : 'Not marked yet' }, m < 0 ? '?' : '');
}

// ── rule builder ──────────────────────────────────────────────────────────────────────────────────────
const featureOptions = FEATURES.map(([k, , p]) => [k, p]);

function clauseEditor(onChange) {
  const not = h('input', { type: 'checkbox' });
  const type = select([['count', 'has (a number)'], ['parity', 'has (odd / even)'], ['cmp', 'has (compare)'], ['prop', 'is / touches']], 'count');
  const op = select(COUNT_OPS, '>=');
  const n = h('input', { type: 'number', min: 0, max: MAX_N, value: 1, class: 'zd-n' });
  const f = select(featureOptions, 'circles');
  const par = select([['odd', 'an odd number of'], ['even', 'an even number of']], 'odd');
  const pf = select(featureOptions, 'lines');
  const cop = select(CMP_OPS, '>');
  const a = select(featureOptions, 'filledCircles');
  const word = h('span', { class: 'zd-word' }, 'than');
  const b = select(featureOptions, 'openCircles');
  const prop = select(PROPS.map(([k, y]) => [k, y.replace(/^is /, '').replace(/^touches/, 'touches')]), 'symLR');
  const groups = {
    count: h('span', { class: 'zd-fields' }, op, n, f),
    parity: h('span', { class: 'zd-fields' }, par, pf),
    cmp: h('span', { class: 'zd-fields' }, cop, a, word, b),
    prop: h('span', { class: 'zd-fields' }, prop),
  };
  const el = h('div', { class: 'zd-clause' }, h('label', { class: 'zd-not', title: 'Turn the clause around' }, not, 'not'), type, ...Object.values(groups));
  const sync = () => {
    for (const [k, g] of Object.entries(groups)) g.hidden = k !== type.value;
    word.textContent = cop.value === '=' ? 'as' : 'than';
  };
  el.addEventListener('input', () => (sync(), onChange()));
  el.addEventListener('change', () => (sync(), onChange()));
  sync();
  const get = () => {
    let leaf;
    if (type.value === 'count') leaf = { k: 'count', f: f.value, op: op.value, n: Math.max(0, Math.min(MAX_N, Math.round(+n.value || 0))) };
    else if (type.value === 'parity') leaf = { k: 'parity', f: pf.value, odd: par.value === 'odd' };
    else if (type.value === 'cmp') leaf = { k: 'cmp', a: a.value, b: b.value, op: cop.value };
    else leaf = { k: 'prop', p: prop.value };
    return not.checked ? { k: 'not', x: leaf } : leaf;
  };
  const set = (r) => {
    not.checked = r.k === 'not';
    const leaf = r.k === 'not' ? r.x : r;
    type.value = leaf.k;
    if (leaf.k === 'count') (f.value = leaf.f), (op.value = leaf.op), (n.value = leaf.n);
    if (leaf.k === 'parity') (pf.value = leaf.f), (par.value = leaf.odd ? 'odd' : 'even');
    if (leaf.k === 'cmp') (a.value = leaf.a), (b.value = leaf.b), (cop.value = leaf.op);
    if (leaf.k === 'prop') prop.value = leaf.p;
    sync();
  };
  return { el, get, set };
}

function ruleBuilder(onChange = () => {}) {
  const preview = h('p', { class: 'zd-preview' });
  const update = () => {
    const r = sanitizeRule(get());
    preview.textContent = r ? ruleText(r) : 'Those two features are the same: pick two different things to compare.';
    preview.classList.toggle('zd-bad', !r);
    onChange();
  };
  const A = clauseEditor(update), B = clauseEditor(update);
  const join = select([['only', '(nothing else)'], ['and', 'AND also'], ['or', 'OR else']], 'only');
  const bWrap = h('div', { class: 'zd-b' }, B.el);
  join.addEventListener('change', () => ((bWrap.hidden = join.value === 'only'), update()));
  bWrap.hidden = true;
  const get = () => (join.value === 'only' ? A.get() : { k: join.value, x: A.get(), y: B.get() });
  const set = (r) => {
    if (r.k === 'and' || r.k === 'or') (join.value = r.k), A.set(r.x), B.set(r.y);
    else (join.value = 'only'), A.set(r);
    bWrap.hidden = join.value === 'only';
    update();
  };
  const el = h('div', { class: 'zd-builder' }, h('div', { class: 'zd-lead' }, 'A koan follows the rule if it…'), A.el, h('div', { class: 'zd-join' }, join), bWrap, preview);
  update();
  return { el, get: () => sanitizeRule(get()), set };
}

// ── the view ──────────────────────────────────────────────────────────────────────────────────────────
const TOOLS = [
  ['line', 'Line', 'Drag from one intersection to another (or tap both)'],
  ['vertex', 'Vertex', 'Tap an intersection'],
  ['circle', '○ Circle', 'Tap an intersection or the middle of a square'],
  ['filled', '● Circle', 'Tap an intersection or the middle of a square'],
  ['fill', 'Fill', 'Tap inside a polygon to fill or empty it'],
  ['erase', 'Erase', 'Tap a line, vertex or circle'],
];

class ZendoView {
  rev = -1;
  names = new Map();
  tool = 'line';
  draft = emptyKoan();
  history = [];
  lineStart = null;
  hoverPt = null;
  thumbCache = new Map();
  tableKey = '';
  markedLocally = new Set();
  sortByMark = false;
  ended = false;

  constructor(ctx) {
    this.ctx = ctx;
    this.slot = ctx.me.slot;
    this.settings = ctx.room.settings;
    this.W = this.settings.gridW;
    this.H = this.settings.gridH;
    this.outLoud = this.settings.master === 'friends'; // guesses are spoken, not made in the game
    this.isMaster = this.slot >= 0 && hasHumanMaster(this.settings) && this.slot === masterSeat(ctx.room.players);
    this.isStudent = this.slot >= 0 && !this.isMaster;
    this.onRoom(ctx.room);

    this.css = h('link', { rel: 'stylesheet', href: new URL('./zendo.css', import.meta.url).href });
    document.head.append(this.css);

    this.status = h('div', { class: 'zd-status' });
    this.stonesEl = h('div', { class: 'zd-stones' });
    this.giveUpBtn = this.isStudent ? h('button', { onclick: () => this.#toggleGiveUp() }, 'Give up & reveal') : null;
    this.endBtn = this.isMaster ? h('button', { onclick: () => confirm('End the game and reveal your rule?') && this.#send({ a: 'giveUp' }) }, 'End & reveal') : null;
    const head = h('div', { class: 'zd-head' }, h('div', { class: 'zd-title' }, 'Zendo', h('small', {}, ' · graph paper')), this.status, this.stonesEl, this.giveUpBtn, this.endBtn);

    this.side = h('div', { class: 'zd-side' });
    if (this.slot >= 0) this.side.append(this.#buildEditor());
    if (this.isMaster) this.side.append(this.#buildMasterPanel());
    if (this.isStudent && !this.outLoud) this.side.append(this.#buildGuessPanel());
    if (this.isStudent && this.outLoud) this.side.append(h('div', { class: 'zd-panel zd-note' }, 'Think you know the rule? Say it out loud. The master decides whether you got it.'));
    if (this.slot < 0) this.side.append(h('div', { class: 'zd-panel zd-note' }, 'You are watching. Every koan on the table is marked ○ (follows the secret rule) or ● (does not). Can you see the rule?'));

    this.tableEl = h('div', { class: 'zd-cards' });
    this.sortBtn = h('button', { class: 'zd-small', onclick: () => ((this.sortByMark = !this.sortByMark), (this.tableKey = ''), this.#renderTable()) }, 'Group by mark');
    this.logEl = h('ol', { class: 'zd-log' });
    this.countEl = h('span', {});
    const table = h('div', { class: 'zd-table' }, h('div', { class: 'zd-tablehead' }, h('h3', {}, 'The table ', this.countEl), this.sortBtn), this.tableEl, h('h3', {}, 'What happened'), this.logEl);

    this.overlay = h('div', { class: 'zd-overlay', hidden: true });
    this.root = h('div', { class: 'zd-root' }, head, h('div', { class: 'zd-main' }, this.side, table), this.overlay);
    ctx.container.style.position = 'relative';
    ctx.container.append(this.root);
    window.addEventListener('keydown', this.#onKey);
    this.#redrawEditor();
  }

  // ── GameView ──
  onRoom(room) {
    this.names = new Map(room.players.filter((p) => p.slot >= 0).map((p) => [p.slot, p.name]));
    if (this.snap) (this.tableKey = ''), this.#render(this.snap);
  }

  onSnapshot(s) {
    if (s.rev === this.rev) return;
    this.rev = s.rev;
    this.snap = s;
    this.#render(s);
  }

  onEnd(r) {
    this.ended = true;
    this.root.classList.add('zd-ended');
    const who = r.winner >= 0 ? this.#name(r.winner) : null;
    const headline =
      r.reason === 'solved' ? (r.winner === this.slot ? 'Enlightenment! You found the rule.' : `${who} found the rule!`)
      : r.reason === 'masterLeft' ? 'The master left the room.'
      : r.reason === 'empty' ? 'Everybody left.'
      : 'The rule is revealed.';
    const box = h('div', { class: 'zd-endbox' },
      h('h2', {}, headline),
      r.guess ? h('p', {}, h('b', {}, 'Winning guess: '), r.guess) : null,
      r.rule ? h('p', { class: 'zd-reveal' }, r.rule) : null,
      r.words ? h('p', { class: 'zd-reveal' }, h('b', {}, 'In the master’s words: '), r.words) : null,
      !r.rule && !r.words ? h('p', {}, 'The master never wrote the rule down.') : null,
      h('p', { class: 'zd-muted' }, `${r.koans} koans were built. The table stays here until you go back to setup.`),
      h('button', { class: 'primary', onclick: () => this.overlay.replaceChildren() || (this.overlay.hidden = true) }, 'Look at the table'),
    );
    this.overlay.replaceChildren(box);
    this.overlay.hidden = false;
  }

  dispose() {
    window.removeEventListener('keydown', this.#onKey);
    this.root.remove();
    this.css.remove();
  }

  // ── helpers ──
  #send(data) {
    if (!this.ended) this.ctx.sendInput(data);
  }

  #name(slot) {
    if (slot === MACHINE) return 'The master';
    if (this.snap?.bots?.includes(slot)) return `Bot ${slot + 1}`;
    return this.names.get(slot) ?? `Seat ${slot + 1}`;
  }

  #fill(text) {
    return text.replace(/\{p(-?\d+)\}/g, (_, s) => this.#name(+s));
  }

  // ── editor ────────────────────────────────────────────────────────────────────────────────────────
  #buildEditor() {
    this.toolBtns = new Map();
    const tools = h('div', { class: 'zd-tools' }, TOOLS.map(([id, label, tip], i) => {
      const b = h('button', { title: `${tip}  [${i + 1}]`, onclick: () => this.#setTool(id) }, label);
      this.toolBtns.set(id, b);
      return b;
    }));
    this.hint = h('div', { class: 'zd-hint' });
    this.svgHost = h('div', { class: 'zd-canvas' });
    this.svgHost.addEventListener('pointerdown', this.#onDown);
    this.svgHost.addEventListener('pointermove', this.#onMove);
    this.svgHost.addEventListener('pointerup', this.#onUp);
    this.svgHost.addEventListener('pointerleave', () => ((this.hoverPt = null), this.#redrawEditor()));
    const util = h('div', { class: 'zd-util' },
      h('button', { class: 'zd-small', onclick: () => this.#undo(), title: 'Ctrl+Z' }, 'Undo'),
      h('button', { class: 'zd-small', onclick: () => this.#edit(() => emptyKoan()) }, 'Clear'),
      h('button', { class: 'zd-small', onclick: () => this.#edit(() => randomKoan(Math.random, this.W, this.H)) }, 'Surprise me'),
    );
    this.actions = h('div', { class: 'zd-actions' });
    if (this.isMaster) {
      this.actions.append(
        h('button', { class: 'zd-follow', onclick: () => this.#submit({ mark: 1 }) }, 'Place: follows ○'),
        h('button', { class: 'zd-nofollow', onclick: () => this.#submit({ mark: 0 }) }, 'Place: does not ●'),
      );
    } else {
      this.askBtn = h('button', { class: 'primary', onclick: () => this.#submit({}) }, 'Ask the master');
      this.mondoBtn = this.settings.stones && !this.outLoud ? h('button', { onclick: () => this.#submit({ mondo: true }), title: 'Everyone predicts; right answers earn a guessing stone' }, 'Mondo!') : null;
      this.actions.append(this.askBtn, this.mondoBtn ?? '');
    }
    this.#setTool('line');
    return h('div', { class: 'zd-panel zd-editor' }, h('h3', {}, this.isMaster ? 'Build a koan' : 'Your koan'), tools, this.svgHost, this.hint, h('div', { class: 'zd-row' }, util, this.actions));
  }

  #setTool(id) {
    this.tool = id;
    this.lineStart = null;
    for (const [k, b] of this.toolBtns) b.classList.toggle('zd-on', k === id);
    this.hint.textContent = TOOLS.find((t) => t[0] === id)[2] + '. Top of the paper is ▲.';
    this.#redrawEditor();
  }

  #edit(fn) {
    const next = normalizeKoan(fn(structuredClone(this.draft)), this.W, this.H);
    if (JSON.stringify(next) === JSON.stringify(this.draft)) return;
    this.history.push(this.draft);
    if (this.history.length > 80) this.history.shift();
    this.draft = next;
    this.#redrawEditor();
  }

  #undo() {
    if (!this.history.length) return;
    this.draft = this.history.pop();
    this.#redrawEditor();
  }

  #submit(extra) {
    if (this.ended) return;
    this.#send({ a: 'koan', k: this.draft, ...extra });
  }

  #toPaper(e) {
    const svg = this.svgHost.querySelector('svg');
    const r = svg.getBoundingClientRect();
    const w = this.W + 2 * PAD, hgt = this.H + 2 * PAD;
    const scale = Math.min(r.width / w, r.height / hgt);
    const ox = r.left + (r.width - w * scale) / 2, oy = r.top + (r.height - hgt * scale) / 2;
    return [(e.clientX - ox) / scale - PAD, (e.clientY - oy) / scale - PAD];
  }

  #nearestIntersection(x, y, max = 0.4) {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix > this.W || iy > this.H || Math.hypot(ix - x, iy - y) > max) return null;
    return [ix, iy];
  }

  #nearestCircleSpot(x, y) {
    const c = [];
    const ix = Math.round(x), iy = Math.round(y);
    if (ix >= 0 && iy >= 0 && ix <= this.W && iy <= this.H) c.push([ix * 2, iy * 2]);
    const cx = Math.floor(x), cy = Math.floor(y);
    if (cx >= 0 && cy >= 0 && cx < this.W && cy < this.H) c.push([cx * 2 + 1, cy * 2 + 1]);
    c.sort((a, b) => Math.hypot(a[0] / 2 - x, a[1] / 2 - y) - Math.hypot(b[0] / 2 - x, b[1] / 2 - y));
    const best = c[0];
    return best && Math.hypot(best[0] / 2 - x, best[1] / 2 - y) < 0.6 ? best : null;
  }

  #onDown = (e) => {
    if (this.ended || !this.svgHost.querySelector('svg')) return;
    const [x, y] = this.#toPaper(e);
    if (this.tool === 'line') {
      const p = this.#nearestIntersection(x, y);
      if (!p) return;
      this.svgHost.setPointerCapture(e.pointerId);
      if (this.lineStart && (this.lineStart[0] !== p[0] || this.lineStart[1] !== p[1])) {
        const a = this.lineStart;
        this.lineStart = null;
        this.#edit((k) => (k.l.push([...a, ...p]), k));
        this.dragFrom = null;
        return;
      }
      this.lineStart = p;
      this.dragFrom = p;
      this.#redrawEditor();
      return;
    }
    this.#tap(x, y);
  };

  #onMove = (e) => {
    if (!this.svgHost.querySelector('svg')) return;
    const [x, y] = this.#toPaper(e);
    this.hoverPt = [x, y];
    this.#redrawEditor();
  };

  #onUp = (e) => {
    if (this.tool !== 'line' || !this.dragFrom) return;
    const [x, y] = this.#toPaper(e);
    const p = this.#nearestIntersection(x, y);
    const a = this.dragFrom;
    this.dragFrom = null;
    if (p && (p[0] !== a[0] || p[1] !== a[1])) {
      this.lineStart = null;
      this.#edit((k) => (k.l.push([...a, ...p]), k));
    }
    // released on the start point: keep lineStart, the next tap finishes the line
  };

  #tap(x, y) {
    const W = this.W, H = this.H;
    if (this.tool === 'vertex') {
      const p = this.#nearestIntersection(x, y);
      if (!p) return;
      this.#edit((k) => {
        const i = k.v.findIndex(([a, b]) => a === p[0] && b === p[1]);
        if (i >= 0) k.v.splice(i, 1);
        else k.v.push(p);
        return k;
      });
    } else if (this.tool === 'circle' || this.tool === 'filled') {
      const spot = this.#nearestCircleSpot(x, y);
      if (!spot) return;
      const want = this.tool === 'filled' ? 1 : 0;
      this.#edit((k) => {
        const i = k.c.findIndex(([X, Y]) => X === spot[0] && Y === spot[1]);
        if (i >= 0 && k.c[i][2] === want) k.c.splice(i, 1);
        else if (i >= 0) k.c[i][2] = want;
        else k.c.push([...spot, want]);
        return k;
      });
    } else if (this.tool === 'fill') {
      const { geo } = analyzeKoan(this.draft, W, H, { symmetry: false });
      const face = geo.faces.find((f) => pointInPoly(x, y, f.pts) && !f.holes.some((hh) => pointInPoly(x, y, hh)));
      if (!face) return;
      this.#edit((k) => {
        if (face.filled) k.f = k.f.filter(([sx, sy]) => !(pointInPoly(sx / FILL_SCALE, sy / FILL_SCALE, face.pts) && !face.holes.some((hh) => pointInPoly(sx / FILL_SCALE, sy / FILL_SCALE, hh))));
        else {
          const seed = [Math.round(x * FILL_SCALE), Math.round(y * FILL_SCALE)];
          const inside = (sx, sy) => pointInPoly(sx / FILL_SCALE, sy / FILL_SCALE, face.pts) && !face.holes.some((hh) => pointInPoly(sx / FILL_SCALE, sy / FILL_SCALE, hh));
          k.f.push(inside(...seed) ? seed : interiorPoint(face) ?? seed);
        }
        return k;
      });
    } else if (this.tool === 'erase') {
      this.#edit((k) => {
        const ci = k.c.findIndex(([X, Y]) => Math.hypot(X / 2 - x, Y / 2 - y) < 0.3);
        if (ci >= 0) return k.c.splice(ci, 1), k;
        const vi = k.v.findIndex(([a, b]) => Math.hypot(a - x, b - y) < 0.25);
        if (vi >= 0) return k.v.splice(vi, 1), k;
        let best = -1, bd = 0.18;
        k.l.forEach(([x1, y1, x2, y2], i) => {
          const dx = x2 - x1, dy = y2 - y1;
          const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
          const d = Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
          if (d < bd) (bd = d), (best = i);
        });
        if (best >= 0) k.l.splice(best, 1);
        return k;
      });
    }
  }

  #redrawEditor() {
    if (!this.svgHost) return;
    const { geo } = analyzeKoan(this.draft, this.W, this.H, { symmetry: false });
    let extra = '';
    const hp = this.hoverPt;
    if (this.tool === 'line') {
      const start = this.lineStart;
      const p = hp && this.#nearestIntersection(...hp, 0.5);
      if (start) {
        extra += `<circle cx="${start[0]}" cy="${start[1]}" r="0.16" class="zd-pick"/>`;
        if (p) extra += `<line x1="${start[0]}" y1="${start[1]}" x2="${p[0]}" y2="${p[1]}" class="zd-rubber"/>`;
      }
      if (p) extra += `<circle cx="${p[0]}" cy="${p[1]}" r="0.13" class="zd-pick"/>`;
    } else if (hp && (this.tool === 'vertex')) {
      const p = this.#nearestIntersection(...hp);
      if (p) extra += `<circle cx="${p[0]}" cy="${p[1]}" r="0.13" class="zd-pick"/>`;
    } else if (hp && (this.tool === 'circle' || this.tool === 'filled')) {
      const s = this.#nearestCircleSpot(...hp);
      if (s) extra += `<circle cx="${s[0] / 2}" cy="${s[1] / 2}" r="0.2" class="zd-pick"/>`;
    }
    const top = `<path d="M${this.W / 2 - 0.12} ${-PAD + 0.2} L${this.W / 2 + 0.12} ${-PAD + 0.2} L${this.W / 2} ${-PAD + 0.04}Z" fill="#7aa6d6"/>`;
    this.svgHost.innerHTML =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-PAD} ${-PAD} ${this.W + 2 * PAD} ${this.H + 2 * PAD}" class="zd-paper zd-big">` +
      koanMarkup(geo, this.W, this.H, { tint: true }) + top + extra + '</svg>';
  }

  #onKey = (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !this.toolBtns) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      this.#undo();
    } else if (/^[1-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) this.#setTool(TOOLS[+e.key - 1][0]);
  };

  // ── guessing (students) ───────────────────────────────────────────────────────────────────────────
  #buildGuessPanel() {
    this.builder = ruleBuilder();
    this.words = this.settings.master === 'human' ? h('textarea', { rows: 2, maxLength: 300, placeholder: '…or say it in your own words (the master judges)' }) : null;
    this.guessBtn = h('button', { class: 'primary', onclick: () => this.#guess(false) }, 'Guess this rule');
    this.wordsBtn = this.words ? h('button', { onclick: () => this.#guess(true) }, 'Guess in words') : null;
    this.guessState = h('div', { class: 'zd-guessstate' });
    return h('div', { class: 'zd-panel zd-guess' }, h('h3', {}, 'Guess the rule'), this.builder.el, this.words, h('div', { class: 'zd-actions' }, this.guessBtn, this.wordsBtn), this.guessState);
  }

  #guess(inWords) {
    if (inWords) {
      const text = this.words.value.trim();
      if (text) this.#send({ a: 'guess', text });
      return;
    }
    const rule = this.builder.get();
    if (rule) this.#send({ a: 'guess', rule });
  }

  #toggleGiveUp() {
    const on = !this.snap?.giveUp.includes(this.slot);
    this.#send({ a: 'giveUp', on });
  }

  // ── human master ──────────────────────────────────────────────────────────────────────────────────
  #buildMasterPanel() {
    this.ruleWords = h('textarea', { rows: 2, maxLength: 300, placeholder: 'Write your secret rule here (only you can see it; it is shown to everyone at the end)' });
    this.ruleWords.addEventListener('change', () => this.#send({ a: 'setRule', text: this.ruleWords.value }));
    this.formal = ruleBuilder();
    this.formalState = h('p', { class: 'zd-muted' });
    this.pendingEl = h('div', { class: 'zd-pending' });
    this.judgeEl = h('div', { class: 'zd-judge' });
    this.solvedEl = h('div', { class: 'zd-solved' });
    const formalBox = h('details', { class: 'zd-formal' },
      h('summary', {}, 'Optional: write it formally and let the machine mark koans for you'),
      this.formal.el,
      h('div', { class: 'zd-actions' },
        h('button', { onclick: () => this.formal.set(randomRule(Math.random, ['easy', 'medium', 'hard'][Math.floor(Math.random() * 3)])) }, 'Suggest one'),
        h('button', { class: 'primary', onclick: () => { const r = this.formal.get(); if (r) (this.formalText = ruleText(r)), this.#send({ a: 'setRule', rule: r }); } }, 'Use this rule'),
        h('button', { onclick: () => this.#send({ a: 'setRule', rule: null }) }, 'Mark by hand'),
      ),
      this.formalState,
    );
    return h('div', { class: 'zd-panel zd-master' }, h('h3', {}, 'You are the master'), this.ruleWords, formalBox, this.judgeEl, this.pendingEl, this.solvedEl);
  }

  #renderMaster(s) {
    this.formalState.textContent = s.auto ? `Active: ${this.formalText ?? 'a formal rule'} The machine marks every koan.` : 'Not active: you mark koans by hand.';
    // guesses to judge
    this.judgeEl.replaceChildren();
    if (s.guess && s.guess.state === 'judging') {
      this.judgeEl.append(
        h('div', { class: 'zd-callout' },
          h('b', {}, `${this.#name(s.guess.by)} guesses:`), h('p', {}, s.guess.text),
          h('div', { class: 'zd-actions' },
            h('button', { class: 'zd-follow', onclick: () => this.#send({ a: 'judge', correct: true }) }, 'That is my rule'),
            h('button', { class: 'zd-nofollow', onclick: () => this.#send({ a: 'judge', correct: false }) }, 'No (then build a counterexample)'),
          )),
      );
    }
    // Friends mode: who said the right rule out loud?
    if (this.outLoud) {
      const students = [...this.names].filter(([slot]) => slot !== s.masterSlot);
      this.solvedEl.replaceChildren(
        students.length ? h('h3', {}, 'Somebody guessed it?') : '',
        h('div', { class: 'zd-actions' }, students.map(([slot, name]) =>
          h('button', { onclick: () => confirm(`${name} found the rule? This ends the game and reveals it.`) && this.#send({ a: 'solved', slot }) }, `${name} got it!`))),
      );
    }
    // koans to mark
    const pend = s.koans.filter((k) => k.m < 0 && !this.markedLocally.has(k.id));
    this.pendingEl.replaceChildren(
      pend.length ? h('h3', {}, `Mark these (${pend.length})`) : '',
      ...pend.map((k) => {
        const art = h('div', { class: 'zd-thumb' });
        art.innerHTML = koanSVG(k.k, s.W, s.H);
        const mark = (m) => (this.markedLocally.add(k.id), this.#send({ a: 'mark', id: k.id, m }), this.#renderMaster(this.snap));
        return h('div', { class: 'zd-callout zd-markrow' }, art,
          h('div', {}, h('b', {}, `#${k.id} by ${this.#name(k.by)}`), k.note === 'mondo' ? h('p', { class: 'zd-muted' }, 'Mondo! Students are predicting.') : '',
            h('div', { class: 'zd-actions' },
              h('button', { class: 'zd-follow', onclick: () => mark(1) }, 'Follows ○'),
              h('button', { class: 'zd-nofollow', onclick: () => mark(0) }, 'Does not ●'))));
      }),
    );
  }

  // ── rendering a snapshot ──────────────────────────────────────────────────────────────────────────
  #render(s) {
    const masterText = s.masterSlot >= 0 ? `Master: ${this.#name(s.masterSlot)}${s.auto ? ' (rule written down)' : ''}` : `Machine master · ${this.settings.difficulty}`;
    this.status.textContent = `${masterText} · ${s.W}×${s.H} grid`;

    this.stonesEl.replaceChildren();
    if (s.stonesOn) {
      for (const [slot] of this.names) {
        if (slot === s.masterSlot) continue;
        this.stonesEl.append(h('span', { class: 'zd-chip', style: `--c:${COLORS[slot]}` }, `${this.#name(slot)} ${'◆'.repeat(s.stones[slot]) || '·'}`));
      }
    }
    if (this.giveUpBtn) {
      const mine = s.giveUp.includes(this.slot);
      const students = [...this.names.keys()].filter((x) => x !== s.masterSlot).length;
      this.giveUpBtn.textContent = mine ? `Keep playing (${s.giveUp.length}/${students} gave up)` : s.giveUp.length ? `Give up & reveal (${s.giveUp.length}/${students})` : 'Give up & reveal';
    }

    if (this.guessState) {
      const g = s.guess;
      this.guessState.replaceChildren();
      if (g) {
        this.guessState.append(h('b', {}, `${this.#name(g.by)} guesses:`), h('p', {}, g.text));
        if (g.state === 'checking') this.guessState.append(h('div', { class: 'zd-bar' }, h('i', { style: `width:${Math.round(g.progress * 100)}%` })), h('p', { class: 'zd-muted' }, 'The master is looking for a counterexample…'));
        else this.guessState.append(h('p', { class: 'zd-muted' }, 'Waiting for the master to judge it.'));
      }
      const noStone = s.stonesOn && s.stones[this.slot] < 1;
      this.guessBtn.disabled = !!g || noStone;
      if (this.wordsBtn) this.wordsBtn.disabled = !!g || noStone;
      this.guessBtn.textContent = s.stonesOn ? (noStone ? 'Guess (you need a stone)' : 'Guess (costs a stone)') : 'Guess this rule';
    }
    if (this.mondoBtn) this.mondoBtn.disabled = !!s.mondo;
    if (this.isMaster) this.#renderMaster(s);
    this.#renderMondo(s);
    this.#renderTable();

    this.logEl.replaceChildren(...s.log.slice(-14).reverse().map((t) => h('li', {}, this.#fill(t))));
  }

  #renderMondo(s) {
    if (this.ended) return;
    const md = s.mondo;
    const mustAnswer = md && md.who.includes(this.slot) && !md.answered.includes(this.slot);
    if (!mustAnswer) {
      if (this.overlay.dataset.kind === 'mondo') (this.overlay.hidden = true), this.overlay.replaceChildren(), delete this.overlay.dataset.kind;
      return;
    }
    const koan = s.koans.find((k) => k.id === md.id);
    if (this.overlay.dataset.kind !== 'mondo' || this.overlay.dataset.id !== String(md.id)) {
      this.mondoLeft = h('span', {});
      const art = h('div', { class: 'zd-thumb zd-thumb-big' });
      art.innerHTML = koanSVG(koan.k, s.W, s.H);
      this.overlay.replaceChildren(
        h('div', { class: 'zd-endbox' },
          h('h2', {}, 'Mondo!'),
          h('p', {}, `${this.#name(md.by)} asks: does koan #${md.id} follow the rule? Answer right and you earn a guessing stone.`),
          art,
          h('div', { class: 'zd-actions zd-center' },
            h('button', { class: 'zd-follow', onclick: () => this.#send({ a: 'answer', m: 1 }) }, 'It follows ○'),
            h('button', { class: 'zd-nofollow', onclick: () => this.#send({ a: 'answer', m: 0 }) }, 'It does not ●')),
          h('p', { class: 'zd-muted' }, this.mondoLeft)),
      );
      this.overlay.dataset.kind = 'mondo';
      this.overlay.dataset.id = String(md.id);
      this.overlay.hidden = false;
    }
    this.mondoLeft.textContent = `${md.left} s left`;
  }

  #renderTable() {
    const s = this.snap;
    if (!s) return;
    const key = s.koans.map((k) => `${k.id}:${k.m}`).join(',') + (this.sortByMark ? 'S' : '');
    if (key === this.tableKey) return;
    const fresh = this.tableKey === '' ? new Set() : new Set(s.koans.filter((k) => !this.tableKey.includes(`${k.id}:${k.m}`)).map((k) => k.id));
    this.tableKey = key;
    this.countEl.textContent = `· ${s.koans.length} koans`;
    let list = [...s.koans].reverse();
    if (this.sortByMark) list = [...list.filter((k) => k.m === 1), ...list.filter((k) => k.m === 0), ...list.filter((k) => k.m < 0)];
    this.sortBtn.textContent = this.sortByMark ? 'Newest first' : 'Group by mark';
    this.tableEl.replaceChildren(
      ...list.map((k) => {
        const art = h('div', { class: 'zd-thumb' });
        const ck = `${k.id}`;
        if (!this.thumbCache.has(ck)) this.thumbCache.set(ck, koanSVG(k.k, s.W, s.H));
        art.innerHTML = this.thumbCache.get(ck);
        const tag = k.note === 'cx' ? 'counterexample' : k.note === 'start' ? 'opening' : k.note === 'mondo' ? 'mondo' : '';
        const card = h('div', { class: `zd-card${fresh.has(k.id) ? ' zd-fresh' : ''}${k.m === 1 ? ' zd-is-white' : k.m === 0 ? ' zd-is-black' : ''}`, title: this.svgHost ? 'Click to copy this koan into your editor' : '' },
          art, stone(k.m),
          h('div', { class: 'zd-cap' }, h('span', { class: 'zd-dot', style: `background:${k.by >= 0 ? COLORS[k.by] : 'var(--muted, #888)'}` }), `#${k.id} ${this.#name(k.by)}`, tag ? h('em', {}, tag) : ''),
        );
        if (this.svgHost) card.addEventListener('click', () => this.#edit(() => structuredClone(k.k)));
        return card;
      }),
    );
  }
}

/** @type {import('../../shared/contracts.js').ClientGame} */
export const zendo = { meta, mount: (ctx) => new ZendoView(ctx) };
