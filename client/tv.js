import { el } from './dom.js';
import { Connection } from './net.js';
import { LEVELS, musicLevel, playMusic } from './music.js';
import { audio, play, unlockAudio } from './sfx.js';
import qrcode from './vendor/qrcode.js';

/** The games are loaded when they are needed: a TV has better things to do than reading all of them at the start. */
const LOAD = {
  minigames: () => import('/games/minigames/client.js'),
  onebutton: () => import('/games/onebutton/client.js'),
  mortars: () => import('/games/mortars/client.js'),
  racing: () => import('/games/racing/client.js'),
  golf: () => import('/games/golf/client.js'),
  bowling: () => import('/games/bowling/client.js'),
  billiards: () => import('/games/billiards/client.js'),
  balance: () => import('/games/balance/client.js'),
  bombers: () => import('/games/bombers/client.js'),
  warlords: () => import('/games/warlords/client.js'),
  dotfield: () => import('/games/dotfield/client.js'),
};
const COLS = 5;
const params = new URLSearchParams(location.search);
const joinCode = params.get('join')?.toUpperCase(); // set: this is a PC joining somebody's TV party, with its own picture and controls

const store = (area, key, value) => {
  try {
    if (value === undefined) return area.getItem(key);
    area.setItem(key, value);
  } catch { /* private window: then a refresh starts a new party */ }
  return null;
};

class Tv {
  pc = !!joinCode;
  party = null;
  games = []; // meta of every phone game, in the server's order
  ui = { view: 'grid', index: 0, row: 0, pick: 0 };
  view = null;

  constructor(root) {
    this.root = root;
    this.net = el('div', { class: 'net hidden' }, 'Connecting…');
    this.menu = el('div', { class: 'tv' });
    this.box = el('div', { class: 'stagebox hidden' });
    this.chip = el('div', { class: 'chip hidden' });
    this.results = el('div', { class: 'results hidden' });
    root.replaceChildren(this.menu, this.box, this.chip, this.results, this.net);
    if (this.pc) root.append(el('button', { class: 'corner leavepc', onclick: () => { this.act('leave'); location.href = '/'; } }, 'Leave'));
    window.addEventListener('keydown', this.#key);
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    this.conn = new Connection(url, (m) => this.#on(m), (open) => {
      this.net.classList.toggle('hidden', open);
      if (!open || this.over) return;
      if (this.pc) this.conn.send({ t: 'joinParty', kind: 'pc', code: joinCode, name: store(localStorage, 'partyName') || 'PC player', token: store(sessionStorage, `pc:${joinCode}`) ?? undefined });
      else this.conn.send({ t: 'openParty', token: store(sessionStorage, 'tvToken') ?? undefined });
    });
  }

  act(a, more) { this.conn.send({ t: 'party', a, ...more }); }

