# 🎛️ Bandsalat-Vorlagen

Alles in diesem Ordner erscheint im Spiel im Baukasten unter **✨ Vorlagen**. Eine Vorlage ist ein Muster aus
Noten, kein Klang: Sie läuft immer im Tempo und in der Tonart der Band. Zwei Vorlagen können nie gegeneinander
laufen.

- `*.json`: ein Vorlagen-Pack (Format unten). Ein Pack kann einen eigenen Stil mitbringen (Tempo, Tonart, Akkorde,
  Schlagzeug), den der Host dann im Spiel unter 🎨 Stil auswählen kann.
- `*.mid` / `*.midi`: MIDI-Dateien aus jedem Musikprogramm. Jede Spur der Datei wird eine Vorlage; Schlagzeug
  (MIDI-Kanal 10) wird ein Beat, alles andere Bass, Akkorde oder Melodie (nach Tonhöhe und Mehrstimmigkeit).
  Tempo und Tonart kommen aus der Datei (oder werden erraten), die Akkorde sind die Standardfolge der Tonart.
- `songs/`: gemerkte Songs (💾 Song merken). Jeder ist zugleich ein Pack. Nicht in Git.
- `lokal/`: Packs, die nur auf diesem Rechner liegen sollen, z. B. aus fremden Songs abgeschrieben. Nicht in Git.

Neue Dateien sind ab dem nächsten Spielstart da.

## Ein Pack

```json
{
  "bandsalat": 1,
  "name": "Trance-Baukasten",
  "stil": {
    "name": "🌀 Trance",
    "tempo": 138,
    "tonart": "a-moll",
    "akkorde": ["Am", "F", "C", "G"],
    "kit": "trance",
    "bass": "sub",
    "swing": 0,
    "pumpen": 0.5,
    "hall": 1
  },
  "vorlagen": [
    { "name": "Trance-Beat", "spur": "beat",
      "zeilen": { "kick": "x...x...x...x...", "clap": "....x.......x...", "hat": "..x...x...x...x." } },
    { "name": "Rolling Bass", "spur": "bass", "klang": "rollbass",
      "zeilen": { "grund": ".xxx.xxx.xxx.xxx" } },
    { "name": "Pad", "spur": "akkorde", "klang": "pad",
      "zeilen": { "grund": "x===============", "terz": "x===============", "quinte": "x===============" } },
    { "name": "Hymne", "spur": "melodie", "klang": "lead", "takte": 2,
      "zeilen": { "5": "x==.x.x.....x...|................", "3": "......x.x==.....|x=======........", "1": "................|........x=======" } }
  ],
  "sets": [
    { "name": "Drop", "beat": "Trance-Beat", "bass": "Rolling Bass", "akkorde": "Pad", "melodie": "Hymne" }
  ]
}
```

`stil` ist freiwillig. Statt eines eigenen Stils geht auch der Name eines eingebauten: `"stil": "trance"`
(`lofi`, `funk`, `techno`, `lager`, `trance`).

### Stil

| Feld | Bedeutung |
|---|---|
| `name` | so heißt der Stil im Spiel (gern mit Emoji) |
| `tempo` | BPM, 60 bis 180 |
| `tonart` | Grundton A–G (H = B), dazu `#` oder `b`, dann `moll` oder `dur`: `"a-moll"`, `"F#-moll"`, `"Bb-dur"`. Auch `"Am"` oder `"C"` |
| `akkorde` | 1 bis 8 Akkorde, einer pro Takt, dann geht es von vorn los. Grundton wie oben, `m` für Moll: `"Am"`, `"F"`, `"C#m"`, `"Bb"`. Vermindert: `"Hdim"` oder `"H°"`, halbvermindert: `"Hm7b5"` oder `"Hø"`, übermäßig: `"Caug"` oder `"C+"`. Andere Zusätze wie `7` oder `sus4` werden ignoriert |
| `tonleiter` | freiwillig, für den Modus `leiter`: `moll` (natürlich, Standard in Moll), `harmonisch` (Moll mit großer Septime, z. B. H in c-moll), `dorisch`, `phrygisch`, `dur` (Standard in Dur), `mixolydisch` |
| `kit` | Schlagzeug: `soft`, `tight`, `hard`, `trance`, `dnb` (Drum'n'Bass: kurze, harte Kick, knallende Snare) |
| `bass` | Charakter des Live-Basses: `round`, `pluck`, `acid`, `sub` |
| `swing` | 0 bis 0.3: die ungeraden Sechzehntel kommen so viel später |
| `pumpen` | 0 bis 0.8: alles außer dem Schlagzeug duckt sich unter jede Kick (Sidechain) |
| `hall` | 0 bis 1.5: Hall und Echo für Akkorde und Melodie |

