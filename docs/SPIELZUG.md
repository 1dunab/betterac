# 📋 Spielzug — design notes

A coach's tactics board. Every turn everybody secretly draws a route for their magnet on the
phone; then all routes run at the same time on the TV. Collect balls, do not run into each
other, keep away from the defender. 1+ phones (alone it is practice). The idea is one line in
HappyFunTimes' list of controller ideas: "show diagrams and let the user plan football plays".

![Spielzug](screenshots/spielzug.png)

This file is the contract between the modules. If you change a shape or a rule here,
change it in the code and in the tests too.

## Files

| File | Runs on | Owns |
|---|---|---|
| `public/games/spielzug/meta.js` | screen + controller | key, label, settings (`zuege`, `zeit`) |
| `public/games/spielzug/rules.js` | screen, controller, Node | the board, routes and ink, the turn, bots → `window.SpielzugRules` |
| `public/games/spielzug/render.js` | screen | the chalkboard → `window.SpielzugRender` |
| `public/games/spielzug/screen.js` | screen | glue: settings, sounds, phone protocol |
| `public/games/spielzug/controller.js` | controller | the board to draw on |
| `public/dev-spielzug.html` | — | TV with bots: `?n=1..8&zuege=8&zeit=8&turn=4&sim=<ms>&over=1` |
| `public/dev-spielzug-phone.html` | — | the real phone UI on a made-up turn: `?turn=4&demo=1&stage=plan\|ready\|run\|show\|end` |
| `test-spielzug.js` | Node | rules |
| `test-spielzug-flow.js` | Node/JSDOM | shell + phones end to end |

## Rules (`rules.js`)

The board is 960 × 540 units, drawn on the TV below a 60 px HUD strip. Fixed ticks of 1/120 s;
`create({ players, turns, planSec, seed, layout })`, `step(dt)` returns events.

A turn has three phases:

1. **plan** (`planSec`, default 25 s): everybody draws. Ends early, after a 0.6 s breath, when
   everybody tapped "Fertig". Routes are secret: the TV shows only who is ready.
2. **run**: all magnets move along their routes at 170 units/s. The ink for a route is 600
   units, so a run lasts at most about 3.5 s.
3. **show** (2.2 s): what everybody gained this turn. Then the next turn, or the end after
   `turns` turns: most points wins, a tie has several winners, and with no points at all
   nobody wins.

What happens in a run:

- **Ball:** touch it and it is yours: +1, a golden one +3 (15 % of balls). Who is there first
  has it. Before every turn the board is filled up to players + 1 balls (3 to 7).
- **Crash:** two magnets touch, both stop for the rest of the turn (also when one was only
  standing there). They end 6 units apart, so they are free again next turn.
- **Bench (wall):** running into one stops you. One of four layouts is drawn per game
  (`frei`, `block`, `gassen`, `ecken`).
- **Defender:** from turn 3 one, from turn 6 two. Its route for the turn (two straight legs,
  clear of the benches) is drawn in red while everybody plans. Touching it stops you and costs
  a point (never below zero), once a turn, also if you just stand in its way.
- Two who already touch when a run begins (magnets after a crash, a defender that stopped
  next to somebody) do not count until they have parted.

A route as the phone sends it is made safe by `clip(raw, from)`: it starts at the magnet,
stays on the board, drops nonsense and tiny steps, and ends where the ink runs out. The phone
uses the same function, so its ink bar agrees with the TV.

Events: `plan { turn }`, `run`, `ball { id, v, x, y }`, `crash { a, b, x, y }`, `wall { id }`,
`tackle { id, lost }`, `show`, `over { winners }`.

`rules.botRoute(id)` draws straight lines to the nearest balls, through benches and all. The
game itself has no bots; the dev page, the cover picture and the tests use them.

## Messages

- phone → screen: `szRoute { p: [[x, y], …], ready }` after every stroke, on "Neu" (empty),
  on "Fertig" (`ready: true`) and when the phone's clock runs out; `szAgain` (host, end screen).
- screen → phone, one per phase, each with `turn`, `turns`, `pts`, `place`, `of`, `host`:
  - `szPlan { ms, me, color, tokens: [[id, x, y, color, initial]], balls: [[x, y, v]], walls, guards: [route], route, ready }`
  - `szRun`, `szShow { gain }`, `szEnd { won, winners: [names] }`
  - `szFx { k: 'ball' | 'crash' | 'wall' | 'tackle' }` for a buzz and a line of text.

Joining in the middle gives you a magnet at once (`acceptsJoin`); you draw from the next
planning phase on. A phone that reloads gets the current phase again, with the route it had
drawn (`canResume`). Who leaves loses the magnet; if they were the only one not ready, the run
starts. The last one leaving ends the game.

## The phone

The board fills the space between the title bar and the buttons. A finger draws the route: it
always starts at your magnet (marked "DU"), lifting the finger and going on continues it,
"↺ Neu" wipes it, the bar below shows the ink that is left. The dashed circle marks where
you will stop.

Held upright, the phone shows the board **turned by 90°**, so that turning the phone
sideways shows it the way the TV does, with or without rotation lock. In a wide window the
board is drawn as on the TV.

## The picture

A green slate with chalk markings, painted once per layout; benches are wood. Magnets are the
players' **selfies** (`drawFace`) with a ring in their colour, or the colour with the initial.
During the run every route appears as chalk in its player's colour: faint for the plan, bright
for what has been run. 💥 🧱 🛑 mark who was stopped. The end screen is a podium of faces.

## What nobody has tried yet

Real phones, and real people. The numbers (ink, speed, when defenders appear, how much a
golden ball is worth) are guesses from bot games. Whether a finger draws well enough on the
turned board of an upright phone is the first thing to find out.
