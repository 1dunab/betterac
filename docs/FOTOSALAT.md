# 📸 Fotosalat — design notes

Mini-games with the phone camera under one entry in the menu. The host picks one in the settings:

| Game | What happens |
|---|---|
| 🖼️ **Nachmachen** | Everybody gets a picture and re-enacts it as a photo. After the last round the show: original and copy side by side |
| 🔍 **Zoom-Rätsel** | Everybody photographs something in the room. The TV shows a tiny cut-out and zooms out; who calls it first has it |
| 🏃 **Schnitzeljagd** | The TV asks for "something red"; everybody runs and photographs. Then all photos hang side by side |
| 🙂 **Mini-Lächeln** | Everybody takes two selfies: a straight face, then the smallest smile they can manage. The TV flickers between the two, the others vote "smiling or not". The smile that was still recognised, but by the fewest, wins the round |
| 👄 **Kleinster Mund** | Everybody takes one selfie with the smallest mouth they can make. All of them hang side by side, everybody picks the smallest |
| 🎬 **Filmdreh** | Short videos: run through a door while somebody pretends to slam it. Each phone gets its own task, all get the same one, or the phones take turns directing while everybody else acts. Then the clips play on the TV, the host can replay one, also in slow motion |
| 🎁 **Bunte Tüte** | One round of each photo game (Filmdreh is not in it yet) |

2+ phones, latecomers join the running round.

![Fotosalat](screenshots/fotosalat.png)

This file is the contract between the modules. If you change a shape or a rule here,
change it in the code and in the tests too.

## How a photo gets to the TV

The live camera (`getUserMedia`) only works over https, so not on the home Wi-Fi. A file
input with `capture` works over plain http: the button opens the phone's own camera app
and the finished picture comes back into the page. `core/snap.js` shrinks it (longest side
720 px, JPEG quality 0.72, about 30 to 130 KB) and the phone sends it to the TV as a data
URL in one message. Measured on an Android 10 phone: a 6.5 MB selfie became 33 KB in 0.4 s.

Photos live in the screen page's memory only. They are gone when the game ends or starts
again. Online (Render) they pass through the relay and Mitschauen viewers see them.

Some phones throw the page away while the camera app is open. The phone then loads again,
the shell puts it back into the game, and the screen's answer to `fsHello` tells it where
it was. Only the photo it was about to send is lost.

iPhones in particular: a camera photo is 50 to 200 MB once decoded. `snap.js` closes the
decoded picture, the blob URL and the canvas right after shrinking; Safari would otherwise
keep them a while, and after a few photos iOS throws the page out of memory while the camera
is open. Shrinking that takes longer than 30 s counts as failed, so the button cannot hang
on "Einen Moment". Back from the camera, the phone checks its connection at once
(`ac.checkConnection()`): iOS does not always report the page as hidden, so the usual check
on `visibilitychange` may not run.

## How a clip gets to the TV

A video cannot be shrunk in the browser the way a photo can: that needs WebCodecs, which, like the live camera, only
exist over https. It does not need to be: on the home Wi-Fi a clip of 5 to 25 MB is up in a few seconds. What must not
happen is a clip travelling like a photo, as text in one message over the game's WebSocket: while 20 MB pass, every
tap and vote of every phone waits behind it, and building that text costs an iPhone the memory it is short of anyway.

So `core/clip.js` opens the camera app in video mode (a file input with `accept="video/*"` and `capture`), and the
phone uploads the file as it is, by a plain HTTP POST to `/api/clip` (`clip-store.js`), with its device id and the
secret the server gave it. The server keeps the file in a temporary folder of its own and answers with a random name.
The phone sends only that name to the TV (`fsClip`); the TV plays `clips/<name>` from the server (with Range requests)
and paints the video into the stage canvas, so Mitschauen shows it too. While the upload runs, the phone says how far
it is (`fsUp`): the TV shows it on the player's tile, and when the time is up it waits for running uploads (at most
`UP_MAX_MS`; an upload that has not reported for `UP_STALE_MS` counts as gone).

The TV drops clips it no longer needs (a retake, a late clip, a clip somebody else sent, the end of the game), only the
screen may (`X-Screen-Secret`). 💾 copies the clips into `videos/fotosalat-<date>-<time>/` next to the game, numbered,
with who filmed what in the name; those are kept when the game ends. Everything else goes with the server run.
Limits: 250 MB a clip (`CLIP_MAX`), 3 GB together (`CLIP_TOTAL`, the oldest go first), 12 hours.

