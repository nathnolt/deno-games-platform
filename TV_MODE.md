# TV mode

One shared screen, any number of phones. Phones are controllers only: after joining, nobody has to look at one.

## Try it

1. `deno task start`, then open `http://localhost:9001/tv` on the computer that is connected to the TV.
2. Scan the QR code with a phone on the same Wi-Fi. (On `localhost` the page shows this computer's network address by itself.
   If phones cannot open it, allow port 9001 in the computer's firewall.)
3. The first phone has the **remote**: swipe = move, tap = choose, hold = back. Everybody else's swipe is a vote.
   A keyboard or TV remote works too: arrows, Enter, Escape, `f` for full screen.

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
- **Leader gone** for 8 s: the next phone gets the remote.

## Giving a game phone controls

Three steps. The game appears in the TV menu when `meta.phone` exists.

**1.** `games/<id>/shared.js`: `phone: { how: 'One line for the TV: what do the thumbs do?' }` in `meta`.
Optional in there: `botSeats` (fill up to this many seats with bots) and `settings` (defaults that differ in TV mode).

**2.** `games/<id>/pad.js`, built from `client/pad-kit.js`. Send the same inputs your `onInput` already understands:

```js
import { button, group, stick } from '../../client/pad-kit.js';

export function mount({ root, send, say, slot }) {
  const off = group(
    stick(root, { part: 'left', change: (x, y) => send({ move: [x, y] }) }), // starts wherever the thumb lands
    button(root, { part: 'right', press: () => send({ jump: 1 }) }),          // the whole right half
  );
  say('Left: move. Right: jump', true); // true = bright = "I am listening"
  return { onPad(state) { /* whatever padState() returned */ }, dispose: off };
}
```

Kit: `stick`, `button`, `sling` (pull back and let go), `touchpad`, `remote`. All of them start anywhere in their half of the screen.
Avoid small buttons: nobody can find them without looking.

**3.** Add the game to the lists at the top of `client/tv.js` (`LOAD`) and `client/play.js` (`PADS`), and put a 4:3 picture in `games/<id>/cover.webp`.

Optional on the server: `padState(playerId)` on the instance (small, e.g. `{ can: true }` when it is this person's turn), and
`ranking(result)` on the game, returning `[[best slots], [next], ...]` for party points. Without it, `result.winner` is used.

The view must work for a spectator (`ctx.me.slot === -1`) and show **everything** there: whose turn, power, time left.

## The new games

| Game | Players | One line |
|---|---|---|
| **Last Monkey Standing** (`minigames`) | 1-8, all at once | 8 mini-games: rope, crumbling floor, belly bump, spinning log, coconut rain, hot pineapple, colour panic, sleepy gorilla |
| **Monkey Mortars** (`mortars`) | 2-8, turns | artillery on a generated, destructible island; 3 weapons, wind, rising water |
| **Monkey Golf** (`golf`) | 1-8, turns | 9 holes in 3D with ramps, jumps, windmills, ice |
| **Monkey Bowling** (`bowling`) | 1-8, turns | curve the ball after the throw; a strike leaves a peel for the leader |
| **Monkey Billiards** (`billiards`) | 1-8, turns | nine-ball, or a points race |

- New golf hole: add an entry to `HOLES` in `games/golf/course.js`. Walls appear by themselves. `tests/monkeys.test.js` checks that it can be finished.
- New mini-game: a line in `games/minigames/shared.js`, rules in `arenas.js`, looks in `props.js`.

## Good to know

- Phones only keep their screen on by themselves on **https** pages. On plain http a phone may lock between turns; it reconnects when unlocked.
- iPhones have no vibration in the browser, so the "your turn" buzz is Android only. The phone also turns bright, and the TV says it.
- TVs: the page needs a browser from about 2021 (import maps). Older sets get a message; use a laptop with HDMI, or an Android TV / Fire TV stick.
- Weak devices draw fewer pixels automatically (`client/stage3d.js`).
- Third-party: `client/vendor/qrcode.js` (MIT, Kazuhiko Arase), Grandstander font in `client/fonts` (OFL).
