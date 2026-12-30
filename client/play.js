import { el } from './dom.js';
import { file, load } from './files.js';
import { Connection } from './net.js';
import { buzz, hold, icon } from './pad-kit.js';
import { LEVELS } from './music.js';

/** What a phone does in each game. No game is drawn here, so nothing heavy is ever loaded. */
const PADS = {
  minigames: () => load('/games/minigames/pad.js'),
  onebutton: () => load('/games/onebutton/pad.js'),
  mortars: () => load('/games/mortars/pad.js'),
  racing: () => load('/games/racing/pad.js'),
  golf: () => load('/games/golf/pad.js'),
  bowling: () => load('/games/bowling/pad.js'),
  billiards: () => load('/games/billiards/pad.js'),
  balance: () => load('/games/balance/pad.js'),
  bombers: () => load('/games/bombers/pad.js'),
  warlords: () => load('/games/warlords/pad.js'),
  dotfield: () => load('/games/dotfield/pad.js'),
};
const SEAT_COLORS = ['#ff5a4f', '#3d9bff', '#3ecf6b', '#ffc93c', '#b06bff', '#25d0d6', '#ff8f2e', '#ff74b8'];

const mem = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
const params = new URLSearchParams(location.search);

/**
 * The phone in TV mode: a page to tap on. Choosing a game, its settings, and what to play next are ordinary buttons here;
 * in a game it is a controller with drawn controls whose touch areas are large enough to use without looking.
 * Back is always at the top left, and the phone's own back button or gesture does the same.
 */
class Phone {
  party = null;
  joined = false;
  pad = null;
  games = [];

