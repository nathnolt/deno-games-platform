import { Room } from './room.js';
import { defaultSettings, sanitizeSettings } from '../shared/settings.js';

// No vowels (so no accidental words) and no letters that look alike on a TV across the room.
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
const CODE_LENGTH = 4;

export const PARTY_COLORS = ['#ff5a4f', '#3d9bff', '#3ecf6b', '#ffc93c', '#b06bff', '#25d0d6', '#ff8f2e', '#ff74b8'];
export const MAX_PHONES = 16; // more phones than a game has seats is fine: they rotate in (see #seatOrder)

const LEADER_GRACE = 8_000; //  a leader who vanishes this long hands the remote to the next phone
const PHONE_GRACE = 60_000; //  a phone that vanishes this long gives up its place (a locked screen comes back in time)
const TV_GRACE = 180_000; //    the party survives a TV refresh or a short network drop this long
const POINTS = [3, 2, 1]; //    party points for 1st, 2nd and 3rd in every game

const cleanName = (raw) => String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 14);

export const makeCode = (taken) => {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
    const code = [...bytes].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
    if (!taken(code)) return code;
  }
};

/**
 * TV mode: one shared screen plus any number of players, joined by a four letter code. A player is either
 *   'phone'  only a controller: it gets no snapshots and looks at the TV, or
 *   'pc'     its own screen AND its own controls (mouse / keyboard), like in an ordinary online room.
 * Both kinds can play in the same match; a game cannot tell the difference.
 *
 * A party outlives the matches played in it. For every match it creates an ordinary Room in which the TV is a spectator
 * (every game can already draw itself for a spectator) and the phones sit in the seats, so games need no special server code.
 *
 * The TV and the phones are "members": stable objects that keep their id while the socket underneath comes and goes. That is why
 * a phone that locks its screen, or a TV that is refreshed, continues where it was instead of being thrown out of the match.
 */
export class Party {
  #phones = new Map(); // memberId -> member
  #tv;
  #leaderId = null;
  #room = null;
  #settings = new Map(); // gameId -> settings
  #lastSeated = new Map(); // memberId -> match number, so that whoever sat out goes first next time
  #matches = 0;
  #selected;
  #bots = true;
  #music = 2; // 0 off, 1 soft, 2 normal, 3 loud
  #open = false; // menu: is the page of the selected game open (settings and Play), or the list of all games?
  #lastGame = null; // { gameId, placing: [{id, name, color, place, points}] }
  #timer;

  constructor(code, games, onClose) {
    this.code = code;
    this.games = games; // Map: only the games that can be played with phones
    this.onClose = onClose;
    this.#selected = games.keys().next().value;
    this.#tv = this.#member({ name: 'TV', color: '#fff', isTv: true });
    this.#timer = setInterval(() => this.sweep(Date.now()), 2000);
  }

  get tvToken() {
    return this.#tv.token;
  }

