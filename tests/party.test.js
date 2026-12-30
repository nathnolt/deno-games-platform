// TV mode with fake sockets: codes, seats, votes, reconnecting, rotating players, mixed phones and PCs.
import { Platform } from '../server/platform.js';
import { games } from '../server/games.js';

const ok = (c, m) => { if (!c) { console.error(`FAILED: ${m}`); throw new Error(m); } console.log(`ok  - ${m}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const platform = new Platform(games);
class Sock {
  readyState = 1;
  got = [];
  #on = {};
  constructor() { platform.connect(this); }
  addEventListener(t, f) { (this.#on[t] ??= []).push(f); }
  send(json) { this.got.push(JSON.parse(json)); }
  say(m) { for (const f of this.#on.message ?? []) f({ data: JSON.stringify(m) }); }
  close() { this.readyState = 3; for (const f of this.#on.close ?? []) f(); }
  last(t) { return this.got.filter((m) => m.t === t).at(-1); }
  count(t) { return this.got.filter((m) => m.t === t).length; }
  get party() { return this.last('party').party; }
}
const phone = (code, name, extra) => { const s = new Sock(); s.say({ t: 'joinParty', code, name, ...extra }); return s; };

const tv = new Sock();
tv.say({ t: 'openParty' });
const { code, token } = tv.last('partyJoined');
ok(/^[B-DF-HJ-NP-TV-XZ]{4}$/.test(code), `a TV gets a readable code (${code})`);
ok(phone('AAAA', 'x').last('partyClosed')?.badCode, 'a wrong code is refused');
const ann = phone(code.toLowerCase(), 'Ann');
const bob = phone(code, 'Bob');
ok(tv.party.players.length === 2 && tv.party.leaderId === ann.last('partyJoined').id, 'two phones join, the first one has the remote');
ok(phone(code, 'Bob').party.players[2].name === 'Bob 2', 'names are unique');
ok(new Set(tv.party.players.map((p) => p.color)).size === 3, 'everybody has their own colour');

ann.say({ t: 'party', a: 'nav', k: 'right' });
ok(tv.last('nav')?.k === 'right', "the leader's swipe reaches the TV");
bob.say({ t: 'party', a: 'nav', k: 'right' });
ok(tv.count('nav') === 1 && tv.party.players[1].vote, "somebody else's swipe is a vote");
bob.say({ t: 'party', a: 'start', gameId: 'golf' });
ok(tv.party.phase === 'menu', 'only the leader can start');
bob.say({ t: 'party', a: 'select', gameId: 'bowling', open: true });
ok(!tv.party.open, 'only the leader opens a game page');
ann.say({ t: 'party', a: 'select', gameId: 'golf', open: true });
ok(tv.party.open && tv.party.selected === 'golf', 'a tap on a game opens its page on the TV too');
ann.say({ t: 'party', a: 'open', on: false });
ok(!tv.party.open, 'and back closes it');
ann.say({ t: 'party', a: 'settings', settings: { holes: '9', shotTime: 9999 } });
ok(tv.party.settings.holes === '9' && tv.party.settings.shotTime === 90, 'settings are checked');

tv.say({ t: 'party', a: 'start', gameId: 'golf' });
await sleep(300);
ok(tv.party.phase === 'playing' && tv.count('snapshot') > 3, 'the TV starts the game and receives the picture');
ok(ann.count('snapshot') === 0 && ann.last('pad'), 'a phone receives only its own small state');
const room = tv.last('gameStart').room;
ok(room.players.find((p) => p.name === 'TV').slot === -1 && room.players.filter((p) => p.slot >= 0).length === 3, 'the TV watches, the phones are seated');
ok(room.players.find((p) => p.name === 'Bob').slot === 1, 'seat and party colour match');

const seat = ann.last('gameStart').room.players.find((p) => p.name === 'Ann').slot;
const annToken = ann.last('partyJoined').token;
ann.close();
await sleep(50);
ok(tv.party.players[0].online === false && tv.party.phase === 'playing', 'a phone that drops out keeps its place');
const ann2 = phone(code, 'whoever', { token: annToken });
ok(ann2.last('gameStart').room.players.find((p) => p.name === 'Ann').slot === seat, 'and comes back to the same seat');
await sleep(120);
ok(ann2.last('pad'), 'and gets its state again');
tv.close();
const tv2 = new Sock();
tv2.say({ t: 'openParty', token });
await sleep(120);
ok(tv2.last('partyJoined').code === code && tv2.last('gameStart') && tv2.count('snapshot') > 0, 'a refreshed TV continues the same party and match');

ann2.say({ t: 'party', a: 'menu' });
ok(tv2.party.phase === 'menu' && !tv2.party.open, 'the leader can stop a game');

// a mixed party: a PC gets the picture and can play too
const pc = phone(code, 'Pat', { kind: 'pc' });
ann2.say({ t: 'party', a: 'start', gameId: 'minigames' });
await sleep(200);
ok(pc.count('snapshot') > 2 && pc.last('gameStart').room.players.find((p) => p.name === 'Pat').slot >= 0, 'a PC in a TV party has a seat and its own picture');
ann2.say({ t: 'party', a: 'menu' });

// more people than seats: whoever sat out goes first next time
const more = ['C', 'D', 'E'].map((n) => phone(code, n));
const seatedIn = () => tv2.last('gameStart').room.players.filter((p) => p.slot >= 0).map((p) => p.name);
ann2.say({ t: 'party', a: 'start', gameId: 'bombers' });
const first = seatedIn();
ann2.say({ t: 'party', a: 'menu' });
ann2.say({ t: 'party', a: 'start', gameId: 'bombers' });
const second = seatedIn();
const all = tv2.party.players.map((p) => p.name);
ok(first.length === 4 && all.filter((n) => !first.includes(n)).every((n) => second.includes(n)), `7 people, 4 seats: ${first} then ${second}`);
ann2.say({ t: 'party', a: 'menu' });

for (const id of platform.phoneGames.keys()) {
  ann2.say({ t: 'party', a: 'start', gameId: id });
  await sleep(120);
  ok(tv2.party.phase === 'playing' && tv2.last('gameStart').room.gameId === id, `${id} starts in TV mode`);
  ann2.say({ t: 'party', a: 'menu' });
}

// points
ann2.say({ t: 'party', a: 'select', gameId: 'minigames' });
ann2.say({ t: 'party', a: 'settings', settings: { rounds: 1, only: 'tiles' } });
ann2.say({ t: 'party', a: 'start' });
for (let i = 0; i < 700 && tv2.party.phase === 'playing'; i++) await sleep(100);
ok(tv2.party.phase === 'results' && tv2.last('gameEnd'), 'a finished game shows results');
ok(tv2.party.players.reduce((a, p) => a + p.points, 0) > 0, `party points: ${tv2.party.players.map((p) => `${p.name} ${p.points}`).join(', ')}`);

more[0].say({ t: 'party', a: 'leave' });
ok(tv2.party.players.length === 6, 'a player can leave');
ok(!tv2.last('rooms') || tv2.count('rooms') === 1, 'party screens are not bothered with the PC lobby list');
const online = new Sock();
online.say({ t: 'hello', name: 'Olga' });
online.say({ t: 'createRoom', gameId: 'golf', solo: true });
online.say({ t: 'start' });
await sleep(150);
ok(online.count('snapshot') > 1, 'the PC lobby still works, with the new games too');
tv2.say({ t: 'party', a: 'leave' });
ok(pc.last('partyClosed'), 'closing the party tells everybody');
console.log('party tests passed');
(globalThis.Deno ?? process).exit(0);
