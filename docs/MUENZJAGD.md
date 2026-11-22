# 🪙 Münzjagd — design notes

A jump'n'run on one screen. One coin lies somewhere in the world; who touches it scores, and
the next one appears somewhere else. First to N coins wins. Jump on somebody's head and they
lie flat for a moment. 1+ phones (alone it is practice). The idea is HappyFunTimes' JumpJump
("players try to get the one coin").

![Münzjagd](screenshots/muenzjagd.png)

This file is the contract between the modules. If you change a shape or a rule here,
change it in the code and in the tests too.

## Files

| File | Runs on | Owns |
|---|---|---|
| `public/games/muenzjagd/meta.js` | screen + controller | key, label, settings (`welt`, `ziel`) |
| `public/games/muenzjagd/levels.js` | screen, Node | the three worlds as rows of characters → `window.MuenzjagdLevels` |
| `public/games/muenzjagd/sim.js` | screen, Node | physics, coin, stomping, bots → `window.MuenzjagdSim` |
| `public/games/muenzjagd/render.js` | screen | the picture → `window.MuenzjagdRender` |
| `public/games/muenzjagd/screen.js` | screen | glue: settings, sounds, phone protocol |
| `public/games/muenzjagd/controller.js` | controller | the pad |
| `public/dev-muenzjagd.html` | — | TV with bots: `?n=1..8&welt=wiese\|burg\|wolken&sim=<ms>&over=1&keys=1` |
| `test-muenzjagd.js` | Node | levels and rules |
| `test-muenzjagd-flow.js` | Node/JSDOM | shell + phones end to end |

## The world

30 × 17 tiles of 32 px (960 × 544), drawn below a 56 px HUD strip. It wraps: out on the left
is in on the right, and who falls through a gap in the floor comes back down from the top.

| Char | Tile |
|---|---|
| `#` | solid |
| `=` | platform: you jump up through it and land on it |
| `^` | spring, in the cell above solid ground: throws you about seven tiles up |
| `o` | a place where the coin can appear |
| `p` | a place where figures start |

Floors are three rows apart (rows 16, 13, 10, 7, 4) because a full jump reaches about 3.6
tiles. `test-muenzjagd.js` checks every level: starts stand on something, springs sit on solid
ground, every coin place has something to stand on within three rows below, above a gap the
top two rows are empty, and every gap column has something further up that catches the fall
(or a player who lets go of the phone would fall for ever).

## Rules (`sim.js`)

Fixed ticks of 1/120 s; `create({ players, level, target, seed })`, `step(dt)` returns events.

- **Running:** 250 px/s, quick to start and stop on the ground, slower to turn in the air.
- **Jumping:** held = full height; let go early = short hop. A press counts 0.12 s before
  landing (buffer) and the ground 0.09 s after leaving it (coyote time).
- **Coin:** one on the field per four figures (5+ players: two). A new one appears 0.45 s after
  the last was taken, at a place at least 280 px from everybody if there is one, never the
  same place twice in a row.
- **Stomping:** who is falling and comes down on a head flattens the one below for 1.2 s (no
  running, no jumping, no coins) and bounces off (higher with the jump button held). After
  getting up, 0.9 s of peace. Jumping up into the feet of somebody standing above does nothing.
- **Phases:** `count` (3 s, nobody moves) → `play` → `over` (somebody has `target` coins).
- Figures do not push each other.

Events: `beep`, `go`, `jump`, `land`, `spring`, `fall`, `stomp { by, id }`, `coin { id, n, x, y }`,
`newcoin`, `win { id }`.

`sim.think(id)` is a simple bot that presses the buttons for one figure. The game itself has no
bots; the dev page, the cover picture and the tests use them (four bots finish a game to ten
in 60 to 90 s on every level).

## Messages

- phone → screen: `mjIn { x: -1|0|1, j: 0|1 }` on every change; `mjAgain` (host, end screen).
- screen → phone: `mjState { phase, coins, target, place, of, color, host, won, winner }` when
  something changes for that phone; `mjFx { k: 'coin' | 'flat' | 'stomp' }` for a buzz.

Joining in the middle gives you a figure at once (`acceptsJoin`); a phone that reloads gets
its state again (`canResume`); who leaves loses the figure. The last one leaving ends the game.

## The picture

The level (sky, scenery, tiles) is painted once per world onto a canvas of its own. A figure
is a small body with feet in the player's colour; **the head is the selfie** (`drawFace`),
or the colour with two eyes for players without one. The leader wears 👑. HUD chips show
face, name, a bar towards the target and the coin count. The end screen is a podium of faces.

## What nobody has tried yet

Real phones. The numbers above (speed, jump height, how long somebody lies flat) are guesses
from bot games and from playing with the keyboard on the dev page (`?keys=1`).
