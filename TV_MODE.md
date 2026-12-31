# TV mode

One shared screen, any number of phones. A phone is the menu and the controller: tap a game, tap Play, then look at the TV.

## Try it

1. `deno task start`, then open `http://localhost:9001/tv` on the computer that is connected to the TV.
2. Scan the QR code with a phone on the same Wi-Fi. (On `localhost` the page shows this computer's network address by itself.
   If phones cannot open it, allow port 9001 in the computer's firewall.)
3. The first phone is the **host**: tap a game, change its settings, tap Play. The TV follows along. For everybody else a tap is a vote.
4. **Back** is always at the top left of the phone, and the phone's own back button or gesture does the same:
   settings -> list of games; in a game it asks whether to stop it; on the list it asks whether to leave.
5. The TV can also be used with a keyboard or TV remote: arrows, Enter, Escape, `f` for full screen, `m` for the music (loud, normal, soft, off).

## On the phone

- **Left moves or aims, right acts**, in every game. Games with more to do have steps, with Back at the top left of the controls. Exit in the bar above leaves the game.
- **Turn the controls**: the button next to the menu turns them sideways or upright during a game, also when the phone's own rotation is locked.
  The menu (top right) has the same as a setting: automatic, upright, sideways, sideways the other way round.
- **Main button** for the right or the left hand is in that menu too. Both are remembered per phone.
- The host also finds the **music** volume there.

## One idea, three kinds of participant

A match is always an ordinary `Room`, and the game only knows seats and inputs. What differs is how somebody takes part:

| | sees the picture | has a seat | gets |
|---|---|---|---|
| **TV** (`/tv`) | yes | no, it is a spectator | snapshots |
| **Phone** (`/play`) | no | yes | only `padState()`, when it changes |
| **PC** (`/play` on a computer, or `/pc`) | yes | yes | snapshots |

So TV games, PC games and mixed parties run the same game code. `server/party.js` is the part around it: it survives the matches,
and holds the code, the people, the leader, votes, settings, and party points (3, 2, 1 for the first three places).

- **Dropped connections**: a phone keeps its seat for 60 s and a TV its party for 3 minutes; reloading the page continues where it was.
- **More people than seats** is fine (up to 16 phones): whoever sat out plays first in the next match.
- **Leader gone** for 8 s: the next phone becomes the host.

## Giving a game phone controls

Three steps. The game appears in the TV menu when `meta.phone` exists.

**1.** `games/<id>/shared.js`: `phone: { how: 'One line for the TV: what do the thumbs do?' }` in `meta`.
Optional in there: `botSeats` (fill up to this many seats with bots) and `settings` (defaults that differ in TV mode).

**2.** `games/<id>/pad.js`, built from `client/pad-kit.js`. Send the same inputs your `onInput` already understands:

```js
import { analog, desk, key } from '../../client/pad-kit.js';

export function mount({ root, send, say, slot }) {
  const move = analog({ change: (x, y) => send({ move: [x, y] }) }); // any strength from 0 to 1
  const jump = key('Jump', { press: () => send({ jump: 1 }) });
  const pad = desk(root, [move, jump]);
  pad.set({ big: move, tallm: jump }); // stick on the left, button on the right
  say('Move and jump', true); // the line at the top; true = bright = "I am listening"
  return { onPad(state) { /* whatever padState() returned */ }, dispose: pad.off };
}
```

**Every game uses the same arrangement** (`desk`): what moves or aims is on the left, what acts is on the right. Places: `big` / `tallm` (one large
thing per side), or `l` `r` (two arrows) or `left` (a stick) at the bottom left, `m` (main button) at the bottom right, `tl` or `tl1` `tl2` and `tr` or `tr1` `tr2`
above them, `i` in the middle. A game with steps calls `set()` again with other controls: see `games/mortars/pad.js` (walk / fire) and
`games/bowling/pad.js` (place / aim).

Controls: `analog` (stick), `lever` (stays where it is put), `arrows` (tap = one step, hold = keep going), `hitter` (hold for power, let go),
`spot` (a place on the cue ball), `key` (tap or hold). Every control listens in an area larger than its drawing, so people can keep looking at the TV.
For touch in an ordinary game window there are `stick`, `button` and `sling`, without drawings.

**3.** Add the game to the lists at the top of `client/tv.js` (`LOAD`) and `client/play.js` (`PADS`), and put a 4:3 picture in `games/<id>/cover.webp`.

Optional on the server: `padState(playerId)` on the instance (small, e.g. `{ can: true }` when it is this person's turn), and
`ranking(result)` on the game, returning `[[best slots], [next], ...]` for party points. Without it, `result.winner` is used.

The view must work for a spectator (`ctx.me.slot === -1`) and show **everything** there: whose turn, power, time left.

## The new games

| Game | Players | One line |
|---|---|---|
| **Last Monkey Standing** (`minigames`) | 1-8, all at once | 8 mini-games: rope, crumbling floor, belly bump, spinning log, coconut rain, tangled vines, colour panic, sleepy gorilla |
| **One Button Party** (`onebutton`) | 1-8, all at once | 8 games in which the whole phone screen is one button: bow duel, duck count, flap flap, fill it up, long leap, banana snatch, jump the rope, sleepy gorilla |
| **Monkey Mortars** (`mortars`) | 2-8, turns | artillery in 6 generated, destructible worlds (jungle, canyon, ice, volcano, moon, cave) with their own gravity, grip and wind; 12 weapons and tools, crates, rising water |
| **Slot Racers** (`racing`) | 1-8, all at once | digital slot cars on 5 tracks with 4 lanes: a speed lever that stays where you put it, two lane buttons. A red sign means too fast for the next corner; optional fuel |
| **Monkey Golf** (`golf`) | 1-8, turns | 51 holes in 4 worlds (islands, ice, lava, moon) or a tour through all of them, 9 per game (or 3, 6, 18), from easier to harder and different every time; geysers, trampolines, wormholes, wind; 4 clubs, a map, 6 power-ups |
| **Monkey Bowling** (`bowling`) | 1-8, turns | the phone is the bowling arm: tilt for your place, thumb down, turn to aim, swing, lift the thumb, tilt to curve; a strike leaves a peel for the leader. Buttons for phones that cannot |
| **Monkey Billiards** (`billiards`) | 1-8, turns | nine-ball, or a points race |

- New golf hole: add an entry to a world's list (`ISLANDS`, `FROST`, `VOLCANO`, `MOON`) in `games/golf/course.js`, or to the harder ones in `holes2.js`. The place in the list is how hard it is, games pick from it by themselves. Walls appear by themselves. `tests/monkeys.test.js` checks that it can be finished.
- New weapon: a line in `WEAPONS` (`games/mortars/shared.js`), what it does in `server.js`, a picture in `art.js`; the phone's weapon page follows by itself.
- New Mortars world: a line in `WORLDS`, its shape in `makeWorld`, its colours in `THEMES` in `client.js`.
- New race track: a list of corner points in `games/racing/track.js`; crossings, start and pit appear by themselves.
- Other music: `TRACK` in `client/music.js` says which game plays what.
- Things that happened go to the screens once, with the next `snapshot()` (`ev`). Take the list and empty it there, not in `update()`: otherwise what an input caused in between gets lost.
- New mini-game: a line in `games/minigames/shared.js`, rules in `arenas.js`, looks in `props.js`. Name it in `GAME_IDS` (Last Monkey Standing) or `ONE_IDS` (One Button Party), or both.
- New one-button game: the same, with `press` and `release` in `arenas1.js` (explained at its top), looks in `props1.js`. With `control: 'tap'` or `'hold'` the phone becomes one big button; `pad` says what is written on it.

## Good to know

- **Does your TV work? Open `/check` on it** (also a link on the start page). It lights up every button of the remote you press, plays a tune and music and measures that sound really comes out, and checks 3D and the connection.
- Sound: browsers stay silent until somebody presses something. The press on **TV game** counts, so start at `/`. A TV that opens `/tv` directly says so and needs one press of OK. Music always fades in.
- Remote: arrows, OK and Back do everything. Left from the first column: music and full screen. OK or Back during a game: carry on, music, or all games. Remotes that move a pointer can click everything. The codes of the brands are in `client/remote.js`; if `/check` shows a button as "not used", add its name or code there.
- **Swinging in Monkey Bowling needs https**: phones do not share their movement with http pages (then the phone says so and shows buttons). An iPhone, and newer versions of Chrome, ask the owner once, after a tap on "Turn on swinging". Hold on tight: only the thumb lets go. If an iPhone asks "Undo typing?" after a swing, that is its own shake function: Settings, Accessibility, Touch, Shake to Undo.
- How hard, how far and how crooked a swing may be: the numbers at the top of `games/bowling/swing.js`. Another game that wants movement can use `client/motion.js`.
- Phones only keep their screen on by themselves on **https** pages. On plain http a phone may lock between turns; it reconnects when unlocked.
- iPhones have no vibration in the browser, so the "your turn" buzz is Android only. The phone also turns bright, and the TV says it.
- TVs: the page needs a browser from about 2021 (import maps). Older sets get a message; use a laptop with HDMI, or an Android TV / Fire TV stick.
- Weak devices draw fewer pixels automatically (`client/stage3d.js`).
- Third-party: `client/vendor/qrcode.js` (MIT, Kazuhiko Arase), Grandstander font in `client/fonts` (OFL), instruments of the soundtrack from the FluidR3 GM soundfont (MIT, Frank Wen). The music itself is original.
