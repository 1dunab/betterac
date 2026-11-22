# 🎭 Maskenball — design notes

A ballroom full of masked guests who all look exactly the same. Every player secretly steers
one of them; the phone tells only its owner which. Stroll past all five show cases to take a
jewel from each, without anybody noticing that you are not a harmless guest. 1+ phones (alone
it is a walk through the hall; the game starts with two, and is at its best with four or more).
The pattern is the couch game *Hidden in Plain Sight*; the private phone screen replaces its
"wiggle to find yourself".

![Maskenball](screenshots/maskenball.png)

This file is the contract between the modules. If you change a shape or a rule here,
change it in the code and in the tests too.

## Files

| File | Runs on | Owns |
|---|---|---|
| `public/games/maskenball/meta.js` | screen + controller | key, label, settings (`siege`, `zeit`) |
| `public/games/maskenball/sim.js` | screen, Node | the hall, guests, players, masks, rounds → `window.MaskenballSim` |
| `public/games/maskenball/render.js` | screen | the picture → `window.MaskenballRender` |
| `public/games/maskenball/screen.js` | screen | glue: settings, sounds, phone protocol |
| `public/games/maskenball/controller.js` | controller | stick, mask button, the little map |
| `public/dev-maskenball.html` | — | TV with bots: `?n=1..8&siege=3&zeit=60&keys=1&sim=<ms>&show=1&over=1` |
| `public/dev-maskenball-phone.html` | — | the phone UI alone: `?stage=count\|play\|exposed\|out\|show\|end` |
| `test-maskenball.js` | Node | the rules |
| `test-maskenball-flow.js` | Node (JSDOM) | a whole match through shell and phones |

## A round

1. **Countdown** (4 s). 18 to 32 figures (16 + 2 per player) stand still. Every phone shows a
   map of the hall with its own figure marked "DU". Nobody else ever learns which it is.
2. **Play** (`zeit` s). Guests stroll to random places, stop, stroll on; every third trip or so
   leads up to a show case. Players walk at exactly the guests' pace in whatever direction
   the stick points (how far it is pushed does not matter).
   - **Show cases:** come within 36 px of a case and its jewel is yours (each case once per
     round and player). The case chimes and flashes on the TV. That is the giveaway: one of
     the figures standing there right now is a player. Guests at a case take nothing.
   - **"Maske ab!"** tears the mask off the nearest figure within 48 px. Two tries per round.
     A **player** is out for the round. A **harmless guest** faints (a new one walks in from
     the side a moment later) and the grabber's *own* mask comes off: face and name are shown
     for the rest of the round. Nobody in reach: a visible grab at the air, the try is kept.
   - **Out** is not idle: the stick now steers a spotlight in the player's colour. Point it
     at whoever you suspect.
   - **"Wo bin ich?"** shows the map again for a few seconds (at most every 3 s).
3. **The round ends** when somebody has all five jewels (wins it), when only one player is
   still standing (wins it; needs two or more players), or when the time is up (the most
   jewels among those still standing win; a tie, or nobody with a jewel, gives nobody the
   round). All masks come off for 5 s. Then the next round deals everybody a new figure.

The match goes to the first player with `siege` round wins.

## Numbers (`CONST` in `sim.js`)

Hall 960 × 540, pace 80 px/s, stick dead zone 0.35, case radius 36, reach 48, 2 tries,
0.9 s between grabs, countdown 4 s, reveal 5 s, a fainted guest lies 2.6 s. Walking straight
from case to case takes a little over 20 s; nobody who does that survives it.

## Messages

Screen → phone:

| `t` | Fields |
|---|---|
| `mbState` | `phase` (`count`/`play`/`show`/`over`), `ms`, `round`, `target`, `wins`, `gems: [bool × 5]`, `shots`, `exposed`, `out`, `by` (name), `waiting`, `host`, `color`; in `show` and `over` also `winners: [names]`, `won`, in `show` `reason` (`gems`/`last`/`time`/`none`) |
| `mbMap` | `figs: [[x, y], …]`, `me` (index, −1 for somebody who waits), `cases: [[x, y] × 5]` — at the start of every round and on `mbWhere` |
| `mbFx` | `k`: `ding`, `miss`, `guest`, `hit`, `out` (a buzz and a short line) |

Phone → screen: `mbIn { x, y }` (stick, −1 … 1, on change, at most every 50 ms), `mbHit`,
`mbWhere`, `mbAgain` (host, after the end).

Positions are never streamed to the phones: the map is a snapshot, so the TV stays the place
to look at.

Joining late (`acceptsJoin`): the newcomer gets a spotlight and is dealt a figure in the next
round. Who leaves: their figure strolls on as a guest.

## Picture

Everybody in the hall is drawn by the same function (`guest` in `render.js`), sorted by
depth. Only a player whose mask is off (exposed, out, or at the end of the round) gets
`drawFace` and a name. Chips in the HUD show round wins (★), jewels (💎) and 😳 / 💀.
Showing each player's jewel count is deliberate: "Ben has four!" is what makes the room
start grabbing.

## Not tried yet

Real phones and real people. Open questions for a playtest: is the pace right (80 px/s),
is one chime per jewel too much of a giveaway or too little, are two tries right, does the
map at the start suffice to find oneself, is 90 s too long once people are careful.