  constructor(root) {
    this.root = root;
    this.status = el('div', { class: 'status' });
    this.body = el('div', { class: 'body' });
    root.append(
      el('header', { class: 'bar' },
        el('button', { class: 'press', onclick: () => this.back() }, icon.back(), this.backText = el('span', {}, 'Back')),
        this.status,
        el('div', { class: 'tools' },
          el('button', { class: 'press turnbtn', 'aria-label': 'Turn the controls', onclick: () => { buzz(10); this.#prefer('hold', this.wide ? 'tall' : 'wide'); } }, icon.turn()),
          el('button', { class: 'press more', 'aria-label': 'Menu', onclick: () => this.#menu() }, icon.more()))),
      this.body);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault()); // iPhone: no pinch zoom
    document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('.scroll, .sheet, .enter, .picker')) e.preventDefault(); }, { passive: false });
    // Controls only: iPhones would otherwise take a long press for selecting text and end the touch while the thumb is still down.
    document.addEventListener('touchstart', (e) => { if (e.target.closest?.('.surface') && !e.target.closest('button')) e.preventDefault(); }, { passive: false });
    root.addEventListener('pointerdown', () => this.#stayAwake());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.#stayAwake(); });
    // The phone's own way back: one spare entry in the history is used up by it, and put back at once.
    window.addEventListener('popstate', () => { if (!this.joined) return; history.pushState(null, ''); this.back(); });

    window.addEventListener('resize', () => this.#shape());
    this.#shape();

    const code = (params.get('c') ?? '').toUpperCase().slice(0, 4);
    const pc = !params.has('phone') && matchMedia('(pointer: fine)').matches && !('ontouchstart' in window);
    // A phone that was already in this party goes straight back in.
    if (code.length === 4 && mem.get(`party:${code}`)) this.#connect(code, mem.get('partyName') ?? '');
    else this.#enter(code, pc);
  }

  // ── how the controls are held ──
  /** hold: 'auto' | 'tall' | 'wide' | 'wide2' (the other way round); hand: 'right' | 'left'. Remembered on this phone. */
  #prefer(key, value) {
    mem.set(key, value);
    this.#shape();
  }

  /**
   * Browsers do not let a page turn the screen (iPhones never, others only in full screen), and many people have turning locked.
   * So the page turns what it draws instead, in games only: lists are easiest the way the phone is.
   */
  #shape() {
    const want = mem.get('hold') ?? 'auto';
    const isWide = innerWidth > innerHeight;
    const playing = this.screen === 'game';
    this.wide = playing && want !== 'auto' ? want !== 'tall' : isWide;
    hold.turn = this.wide === isWide ? 0 : !this.wide ? -90 : want === 'wide2' ? -90 : 90;
    const c = this.root.classList;
    c.toggle('wide', this.wide);
    c.toggle('tall', !this.wide);
    c.toggle('turned', hold.turn !== 0);
    c.toggle('cw', hold.turn === 90);
    c.toggle('ccw', hold.turn === -90);
    c.toggle('lefty', mem.get('hand') === 'left');
    c.toggle('playing', playing);
    this.backText.textContent = playing ? 'Exit' : 'Back'; // in a game, Back is a button of the controls
  }

  #enter(code, pc, error = '') {
    this.root.querySelector('.enter')?.remove();
    const name = el('input', { class: 'field', maxLength: 14, placeholder: 'Your name', autocomplete: 'off', required: true, value: mem.get('partyName') ?? '', 'aria-label': 'Your name' });
    const codeIn = el('input', { class: 'field code', maxLength: 4, placeholder: 'CODE', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, required: true, value: code, 'aria-label': 'Code on the TV' });
    const form = el('form', { class: 'enter', onsubmit: (e) => {
      e.preventDefault();
      const c = codeIn.value.trim().toUpperCase();
      if (c.length !== 4) return;
      mem.set('partyName', name.value.trim());
      if (pc) return void (location.href = `/tv?join=${encodeURIComponent(c)}`); // a computer has its own screen: play on that
      this.#connect(c, name.value.trim());
    } },
      el('h1', {}, 'Join the TV'), codeIn, name, el('button', { class: 'go' }, 'Join'), el('p', { class: 'err', role: 'alert' }, error),
      pc ? el('p', {}, 'You will play on this computer, with mouse and keyboard. ', el('a', { href: `?phone=1&c=${code}`, style: 'color:inherit' }, 'Use it as a controller instead')) : '');
    this.root.append(form);
    (code ? name : codeIn).focus();
  }

  #connect(code, name) {
    this.code = code;
    this.name = name;
    this.stop = false;
    const hello = () => this.conn.send({ t: 'joinParty', code: this.code, name: this.name, token: mem.get(`party:${this.code}`) ?? undefined });
    if (this.conn) return hello();
    this.conn = new Connection(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`, (m) => this.#on(m), (open) => {
      if (open && !this.stop) hello();
      else if (!open && this.joined) this.say('Reconnecting…');
    });
  }

  act(a, more) { this.conn.send({ t: 'party', a, ...more }); }
  send = (data) => this.conn.send({ t: 'input', data });

  /** The line at the top; in a game also whether the controls are listening (bright) or not (dark). */
  say = (text, live = false) => {
    if (this.status.textContent !== text) this.status.replaceChildren(text);
    this.surface?.classList.toggle('live', !!live);
  };

  async #on(m) {
    switch (m.t) {
      case 'partyJoined':
        this.id = m.id;
        mem.set(`party:${m.code}`, m.token);
        this.root.querySelector('.enter')?.remove();
        if (params.get('c') !== m.code) history.replaceState(null, '', `/play?c=${m.code}${params.has('phone') ? '&phone=1' : ''}`); // reload = come back
        if (!this.joined && !this.spare) { this.spare = true; history.pushState(null, ''); }
        this.joined = true;
        buzz(40);
        break;
      case 'party':
        this.party = m.party;
        await this.#meta();
        this.#draw();
        break;
      case 'gameStart': this.#mountPad(m.room); break;
      case 'room': if (m.room && this.room && this.#slotIn(m.room) !== this.slot) this.#mountPad(m.room); break; // a drop-in game gave us a seat
      case 'pad': this.lastPad = m.data; this.pad?.onPad(m.data); break;
      case 'error': this.status.replaceChildren(m.message); break;
      case 'partyClosed':
        this.stop = true;
        this.joined = false;
        this.party = null;
        this.#clear();
        this.screen = null;
        this.#shape();
        this.body.replaceChildren();
        if (!m.replaced) this.#forget();
        this.#closeSheet();
        this.say('');
        this.#enter(m.badCode ? '' : this.code, false, m.reason);
        break;
    }
  }

  #forget() { try { localStorage.removeItem(`party:${this.code}`); } catch { /* fine */ } }

  /** Names and settings of the games, from the same files the TV and the server use. */
  #meta() {
    this.metaReady ??= Promise.all(Object.keys(PADS).map(async (id) => (await load(`/games/${id}/shared.js`)).meta)).then((list) => { this.games = list.filter((g) => g.phone); });
    return this.metaReady;
  }

  // ── in a game ──
  #slotIn = (room) => room.players.find((p) => p.id === this.id)?.slot ?? -1;

  async #mountPad(room) {
    this.#clear();
    this.#closeSheet();
    this.room = room;
    this.slot = this.#slotIn(room);
    this.lastPad = undefined;
    this.screen = 'game';
    this.#shape();
    this.#colour(this.slot >= 0 ? SEAT_COLORS[this.slot] : null);
    if (this.slot < 0) {
      this.say('Watching');
      return this.body.replaceChildren(el('div', { class: 'note' }, 'All seats are taken. You are in the next game!'));
    }
    const ticket = (this.ticket = {});
    this.body.replaceChildren();
    const mod = await PADS[room.gameId]();
    if (this.ticket !== ticket) return;
    this.surface = el('div', { class: 'surface' });
    this.body.replaceChildren(this.surface);
    this.pad = mod.mount({ root: this.surface, send: this.send, say: this.say, slot: this.slot, room });
    if (this.lastPad !== undefined) this.pad.onPad(this.lastPad);
  }

  #clear() {
    this.ticket = null;
    this.pad?.dispose();
    this.pad = null;
    this.surface = null;
    this.room = null;
  }

  #colour(c) { this.root.style.setProperty('--c', c ?? this.party?.players.find((p) => p.id === this.id)?.color ?? '#16484a'); }

  // ── back ──
  back() {
    const { party } = this;
    if (!party) return;
    buzz(10);
    if (this.sheet) return this.#closeSheet();
    if (party.phase === 'playing') {
      if (this.lead) return this.#ask('Stop this game?', 'Everybody goes back to the list of games.', 'Stop the game', () => this.act('menu'), 'Keep playing');
      return this.#ask('Leave the party?', `Only ${this.#leader()} can stop the game for everybody.`, 'Leave', () => this.#leave(), 'Keep playing');
    }
    if (this.lead && party.phase === 'results') return this.act('menu');
    if (this.lead && party.open) return this.act('open', { on: false });
    this.#ask('Leave the party?', 'You can join again with the code on the TV.', 'Leave', () => this.#leave(), 'Stay');
  }

  #leader = () => this.party.players.find((p) => p.id === this.party.leaderId)?.name ?? 'the leader';

  #leave() {
    this.act('leave');
    this.stop = true;
    this.#forget();
    setTimeout(() => location.replace('/play'), 120); // after the message is out
  }

  // ── pages ──
  #draw() {
    const { party } = this;
    const me = party.players.find((p) => p.id === this.id);
    if (!me) return;
    const led = this.lead;
    this.lead = party.leaderId === this.id;
    if (party.phase !== 'playing') {
      if (this.room || this.screen === 'game') this.#clear();
      this.#colour();
      const screen = party.phase === 'results' ? 'results' : this.lead && party.open ? 'page' : 'list';
      const fresh = screen !== this.screen || led !== this.lead;
      if (fresh) { if (this.screen === 'game' && this.sheet) this.#closeSheet(); this.shown = performance.now(); }
      this.screen = screen;
      this.#shape();
      if (screen === 'list') this.#list(fresh);
      else if (screen === 'page') this.#page(fresh);
      else this.#results();
    }
    if (!party.tvOnline) this.say('The TV is not connected', false);
    if (this.sheet?.redraw) this.#menu();
  }

  #title(big, small) { this.status.replaceChildren(big, el('small', {}, small)); }

  #scroll(fresh, ...nodes) { // keeps the place on the page when something on it changes
    const top = fresh ? 0 : this.body.querySelector('.scroll')?.scrollTop ?? 0;
    const box = el('div', { class: 'scroll' }, nodes[0]);
    this.body.replaceChildren(box, ...nodes.slice(1));
    box.scrollTop = top;
  }

