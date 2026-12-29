# 🎉 The lobby — design notes

The start menu is a shop window. The TV shows one game big, with a picture, one sentence and
the host's settings; below it a filmstrip of its neighbours; on the right the join code, the
players, the wishes and the evening's score. Every phone has the whole catalogue to browse.

![Lobby](screenshots/lobby.png)

## Who does what

- **Everybody** browses the catalogue on their own phone: cards with picture, name, one
  sentence, how many players it needs. Chips at the top filter by category or show what has
  been wished for.
- **Everybody** can wish for up to three games (👍). A wish shows on the TV in the player's
  colour: as a dot on the game's tile, as a name on the big picture, and in the "Gewünscht"
  list. A second tap takes it back; a fourth wish pushes the oldest out. Starting a game
  fulfils its wishes; who leaves takes theirs along.
- **The host** chooses: a tap on a card puts that game on the TV, and the card opens with
  the game's settings. "🎲 Zufall" rolls a game that can start with the players present,
  "👍 Meistgewünscht" takes the one with the most thumbs. START sits in a bar at the bottom;
  renaming and removing players and "Feierabend" are behind 👥.
- **Nobody there yet:** the TV flips through the games by itself, one every 7 s.

For the others a tap anywhere on a card is a wish, since they cannot choose.

## Files

| File | Owns |
|---|---|
| `public/core/lobby.js` | the TV side: `renderLobby()`, `lobbyToast()`, `lobbyOrder()` |
| `public/screen.html` | shell state (`shell.selected`, `shell.wishes`), the `shellWish` message, what `sendLobby()` tells the phones |
| `public/controller.html` | the phone side: catalogue, chips, host bar (`buildPicker`, `refreshPicker`) |
| `public/core/game-registry.js` | `about` and `cat` per game, the category list `GAME_CATS` |
| `public/core/faces.js` | the players' profile pictures on the TV and the phones: `Faces`, `drawFace()`, `Faces.html()` |
| `public/core/facecrop.js` | the phone's crop step: move and zoom a photo under a circle → 160 px JPEG |
| `public/covers/<key>.jpg` | one picture per game, 640×400 |
| `public/dev-lobby.html` | the real lobby on one page: TV and phones in frames, joined by themselves |
| `public/dev-any.html`, `public/dev-cover.html` | tools for making cover pictures (below) |
| `test-lobby.js` | catalogue, choosing, wishes; and that every game has sentence, category and cover |
| `test-faces.js` | profile pictures: from the phone to the screen and the other phones, gallery and crop, across a reload, gone with the player |

## What a game brings

In its `meta.js`, next to key, label and min:

```js
registerGame({ key: 'meingame', label: '🎮 Mein Spiel', min: 2,
  about: 'Was man hier tut, in einem Satz.',      // under 90 characters, German
  cat: 'action',                                   // action | duell | koop | kreativ | raten
  settings: { … } });
```

and a picture `public/covers/meingame.jpg` (640×400, about 30 KB). Without a picture the
lobby shows the game's emoji on a colour of its own, so nothing breaks; `test-lobby.js`
insists on all three.

The lobby shows a choice setting as a row of its options, without the setting's label, on
the phone and in the settings line on the TV. So every option has to say what it is about
("Ohne Wertung", not "Aus").

## Messages