Formats: an iPhone hands Safari's file input an H.264 video in a QuickTime `.mov` (seen at a game night: `vide/avc1`).
The server serves `.mov` as `video/mp4`, the same family of container; Firefox and Chrome play it, also with the
rotation of an upright video (checked in headless Firefox with an ffmpeg-made rotated `.mov`). HEVC is the risk: an
Android phone set to "high efficiency" films HEVC, which Firefox on Linux cannot play. The TV then says the clip cannot
be played here and moves on. `dev-kamera.html` (section 3) tells which one a phone films, and how fast it uploads.

A TV nobody has clicked on may refuse to start a video with sound. It then plays without and asks for one click or key
press on the TV. 🐢 plays at half speed without keeping the pitch: the voices go an octave down. A clip plays 40 s
at most (`PLAY_MAX_S`); the phone warns who filmed longer.

## Files

| File | Loaded by | Owns |
|---|---|---|
| `public/core/snap.js` | controller | the photo button: open the camera app, shrink, hand over a data URL → `window.Snap` |
| `public/core/clip.js` | controller | the video button: open the camera app for a video, upload it with progress → `window.Clip` |
| `clip-store.js` | server.js | the clips: upload, play with Range, drop and 💾 (screen only), the upload speed test |
| `public/games/fotosalat/meta.js` | screen + controller | key, label, settings |
| `public/games/fotosalat/rules.js` | screen (+ Node tests) | phases, dealing pictures, hearts, votes, the riddle's points → `window.FotoRules` |
| `public/games/fotosalat/art.js`, `art/*.jpg` | screen | 27 public-domain paintings with title, painter, year |
| `public/games/fotosalat/tasks.js` | screen | 60 hunt tasks |
| `public/games/fotosalat/vtasks.js` | screen | 45 Filmdreh tasks: a few seconds each, in a living room, all pretending |
| `public/games/fotosalat/screen.js` | screen | keeps the photos, phone protocol, stage, the 💾 album |
| `public/games/fotosalat/controller.js` | controller | one view that shows what `fsState` says |
| `public/dev-fotosalat.html` | — | TV harness with bots that send painted stand-ins (clips recorded in the browser, or `?clips=` names already uploaded to the server); `?phone=1` adds the real phone UI |
| `public/dev-kamera.html` | — | test page: do the photo button, the microphone and the video button work on this phone? How big are its clips, H.264 or HEVC, how fast do they upload? |
| `test-fotosalat.js` | Node | rule tests against `rules.js` |
| `test-fotosalat-flow.js` | Node/JSDOM | shell + phones end to end (the shrinking and the clip upload are replaced by stand-ins) |
| `test-clip-store.js` | Node | `clip-store.js` in the real server: who may upload, Range, drop, 💾, the temporary folder going with the server |

`rules.js` knows no pictures. A photo is a handle (`ref`) there; `screen.js` maps handles
to `Image` objects. Time comes in from outside in milliseconds.

## Phases

A game is a list of phases, built from the settings:

| Setting | Phases |
|---|---|
| Nachmachen, paintings | `copy` × rounds, `show` |
| Nachmachen, own poses | (`pose`, `copy`) × rounds, `show` |
| Nachmachen, mixed (default) | odd rounds paintings, even rounds poses, then `show` |
| Zoom-Rätsel | (`zshoot`, `riddle`) × rounds |
| Schnitzeljagd | (`task`, `gallery`) × rounds |
| Mini-Lächeln | (`poker`, `smile`, `judge`) × rounds |
| Kleinster Mund | (`mouth`, `mvote`) × rounds |
| Filmdreh, each their own task or all the same | (`vshoot`, `kino`) × rounds |
| Filmdreh, Reihum Regie | `vround` × rounds; when a round starts it becomes (`vdreh`, `kino`) for everybody there |
| Bunte Tüte | `copy` (painting), `show`, `task`, `gallery`, `zshoot`, `riddle`, `poker`, `smile`, `judge`, `mouth`, `mvote` (five rounds) |

Every game ends with `over`. A phase with nothing to show (nobody took a photo) is skipped.

- **Photo phases** (`pose`, `copy`, `task`, `zshoot`, `poker`, `smile`, `mouth`) end when the time is up, 3 s after
  everybody has delivered, or when the host taps "Nicht mehr warten". A second photo
  replaces the first.
