# 🎉 Party Hub

![tests](https://github.com/1dunab/betterac/actions/workflows/test.yml/badge.svg)

**Couch party games on your TV — every phone is a controller.** One command starts a local
server; a TV (or laptop) shows the big screen, and everyone joins from their phone browser
over Wi-Fi. No apps, no accounts, no internet required.

Inspired by AirConsole, built from scratch: a tiny WebSocket relay, a vanilla-JS game shell,
and **28 games** — from social deduction and drawing chains to real-3D racing, co-op
bullet-hell boss fights, a falling-sand flood war, a flat-share full of dogs, 3D light-cycle duels,
a werewolf night with an automatic narrator, a co-op airship crew defending a floating island
and castle lords feuding across the fords of a river valley.

## Screenshots

| | |
|---|---|
| ![Sintflut](docs/screenshots/sintflut.gif) | ![Kometen-Klatsche](docs/screenshots/kometen-klatsche.gif) |
| 🌊 Sintflut — falling-sand flood war | ☄️ Kometen-Klatsche — swipe volleyball |
| ![Himmelszünder](docs/screenshots/himmelszuender.gif) | ![Boss Raid](docs/screenshots/boss-raid.png) |
| 🎆 Himmelszünder — synchronized fireworks | 🐉 Boss Raid — co-op neon bullet-hell |
| ![Artillery](docs/screenshots/artillery.png) | ![Wauwau-WG](docs/screenshots/wauwauwg.png) |
| 💥 Artillery Hills — Worms-style tanks | 🐶 Wauwau-WG — dog care in a shared flat |

...plus a real-3D racer (three.js), the BREACH tactical shooter, the 🎈 Skyfarers sky
archipelago, the 🏰 Furt & Fehde castle valley and 13 more. The GIFs are
captured straight from the dev harnesses (`?sim=…&seed=…&freeze=1` + headless Firefox +
ffmpeg) — no phones were harmed.

## Quick start

Requirements: [Node.js](https://nodejs.org) 18+ and a Wi-Fi network shared by the TV and the phones.

```bash
npm install
npm start
```

The server prints its links with your LAN address. The easiest way in is
`http://<your-ip>:3000/` on every device: the TV / laptop taps **📺 Ich bin der
Bildschirm**, every phone taps **📱 Mitspielen** (or scans the QR code in the lobby). There
is only one screen per server — a running screen can't be taken over (a second device is
offered 👀 Mitschauen). Or go direct:

- **Screen** (open on the TV / laptop): `http://<your-ip>:3000/screen.html`
- **Controller** (open on every phone): `http://<your-ip>:3000/controller.html`

Players type a name, the first player becomes the host, picks a game and its settings in
the lobby, and hits START. Phones reconnect automatically after screen locks or Wi-Fi
hiccups, and keep their identity. A phone that goes dark or into another app keeps its place
in the lobby and in the game for ten minutes (shown with 💤 on the TV); see
[Phones that go dark](docs/LOBBY.md#phones-that-go-dark).

**Playing online / second room:** one device runs the screen, everyone else opens
**👀 Mitschauen** (`/view.html`, a live mirror of the screen) and plays with their phone.
Host the server on Render for rounds across homes — see [Playing online](docs/ONLINE.md).

## The games

The start menu is a shop window: the TV shows the game the host is looking at with a picture and one
sentence, every phone has the whole catalogue to browse, and everybody can wish for games with 👍
([notes](docs/LOBBY.md)).

| Game | Players | What it is |
|---|---|---|
| 🏍️ Light Cycles | 2+ | Tron-style light-cycle duel |
| 🐍 Slither | 1+ | Snake arena with boost |
| 🎨 Drawing Evolution | 2+ | Telephone-game drawing chains with a recap show |
| 📍 Geo-Pin | 1+ | Pin world locations on a map, closest wins |
| 🕵️ Spion | 3+ | Social deduction — one player doesn't know the word |
| 🖌️ Fake Artist | 3+ | Everyone draws one stroke; one is faking it |
| ⚡ Reaktionsduell | 2+ | Fastest tap when the screen turns green |
| 🏙️ Stadt Land Fluss | 2+ | Scattergories with custom categories |
| 💥 Artillery Hills | 2+ | Worms-style tank duels: biomes, wind, supply drops, special weapons |
| 💎 Bumper Gems | 2+ | Physics bumper arena — collect gems, shove friends |
| 🏎️ Micro Racer | 2+ | Real-3D elimination racing (three.js): leave the picture and you are out. Nitro, brake, items, six tracks ([notes](docs/RACER.md)) |
| ⚽ Autoball | 1+ | Car football in 3D with the racer's cars: two teams, thumb stick and boost, bots fill up ([notes](docs/AUTOBALL.md)) |
| 🎶 Bandsalat | 1+ | Jam session: every phone is an instrument (drums, keyboard, bass, shaker box, step patterns), a looper, and a grid that keeps everybody in time ([notes](docs/BANDSALAT.md)) |
| 📸 Fotosalat | 2+ | Camera mini-games: re-enact famous paintings and each other's poses, a zoom riddle, a scavenger hunt, the smallest smile, the smallest mouth, short video challenges ([notes](docs/FOTOSALAT.md)) |
| ⏪ Rückwärtsgang | 1+ | Say a word, hear it backwards, imitate the gibberish — and reversed it should be the word again. Everybody on the same word, with applause ([notes](docs/RUECKWAERTS.md)) |
| 🗣️ Wer spricht da? | 3+ | Everybody says the same sentence, the TV plays the voices as chipmunks and monsters: who was that? ([notes](docs/WERSPRICHT.md)) |
| 🐉 Boss Raid | 1+ | Co-op neon bullet-hell against three bosses, with classes and revives |
| 🚀 Space Arena | 2+ | Asteroids dogfight around a growing black hole |
| 🌊 Sintflut | 2+ | Falling-sand flood war: dam, dig, blast — last dry house wins |
| ☄️ Kometen-Klatsche | 2+ | Team volleyball with a burning comet — swipe to return |
| 🧪 Hexenschicht | 3+ | Co-op witch kitchen: throw ingredients from phone to phone |
| 🎆 Himmelszünder | 1+ | Fireworks show with beat targets and sync combos |
| 🎯 BREACH · Station NEXUS | 1–8 | Original 3D tactical FPS: phone-controlled split-screen, private online rooms, bots, two bomb sites |
| 🐶 Wauwau-WG | 1+ | Nintendogs-style dog care: pet, bathe, walk and play fetch — your dog lives on your phone |
| ⚡ Neonspur | 1–4 | 3D light-cycle arena: walls of light, jumps onto terraces, Turbo, power-ups, split-screen, bots |
| 🐺 Werwolfnacht | 5–16 | Werewolf with an automatic moderator: secret roles and night actions on the phones, narrated village on the TV |
| 🎈 Skyfarers | 1–8 | Co-op 3D airship crew: harvest, build and defend a floating island through storms and dragons until dawn |
| 🏰 Furt & Fehde | 1–8 | 3D castle-building strategy: farm, build walls and send banners across fords and bridges at up to three rival castles — flood truce, rams, mercenaries, fire, pacts and a bounty on the crown |
| 🎲 Würfelverlies | 1–4 | Dice-dungeon board game: roll three of your 15 monster dice, summon pairs, unfold the die into a dungeon path on the TV board and topple the other masters — phones hold your dice, crests and monsters ([notes](docs/VERLIES.md)) |
| 🪙 Münzjagd | 1+ | Jump'n'run on one screen: everybody chases the same coin through three wrap-around worlds, and a jump on somebody's head flattens them. Your selfie is your figure's head ([notes](docs/MUENZJAGD.md)) |
| 📋 Spielzug | 1+ | A coach's tactics board: everybody secretly draws a route on the phone, then all routes run at once — collect balls, do not crash, keep clear of the defender ([notes](docs/SPIELZUG.md)) |
| 💰 Schätzbörse | 1+ | Guess a number in secret, then bet two chips on whose guess is closest — you can win without knowing anything, if you know who does ([notes](docs/SCHAETZBOERSE.md)) |
| 🎭 Maskenball | 1+ | A ballroom of identical masked guests; everybody secretly steers one. Take a jewel from all five show cases without being noticed, tear the mask off whoever you suspect — but a harmless guest costs you your own ([notes](docs/MASKENBALL.md)) |
| 🥌 Eisstock | 1+ | Everybody slides stones onto the same ice at the same time: pull on the phone, let go, and hope to stay in the rings while the others knock you out ([notes](docs/EISSTOCK.md)) |
| 🦜 Papageienpost | 2+ | Word game on a treasure island: each captain sends one word and a number by parrot, the crew digs up the matching sites — and not the cursed grave. Two crews, or co-op against the tide ([notes](docs/PAPAGEIENPOST.md)) |

Game UI is in **German** (it's a living-room game night thing) — contributions keep that
convention, docs are in English.

**Selfie avatars:** a tap on the round button in the phone's lobby head offers a selfie (through the
phone's camera app, so it works over plain http). It shows in the TV lobby, at the evening's
champion ceremony and wherever a game draws players with `drawFace()` — so far Bumper Gems,
Münzjagd and Spielzug. The picture stays on the phone and is handed over again by itself the
next time ([how](public/games/README.md#selfie-avatars-corefacesjs)).

## BREACH — Station NEXUS

An original sci-fi tactical FPS with ten weapons, automatic reloads, headshots, smoke, bot navigation,
two bomb sites and short team rounds. It uses the bundled three.js; all map geometry,
operator models and audio are procedural. There are no remote assets or new dependencies.

**Two phones + one laptop (same Wi-Fi):** Start `npm start`, open `/screen.html` on the
laptop, and scan its QR code with both phones (or open the printed LAN controller URL).
Enter two different names, select **🎯 BREACH · Station NEXUS**, then START on the host
phone. Player 1 sees the upper view; player 2 sees the lower view. Move with the left
thumb area, swipe the right area to aim, hold and drag FEUER to shoot while aiming, and hold
E / ZIEL while standing on A or B to plant. Both players fight together against bots.
Empty magazines reload automatically; LADEN also reloads manually. Tap the weapon name
to open the ten-weapon arsenal at any time. STEUERUNG saves sensitivity, left-handed
layout and optional co-op aim assistance on each phone. Landscape with two thumbs is
recommended; portrait is also supported. Phones need no installation and do not render 3D.
The default Entspannt mode has slower bots, extra co-op armor and health recovery after
six seconds without damage. Human PvP stats remain equal and have no aim assistance.

Choose from six modes before START: **Bombenmission**, **Team-Deathmatch**, **Free for All**,
**Waffenrennen** (team kills unlock all ten weapons), **Zonenkontrolle** (capture A/B,
first to 60 points), and **Überleben** (five increasingly strong cooperative waves).
Weapon race and zone control have three-second respawns. Survival restores fallen
teammates and supplies between waves. Weapon race automatically chooses your weapon;
the other modes keep the full arsenal. All modes also work in solo and online rooms.

**Free for All + quickscope:** Everyone fights everyone, including bots. First to 15
kills wins, or most kills after three minutes; tied kills draw. Respawn after three
seconds with brief protection. Choose all ten weapons freely and optionally disable
bot fill for a friends-only duel. With MR-9 or Longbow, tap **QUICK SCOPE** on the phone
to briefly aim and fire once. On PC, quickly aim with right click and shoot with left
click. Scoped kills within 350 ms count as QS in the scoreboard. The Longbow's scoped
body shot defeats a full-health, 40-armor opponent within its effective range.

**Independent screens / online PvP:** Open `/breach.html`, enter a callsign and create
a room. Copy the invite link or share its five-character code. Friends open the same
server URL, join, and choose attack or defence. The host controls mode, bot fill,
difficulty and match length. Each browser gets its own first-person view; the server
owns movement, damage and round state. Late joiners spectate until the next match.
Without bot fill, team modes need at least one player per team; FFA needs two players
without team selection. Survival puts
all friends on one team against the station's guards. A departing host transfers
ownership automatically. Empty rooms are removed.

On a PC: WASD move, mouse aim, left click fire, right click aim down sights, R reload,
G smoke, Space jump, Shift walk quietly, E hold to plant/defuse, Tab scoreboard.
Choose weapons with 1–0 at any time or open ARSENAL. Esc opens the menu; online rounds keep
running. Mobile independent-screen play also has touch controls.

LAN links work on the local network. Playing from different networks requires hosting
this Node server at an Internet-reachable address with WebSocket support. No public
deployment or tunnelling is created automatically. Prefer HTTPS/WSS behind a reverse
proxy. The game is a private-room prototype, not a ranked matchmaking service.

`npm run test:breach` runs deterministic gameplay checks and a real two-client WebSocket
integration test, plus pointer ownership and short-tap regressions. `/dev-breach.html?split=1&sim=6000&freeze=1` is the split-screen
development harness; `?overview=1` shows the complete map. See [BREACH notes](docs/BREACH.md).

## Wauwau-WG

A cozy Nintendogs-style game: every player adopts a dog, and the TV is the shared flat
("WG"), street and park where all dogs live together. Your phone shows *your* dog up close
— pet it (every dog has a favorite spot), brush and feed it, give it a three-step foam
bath, walk it on a leash, throw its toys and shop with the Taler it earns.

One round is one day: **☀️ Morgen** in the flat (care and shopping) → **🦮 Gassi** down a
scrolling street (dig at sniff spots for loot, dodge mud puddles, pick up after your dog,
call it back from a cat) → **🎾 Park** (swipe to throw ball, frisbee, duck or stick; dogs
catch in the air and steal each other's toys) → **🌙 Feierabend**: the day's summary crowns
the "Hund des Tages" for the evening scoreboard, and the host starts the next day. The
lobby setting **Tageslänge** picks Kurz, Normal or Lang (about 3, 5 or 8 minutes a day).

Your dog lives on your phone (browser storage, one slot per player name) and comes back
next game night with its love, toys and Taler — needs only change while you play, so
nobody starves between evenings. The TV keeps a backup by player name and offers it to a
phone that arrives without one ("Willkommen zurück! 👋"). Latecomers can join at any time
and adopt or bring their dog straight into the current scene.

`npm run test:wauwauwg` runs the rules/protocol test and a JSDOM end-to-end test through
the real phone UI. `/dev-wauwauwg.html?phase=walk&sim=20000&freeze=1` is the TV harness
with bot dogs; `/dev-wauwauwg-phone.html?view=home` runs the phone UI against a fake
screen. See the [Wauwau-WG design notes](docs/WAUWAUWG.md).

## Neonspur

An original 3D light-cycle game: up to four riders race over a neon arena and pull a wall
of light behind them. Steering is in 90° steps (◀ / ▶ on the phone; tap twice quickly to
go back one lane over), every wall kills — your own included — and **⤴ SPRUNG** hops over
walls, onto raised terraces and through gaps (no wall is laid in the air, so every jump
leaves a hole others can use). Last rider standing wins the round; first to *N* round wins
takes the match.

**Turbo & Extras** (lobby setting, on by default): grinding close along any wall charges
the 🚀 TURBO meter — hold the button to ride twice as fast. Power-ups appear on the arena:
🔋 full Turbo, 🦘 jump ready again, 🛡️ shield (drive through one light wall) and 💥 shock
wave (erases nearby walls). Set it to *Aus* for the classic game.

The TV shows one 3D view per player (split-screen, everyone switches between 🎥 Ego and
Verfolger on their phone) or a single overview camera, in a space look with bloom and a
glossy floor (*Grafik: Sparsam* turns the effects down for weak TV browsers). Empty seats
are filled with bots (0–3, three strengths — Leicht is meant to be beatable on your first
evening), so it works solo too. Three arenas: **Raster** (open classic),
**Säulenhalle** (pillars, small terraces, jump pads) and **Terrassen** (a central plateau
with ramps). Mitschauen works: the 3D picture is drawn into the shared canvas.

`node test-neonspur.js` checks the rules and the bots (deterministic sim),
`node test-neonspur-flow.js` plays rounds through the real screen and phone pages.
`/dev-neonspur.html?n=2&bots=2&sim=9000&freeze=1` is the TV harness with autopilot riders,
`/dev-neonspur-view.html` previews the renderer, `/dev-neonspur-phone.html?state=live` the
phone UI. See the [Neonspur design notes](docs/NEONSPUR.md).

## Würfelverlies

An original dice-dungeon board game for 2–4 seats (humans and bots). Everyone picks one of four
dice bags (🔥 Glutschmiede, 🌿 Wildwuchs, 💀 Gebeinkammer, 🌊 Tiefenflut): 15 dice, each one a
monster or an item with six fixed faces. On your turn you tap three dice on your phone and roll
them (they tumble in 3D on the phone and in the tray on the TV). Movement, attack, defence, magic
and trap crests go into your private crest pool; two summon stars of the same level call one of
those monsters. Its die then unfolds into one of the eleven cube nets: you turn, mirror and move the
six-cell piece on your phone's mini board (dots show every valid spot, the TV shows the preview) and
it becomes dungeon path. Monsters walk along paths only — anyone's — spend crests to move, attack,
cast and lay traps, and when one reaches another master it takes a heart. Three hearts, and the
last master standing wins.

Attacks wait for the defender's phone: take it, 🛡️ defend, or answer with a trap reaction
(counter, dodge, mirror shield). Settings: victory mode (last standing, first knock-out, two
against two), hearts, crest cap, damage formula, board size, what happens to a fallen player's
monsters and paths, think time, round limit, camera. The TV board zooms with the mouse wheel
and pans by dragging; the camera otherwise follows the action. 28 monsters with their own
portraits, painted in code — no pictures, sounds or texts from any existing game.

`node test-verlies.js` checks the rules and bot games (cube nets are folded to prove they are
nets), `node test-verlies-flow.js` plays through the real screen and phone pages.
`/dev-verlies.html?n=4&sim=150000` runs the TV with bots, `/dev-verlies-phone.html?stage=place`
the phone, `/dev-verlies-art.html` shows every portrait. See the
[Würfelverlies design notes](docs/VERLIES.md).

## Werwolfnacht

The classic werewolf party game without a game master: the TV is the village and the
narrator (on-screen text plus optional German browser speech), every phone is a private
role card. At night **everyone** acts on their phone at the same time — wolves pick a
victim together and see each other's picks live, the 🔮 Seherin, 🛡️ Beschützer, 🧪 Hexe
and 💘 Amor do their thing, and everybody else answers a decoy question, so nobody gives
their role away by tapping. Nights always take about the same time, whatever happens.

By day the village discusses (timer on the TV), then votes on the phones with arrows on the
TV; ties go to a runoff. The 🏹 Jäger takes someone with him, lovers die together, and dead
players become ghosts who see every role. Phones that lock or drop out stay in the game and
pick up where it is. At the end the TV reveals all roles and replays the **Chronik**: who
did what in every night. Settings: number of wolves, each special role on/off, discussion
time, reveal roles on death, narrator voice.

`node test-werwolf.js` checks the rules (including 500 random full games),
`node test-werwolf-flow.js` plays full games through the real screen and phone pages.
`/dev-werwolf.html?n=8&fast=0.1` runs the TV with bot players, `/dev-werwolf-village.html`
previews the village and the narrator, `/dev-werwolf-phone.html?state=wolf` the phone. See
the [Werwolfnacht design notes](docs/WERWOLF.md).

## Skyfarers

![Skyfarers on the TV](docs/screenshots/skyfarers.png)

A co-op airship game over a floating sky archipelago, in real 3D. Every phone is the cockpit
of a small airship — analog stick, 🌬️ Boost and one big context button — and the TV shows the
whole archipelago through one day: sunrise, noon, sunset and a storm night, with drifting
islets, waterfalls, glowing jellyfish swarms, bird flocks and tiny inhabitants carrying crates.

Captains harvest 💎 crystal and 🪵 wood on the islets, fetch 💧 water from rain clouds and dock
at the home island, where the phone turns into a build menu: 🌀 Windrad (energy for the island
shield), 💣 Kanonenturm, 💧 Zisterne, 🔧 Werkstatt and the 🔭 Sternwarte, the goal, in three
stages. Storms and dragon attacks are announced 15 seconds ahead: lightning sets buildings on
fire, dragons breathe fire and swipe ships, and someone has to stay docked and hold the shield.
The context button always does the right thing — harvest, extinguish, harpoon, repair, shield —
and short hints on the phones teach the rest. Survive until dawn and the whole crew wins, with
up to three stars. Nobody is ever knocked out: a hit ship just drops half its cargo.

1–8 captains; co-op bots fill up the crew. Settings: day length (4 / 6 / 8 min), weather
severity, bot captains, graphics (Auto / Voll / Sparsam — Auto switches to the light mode once
if the TV browser is too slow). The picture renders at up to 1920×1200 for big TVs, and
Mitschauen still works.

`node test-skyfarers.js` checks the rules (with a bot balance table), `node
test-skyfarers-flow.js` plays matches through the real screen and phone pages.
`/dev-skyfarers.html?sim=110000&blit=1` runs the TV with bot captains,
`/dev-skyfarers-view.html?dayT=0.85&event=nacht` previews the renderer,
`/dev-skyfarers-art.html` shows every model and `/dev-skyfarers-phone.html?state=docked` the
phone. See the [Skyfarers design notes](docs/SKYFARERS.md).

## Furt & Fehde

![Furt & Fehde on the TV](docs/screenshots/furtfehde.png)

A castle-building strategy game for up to four lords on one shared map, in real 3D. The TV
shows a whole river valley as a living diorama: a main river around an island, two streams, a
stone bridge, footbridges and sandbank fords, four keeps and their villages. Every phone is its
lord's war table — a parchment map for placing buildings on a free grid, recruiting troops and
sending banners.

Every match opens with a flood truce: the valley is under water, nobody can reach anybody, and
everyone builds — farms, woodcutters, quarries, huts, granaries, a barracks. Then the water
falls: the bridge opens first, the footbridges next, the fords last, and the feud begins.
Peasants carry every sack and log to the stores. Spearmen beat knights, knights beat archers,
archers shoot torch-bearers — who set wooden villages ablaze unless a well's bucket chain puts
the fire out. Ruhm comes from fights, razed buildings, burnt fields, plundered keeps and
prosperity; the leader wears the crown, and Ruhm won against the crown counts one and a half
times. Pacts last three minutes, and breaking one costs Ruhm and makes the betrayed house
furious. The most Ruhm when time runs out wins — nobody is knocked out.

Walls change the shape of a feud. Palisades and stone walls are drawn as lines on the phone, a
gatehouse lets only the house's own people and allies through, and archers garrison walls,
gatehouses and towers — up there they shoot farther and are hard to hit. Attackers hack
through with spearmen and knights, or much faster with a battering ram, and torch-bearers set
palisades alight. A market sells surplus grain, wood and stone for 💰 gold (and buys dearer in
an emergency), and gold hires mercenaries at the Söldnerlager: torch-bearers and fast horse
archers who shoot from the saddle.

Up to four houses, two phones can share one; bots (Knappe, Ritter, Kriegsherr) fill empty
houses and take over for anyone who leaves. The phone explains itself: what every building is
for, where it belongs and how many you need, a guide, an advisor line, the well coverage while
placing a well, a storage overview and 💤 to let a workplace rest. Settings: match length
(6–40 min), castles, bot strength, flood truce, graphics (Auto / Voll / Sparsam) and resolution
(Normal / Nativ for 4K TVs). A picture-in-picture Kampf-Kamera zooms into the biggest battle,
and Mitschauen works.

`node test-furtfehde-world.js` checks the map generator, `node test-furtfehde-sim.js` the
rules, `node test-furtfehde-bots.js` plays 60 bot matches and prints a balance table, and `node
test-furtfehde-flow.js` plays matches through the real screen and phone pages.
`/dev-furtfehde.html?sim=470000&blit=1` runs the TV with bot lords (`&walls=1` walls every
village, `&siege=1` adds a ram assault),
`/dev-furtfehde-view.html?flood=1` previews the valley and its flood, `/dev-furtfehde-art.html`
shows every model, `/dev-furtfehde-map.html` the map generator and `/dev-furtfehde-phone.html`
the phone. See the [Furt & Fehde design notes](docs/FURTFEHDE.md).

## How it works

```
┌──────────┐   WebSocket relay    ┌──────────────┐
│ Phone(s) │ ◄──────────────────► │  server.js   │  ← small: static files +
│controller│                      │ (id routing) │    message routing, no game logic
└──────────┘                      └──────┬───────┘
                                         │
                                  ┌──────▼───────┐
                                  │  screen.html │  ← lobby shell + shared canvas,
                                  │  (the TV)    │    runs the active game module
                                  └──────────────┘
```

- **`server.js`** — serves `public/` (with a small landing page at `/`) and relays JSON
  messages between devices. The relay knows nothing about games (BREACH's online rooms
  live separately in `breach-server.js`).
- **`public/screen.html` / `public/controller.html`** — the shell: lobby, player names,
  host logic, settings UI, and a registry that routes messages to the active game.
- **`public/games/<key>/`** — one folder per game: `meta.js` (label, min players,
  declarative settings), `screen.js` (game logic + rendering), `controller.js`
  (phone UI). Games are self-contained; the shell provides a small, documented API.

## Build your own game 🛠️

That's the whole point! Start here:

1. Read **[public/games/README.md](public/games/README.md)** — the game developer guide
   with the full shell API reference.
2. Copy **[public/games/_template/](public/games/_template/)** — a fully commented,
   working example game.
3. See **[CONTRIBUTING.md](CONTRIBUTING.md)** for the checklist and PR flow.

A minimal game is ~100 lines. A fancy one is ~600–900. Everything is vanilla JS with no
build step — edit, reload, play.

## Testing

```bash
npm test
```

Runs JSDOM end-to-end tests that boot the real screen and controller pages against an
in-process fake of the server bus. Each game also ships a `public/dev-<key>.html` harness
that runs it standalone with bots and a fake clock — great for screenshots and tuning.

## License

[MIT](LICENSE). The vendored [three.js](public/vendor/THREE-LICENSE) is MIT as well.