  // ── joining ──
  /** @param {object} socket  the platform's connection object: { send, sendRaw } */
  attachTv(socket) {
    this.#attach(this.#tv, socket);
    socket.send({ t: 'partyJoined', role: 'tv', id: this.#tv.id, code: this.code, token: this.#tv.token });
    this.#broadcast();
    this.#resume(this.#tv);
  }

  attachPlayer(socket, name, token, kind = 'phone') {
    let m = token ? [...this.#phones.values()].find((p) => p.token === token) : null;
    const isNew = !m;
    if (isNew) {
      if (this.#phones.size >= MAX_PHONES) throw new Error('This party is full');
      m = this.#member({ name: this.#uniqueName(cleanName(name) || 'Player'), color: this.#freeColor(), isTv: false, isPad: kind !== 'pc' });
      this.#phones.set(m.id, m);
    }
    this.#attach(m, socket);
    if (!this.#leaderId) this.#leaderId = m.id;
    socket.send({ t: 'partyJoined', role: m.isPad ? 'phone' : 'pc', id: m.id, code: this.code, token: m.token });
    if (isNew && this.#room) this.#room.join(m); // drop-in games seat them at once; other games let them watch until the next one
    this.#broadcast();
    this.#resume(m);
  }

  /** The socket closed. The member stays for a while (see the *_GRACE constants). */
  detach(socket) {
    const m = socket.partyMember;
    if (!m || m.socket !== socket) return; // already replaced by a newer connection of the same phone
    m.socket = null;
    m.goneAt = Date.now();
    this.#broadcast();
  }

  // ── messages ──
  handle(socket, msg) {
    const m = socket.partyMember;
    if (!m || m.socket !== socket) return;
    if (msg.t === 'input') return void (!m.isTv && this.#room?.input(m, msg.data));
    if (msg.t !== 'party') return;
    const boss = m.isTv || m.id === this.#leaderId; // the TV's own remote / mouse may do everything the leader can
    switch (msg.a) {
      case 'name': {
        const name = cleanName(msg.name);
        if (m.isTv || !name || name === m.name) return;
        m.name = this.#uniqueName(name);
        this.#room?.broadcastState();
        break;
      }
      case 'vote': // anybody can point at the game they would like
        if (m.isTv || this.#room) return;
        m.vote = this.games.has(msg.gameId) && m.vote !== msg.gameId ? msg.gameId : null;
        break;
      case 'nav': // swipes and taps: the TV owns the menu, so the leader's go there. Everybody else moves their own vote
        if (m.isTv || !['left', 'right', 'up', 'down', 'ok', 'back'].includes(msg.k)) return;
        if (boss) return void this.#tv.send({ t: 'nav', k: msg.k });
        if (this.#room || this.#lastGame) return;
        {
          const ids = [...this.games.keys()];
          const at = ids.indexOf(m.vote);
          if (msg.k === 'back') m.vote = null;
          else if (msg.k === 'left' || msg.k === 'right') m.vote = at < 0 ? this.#selected : ids[(at + (msg.k === 'left' ? -1 : 1) + ids.length) % ids.length];
          else m.vote ??= this.#selected;
        }
        break;
      case 'leave':
        if (m.isTv) return this.close();
        this.#remove(m);
        break;
      case 'select':
        if (!boss || this.#room || !this.games.has(msg.gameId)) return;
        this.#selected = msg.gameId;
        if (msg.open) this.#open = true;
        break;
      case 'open':
        if (!boss || this.#room) return;
        this.#open = !!msg.on;
        break;
      case 'settings':
        if (!boss || this.#room) return;
        this.#settings.set(this.#selected, sanitizeSettings(this.games.get(this.#selected).meta, msg.settings));
        break;
      case 'bots':
        if (!boss || this.#room) return;
        this.#bots = !!msg.on;
        break;
      case 'music':
        if (!boss || ![0, 1, 2, 3].includes(msg.v)) return;
        this.#music = msg.v;
        break;
      case 'start':
        if (!boss || this.#room) return;
        if (msg.gameId !== undefined && this.games.has(msg.gameId)) this.#selected = msg.gameId;
        return this.#start();
      case 'surprise': { // a random game, but not the one just played
        if (!boss || this.#room) return;
        const ids = [...this.games.keys()].filter((id) => id !== this.#lastGame?.gameId);
        this.#selected = ids[Math.floor(Math.random() * ids.length)] ?? this.#selected;
        return this.#start();
      }
      case 'menu': // back to the game picker, also in the middle of a match
        if (!boss) return;
        this.#closeRoom();
        this.#lastGame = null;
        this.#open = false;
        break;
      case 'leader':
        if (!boss || !this.#phones.get(msg.id)?.socket) return;
        this.#leaderId = msg.id;
        break;
      case 'kick': {
        const target = this.#phones.get(msg.id);
        if (!boss || !target || target === m) return;
        target.socket?.send({ t: 'partyClosed', reason: 'You were removed from the party.' });
        this.#remove(target);
        break;
      }
      case 'resetScores':
        if (!boss) return;
        for (const p of this.#phones.values()) p.points = 0;
        break;
      default:
        return;
    }
    this.#broadcast();
  }

  // ── matches ──
  #start() {
    const game = this.games.get(this.#selected);
    const { meta } = game;
    const seats = meta.maxPlayers ?? 4;
    const playing = this.#seatOrder().slice(0, seats);
    if (!playing.length) throw new Error('Join with a phone first');

    const room = new Room(this.code, `Party ${this.code}`, game, () => {}, {
      onEnd: (result) => this.#onEnd(game, result),
      onAbort: () => { this.#closeRoom(); this.#broadcast(); },
    });
    try {
      room.join(this.#tv); // the TV hosts the room...
      room.spectate(this.#tv); // ...but never plays
      for (const p of playing) room.join(p);
      for (const p of this.#phones.values()) if (!playing.includes(p)) room.join(p); // no seat left: they watch
      // People keep their party colour where the game has a seat of that colour (seat colours follow PARTY_COLORS).
      for (const p of playing) {
        const seat = PARTY_COLORS.indexOf(p.color);
        const sitting = room.state().seats[seat]?.playerId;
        if (seat < seats && this.#phones.get(sitting)?.color !== p.color) room.setSeat(this.#tv, seat, `player:${p.id}`);
      }
      room.setSettings(this.#tv, this.#settingsFor(meta));
      const missing = (meta.minPlayers ?? 1) - playing.length;
      const wanted = this.#hasBots(meta) ? Math.max(missing, this.#bots ? (meta.phone.botSeats ?? seats) - playing.length : 0) : 0;
      for (let i = 0, left = wanted; i < seats && left > 0; i++) {
        if (room.state().seats[i].playerId) continue;
        room.setSeat(this.#tv, i, 'bot');
        left--;
      }
      for (const p of this.#phones.values()) room.setReady(p, true);
      this.#room = room; // before start(): members look at it when the first messages arrive
      room.start(this.#tv);
    } catch (err) {
      this.#room = room;
      this.#closeRoom();
      throw err;
    }
    this.#matches++;
    for (const p of playing) this.#lastSeated.set(p.id, this.#matches);
    for (const p of this.#phones.values()) p.vote = null;
    this.#lastGame = null;
    this.#broadcast();
  }

  /** Whoever has waited longest gets a seat first. Phones that are away right now come last. */
  #seatOrder() {
    return [...this.#phones.values()]
      .map((p, i) => ({ p, i, last: this.#lastSeated.get(p.id) ?? 0 }))
      .sort((a, b) => !a.p.socket - !b.p.socket || a.last - b.last || a.i - b.i)
      .map((x) => x.p);
  }

  #onEnd(game, result) {
    if (!this.#room) return; // the match was closed from the menu: no result to count
    const bySlot = new Map(this.#room.state().players.filter((p) => p.slot >= 0).map((p) => [p.slot, p]));
    // A game may export ranking(result) -> [[slot, ...] best first; equal places share a list]. Otherwise a `winner` slot is enough.
    let groups = [];
    try {
      groups = game.ranking?.(result) ?? (Number.isInteger(result?.winner) && result.winner >= 0 ? [[result.winner]] : []);
    } catch (err) {
      console.error('ranking() failed', err);
    }
    const placing = [];
    let place = 0;
    for (const group of groups) {
      for (const slot of group) {
        const member = this.#phones.get(bySlot.get(slot)?.id);
        if (!member) continue; // a bot, or somebody who left
        const points = POINTS[place] ?? 0;
        member.points += points;
        placing.push({ id: member.id, place: place + 1, points });
      }
      place += group.length; // two winners: the next one is third
    }
    this.#lastGame = { gameId: game.meta.id, placing };
    this.#closeRoom();
    this.#broadcast();
  }

  #closeRoom() {
    const room = this.#room;
    this.#room = null;
    if (!room) return;
    for (const m of [...this.#phones.values(), this.#tv]) if (m.room === room) room.leave(m);
  }

  #settingsFor(meta) {
    return this.#settings.get(meta.id) ?? sanitizeSettings(meta, { ...defaultSettings(meta), ...meta.phone.settings });
  }

  #hasBots(meta) {
    return !!meta.soloSettings; // the platform's existing sign that a game knows how to play with bots
  }

  // ── members ──
  #member({ name, color, isTv, isPad = false }) {
    const m = {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      name, color, isTv,
      isPad, // Room: no snapshots for this one, only what the game's padState() returns
      room: null,
      socket: null,
      goneAt: Date.now(),
      points: 0,
      vote: null,
      sendRaw: (json, canSkip) => m.socket?.sendRaw(json, canSkip),
      send: (msg) => m.socket?.send(msg),
    };
    return m;
  }

  #attach(m, socket) {
    if (m.socket && m.socket !== socket) {
      m.socket.send({ t: 'partyClosed', reason: 'This player continued on another screen.', replaced: true });
      m.socket.party = m.socket.partyMember = null;
    }
    m.socket = socket;
    socket.party = this;
    socket.partyMember = m;
  }

  /** Puts a (re)connected screen or phone back into the match that is running. */
  #resume(m) {
    if (!this.#room) return;
    m.lastPad = null; // forces a fresh padState
    m.send({ t: 'gameStart', room: this.#room.state() });
  }

  #remove(m) {
    this.#room?.leave(m);
    this.#phones.delete(m.id);
    this.#lastSeated.delete(m.id);
    if (m.socket) m.socket.party = m.socket.partyMember = null;
    m.socket = null;
    if (this.#leaderId === m.id) this.#leaderId = null;
    this.#pickLeader();
    if (this.#room && !this.#phones.size) this.#closeRoom();
  }

  #pickLeader() {
    if (this.#phones.get(this.#leaderId)) return;
    const next = [...this.#phones.values()].find((p) => p.socket) ?? this.#phones.values().next().value;
    this.#leaderId = next?.id ?? null;
  }

  /** Runs every two seconds; public so tests can move the clock. */
  sweep(now) {
    let changed = false;
    for (const p of [...this.#phones.values()]) {
      if (!p.socket && now - p.goneAt > PHONE_GRACE) {
        this.#remove(p);
        changed = true;
      }
    }
    const leader = this.#phones.get(this.#leaderId);
    if (leader && !leader.socket && now - leader.goneAt > LEADER_GRACE) {
      const next = [...this.#phones.values()].find((p) => p.socket);
      if (next) {
        this.#leaderId = next.id;
        changed = true;
      }
    }
    if (!this.#tv.socket && now - this.#tv.goneAt > TV_GRACE) return this.close();
    if (changed) this.#broadcast();
  }

  close() {
    clearInterval(this.#timer);
    this.#closeRoom();
    for (const m of [...this.#phones.values(), this.#tv]) {
      m.send({ t: 'partyClosed', reason: 'The party has ended.' });
      if (m.socket) m.socket.party = m.socket.partyMember = null;
      m.socket = null;
    }
    this.#phones.clear();
    this.onClose();
  }

  #uniqueName(name) {
    const used = new Set([...this.#phones.values()].map((p) => p.name));
    if (!used.has(name)) return name;
    for (let i = 2; ; i++) if (!used.has(`${name} ${i}`)) return `${name} ${i}`;
  }

  #freeColor() {
    const used = [...this.#phones.values()].map((p) => p.color);
    const count = (c) => used.filter((u) => u === c).length;
    return PARTY_COLORS.reduce((best, c) => (count(c) < count(best) ? c : best));
  }

  // ── state ──
  state() {
    const meta = this.games.get(this.#selected).meta;
    return {
      code: this.code,
      phase: this.#room ? 'playing' : this.#lastGame ? 'results' : 'menu',
      tvOnline: !!this.#tv.socket,
      leaderId: this.#leaderId,
      selected: this.#selected,
      open: this.#open,
      settings: this.#settingsFor(meta),
      bots: this.#bots,
      music: this.#music,
      canBots: this.#hasBots(meta),
      players: [...this.#phones.values()].map((p) => ({
        id: p.id, name: p.name, color: p.color, online: !!p.socket, pc: !p.isPad, points: p.points, vote: p.vote,
      })),
      lastGame: this.#lastGame,
    };
  }

  #broadcast() {
    const json = JSON.stringify({ t: 'party', party: this.state() });
    for (const m of [this.#tv, ...this.#phones.values()]) m.sendRaw(json);
  }
}