- **Clip phases** (`vshoot`, `vdreh`) work the same, with 5 s after the last clip (a retake has to start uploading),
  and the time being up waits for running uploads. A second clip replaces the first. In `vshoot` every phone has its own
  task (`eigene`, nobody the same as another, a latecomer gets one too) or all the same (`gleich`). In `vdreh` one phone
  directs and films, all the others act; only the director hands in a clip. A director who leaves ends the turn; who
  left before their turn is skipped; who comes later directs from the next round on.
- **kino:** one clip after the other, in random order (Reihum Regie: right after each turn, its one clip). The task alone
  for 2.5 s, then the clip plays. When it has played (or after 40 s) it stays 6 s for 😂, then the next. The host can
  replay it (🔁) or replay it at half speed with the deep voices (🐢), or go on (⏭). Everybody can tap 😂 as often as
  they like, it flies over the TV; a player's first 😂 at somebody else's clip counts.
- **Dealing:** nobody gets a painting somebody else had, as long as the 27 last (eight
  players, three rounds). A pose never goes back to who struck it; with one pose only its
  owner gets a painting instead.
- **show:** the original alone for 3.5 s, then the copy next to it. The host taps on; a
  pair nobody taps away leaves after 30 s.
- **gallery:** closes when the host taps or after 45 s.
- **riddle:** the photo starts 14× zoomed in around the point its photographer tapped and
  zooms out over 30 s. Guessing is done aloud in the room. The photographer taps the name
  of who called it first, or "nobody". Then the whole photo shows for 5 s.
- **poker, smile, mouth:** the phone opens the camera app with the front camera (`capture="user"`;
  a phone may ignore the hint). During `smile` the phone shows its own straight face for
  comparison. Only who sent a smile is judged; a smile without a straight face is judged alone.
- **judge:** one smile after the other, in random order. The TV shows both selfies at the
  sides and flickers between them in the middle (every 0.7 s), so a tiny change jumps out.
  Everybody but the owner votes 🙂 or 😐 and can change their mind until the verdict. The
  verdict comes 1.5 s after the last vote, after 20 s, or when the host taps. A smile is
  recognised when it has at least one 🙂 and no fewer 🙂 than 😐 (a tie is "just about").
  The verdict stays 4.5 s. After the last one: the round's smallest smile, which is the
  recognised one with the smallest share of 🙂 (ties share the win), and everybody's tally.
  That stays until the host taps, at most 15 s. Voting happens with scoring off too: it is
  the game.
- **mvote:** all mouth selfies side by side, in random order. Everybody picks one, not
  their own (who took none picks too), and can change their mind. The result comes 3 s after
  the last pick, after 30 s, or when the host taps: most picks wins, ties share. A pick by
  somebody who left still counts. The result stays until the host taps, at most 15 s.
  Voting happens with scoring off too.

## Scoring (setting, off by default)

Off: no hearts, no votes, no points, nobody wins. On:

- show: a ❤️ from each other player per pair, one point each
- gallery: one vote per player (not for yourself, changeable), counted when it closes
- riddle: 3, 2 or 1 points for calling it in the first, second or last third; 1 for the photographer
- Mini-Lächeln: 3 points for the round's smallest smile, 1 for every other recognised smile
- Kleinster Mund: a point for every pick, as in the hunt's gallery
- Filmdreh: a point for every player whose 😂 the clip got (Reihum Regie: for the director)
- the highest score is reported to the evening scoreboard

## Phone protocol

Phone → screen:

| Message | Meaning |
|---|---|
| `fsHello` | the phone entered the game or reloaded: answer with `fsState` (and `fsTpl`) |
| `fsPhoto {url, key}` | a photo: a JPEG data URL, at most 600 000 characters, for the phase `key` the camera was opened in |
| `fsClip {clip, key}` | Filmdreh: my clip is on the server under this name (`/^[A-Za-z0-9_-]{1,64}$/`), for the phase `key` |
| `fsUp {p, key}` | Filmdreh: my upload is this far (0..1); sent at the start, every 10 %, and every 3 s |
| `fsLaugh {key, i}` | kino: 😂 at clip `i` |
| `fsKino {what, tok}` | kino, host only: `again` (🔁) or `slow` (🐢) |
| `fsFocus {x, y, key}` | zoom riddle: where on my photo the zoom starts (0..1) |
| `fsHeart {tok}`, `fsVote {id, key}` | scoring; `fsVote` is also the pick in Kleinster Mund, where it is always on |
| `fsGuess {id, tok}` | riddle, photographer only: who called it (0: nobody) |
| `fsSmile {yes, tok}` | Mini-Lächeln: do I see a smile on the current pair (not on my own) |
| `fsNext {tok}`, `fsAgain` | host only: stop waiting / next pair / reveal / next riddle; play again |