- phone → screen: `shellWish { game }` toggles a wish (any named player, lobby only).
- screen → phone: the `lobby` command gained `color`, `hostName`, `wish` (`{ key: count }`)
  and `mine` (this player's wishes). `games` carries `about` and `cat`.

- phone → screen: `shellFace { url }` sets the player's selfie (a small JPEG data URL), `null`
  removes it. Any named player, at any time. The `lobby` command carries `face: true|false`,
  and a phone that remembers a selfie the screen does not have sends it once per connection
  (and right after `shellName`, for those who join a running game).
- screen → phone: `faces { faces: { id: url|null }, who: { id: [name, color] }, all? }` hands
  the pictures to the phones. `all: true` is the whole set (replace what you have): sent to a
  phone after `shellName`, `shellSync` and a reconnect after a screen reload. Without `all`
  it is a change: sent to every named phone when somebody sets or removes a picture (also to
  the sender), leaves (`null`), joins or is renamed (`faces: {}`, only `who` is new). The
  controller shell puts them into `core/faces.js` and calls `onFaces()` of the running
  game's controller, if it has one.

Everything else (select, config, start, kick, rename, night) is unchanged.

## Phones that go dark

A phone whose screen turns off, or whose owner opens the camera or another app, has not left.
Its socket usually dies anyway, and before this change the TV dropped the player 20–30 s later.
Now the seat is kept:

- **Server** (`server.js`): a phone socket that closes without a goodbye makes the player
  *away*: the screen gets `{ type: 'away', device_id, away: true }`, and the seat (id, secret)
  is kept for `AWAY_GRACE_MS` (10 min). The phone's next socket takes it over and the screen
  gets `away: false`; nobody else sees a connect or disconnect. A page that really goes
  (closed, reloaded, another address) says goodbye on `pagehide`, over its socket
  (`{ type: 'leave' }`) and as a beacon (`POST /leave { id, secret }`); then the old short
  grace (`SEAT_GRACE_MS`, 8 s) applies.
- **Phone** (`airconsole-local.js`): when the page shows again (`visibilitychange`,
  `pageshow`, `online`) it checks its socket: closed → reconnect at once; open → `ping`, and
  no `pong` within 2 s → a new socket. Until the socket is proven, what the page writes waits
  in a queue (at most 40 messages, 15 s old) and goes out first thing after the new
  `welcome`. That is what used to lose a Fotosalat photo taken right after the camera app.
  A phone the TV no longer knows (it was away for longer than the grace, or the TV reloaded
  without a snapshot) answers the name question by itself if this page had joined before.
- **Shell** (`screen.html`): an away player stays in the lobby and in the game, drawn pale
  with 💤 in the TV's list and marked in the host's player list. An away host stays host for
  15 s; after that whoever is here longest stands in until the host is back. Every message
  from an away phone counts as "back". `shellName` from a phone whose seat the running game
  kept (`canResume`) puts it back into its seat instead of making it a spectator.
- **Games** may implement `onAway(id, away)`. Würfelverlies lets a bot stand in after 8 s
  away, Werwolf counts a phone away for 20 s as offline (as before); everybody else just
  keeps the player, who stands still until they are back. `onDisconnect` still means gone.

`test-away.js` covers the shell side, `test-controller-reconnect.js` the server protocol.

## The abort button

"✕ Abbrechen" on the host's phone needs two taps: the first turns it into "⚠️ Wirklich
beenden?", the second (within 4 s) ends the game for everybody.

## Selfies and profile pictures

The round button in the phone's lobby head is the player's avatar: their colour with 📷, or
their picture. A tap opens a small menu ("📷 Selfie machen", "🖼️ Bild wählen", "🗑️ Ohne
Bild"). Both photo buttons share one file input (`#faceFile`): the selfie button sets
`capture="user"` (front camera), the gallery button removes it, so the phone offers its own
choice (photo library, files, camera). Either way the photo (up to 1024 px) goes to the crop
step (`core/facecrop.js`): a circle over the photo, one finger moves it, two fingers, the
slider or the mouse wheel zoom (up to 4×), "✔ Übernehmen" makes the 160 px JPEG.
`dev-facecrop.html` shows the crop step with a painted photo.

On the TV the player list shows the faces, and the champion of the evening is crowned with
theirs; the phones get the pictures too (the host's player list shows them). How games use
them: [games/README.md](../public/games/README.md#selfie-avatars-corefacesjs). `dev-lobby.html?faces=1`
gives the phones painted stand-ins; `test-faces.js` covers the plumbing.

## Making a cover picture

A cover is a screenshot of the game's TV side at 960×600, scaled to 640×400.

1. Get the game running without phones. A game with its own harness: `dev-<key>.html?sim=<ms>`.
   Any other game: `dev-any.html?game=<key>&sim=<ms>`, which reads the game's scripts from
   `screen.html`, stubs the shell and lets simple bots press buttons (add a driver there if
   your game needs input to look alive).
2. Wrap it in `dev-cover.html?u=<that address, url-encoded>`: it copies the game's canvas
   into one that fills the window exactly, whatever the dev page's own layout.
3. Screenshot at 960×600 and scale:

```bash
PORT=3995 node server.js &
firefox --headless --no-remote --profile /tmp/ffp --window-size=960,600 --screenshot shot.png \
  "http://localhost:3995/dev-cover.html?u=dev-any.html%3Fgame%3Dslither%26sim%3D25000"
convert shot.png -resize 640x400 -quality 80 public/covers/slither.jpg
```

A headless screenshot is taken when the page has loaded, which is before a long `sim` has
finished and before pictures inside the game are decoded. `dev-cover.html?hold=<url>` keeps
the page loading as long as that address takes to answer; a three-line local server that
answers after a few seconds does the job.

Where the covers in the repo come from: one straight from its dev page (Wer spricht da?), 20 through `dev-cover.html` (nine of them with
`dev-any.html`: Light Cycles, Slither, Bumper Gems, Reaktionsduell, Geo-Pin, Spion, Stadt
Land Fluss, Drawing Evolution, Fake Artist; Light Cycles without `sim`, because its
countdown runs on real timers), seven from the pictures in `docs/` (Micro Racer, Autoball,
Skyfarers, Furt & Fehde, BREACH, Fotosalat, Rückwärtsgang).
