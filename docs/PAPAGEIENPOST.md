# 🦜 Papageienpost — design notes

A team word game on a treasure island. 25 dig sites lie on the island, each marked with one
word. Each crew's captain holds the secret treasure map on their phone: which sites hide the
crew's chests, which hide the other crew's, which are empty sand and which is the cursed
grave. The captain sends the crew one word and a number by parrot ("Anker · 3": three of our
chests have to do with anchors), and the crew digs. The first crew to dig up all its chests
wins; a crew that digs up the cursed grave loses on the spot. 4+ phones in two crews, or 2+ in
co-op against the tide. The mechanic is the well-known party pattern of one-word clues on a
word grid; name, theme, look and word list are our own.

![Papageienpost](screenshots/papageienpost.png)

This file is the contract between the modules. If you change a shape or a rule here, change it
in the code and in the tests too.

## Files

| File | Runs on | Owns |
|---|---|---|
| `public/games/papageienpost/meta.js` | screen + controller | key, label, settings |
| `public/games/papageienpost/woerter.js` | screen, Node | the word list → `window.PapageiWoerter` |
| `public/games/papageienpost/rules.js` | screen, controller, Node | deal, clue check, digging, turns, the end → `window.PapageiRules` |
| `public/games/papageienpost/render.js` | screen | island, cards, panels, the parrot, its voice → `window.PapageiRender` |
| `public/games/papageienpost/screen.js` | screen | glue: crew picking, captains, words, sounds, phone protocol |
| `public/games/papageienpost/controller.js` | controller | crew picking, the board, the clue form, digging |
| `public/dev-papageienpost.html` | — | TV with bots: `?n=2..10&mode=teams\|coop&fluch=1&sim=<ms>&teams=1&over=1` |
| `public/dev-papageienpost-phone.html` | — | the phone UI alone: `?stage=teams\|clue\|plan\|dig\|sheet\|wait\|end&host=0&mode=coop` |
| `test-papageienpost.js` | Node | word list and rules |
| `test-papageienpost-flow.js` | Node (JSDOM) | whole games through shell and phones |

`rules.js` is deterministic (seeded RNG, no `Math.random`, no clock).

## Crews and the island

| | Crew 0 | Crew 1 |
|---|---|---|
| Name | 🪸 Korallen-Crew | 🌊 Lagunen-Crew |
| Colour | `#ff6b57` | `#2fa3ff` |

Card kinds (`k`): `0` / `1` a chest of that crew, `2` empty sand, `3` the cursed grave.

| Mode | Cards |
|---|---|
| Two crews | the starting crew (random) 9 chests, the other 8, `fluch` cursed graves (1–3), the rest sand |
| Co-op | crew 0 has 8 chests, `fluch` cursed graves, the rest sand |

## Before the game: picking crews

The game opens with a crew phase on the phones (the Autoball pattern). Everybody sees both
crews, can switch crew and can tick "🎩 Ich will Kapitän sein". The host can shuffle the crews
evenly, switch between the two modes and casts off. Two crews need at least 2 players each
(captain + one digger); co-op needs 2 players. Captains: among a crew's volunteers the one who
has been captain least often (ties by chance); without volunteers, the member who has been
captain least often. So after a rematch somebody else is captain unless people ask otherwise.

## A turn

| Phase | What happens |
|---|---|
| `clue` | The captain whose crew is on turn types one word and taps a number (0–9 or ∞). With the `sanduhr` setting a clock runs; when it runs out the turn passes (co-op: it costs a clue). |
| `guess` | Any digger of that crew taps a site on the phone and confirms ("Ausgraben?"). Whoever confirms first digs. After the first dig, any digger may stop the turn ("Aufhören", also confirmed). |

**The clue** must be one word: letters, digits, `-` or `'`, at least one letter, at most 24
characters. It is refused if it is the same word as a site that is still covered (case,
umlauts `ä/ae` and `ß/ss` do not matter). Nothing else is checked: compound words and
translations are a matter of honour. The phone checks the same rule before it sends.

**The number:** with `n ≥ 1` the crew may dig up to `n + 1` times (the bonus catches up an old
clue). `0` and `∞` let the crew dig until it stops or misses.

**Digging:**
- own chest → counts; the crew may go on (until its digs are used up).
- the other crew's chest → counts for the other crew; the turn ends.
- sand → the turn ends.
- cursed grave → the digging crew loses at once (co-op: the game is lost).
- A crew whose last chest is dug up — by itself or by the other crew — wins.