  #list(fresh) {
    const { party } = this;
    const me = party.players.find((p) => p.id === this.id);
    this.#title(this.lead ? 'Choose a game' : 'Tap to vote', this.lead ? `${me.name}, party ${party.code}` : `${this.#leader()} chooses`);
    this.#scroll(fresh, el('div', { class: 'cards' }, ...this.games.map((g) => el('button', {
      class: `card press${me.vote === g.id ? ' mine' : ''}`,
      onclick: () => { buzz(12); if (this.lead) this.act('select', { gameId: g.id, open: true }); else this.act('vote', { gameId: g.id }); },
    },
      el('img', { src: file(`/games/${g.id}/cover.webp`), alt: '' }), el('span', { class: 't' }, g.name),
      el('span', { class: 'votes' }, ...party.players.filter((p) => p.vote === g.id).map((p) => el('i', { style: `--c:${p.color}`, title: p.name })))))));
  }

  #page(fresh) {
    const { party } = this;
    const g = this.games.find((x) => x.id === party.selected);
    if (fresh || this.pageOf !== g.id) this.unfolded = new Set();
    this.pageOf = g.id;
    this.#title(g.name, `up to ${g.maxPlayers ?? 4} players`);
    const loose = g.settings.filter((f) => !f.group).map((f) => this.#setting(f));
    const groups = (g.settingGroups ?? []).map((x) => {
      const box = el('details', {}, el('summary', {}, x.label), ...g.settings.filter((f) => f.group === x.id).map((f) => this.#setting(f)));
      box.open = this.unfolded.has(x.id);
      box.addEventListener('toggle', () => (box.open ? this.unfolded.add(x.id) : this.unfolded.delete(x.id)));
      return box;
    });
    const bots = party.canBots ? [this.#yesNo('Bots in empty seats', party.bots, (on) => this.act('bots', { on }))] : [];
    this.#scroll(fresh, el('div', { class: 'page' }, el('div', { class: 'top' }, el('img', { src: file(`/games/${g.id}/cover.webp`), alt: '' }), el('p', {}, g.phone.how)), ...bots, ...loose, ...groups),
      el('div', { class: 'foot' }, el('button', { class: 'playbtn press', onclick: () => { buzz(25); this.act('start', { gameId: g.id }); } }, 'Play')));
  }

  #set(key, value) { buzz(10); this.act('settings', { settings: { ...this.party.settings, [key]: value } }); }

  #yesNo(label, value, change) {
    return el('div', { class: 'set side' }, el('span', {}, label), el('div', { class: 'chips' },
      ...[[true, 'Yes'], [false, 'No']].map(([v, t]) => el('button', { class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => { buzz(10); change(v); } }, t))));
  }

  #setting(f) {
    const v = this.party.settings[f.key];
    if (f.type === 'boolean') return this.#yesNo(f.label, v, (on) => this.#set(f.key, on));
    if (f.type === 'number') {
      const step = f.step ?? 1;
      const jump = (f.max - f.min) / step > 60 ? step * 5 : step;
      const to = (d) => this.#set(f.key, Math.min(f.max, Math.max(f.min, Math.round((v + d * jump) * 1000) / 1000)));
      return el('div', { class: 'set side' }, el('span', {}, f.label), el('div', { class: 'stepper' },
        el('button', { 'aria-label': `Less: ${f.label}`, onclick: () => to(-1) }, '\u2212'), String(Math.round(v * 100) / 100), el('button', { 'aria-label': `More: ${f.label}`, onclick: () => to(1) }, '+')));
    }
    return el('div', { class: 'set' }, el('span', {}, f.label), el('div', { class: 'chips' },
      ...f.options.map((o) => el('button', { class: o.value === v ? 'on' : '', 'aria-pressed': String(o.value === v), onclick: () => this.#set(f.key, o.value) }, o.label))));
  }

  #results() {
    const { party } = this;
    this.#title('Party scores', this.lead ? 'What next?' : `${this.#leader()} chooses what is next`);
    const last = new Map((party.lastGame?.placing ?? []).map((p) => [p.id, p]));
    const order = [...party.players].sort((a, b) => b.points - a.points);
    const go = (label, fn, cls = '') => el('button', { class: `bigbtn press ${cls}`, onclick: () => { buzz(20); fn(); } }, label);
    // Thumbs may still be hammering on the controls when the game ends: the buttons wait a moment.
    const box = el('div', { class: 'ends' },
      ...(this.lead ? [go('Play again', () => this.act('start'), 'main'), go('Surprise me', () => this.act('surprise')), go('All games', () => this.act('menu'))] : []),
      el('ol', {}, ...order.map((p) => el('li', { style: `--c:${p.color}` }, p.name, el('em', {}, last.get(p.id)?.points ? `+${last.get(p.id).points}` : ''), String(p.points)))));
    const wait = 1500 - (performance.now() - this.shown);
    if (wait > 0) { box.classList.add('wait'); setTimeout(() => box.classList.remove('wait'), wait); }
    this.#scroll(false, box);
  }

  // ── sheets ──
  #closeSheet() { this.sheet?.remove(); this.sheet = null; }

  #open(...nodes) {
    this.#closeSheet();
    this.sheet = el('div', { class: 'sheetback', onclick: (e) => { if (e.target === this.sheet) this.#closeSheet(); } }, el('div', { class: 'sheet', role: 'dialog' }, ...nodes));
    this.root.append(this.sheet);
  }

  #ask(title, text, yes, fn, no) {
    this.#open(el('h2', {}, title), el('p', {}, text),
      el('button', { class: 'bigbtn main press', onclick: () => this.#closeSheet() }, no),
      el('button', { class: 'bigbtn press', onclick: () => { this.#closeSheet(); fn(); } }, yes));
  }

  /** The rarer things: rename, make somebody else the host (who chooses the games), remove a player, leave. */
  #menu() {
    const { party } = this;
    if (!party) return;
    const typed = this.sheet?.redraw ? this.sheet.querySelector('input').value : null;
    const at = this.sheet?.redraw ? this.sheet.firstChild.scrollTop : 0;
    const name = el('input', { class: 'field', maxLength: 14, value: typed ?? party.players.find((p) => p.id === this.id)?.name ?? '', 'aria-label': 'Your name' });
    const others = this.lead ? party.players.filter((p) => p.id !== this.id) : [];
    const wide = (label, fn) => el('button', { class: 'bigbtn press', onclick: () => { this.#closeSheet(); fn(); } }, label);
    const pick = (label, options, now, fn) => el('div', { class: 'set' }, el('span', {}, label), el('div', { class: 'chips' },
      ...options.map(([v, t]) => el('button', { class: v === now ? 'on' : '', 'aria-pressed': String(v === now), onclick: () => { buzz(10); fn(v); this.#menu(); } }, t))));
    this.#open(
      el('h2', {}, `Party ${party.code}`),
      pick('Hold the phone in games', [['auto', 'Automatic'], ['tall', 'Upright'], ['wide', 'Sideways'], ['wide2', 'Sideways, other way']], mem.get('hold') ?? 'auto', (v) => this.#prefer('hold', v)),
      pick('Main button', [['right', 'Right hand'], ['left', 'Left hand']], mem.get('hand') ?? 'right', (v) => this.#prefer('hand', v)),
      this.lead ? pick('Music on the TV', LEVELS.map((t, i) => [i, t]), party.music, (v) => this.act('music', { v })) : '',
      el('div', { class: 'line' }, name, el('button', { class: 'go', onclick: () => { mem.set('partyName', name.value.trim()); this.#closeSheet(); this.act('name', { name: name.value }); } }, 'Rename')),
      ...others.map((p) => el('div', { class: 'person', style: `--c:${p.color}` }, el('span', {}, p.name),
        p.online ? el('button', { onclick: () => { this.#closeSheet(); this.act('leader', { id: p.id }); } }, 'Make host') : '', el('button', { onclick: () => this.act('kick', { id: p.id }) }, 'Remove'))),
      this.lead && party.phase === 'playing' ? wide('Stop this game', () => this.act('menu')) : '',
      this.lead ? wide('Set all party scores to 0', () => this.act('resetScores')) : '',
      wide('Leave the party', () => this.#leave()),
      el('button', { class: 'bigbtn main press', onclick: () => this.#closeSheet() }, 'Close'));
    this.sheet.redraw = true;
    this.sheet.firstChild.scrollTop = at;
  }

  async #stayAwake() { // only works on https pages; elsewhere the phone may lock and simply reconnects
    if (this.lock || !navigator.wakeLock) return;
    try {
      this.lock = await navigator.wakeLock.request('screen');
      this.lock.addEventListener('release', () => (this.lock = null));
    } catch { this.lock = null; }
  }
}
window.phone = new Phone(document.getElementById('phone'));
