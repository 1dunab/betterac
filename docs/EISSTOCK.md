# 🥌 Eisstock — design notes

Everybody slides stones onto the same sheet of ice at the same time. Pull on the phone, let
go, and the stone glides towards the house; whoever still touches a ring when everything
lies still scores. Because all players push at once, the house fills up fast and stones
knock each other about. 1+ phones (alone it is target practice).

![Eisstock](screenshots/eisstock.png)

This file is the contract between the modules. If you change a shape or a rule here,
change it in the code and in the tests too.

## Files

| File | Runs on | Owns |
|---|---|---|
| `public/games/eisstock/meta.js` | screen + controller | key, label, settings (`kehren`, `steine`) |
| `public/games/eisstock/sim.js` | screen, Node | the sheet, pushes, sliding, collisions, scoring, ends → `window.EisstockSim` |
| `public/games/eisstock/render.js` | screen | the picture → `window.EisstockRender` |
| `public/games/eisstock/screen.js` | screen | glue: settings, sounds, phone protocol |
| `public/games/eisstock/controller.js` | controller | the lane to pull on |
| `public/dev-eisstock.html` | — | TV with bots: `?n=1..8&kehren=4&steine=3&sim=<ms>&show=1&over=1` |
| `public/dev-eisstock-phone.html` | — | the phone UI alone: `?stage=count\|play\|empty\|show\|end&slot=0&n=4&pull=1` |
| `test-eisstock.js` | Node | the rules |
| `test-eisstock-flow.js` | Node (JSDOM) | a whole match through shell and phones |

## An end ("Kehre")

1. **Countdown** (2.5 s).
2. **Play** (at most 40 s). Every player has a place on the base line at the bottom of the
   sheet (spread evenly; the places move on by one every end, so nobody keeps the edge) and
   `steine` stones. Push whenever you like; the next stone is ready 0.9 s later.
   - A stone slides straight, the ice takes 230 px/s² off its speed.
   - Stones knock each other away (equal weight, a little lossy). The side boards and the
     board at the near end throw a stone back with about half its speed.
   - The **far end is open**: a stone that slides over it is gone. Pushing too hard is the
     classic mistake.
   - When the clock runs out, stones still in the hand are forfeited.
3. **Scoring**, as soon as all stones are pushed and everything has lain still for 0.7 s:
   every stone *touching* a ring scores for the innermost ring it touches: **3 / 2 / 1**
   from the inside out. The stone closest to the centre gets **+2** on top (two stones
   equally close: both). The result stays on the TV for 5.5 s, then the ice is cleared.

After `kehren` ends the most points win; a tie has several winners; nobody wins with 0.

## The phone

Finger on the ice, pull forwards, let go. Direction is the direction of the pull (up on the
phone is up the sheet on the TV; at most about 69° off straight ahead), power is its length.
The phone draws a small house exactly where the arrow's tip has to end for the stone to stop
in the centre from this player's place, if nothing gets in its way. So the aim is easy to
understand, and the rest is a steady finger and what the others do. A full pull is 80 % of
the lane's height, less on a narrow phone if the house would otherwise lie beyond the
lane's side. Pulls under 6 % are taken as a slip of the finger.

## Numbers (`CONST` in `sim.js`)

Sheet 960 × 540, stone radius 20, house at (480, 178), rings 30 / 72 / 118, base line at
y 492. Speed of a push: 150 px/s (gentlest) to 700 px/s (full power, which is far too much:
from the middle place about 44 % reaches the centre).

## Messages

Screen → phone:

| `t` | Fields |
|---|---|
| `esState` | `phase` (`count`/`play`/`show`/`over`), `ms`, `round`, `rounds`, `per` (stones per end), `left` (stones in the hand), `reload` (ms), `pts`, `place`, `of`, `gain: { pts, stones, near }` (after scoring), `host`, `color`, `ang` and `need` (the push that reaches the centre of the house: radians off straight ahead, power 0 … 1); in `over` also `winners: [names]`, `won` |
| `esFx` | `k: 'out'` (your stone slid off the far end) |

Phone → screen: `esFlick { x, y, p }` (unit direction on the phone, power 0 … 1), `esAgain`
(host, after the end).

Joining late (`acceptsJoin`): during an end the newcomer gets a place and stones at once;
everybody's place shifts, so all phones get a new `esState`. Who leaves takes their stones
off the ice.

## Not tried yet

Real phones and real people. Open questions for a playtest: is pulling precise enough on a
small screen, is the little house on the phone too much help, are 3 stones and 4 ends the
right length, should the far end have a board instead of being open.