`key` and `tok` come from the last `fsState`. The screen ignores a message whose `key` or `tok`
is not the current one (missing: accepted, for the dev harness bots). A phone that comes back
from the camera app sends what it held back all at once: a photo for a phase that is over must
not become the photo of the next one, and two ⏭ taps must not end two phases. A late photo gets
an `fsState` back; the phone says it came too late. `tok` changes with every smile in the
Mini-Lächeln vote, so a late 🙂 never lands on the next face.

On the phone, "Nicht mehr warten" needs a second tap while photos are still missing: it sits
right under the photo button. Who drops out of a copy phase and comes back keeps the picture
they were given (their photo of it may already be in).

Screen → phone:

| Message | Meaning |
|---|---|
| `fsState {phase, key, tok, round, rounds, wertung, host, …}` | everything this phone should show, sent to all phones whenever anything changes. `key` changes with each phase (the phone forgets its last photo then), `tok` also with each pair, step and solved riddle |
| `fsTpl {url}` | somebody else's pose to copy; sent once per phase and again after a reload |

Per phase `fsState` also carries: `left`, `done`, `count`, `of` (photo phases); `tpl`
(`{art, title, by}` or `{pose, by}`); `task`; `focus`; `i`, `n`, `step`, `mine`,
`hearted` (show); `options`, `voted` (gallery); `owner`, `byName`, `options`, `solved`,
`solvedName` (riddle); `task`, `dreh`, `wait` (the time is up, uploads are waited for), and in `vdreh` also `by`,
`byName` (the director), `mine`, `turn`, `turns` (clip phases); `i`, `n`, `step` (0 title, 1 playing, 2 played), `by`,
`byName`, `mine`, `task`, `laughed`, `laughs`, `slow`, `plays`, `dreh` (kino); `i`, `n`, `step` (0 vote, 1 verdict, 2 round result), then in steps 0
and 1 `by`, `byName`, `mine`, `voted` (true, false or null), `count`, `of` and from the verdict
`yes`, `no`, `ok`, in step 2 `best`, `bestNames`, `smallest`, `result` (`{yes, no, ok}` of my
own smile or null) (judge); `step` (0 vote, 1 result), in step 0 `options`, `voted`, `count`,
`of`, in step 1 `best`, `bestNames`, `smallest`, `got` (picks for my photo, or null) (mvote);
`score`, `won` (over).

## 💾