### Eine Vorlage

| Feld | Bedeutung |
|---|---|
| `name` | so steht sie in der Liste |
| `spur` | `beat`, `bass`, `akkorde` oder `melodie`: in welche der vier Spuren des Baukastens sie gehört |
| `modus` | nur bei bass/akkorde/melodie. `akkord`: die Zeilen sind die Töne des gerade laufenden Akkords, das Muster folgt also den Akkorden. `leiter`: die Zeilen sind die Stufen der Tonleiter, feste Töne. `chromatisch`: die Zeilen sind Halbtöne, jeder Ton ist möglich (für Noten, die man von einem echten Song abschreibt). Standard: bass und akkorde `akkord`, melodie `leiter` |
| `klang` | bass: `bass`, `sub`, `acid`, `rollbass`, `reese` (zwei verstimmte Sägezähne, die langsam schweben), `growl` (Drum'n'Bass-Growl: der Filter wabert im Sechzehntel-Takt) · akkorde: `pad`, `supersaw`, `pluck`, `epiano`, `orgel`, `piano` · melodie: `glocken`, `lead`, `pluck`, `synth`, `supersaw`, `piano` |
| `takte` | 1, 2, 4 oder 8. Fehlt es, zählt die längste Zeile |
| `oktave` | −2 bis 2: so viele Oktaven höher oder tiefer |
| `halten` | `true`: jeder Ton klingt bis zum nächsten Ton der Spur |
| `lautstaerke` | 0.2 bis 1 |
| `zeilen` | die Noten, eine Zeile pro Ton (siehe unten) |

### Zeilen

Jedes Zeichen ist ein Sechzehntel, 16 Zeichen sind ein Takt:

| Zeichen | Bedeutung |
|---|---|
| `x` | ein Ton |
| `X` | ein betonter Ton (lauter) |
| `=` oder `-` | der Ton davor klingt ein Sechzehntel länger |
| `.` | Pause |
| Leerzeichen, `\|` | werden überlesen: zum Gliedern, z. B. `\|` zwischen den Takten |

Ist eine Zeile kürzer als die Vorlage, wiederholt sie sich.

Welche Zeilen es gibt:

- **beat**: `kick`, `snare`, `clap`, `hat`, `openhat`, `crash`
- **Modus akkord**: `grund`, `terz`, `quinte`, `wuerze`, `okt`. Das sind Grundton, Terz und Quinte des laufenden
  Akkords, die Würze (bei Moll-Akkorden die kleine Septime, bei Dur-Akkorden die Sexte) und die Oktave.
  Mehrere Zeilen auf demselben Schritt ergeben einen Akkord.
- **Modus chromatisch**: `0` bis `24`, Halbtöne über dem Grundton der Tonart. `0` ist der Grundton, `12` eine Oktave
  darüber, `24` zwei Oktaven darüber; in c-moll ist `11` das H, `13` das C♯. Alles über `12` macht die Spur zwei
  Oktaven hoch.
- **Modus leiter**: `1` bis `15`, die Stufen der Tonleiter (natürliches Moll bzw. Dur, oder die `tonleiter` des Stils). `1` ist der Grundton der
  Tonart, `8` eine Oktave darüber, `15` zwei Oktaven darüber. Töne außerhalb der Tonleiter gibt es nicht.

Wie hoch die Töne liegen (dazu kommt `oktave` × 12, MIDI-Nummern):

| Spur | Modus akkord: Grundton des Akkords | Modus leiter: Stufe 1 / chromatisch: 0 |
|---|---|---|
| bass | unter 41 (29–40, z. B. A1 = 33) | 28–39 (A1 = 33, C2 = 36) |
| akkorde | 52–63 (A3 = 57) | 52–63 (A3 = 57, C4 = 60) |
| melodie | 64–75 (A4 = 69) | 64–75 (A4 = 69, C5 = 72) |

### Sets

`sets` sind freiwillig: ein Set lädt mit einem Tipp alle vier Spuren eines Spielers auf einmal. Jeder Eintrag nennt
eine Vorlage desselben Packs beim Namen; fehlende Spuren bleiben, wie sie sind.