**Co-op:** one crew, one captain, a limited number of clues: `koop` leicht / normal / schwer =
9 / 7 / 5. Each clue (and each expired hourglass) costs one. When a turn ends with no clues left
and chests still buried, the tide wins. The best result (most clues left) per difficulty is kept
in `localStorage.ppRekord`.

## Settings (`meta.js`)

| key | values | default |
|---|---|---|
| `modus` | `teams` (⚔️ Zwei Crews), `coop` (🤝 Koop gegen die Flut) | `teams` |
| `fluch` | `1`, `2`, `3` | `1` |
| `koop` | `leicht`, `normal`, `schwer` | `normal` |
| `sanduhr` | `0`, `60`, `90`, `120` seconds for the clue | `0` |
| `eigene` | own words, separated by commas (or spaces) | `''` |
| `stimme` | `on`, `off`: the parrot croaks clues and comments through speech synthesis | `on` |

## Words (`woerter.js`)

About 600 German nouns, many with two meanings (Bank, Schloss, Kiefer), each a single word of
at most 11 letters. The TV remembers the words it has dealt in `localStorage.ppUsed` and takes
fresh ones until the list is used up. Own words from the settings (at most 12, each cut to 14
characters) are always on the board; the rest is filled from the list.

## The TV

- **Island:** a sea, an island (its outline changes every game), palms, compass rose and ship;
  the 25 sites lie on a slightly jittered and tilted 5×5 grid. A covered site is a parchment
  tag with its word. Digging shakes the tag and sprays sand for 0.7 s, then the result pops
  up: a chest in the crew's colour, an empty hole, or a skull; the digger's face sits in its
  corner. The cursed grave shakes the whole screen.
- **Top strip:** in `clue` "🎩 <captain> überlegt …" (with the hourglass as a bar); in
  `guess` the parrot's speech bubble with the clue and the digs left.
- **The parrot:** sits on its perch at the left of the strip. When a clue comes it flies from
  the captain's picture to the perch and croaks the clue ("Krah! Anker! Drei!"). Every dig
  gets a short comment as a callout at the site ("Kraah! Nur Sand!"), spoken too if `stimme`
  is on.
- **Side panels:** one per crew (co-op: the crew left, the tide gauge right): chests left as
  chest icons, the captain's face, the diggers' faces, the crew's last clues with what they
  brought. The crew on turn glows, the other is dimmed.
- **The end:** all covered sites turn over half-transparent (now the map may be seen), a banner
  names the winner and why, the host can start a rematch from the phone.
- **The plan never appears on the TV before the end**, so 👀 Mitschauen and online play are safe.

## Messages

Screen → phone:

| `t` | Fields |
|---|---|
| `ppTeams` | `mode`, `mine` (crew), `cap` (volunteers?), `lists: [[{ n, cap, me }], [...]]`, `host`, `canStart`, `why` |
| `ppState` | `mode`, `team`, `captain` (am I?), `host`, `phase` (`clue`/`guess`/`over`), `turn`, `words`, `open` (kind or `null` per site), `key` (kinds, only for captains and after the end), `clue: { w, n, left }` or `null` (`n`/`left` −1 = ∞), `picks`, `found`, `need`, `hints: { left, total }` (co-op), `ms` (hourglass left, 0 = none), `caps` (captain names), `over: { winner, why, rekord }` or `null` |
| `ppNo` | `why`: `wort`, `brett`, `zahl`, `zug` — the clue was refused |

Phone → screen: `ppTeam { team }`, `ppCap { on }`, `ppShuffle` (host), `ppMode { mode }` (host),
`ppGo` (host), `ppClue { w, n }`, `ppDig { i }`, `ppStop`, `ppAgain` (host, after the end: back to
the crew phase with the same crews).

Joining late works in every phase (`acceptsJoin`): in the crew phase into the smaller crew,
during a game into the smaller crew as a digger. A phone that reloads gets its view again. A
captain who leaves is replaced by the next member of the crew. If a crew falls below two
players (co-op: the game below two), the game ends to the lobby.

## Not tried yet

Real phones and real people. Open questions for a playtest: is the confirm step too slow for
"whoever taps first", do captains find the hold button, is the parrot's voice funny or
annoying after ten clues, are 9/7/5 clues the right co-op difficulties.