The shell's save button builds one picture from everything photographed: pairs side by
side, hunt photos with their task, riddle photos, straight face and smile side by side with
their tally, mouths with their picks. Offered from the first show on.
With clips, it also asks the server to copy them into `videos/` on the computer that runs the game (see "How a clip
gets to the TV"); the TV says in which folder. The button says what it saves (`saveLabel()` of the game).

## Tunables

Top of `rules.js`: grace period, show and gallery times, zoom time and start factor, the
Mini-Lächeln vote, verdict and result times and its points, the Kleinster-Mund vote time, Filmdreh's grace period,
upload waits, title and after-clip times.
`screen.js`: `FLICKER_MS`, `PLAY_MAX_S`, `SLOW`, `LAUGH_GAP_MS`.
`core/snap.js`: `MAX` and `QUALITY`. `core/clip.js` and `clip-store.js`: the size limit of a clip.

## The paintings

All 27 are in the public domain: their painters died more than 70 years ago, and American
Gothic was published in 1930. The files are copies from Wikimedia Commons, scaled to 640 px.

| Painting | Painter | Source |
|---|---|---|
| Mona Lisa | Leonardo da Vinci, um 1503 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg) |
| Der Schrei | Edvard Munch, 1893 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Edvard_Munch,_1893,_The_Scream,_oil,_tempera_and_pastel_on_cardboard,_91_x_73_cm,_National_Gallery_of_Norway.jpg) |
| Das Mädchen mit dem Perlenohrring | Jan Vermeer, um 1665 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:1665_Girl_with_a_Pearl_Earring.jpg) |
| Der Wanderer über dem Nebelmeer | Caspar David Friedrich, um 1818 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Wanderer_above_the_sea_of_fog.jpg) |
| Der arme Poet | Carl Spitzweg, 1839 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Carl_Spitzweg_-_Der_arme_Poet_(Neue_Pinakothek).jpg) |
| American Gothic | Grant Wood, 1930 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Grant_Wood_-_American_Gothic_-_Google_Art_Project.jpg) |
| Selbstbildnis | Vincent van Gogh, 1889 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Vincent_van_Gogh_-_Self-Portrait_-_Google_Art_Project_(454045).jpg) |
| Bonaparte beim Überschreiten der Alpen | Jacques-Louis David, 1801 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:David_-_Napoleon_crossing_the_Alps_-_Malmaison2.jpg) |
| Die Erschaffung Adams | Michelangelo, um 1511 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Michelangelo_-_Creation_of_Adam_(cropped).jpg) |
| Whistlers Mutter | James McNeill Whistler, 1871 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Whistlers_Mother_high_res.jpg) |
| Der Verzweifelte | Gustave Courbet, um 1844 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Gustave_Courbet_-_Le_D%C3%A9sesp%C3%A9r%C3%A9_(1843).jpg) |
| Die Dame mit dem Hermelin | Leonardo da Vinci, um 1490 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Lady_with_an_Ermine_-_Leonardo_da_Vinci_(adjusted_levels).jpg) |
| Dienstmagd mit Milchkrug | Jan Vermeer, um 1658 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Johannes_Vermeer_-_Het_melkmeisje_-_Google_Art_Project.jpg) |
| Die Arnolfini-Hochzeit | Jan van Eyck, 1434 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Van_Eyck_-_Arnolfini_Portrait.jpg) |
| Der Kuss | Gustav Klimt, 1908 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:The_Kiss_-_Gustav_Klimt_-_Google_Cultural_Institute.jpg) |
| Selbstbildnis im Pelzrock | Albrecht Dürer, 1500 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Albrecht_D%C3%BCrer_-_1500_self-portrait_(High_resolution_and_detail).jpg) |
| Die Kartenspieler | Paul Cézanne, um 1895 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Les_Joueurs_de_cartes,_par_Paul_C%C3%A9zanne.jpg) |
| Der Tod des Marat | Jacques-Louis David, 1793 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Death_of_Marat_by_David.jpg) |
| Der lachende Kavalier | Frans Hals, 1624 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Cavalier_soldier_Hals-1624x.jpg) |
| Goethe in der Campagna | J. H. W. Tischbein, 1787 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Johann_Heinrich_Wilhelm_Tischbein_-_Goethe_in_the_Roman_Campagna_-_Google_Art_Project.jpg) |
| Flaming June | Frederic Leighton, 1895 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Flaming_June,_by_Frederic_Lord_Leighton_(1830-1896).jpg) |
| Der Bücherwurm | Carl Spitzweg, um 1850 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Carl_Spitzweg_-_%22The_Bookworm%22.jpg) |
| Washington überquert den Delaware | Emanuel Leutze, 1851 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Washington_Crossing_the_Delaware_by_Emanuel_Leutze,_MMA-NYC,_1851.jpg) |
| Der Knabe in Blau | Thomas Gainsborough, um 1770 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Thomas_Gainsborough_-_The_Blue_Boy_(c._1770).jpg) |
| Das Schokoladenmädchen | Jean-Étienne Liotard, um 1744 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Jean-Etienne_Liotard_-_Das_Schokoladenm%C3%A4dchen_(ca._1744).jpg) |
| Die Seifenblasen | Jean Siméon Chardin, um 1734 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Jean_Sim%C3%A9on_Chardin_-_Soap_Bubbles_-_Google_Art_Project.jpg) |
| Bar in den Folies-Bergère | Édouard Manet, 1882 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Edouard_Manet,_A_Bar_at_the_Folies-Berg%C3%A8re.jpg) |

## Not in version 1
Filmdreh: no round in Bunte Tüte yet, and no conversion of HEVC clips on the server (ffmpeg could, on a computer that
has it). Filmdreh has not been played with real phones yet: whether a phone throws the page away while its camera app
films (it then reloads and the clip is lost) is the open question.

Photo telephone (word → photo → guess → photo, the flow of Drawing Evolution), describing a
word with a photo while letters appear, mixing faces. iPhones are expected to work the same
way (the file input with `capture` is old and common), but only an Android phone has been
tested so far.