  async #address() { // what phones have to open
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return location.origin;
    try {
      const { address } = await (await fetch('/lan.json')).json();
      if (address) return `${location.protocol}//${address}${location.port ? `:${location.port}` : ''}`;
    } catch { /* then as it is */ }
    return location.origin;
  }

  async #on(m) {
    switch (m.t) {
      case 'partyJoined':
        this.id = m.id;
        store(sessionStorage, this.pc ? `pc:${m.code}` : 'tvToken', m.token);
        if (!this.base) { this.base = await this.#address(); this.party && this.#draw(); }
        break;
      case 'party': {
        const before = this.party;
        this.party = m.party;
        if (before?.music !== m.party.music) { musicLevel(this.quiet ?? m.party.music); if (before) this.toast(`Music: ${LEVELS[m.party.music]}`); }
        if (m.party.phase === 'menu') playMusic('menu');
        await this.#meta();
        if (!before) this.ui.index = Math.max(0, this.games.findIndex((g) => g.id === m.party.selected));
        if (before && m.party.players.length > before.players.length) play('join');
        if (performance.now() - (this.moved ?? -1e9) > 700) this.ui.index = Math.max(0, this.games.findIndex((g) => g.id === m.party.selected)); // chosen on a phone
        if (m.party.open !== (this.ui.view === 'detail')) { this.ui.view = m.party.open ? 'detail' : 'grid'; this.ui.row = 0; if (before) play(m.party.open ? 'ok' : 'back'); }
        if (before?.open && m.party.open && before.selected === m.party.selected) { // show on the TV what is being changed on the phone
          const key = before.bots !== m.party.bots ? 'bots' : Object.keys(m.party.settings).find((k) => m.party.settings[k] !== before.settings[k]);
          const row = key ? this.#rows().findIndex((r) => r.key === key) : -1;
          if (row >= 0) { this.ui.row = row; play('move'); }
        }
        this.#draw();
        break;
      }
      case 'nav': if (!this.pc) this.nav(m.k); break;
      case 'gameStart': this.#mount(m.room); break;
      case 'room': if (m.room) this.view?.onRoom?.(m.room); break;
      case 'snapshot': this.view?.onSnapshot(m.data); break;
      case 'gameEnd': this.view?.onEnd?.(m.result); break;
      case 'error': this.toast(m.message); break;
      case 'partyClosed':
        this.over = true;
        this.#unmount();
        this.root.replaceChildren(el('div', { class: 'start' }, el('h1', {}, m.reason), el('a', { class: 'choice main', href: '/' }, el('h2', {}, 'Back to the start'))));
        break;
    }
  }

  /** Names, settings and texts come from the games' own shared.js, which both sides already have. */
  #meta() {
    this.metaReady ??= Promise.all(Object.keys(LOAD).map(async (id) => (await import(`/games/${id}/shared.js`)).meta)).then((list) => {
      this.games = list.filter((g) => g.phone);
    });
    return this.metaReady;
  }

  // ── playing ──
  async #mount(room) {
    this.#unmount();
    this.room = room;
    playMusic(room.gameId);
    const host = el('div', { class: 'game-host' });
    this.box.replaceChildren(host);
    this.box.classList.remove('hidden');
    const ticket = (this.ticket = {});
    let mod;
    try {
      mod = await LOAD[room.gameId]();
    } catch (err) {
      console.error(err);
      return this.toast('This game could not be loaded. Is the internet connection working?');
    }
    if (this.ticket !== ticket) return; // something else started in the meantime
    const game = Object.values(mod).find((g) => g?.mount && g.meta);
    this.view = game.mount({
      tv: true,
      container: host,
      me: { id: this.id, slot: room.players.find((p) => p.id === this.id)?.slot ?? -1 },
      room,
      sendInput: (data) => this.conn.send({ t: 'input', data }),
    });
  }

  #unmount() {
    this.ticket = null;
    this.view?.dispose();
    this.view = null;
    this.box.replaceChildren();
    this.box.classList.add('hidden');
  }

  // ── menu: everything can be done with arrows, OK and back (keyboard, TV remote, or the leader's phone) ──
  nav(k) {
    const { ui, party } = this;
    if (!party || !this.games.length) return;
    if (this.pc) return this.act('nav', { k });
    if (party.phase === 'playing') {
      if (k !== 'back') return;
      if (performance.now() - (this.asked ?? -1e9) < 3000) { this.asked = 0; return this.act('menu'); }
      this.asked = performance.now();
      return this.toast('Press back again to stop this game');
    }
    if (party.phase === 'results') {
      if (this.results.classList.contains('hidden')) return;
      if (k === 'left' || k === 'right') { ui.pick = (ui.pick + (k === 'left' ? 2 : 1)) % 3; play('move'); this.#draw(); }
      if (k === 'ok') { play('ok'); this.act(['start', 'surprise', 'menu'][ui.pick]); }
      if (k === 'back') this.act('menu');
      return;
    }
    if (ui.view === 'grid') {
      const n = this.games.length;
      const i = ui.index + ({ left: -1, right: 1, up: -COLS, down: COLS }[k] ?? 0);
      if (k === 'ok') {
        if (!party.players.length) return this.toast('Join with a phone first');
        return this.act('open', { on: true });
      } else if (i !== ui.index && i >= 0 && i < n) {
        ui.index = i;
        this.moved = performance.now();
        play('move');
        this.act('select', { gameId: this.games[i].id });
      }
    } else {
      const rows = this.#rows();
      if (k === 'back') return this.act('open', { on: false });
      if (k === 'up' || k === 'down') { const r = Math.max(0, Math.min(rows.length - 1, ui.row + (k === 'up' ? -1 : 1))); if (r !== ui.row) { ui.row = r; play('move'); } }
      const row = rows[ui.row];
      if (row.change && (k === 'left' || k === 'right' || k === 'ok')) { play('move'); row.change(k === 'left' ? -1 : 1); }
      if (row.go && k === 'ok') { play('ok'); row.go(); }
    }
    this.#draw();
  }

  #key = (e) => {
    const k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', ' ': 'ok', Escape: 'back', Backspace: 'back', BrowserBack: 'back', GoBack: 'back' }[e.key];
    if (e.key === 'f' && !this.pc) return this.#fullscreen();
    if (e.key === 'm') return this.#nextLevel();
    if (!k || e.repeat && k === 'ok') return;
    if (this.pc && this.party?.phase === 'playing') return; // the keys belong to the game
    e.preventDefault();
    this.nav(k);
  };

  #nextLevel() { // on a PC in somebody's party only for this computer
    if (this.pc) { this.quiet = ((this.quiet ?? this.party?.music ?? 2) + 3) % 4; musicLevel(this.quiet); return this.toast(`Music: ${LEVELS[this.quiet]}`); }
    this.act('music', { v: ((this.party?.music ?? 2) + 3) % 4 });
  }

  #fullscreen() {
    unlockAudio();
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  #rows() {
    const g = this.games[this.ui.index];
    const { party } = this;
    const rows = [{ label: 'Play', go: () => this.act('start', { gameId: g.id }) }];
    if (party.selected !== g.id) return rows; // the server is still switching
    if (party.canBots) rows.push({ key: 'bots', label: 'Bots in empty seats', value: party.bots ? 'Yes' : 'No', change: () => this.act('bots', { on: !party.bots }) });
    const set = (key, v) => this.act('settings', { settings: { ...party.settings, [key]: v } });
    const groups = new Map((g.settingGroups ?? []).map((x) => [x.id, x.label]));
    const fields = [...g.settings.filter((f) => !f.group), ...[...groups.keys()].flatMap((id) => g.settings.filter((f) => f.group === id))];
    for (const f of fields) {
      const v = party.settings[f.key];
      const row = { key: f.key, label: f.label, group: f.group && groups.get(f.group) };
      if (f.type === 'boolean') { row.value = v ? 'Yes' : 'No'; row.change = () => set(f.key, !v); } else if (f.type === 'number') {
        const step = f.step ?? 1;
        row.value = String(Math.round(v * 100) / 100);
        row.change = (d) => set(f.key, Math.min(f.max, Math.max(f.min, v + d * step * ((f.max - f.min) / step > 60 ? 5 : 1))));
      } else {
        const i = f.options.findIndex((o) => o.value === v);
        row.value = f.options[i]?.label;
        row.change = (d) => set(f.key, f.options[(i + d + f.options.length) % f.options.length].value);
      }
      rows.push(row);
    }
    return rows;
  }

  // ── drawing ──
  #draw() {
    const { party, ui } = this;
    if (!party || !this.games.length) return;
    const playing = party.phase === 'playing';
    if (party.phase === 'menu' && !this.box.classList.contains('hidden')) this.#unmount();
    this.menu.classList.toggle('hidden', party.phase !== 'menu');
    this.chip.classList.toggle('hidden', party.phase === 'menu' || this.pc);
    this.chip.replaceChildren('Join: ', el('b', {}, party.code));
    if (party.phase === 'results') this.#drawResults();
    else { clearTimeout(this.later); this.later = null; this.results.classList.add('hidden'); }
    if (playing) return;
    if (this.pc) ui.index = Math.max(0, this.games.findIndex((g) => g.id === party.selected));

    const game = this.games[ui.index];
    this.menu.replaceChildren(this.#aside(party), this.#grid(party, game), ...(ui.view === 'detail' && !this.pc ? [this.#detail(game)] : []));
    this.menu.querySelector('.opt.on')?.scrollIntoView({ block: 'nearest' });
  }

  #aside(party) {
    const link = `${this.base ?? location.origin}/play?c=${party.code}`;
    if (this.qrFor !== link) {
      this.qrFor = link;
      const q = qrcode(0, 'M');
      q.addData(link);
      q.make();
      this.qr = el('div', { class: 'qr' });
      this.qr.innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
    }
    return el('aside', {},
      ...(this.pc ? [el('div', { class: 'howto' }, 'You are in party')] : [this.qr, el('div', { class: 'howto' }, 'Scan with your phone, or open ', el('span', { class: 'url' }, `${(this.base ?? location.origin).replace(/^https?:\/\//, '')}/play`), ' and enter')]),
      el('div', { class: 'bigcode' }, party.code),
      el('ul', { class: 'people' }, ...party.players.map((p) => el('li', { class: p.online ? '' : 'away', style: `--c:${p.color}` },
        el('span', {}, p.name), p.id === party.leaderId ? el('small', {}, 'host') : '', p.points ? String(p.points) : ''))),
      this.pc ? '' : el('button', { class: 'corner', onclick: () => this.#fullscreen() }, audio.ctx?.state === 'running' ? 'Full screen' : 'Full screen and sound'));
  }

  #grid(party, game) {
    const lead = party.players.find((p) => p.id === party.leaderId);
    return el('main', {},
      el('div', { class: 'tiles' }, ...this.games.map((g, i) => el('button', {
        class: `tile${i === this.ui.index ? ' on' : ''}`, tabIndex: -1,
        onclick: () => { if (this.pc) return; if (i !== this.ui.index) { this.ui.index = i; this.act('select', { gameId: g.id }); this.#draw(); } else this.nav('ok'); },
      },
        el('img', { src: `/games/${g.id}/cover.webp`, alt: '' }), el('b', {}, g.name),
        el('span', { class: 'votes' }, ...party.players.filter((p) => p.vote === g.id).map((p) => el('i', { style: `--c:${p.color}`, title: p.name })))))),
      el('div', { class: 'about' },
        el('div', {}, el('h2', {}, game.name), el('p', {}, game.description)),
        el('div', { class: 'keys' }, ...(this.pc ? [lead?.id === this.id ? 'You choose: arrow keys and Enter' : `${lead?.name ?? 'Somebody'} picks the game`]
          : lead ? [el('b', {}, lead.name), ' chooses the game'] : ['Waiting for the first player']))));
  }

  #detail(g) {
    let group = null;
    const list = [];
    this.#rows().forEach((r, i) => {
      if (r.group && r.group !== group) list.push(el('h3', {}, r.group));
      group = r.group ?? group;
      list.push(el('button', { class: `opt${i === this.ui.row ? ' on' : ''}${r.go ? ' play' : ''}`, tabIndex: -1, onclick: () => { this.ui.row = i; this.nav('ok'); } }, el('span', {}, r.label), r.value === undefined ? '' : el('span', { class: 'val' }, r.value)));
    });
    return el('div', { class: 'detail' },
      el('div', {}, el('img', { src: `/games/${g.id}/cover.webp`, alt: '' }), el('h2', {}, g.name), el('p', {}, g.description), el('p', { class: 'how' }, g.phone.how), el('p', {}, `Up to ${g.maxPlayers ?? 4} players; if more join, they rotate in.`)),
      el('div', { class: 'opts' }, ...list));
  }

  #drawResults() {
    if (this.results.classList.contains('hidden') && !this.later) { // first a moment for the game's own ending
      this.ui.pick = 0;
      this.later = setTimeout(() => { if (this.party.phase === 'results') { this.results.classList.remove('hidden'); this.#draw(); } }, 3000);
    }
    const { party } = this;
    const last = new Map(party.lastGame.placing.map((p) => [p.id, p]));
    const order = [...party.players].sort((a, b) => b.points - a.points);
    this.results.replaceChildren(
      el('h2', {}, 'Party scores'),
      el('ol', {}, ...order.map((p) => el('li', { style: `--c:${p.color}` }, el('span', {}, String(1 + order.filter((q) => q.points > p.points).length)), p.name, el('em', {}, last.get(p.id)?.points ? `+${last.get(p.id).points}` : ''), String(p.points)))),
      el('div', { class: 'picks' }, ...['Play again', 'Surprise me', 'All games'].map((t, i) => el('button', { class: i === this.ui.pick ? 'on' : '', tabIndex: -1, onclick: () => { if (this.pc) return; this.ui.pick = i; this.nav('ok'); } }, t))),
    );
  }

  toast(text) {
    this.root.querySelector('.toast')?.remove();
    const t = el('div', { class: 'toast' }, text);
    this.root.append(t);
    setTimeout(() => t.remove(), 3200);
  }
}
window.tv = new Tv(document.getElementById('tv'));
unlockAudio(); // after a click on the start page, or where this site may always play sound
