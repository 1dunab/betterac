// ===== Papageienpost: the words =====
// German nouns for the dig sites, each a single word of at most 11 letters. Many have two meanings
// (Bank, Schloss, Kiefer): those make the best clues. No theme words that would confuse the game itself
// (Schatz, Truhe, Papagei, Kapitän, Insel).
(function (root) {
  const TEXT = `
    Bank Schloss Leiter Birne Maus Kiefer Strauß Ball Hahn Stift Flügel Bremse Kater Mutter Schimmel Tau Ton Zug
    Blatt Feder Gericht Glas Hut Kette Krone Läufer Linse Mark Messe Nagel Netz Pflaster Pony Raupe Ring Rock
    Schlange Schild Schirm Stamm Star Steuer Strom Tor Absatz Angel Bauer Becken Blüte Boxer Brücke Decke Erde
    Fall Flasche Gang Gift Grund Hering Horn Iris Jaguar Kamm Karte Kasse Kern Kiwi Knopf Koch Korb Kreuz Kuppel
    Lager Laster Lerche Mast Matte Mine Mond Nuss Oper Paket Pass Pfeife Pilot Platte Post Presse Probe Puppe
    Quelle Rad Rakete Raum Riese Rolle Rost Säge Schale Schalter Schatten Scheibe Schein Schnecke Schuss Seite
    Spiegel Spinne Spitze Stab Stall Staub Stern Stock Tafel Takt Taste Tisch Trommel Turm Verband Wache Wanze
    Welle Zelle Ziege Zylinder Zunge Zahn Bogen Dose Drache Ente Feuer Fliege Gabel Geist Gürtel Hamster Igel
    Kanal Kapelle Karo Kessel Kohle Kran Krebs Kugel Löwe Magnet Mantel Meister Note Orden Pferd Pinsel Pol
    Prinz Punkt Rahmen Rasen Rätsel Riegel Rücken Satz Scheck Schiene Schlag Schnabel Schnee Schuppe Schwamm
    Segel Sohle Spur Stempel Stich Stoff Stuhl Tank Tanne Teller Tiger Topf Treppe Tropfen Tube Uhr Wal Wand
    Watt Weide Wolke Wurm Zapfen Zaun Zelt Zeiger Ziel Zirkel Zoll Anker Apfel Arzt Astronaut Auge Auto Bahnhof
    Ballon Banane Bär Bart Baum Berg Besen Bett Biene Bier Bild Blitz Blume Boot Brief Brille Brot Buch Burg
    Butter Clown Computer Dach Daumen Diamant Dino Dorf Dusche Eimer Eis Eisberg Elefant Engel Eule Fahne
    Fallschirm Farbe Fenster Fernseher Fisch Flöte Flughafen Fluss Frosch Fuchs Fußball Garten Gespenst Geige
    Giraffe Gitarre Glocke Gold Gras Gurke Hafen Hai Hammer Hand Harfe Haus Helm Hemd Herz Himmel Hexe Höhle
    Honig Hose Hotel Hund Kaffee Käfer Kaktus Kamel Kamera Kanone Karotte Käse Katze Kerze Kino Kirche Kirsche
    Kissen Klavier Kleid Knochen Koffer Komet König Kompass Kopf Krake Kuchen Kuh Labor Lampe Laterne Leuchtturm
    Licht Löffel Luft Mais Maske Meer Messer Milch Mühle Mumie Museum Musik Nase Nebel Nest Ninja Oase Ofen Ohr
    Palme Papier Park Pfanne Pfeffer Pilz Pinguin Pirat Pizza Planet Polizei Pyramide Rabe Radio Regen Ritter
    Roboter Rose Sack Salz Sand Sattel Schaf Schiff Schokolade Schrank Schule Schwert See Seife Seil Sessel Sofa
    Sonne Spaten Spiel Stadt Strand Straße Stiefel Suppe Tasche Taxi Tee Telefon Theater Tinte Tomate Tunnel
    Vampir Vase Vogel Vulkan Waffel Wald Wasser Wecker Wein Welt Wiese Wind Wolf Wüste Zauberer Zebra Zeitung
    Zitrone Zucker Zwerg Fass Fernrohr Ameise Bagger Batterie Bleistift Bohne Brezel Brunnen Bus Dampf Erdbeere
    Fahrrad Feuerwehr Film Fingerhut Gans Gewitter Gipfel Grill Hase Heft Heu Hütte Jacke Joghurt Kakao Kalender
    Kanu Kapuze Karussell Kegel Keller Kiste Klee Knoten Kobold Krokodil Kürbis Leder Limonade Lineal Marmelade
    Medaille Mikrofon Motor Muschel Nadel Nudel Orgel Paddel Pudding Puzzle Rucksack Rüssel Sahne Schaukel
    Schere Schnorchel Schwan Socke Spinat Stau Staubsauger Teppich Toaster Trompete Tulpe Ufo Unfall Urlaub
    Ventil Wolle Würfel Wurst Zange Zeppelin Zwiebel Sirene Skelett Ski Spritze Stachel Stecker Teleskop Thron
    Tresor Trüffel Walross Wappen Wikinger Yeti Zahnrad Zirkus Zyklop Bahn Block Brett Chip Code Echo Faden Fels
    Frost Funke Galaxie Geld Glück Jagd Kreis Kuss Lärm Liebe Macht Markt Nacht Natur Panik Party Pause Preis
    Rauch Rekord Schaum Schrei Sturm Tanz Traum Wette Witz Zeit Zufall Bombe Dynamit Hochzeit Geburtstag Ostern
    Silvester Karneval Olympia Berlin Paris Rom Ägypten Afrika Amerika Australien China England Japan Mexiko
    Hollywood London Venedig Alpen Mars Saturn Atlantis Antarktis Superheld Detektiv Spion Prinzessin Cowboy
    Mönch Nonne Gärtner Bäcker Metzger Lehrer Zahnarzt Matrose Taucher Jäger Fischer Förster Kellner Sänger
    Tänzer Richter Soldat Kaiser Zepter Orakel Pharao Sphinx Gladiator Samurai Sheriff Jongleur Akrobat
    Einhorn Hydrant Iglu Kabel Kanister Kaminfeger Laser Lupe Mixer Ozean Pinzette Radar Schraube Stethoskop
    Teekanne Trampolin Vorhang Wippe Ziegel
  `;
  const seen = new Set();
  const list = TEXT.split(/\s+/).filter(w => w && !seen.has(w) && seen.add(w));
  if (typeof module !== 'undefined' && module.exports) module.exports = list;
  root.PapageiWoerter = list;
})(typeof window !== 'undefined' ? window : globalThis);
