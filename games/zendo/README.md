# Zendo: Graph Paper

An inductive-logic game in the spirit of Kory Heath's *Zendo*, played on graph paper. The pieces come from the
zendo-graph concept sheet: vertices on intersections, straight lines between vertices, hollow and filled circles
(on an intersection or in the middle of a square), and polygons. A polygon is any enclosed region, and you can fill it.

## How to play

* The **master** has a secret rule. Every koan (one drawing on the grid) either follows it (white stone ○) or
  doesn't (black stone ●). The game opens with one of each.
* Draw a koan in the editor and press **Ask the master** to get it marked. Click any koan on the table to copy it into
  your editor and change one thing. Experiments like that are the heart of Zendo.
* **Guess the rule** with the rule builder. The machine master searches for a **counterexample**, a koan your guess
  gets wrong, and puts it on the table. If it can't find one, you win.
* Free play is the default: anyone can guess at any time, and everyone works together.
  Turn on **Guessing stones** for classic Zendo. Call **Mondo!** on a koan, everyone predicts its mark in secret,
  and everyone who is right earns a stone. Each guess costs one stone.
* **Give up & reveal** ends the game once every student has pressed it.

## Masters

| Setting | What happens |
|---|---|
| Machine (default) | The machine invents a rule (easy, medium or hard), marks every koan instantly and answers guesses with counterexamples. Solo works with this master. |
| Person in Seat 1 | That person writes the rule down privately (it's revealed at the end), marks koans by hand, and judges guesses, which students can also type in their own words. They can optionally write the rule with the builder; the machine then marks for them and still accepts spoken guesses for them to judge. |
| Friends (Seat 1) | For playing in the same room or on a call. Seat 1 makes up any rule and marks koans by hand (or with the builder). There is no guess panel and no stones: people guess out loud, and the master presses **… got it!** to end the round and reveal the rule. |

Bot seats are "lab assistants". They never guess; every 20 or 40 seconds they build a koan, usually a one-step change to
a koan already on the table.

## Definitions (also used by the rules)

* **Vertex**: where a line ends, where lines meet at an angle or cross on an intersection, or a placed dot. A line
  that passes straight through an intersection doesn't make a vertex there.
* **Line**: a straight run between two vertices. So an X drawn through an intersection is 4 lines and 1 vertex.
* **Polygon**: an enclosed region. A square with one diagonal is 2 polygons (2 triangles). Sides are counted on the outline.
* The hourglass from the concept sheet comes out as 2 polygons, 6 lines and 5 vertices, matching the sheet (it's tested).

## Files

| File | Runs on | Purpose |
|---|---|---|
| `shared.js` | both | `meta`, settings, seat colours |
| `geometry.js` | both | cleans koans, finds vertices/lines/polygons exactly (planar faces, holes, fills), computes facts, random/mutated koans |
| `rules.js` | both | rule language: validation, evaluation, English text, random rules |
| `server.js` | server | the table, marking, counterexample search (spread over ticks), mondo, stones, bots, endings |
| `client.js` | browser | editor, table, rule builder, master panel, mondo prompt, end screen |
| `zendo.css` | browser | styles (`zd-` prefix); loaded by `client.js` with a `<link>` |

`geometry.js` and `rules.js` are public like every file under `games/`. That's fine: the secret rule only exists in
server memory and is never put in a snapshot.

## Install

```js
// server/games.js
import { zendo } from '../games/zendo/server.js';
for (const g of [warlords, zendo]) games.set(g.meta.id, g);

// client/games.js
import { zendo } from '../games/zendo/client.js';
for (const g of [warlords, zendo]) clientGames.set(g.meta.id, g);
```

Tests: `deno run tests/zendo.test.js` (add it to the `test` task in `deno.json`). `dev/zendo-harness.html` runs the whole
game in one page without the platform (serve the project folder with any static server and open
`/dev/zendo-harness.html?views=0,1&players=Ana,Ben&master=human&stones=true`).

## Extending

* **New features for rules**: add a fact in `computeFacts` (geometry.js), then add it to `FEATURES` or `PROPS` (rules.js).
  The builder, the English text and the machine master all pick it up from there.
* **An LLM master**: the rule language is plain JSON. A language model could propose rules in it (or translate a free-text
  guess into it) and the server would still do the marking and the counterexamples exactly. That needs an API key, a
  narrow `--allow-net=<host>` and `--allow-env=<KEY>` in `deno.json`.
