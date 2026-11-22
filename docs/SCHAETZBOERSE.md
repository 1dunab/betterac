# 💰 Schätzbörse — design notes

An estimation quiz in which knowing nothing is no reason to lose. Everybody types a number in
secret ("How many steps lead to the top of the Eiffel Tower?"). Then all guesses lie open on
the TV, sorted, and everybody puts two chips on the guesses they believe in. The closest guess
wins: its owner scores, and so does every chip on it. 1+ phones (alone you play against three
house animals). The pattern is the board game Wits & Wagers, simplified.

![Schätzbörse](screenshots/schaetzboerse.png)

This file is the contract between the modules. If you change a shape or a rule here,
change it in the code and in the tests too.

## Files

| File | Runs on | Owns |
|---|---|---|
| `public/games/schaetzboerse/meta.js` | screen + controller | key, label, settings (`fragen`, `zeit`) |
| `public/games/schaetzboerse/fragen.js` | screen, Node | the questions → `window.SchaetzFragen` |
| `public/games/schaetzboerse/rules.js` | screen, controller, Node | phases, cards, odds, the house, scoring → `window.SchaetzRules` |
| `public/games/schaetzboerse/render.js` | screen | the picture → `window.SchaetzRender` |
| `public/games/schaetzboerse/screen.js` | screen | glue: which questions, sounds, phone protocol |
| `public/games/schaetzboerse/controller.js` | controller | number pad, cards to bet on, result |
| `public/dev-schaetzboerse.html` | — | TV with bots: `?n=1..8&fragen=7&zeit=8&q=<row>&sim=<ms>&over=1` |
| `public/dev-schaetzboerse-phone.html` | — | the phone UI alone: `?stage=ask\|sent\|bet\|done\|show\|end&typed=1&q=<row>` |
| `test-schaetzboerse.js` | Node | the question list and the rules |
| `test-schaetzboerse-flow.js` | Node (JSDOM) | a whole game through shell and phones |

## One question

| Phase | Lasts | What happens |
|---|---|---|
| `guess` | `zeit` s, or until everybody has guessed (+0.7 s) | Phones show a number pad. A guess is final. On the TV a face-down card appears for everybody who has guessed. A number still being typed when the time runs out is handed in by the phone. |
| `bet` | `zeit` s, or until everybody is ready (+0.7 s) | The guesses become cards, sorted ascending; equal guesses share one card. Everybody has 2 chips: tap a card to put one down (both may go on one card, also on your own). Who has not guessed may still bet. Chips stay secret until the reveal. |
| `reveal` | 10.5 s | The chips land on the cards (0.9 s), a pointer runs along the row counting up and stops where the truth lies (at 4.8 s), the closest card lights up. Phones show "look at the TV" until the pointer has stopped, then what the question brought. |

After the last question: `over`, the winner's screen, the host may start a rematch.

## Scoring

- The **closest card** wins (absolute distance). Two cards equally close: both win.
- Owner of a winning card: **+3**. If the guess is exactly right: **+2** on top.
- Every chip on a winning card pays the card's **odds**: 2 in the middle of the row, one more
  with every step towards the edges, at most 5 (`oddsOf`). Outsiders pay better because they
  win less often.
- The **last question is the finale**: everything it brings counts double.
- Most points win; a tie has several winners; nobody wins with 0 points.

## The house

With fewer than four guesses, the house fills up to four: 🐙 Die Krake, 🦉 Die Eule, 🤖 Der
Roboter. For every question one of them is dealt a close guess, one a middling, one a wild one
(log-normal around the truth with σ 0.1 / 0.35 / 0.8; years: ± 4 / 25 / 90 years), so which
animal to trust changes every time. House guesses are round numbers, never equal to another
guess, never in the future, never above a question's `max`. The house scores nothing; its
cards are there to be bet on. That is what makes the game playable with one to three phones.

## Questions (`fragen.js`)

Rows of `[question, answer, unit, line for after the reveal, extras]`; answers are whole
numbers ≥ 0. `'jahr'` marks a year (no thousands dot, no unit), `{ max: 100 }` caps house
guesses. The answers were written down from memory and not checked against sources one by
one; `(rund)` in a question marks figures that are rounded or change slowly. If a guest proves
one wrong, fix the row.

The TV remembers which rows it has asked in `localStorage.sbUsed` and takes unused ones
until the list is used up; at most every fourth question of a game asks for a year.

## Messages

Screen → phone, each with `n, total, final, pts, place, of, host, q, u, year`:

| `t` | Extra fields |
|---|---|
| `sbAsk` | `ms`, `mine` (the guess already made, or `null`) |
| `sbBet` | `ms`, `chips`, `cards: [[value, owners as text, odds, isMine], …]`, `mine: [card index per chip]`, `ready` |
| `sbShow` | `a`, `info`, `guess`, `gain: { best, exact, chips, mult, total }` (or `null` for somebody who joined during the reveal), `wait` (ms until the TV's pointer stops) |
| `sbEnd` | `won`, `winners: [names]` |

Phone → screen: `sbGuess { v }`, `sbChips { c: [card, card], ready }` (sent on every change, so
that the clock running out loses nothing), `sbAgain` (host, after the end).

Joining late works in every phase (`acceptsJoin`); a phone that reloads gets the current
phase again with what it had already done.

## Not tried yet

Real phones and real people. Open questions for a playtest: are 30 s right, do people read
the odds, is +3 for the best guess enough next to the chips, is the reveal too slow after
the fifth question.
