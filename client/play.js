import { el } from './dom.js';
import { Connection } from './net.js';
import { buzz, remote } from './pad-kit.js';

/** What a phone does in each game. No game is drawn here, so nothing heavy is ever loaded. */
const PADS = {
  minigames: () => import('/games/minigames/pad.js'),
  mortars: () => import('/games/mortars/pad.js'),
  golf: () => import('/games/golf/pad.js'),
  bowling: () => import('/games/bowling/pad.js'),
  billiards: () => import('/games/billiards/pad.js'),
  bombers: () => import('/games/bombers/pad.js'),
  warlords: () => import('/games/warlords/pad.js'),
  dotfield: () => import('/games/dotfield/pad.js'),
};
const SEAT_COLORS = ['#ff5a4f', '#3d9bff', '#3ecf6b', '#ffc93c', '#b06bff', '#25d0d6', '#ff8f2e', '#ff74b8'];

const mem = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
const params = new URLSearchParams(location.search);

/**
 * The phone in TV mode. After joining nobody has to look at it: the whole screen is one touch surface, its colour says
 * whether it is listening (bright) or waiting (dark), and everything else is on the TV.
 */
class Phone {
  party = null;
  joined = false;
  pad = null;

  constructor(root) {
    this.root = root;
    this.surface = el('div', { class: 'surface' });
    this.words = el('div', { class: 'say' });
    this.who = el('div', { class: 'who' });
    this.thumb = el('div', { class: 'dot' });
    this.optBtn = el('button', { class: 'optbtn', onclick: () => this.#options() }, 'Options');
    root.append(this.surface, this.words, this.who, this.thumb, this.optBtn);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault()); // iPhone: no pinch zoom
    document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('.sheet, .enter')) e.preventDefault(); }, { passive: false });
    this.surface.addEventListener('pointerdown', (e) => { this.thumb.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; this.thumb.style.opacity = 1; this.#stayAwake(); });
    for (const e of ['pointerup', 'pointercancel']) this.surface.addEventListener(e, () => (this.thumb.style.opacity = 0));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.#stayAwake(); });

    const code = (params.get('c') ?? '').toUpperCase().slice(0, 4);
    const pc = !params.has('phone') && matchMedia('(pointer: fine)').matches && !('ontouchstart' in window);
    // A phone that was already in this party goes straight back in.
    if (code.length === 4 && mem.get(`party:${code}`)) this.#connect(code, mem.get('partyName') ?? '');
    else this.#enter(code, pc);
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

  /** The few words on the phone, and whether it is listening. */
  say = (text, live = false) => {
    if (this.words.textContent !== text) this.words.textContent = text;
    this.surface.classList.toggle('live', live);
  };

  #on(m) {
    switch (m.t) {
      case 'partyJoined':
        this.id = m.id;
        this.joined = true;
        mem.set(`party:${m.code}`, m.token);
        this.root.querySelector('.enter')?.remove();
        if (params.get('c') !== m.code) history.replaceState(null, '', `/play?c=${m.code}${params.has('phone') ? '&phone=1' : ''}`); // reload = come back
        buzz(40);
        break;
      case 'party':
        this.party = m.party;
        this.#update();
        break;
      case 'gameStart': this.#mountPad(m.room); break;
      case 'room': if (m.room && this.room && this.#slotIn(m.room) !== this.slot) this.#mountPad(m.room); break; // a drop-in game gave us a seat
      case 'pad': this.lastPad = m.data; this.pad?.onPad(m.data); break;
      case 'error': this.say(m.message); break;
      case 'partyClosed':
        this.stop = true;
        this.joined = false;
        this.#clear();
        if (!m.replaced) { try { localStorage.removeItem(`party:${this.code}`); } catch { /* fine */ } }
        this.root.querySelector('.sheet')?.remove();
        this.#enter(m.badCode ? '' : this.code, false, m.reason);
        break;
    }
  }

  #slotIn = (room) => room.players.find((p) => p.id === this.id)?.slot ?? -1;

  async #mountPad(room) {
    this.#clear();
    this.room = room;
    this.slot = this.#slotIn(room);
    this.lastPad = undefined;
    this.#colour(this.slot >= 0 ? SEAT_COLORS[this.slot] : null);
    if (this.slot < 0) return this.say('You are in the next game');
    const ticket = (this.ticket = {});
    const mod = await PADS[room.gameId]();
    if (this.ticket !== ticket) return;
    this.surface.classList.remove('live');
    this.pad = mod.mount({ root: this.surface, send: this.send, say: this.say, slot: this.slot, room });
    if (this.lastPad !== undefined) this.pad.onPad(this.lastPad);
  }

  #clear() {
    this.ticket = null;
    this.pad?.dispose();
    this.pad = null;
    this.room = null;
    this.offRemote?.();
    this.offRemote = null;
  }

  #colour(c) { this.root.style.setProperty('--c', c ?? this.party?.players.find((p) => p.id === this.id)?.color ?? '#16484a'); }

  #update() {
    const { party } = this;
    const me = party.players.find((p) => p.id === this.id);
    if (!me) return;
    this.who.textContent = me.name;
    this.lead = party.leaderId === this.id;
    if (party.phase !== 'playing') {
      if (this.room) this.#clear();
      this.offRemote ??= remote(this.surface, (k) => this.act('nav', { k }));
      this.#colour();
      if (this.lead) this.say('Look at the TV. Swipe to move, tap to choose, hold to go back', true);
      else this.say(party.phase === 'menu' ? 'Swipe to vote for a game' : 'Look at the TV', party.phase === 'menu');
    }
    if (!party.tvOnline) this.say('The TV is not connected');
    if (this.root.querySelector('.sheet')) this.#options();
  }

  /** For the rare things: rename, leave, stop the game, pass on the remote. */
  #options() {
    this.root.querySelector('.sheet')?.remove();
    const { party } = this;
    if (!party) return;
    const close = () => sheet.remove();
    const wide = (label, fn, cls = '') => el('button', { class: `wide ${cls}`, onclick: () => { fn(); close(); } }, label);
    const name = el('input', { class: 'field', maxLength: 14, value: party.players.find((p) => p.id === this.id)?.name ?? '', 'aria-label': 'Your name' });
    const others = party.players.filter((p) => p.id !== this.id);
    const sheet = el('div', { class: 'sheet' },
      el('h2', {}, `Party ${party.code}`),
      wide('Back to playing', () => {}, 'go2'),
      this.lead && party.phase === 'playing' ? wide('Stop this game, choose another', () => this.act('menu')) : '',
      el('div', { class: 'line' }, name, el('button', { class: 'go', onclick: () => { mem.set('partyName', name.value.trim()); this.act('name', { name: name.value }); close(); } }, 'Rename')),
      ...(this.lead ? others.map((p) => el('div', { class: 'person', style: `--c:${p.color}` }, el('span', {}, p.name), p.online ? el('button', { onclick: () => { this.act('leader', { id: p.id }); close(); } }, 'Give remote') : '', el('button', { onclick: () => this.act('kick', { id: p.id }) }, 'Remove'))) : []),
      this.lead ? wide('Set all party scores to 0', () => this.act('resetScores')) : '',
      wide('Leave the party', () => { this.act('leave'); this.stop = true; try { localStorage.removeItem(`party:${this.code}`); } catch { /* fine */ } location.href = '/'; }),
    );
    this.root.append(sheet);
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
