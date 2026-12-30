import { Room } from './room.js';
import { Party, makeCode } from './party.js';

const OPEN = 1; // WebSocket.OPEN
const SLOW = 512 * 1024; //        bytes waiting for one slow connection: skip pictures of the game until it caught up
const STUCK = 8 * 1024 * 1024; //  ... and at this point it is hopeless
const MESSAGES = 300; //           per second and connection; a phone sends about 30
const MAX_PARTIES = 500;

/**
 * Connections, lobby and room management. Works with any standard WebSocket object
 * (addEventListener / send / readyState), so it needs no library and is easy to test.
 */
export class Platform {
  #clients = new Map();
  #rooms = new Map();
  #parties = new Map(); // code -> Party (TV mode)

  /** version: gives the version of the client files (server/files.js); pages compare it with their own */
  constructor(games, { version } = {}) {
    this.games = games;
    this.version = version;
    this.phoneGames = new Map([...games].filter(([, g]) => g.meta.phone)); // games that can be played in TV mode
  }

  connect(ws) {
    const client = {
      id: crypto.randomUUID(),
      name: 'Player',
      room: null,
      party: null, //       TV mode: set by Party while this connection is a TV or a phone
      partyMember: null,
      badCodes: 0,
      /** canSkip: a picture of the game. The next one replaces it, so a slow connection may miss it. */
      sendRaw: (json, canSkip = false) => {
        if (ws.readyState !== OPEN) return;
        if (ws.bufferedAmount > STUCK) return void ws.close();
        if (canSkip && ws.bufferedAmount > SLOW) return;
        try {
          ws.send(json);
        } catch (err) {
          console.error('send failed', err);
        }
      },
      send: (msg) => client.sendRaw(JSON.stringify(msg)),
      close: () => ws.close?.(),
    };
    this.#clients.set(client.id, client);

    const hello = () => {
      client.send({ t: 'welcome', playerId: client.id, version: this.version?.() });
      client.send({ t: 'rooms', rooms: this.#roomList() });
    };
    if (ws.readyState === OPEN) hello();
    else ws.addEventListener('open', hello, { once: true });

    let budget = MESSAGES;
    let filled = performance.now();
    ws.addEventListener('message', (e) => {
      const now = performance.now();
      budget = Math.min(MESSAGES, budget + ((now - filled) / 1000) * MESSAGES);
      filled = now;
      if (--budget < 0) return; // a flood
      if (typeof e.data !== 'string' || e.data.length > 4096) return;
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      try {
        this.#handle(client, msg);
      } catch (err) {
        client.send({ t: 'error', message: err instanceof Error ? err.message : 'Something went wrong' });
      }
    });
    ws.addEventListener('close', () => {
      this.#clients.delete(client.id);
      try {
        client.party?.detach(client);
        this.#leave(client);
      } catch (err) {
        console.error('Error while a connection closed', err);
      }
    });
    ws.addEventListener('error', () => {}); // a lost connection; 'close' follows
  }

  #handle(c, msg) {
    if (c.party) return c.party.handle(c, msg); // a TV or a phone talks to its party only
    switch (msg?.t) {
      case 'openParty': { // a TV: a new party, or the one it had before a refresh
        this.#leave(c);
        let party = [...this.#parties.values()].find((p) => p.tvToken === msg.token);
        if (!party) {
          if (this.#parties.size >= MAX_PARTIES) throw new Error('Too many parties at the moment. Try again later.');
          const code = makeCode((x) => this.#parties.has(x));
          party = new Party(code, this.phoneGames, () => this.#parties.delete(code));
          this.#parties.set(code, party);
        }
        party.attachTv(c);
        break;
      }
      case 'joinParty': { // a phone, or a PC that joins a TV party (kind: 'pc')
        const party = this.#parties.get(String(msg.code ?? '').trim().toUpperCase());
        if (!party) {
          c.badCodes++;
          if (c.badCodes > 20) return c.close(); // somebody is guessing codes
          return c.send({ t: 'partyClosed', reason: 'No party with that code. Check the letters on the TV.', badCode: true });
        }
        this.#leave(c);
        party.attachPlayer(c, msg.name, typeof msg.token === 'string' ? msg.token : null, msg.kind === 'pc' ? 'pc' : 'phone');
        break;
      }
      case 'hello':
        c.name = String(msg.name ?? '').trim().slice(0, 20) || 'Player';
        c.room?.broadcastState();
        break;
      case 'createRoom': {
        const game = this.games.get(msg.gameId);
        if (!game) throw new Error('Unknown game');
        const solo = !!msg.solo;
        if (solo && !game.meta.soloSettings) throw new Error(`${game.meta.name} has no solo mode`);
        this.#leave(c);
        const id = Math.random().toString(36).slice(2, 6);
        const name = String(msg.name ?? '').trim().slice(0, 30) || (solo ? `Solo ${game.meta.name}` : `${c.name}'s room`);
        const room = new Room(id, name, game, () => this.#broadcastRooms(), {
          solo,
          onAbort: () => { this.#rooms.delete(id); for (const m of [...this.#clients.values()]) if (m.room === room) room.leave(m); this.#broadcastRooms(); },
        });
        this.#rooms.set(id, room);
        room.join(c);
        // Solo does NOT auto-start: the client shows a settings page (pre-filled with soloSettings), then sends 'start'.
        if (solo) room.setSettings(c, { ...game.meta.soloSettings });
        // Drop-in games have no setup page: the match starts right away and people join/leave while it runs.
        if (room.dropIn) room.start(c);
        this.#broadcastRooms();
        break;
      }
      case 'joinRoom': {
        const room = this.#rooms.get(msg.roomId);
        if (!room || room.solo) throw new Error('Room no longer exists');
        if (c.room === room) break;
        this.#leave(c);
        room.join(c); // never refused: no free seat (or a game in progress) just means you watch
        this.#broadcastRooms();
        break;
      }
      case 'leaveRoom':
        this.#leave(c);
        break;
      case 'setSettings':
        c.room?.setSettings(c, msg.settings);
        break;
      case 'takeSeat':
        c.room?.takeSeat(c, msg.seat);
        break;
      case 'spectate':
        c.room?.spectate(c);
        break;
      case 'setSeat':
        c.room?.setSeat(c, msg.seat, msg.value);
        break;
      case 'setReady':
        c.room?.setReady(c, !!msg.ready);
        break;
      case 'start':
        c.room?.start(c);
        break;
      case 'input':
        c.room?.input(c, msg.data);
        break;
    }
  }

  #leave(c) {
    const room = c.room;
    if (!room) return;
    room.leave(c);
    if (room.empty) this.#rooms.delete(room.id);
    this.#broadcastRooms();
  }

  #roomList() {
    return [...this.#rooms.values()].filter((r) => !r.solo).map((r) => r.summary()); // solo rooms are private
  }

  #broadcastRooms() {
    const json = JSON.stringify({ t: 'rooms', rooms: this.#roomList() });
    for (const c of this.#clients.values()) if (!c.room && !c.party) c.sendRaw(json);
  }
}
