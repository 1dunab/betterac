// choice settings show their options only, without the label: every option has to say what it is about
registerGame({ key: 'fotosalat', label: '📸 Fotosalat', min: 2, about: 'Kamera-Spiele: Gemälde nachstellen, Zoom-Rätsel, Schnitzeljagd, Gesichter, Filmdreh.', cat: 'kreativ', settings: {
  spiel: { label: 'Spiel', type: 'choice', default: 'nachmachen', options: [{ v: 'nachmachen', label: '🖼️ Nachmachen' }, { v: 'zoom', label: '🔍 Zoom-Rätsel' }, { v: 'jagd', label: '🏃 Schnitzeljagd' }, { v: 'laecheln', label: '🙂 Mini-Lächeln' }, { v: 'mund', label: '👄 Kleinster Mund' }, { v: 'film', label: '🎬 Filmdreh (Video)' }, { v: 'mix', label: '🎁 Bunte Tüte' }] },
  vorlagen: { label: 'Vorlagen', type: 'choice', default: 'mix', options: [{ v: 'mix', label: 'Gemälde + Posen' }, { v: 'gemaelde', label: 'Nur Gemälde' }, { v: 'posen', label: 'Nur eigene Posen' }], when: { spiel: 'nachmachen' } },
  dreh: { label: 'Aufgaben', type: 'choice', default: 'eigene', options: [{ v: 'eigene', label: '🎬 Jeder eigene Aufgabe' }, { v: 'gleich', label: '🎬 Alle dieselbe Aufgabe' }, { v: 'reihum', label: '🎬 Reihum Regie' }], when: { spiel: 'film' } },
  runden: { label: 'Runden', type: 'number', default: 3, min: 1, max: 6, step: 1 },
  zeit: { label: 'Zeit pro Foto/Video', type: 'number', default: 90, min: 30, max: 300, step: 15, unit: 's' },
  wertung: { label: 'Wertung', type: 'choice', default: 'aus', options: [{ v: 'aus', label: 'Ohne Wertung' }, { v: 'an', label: 'Mit Wertung' }] }
} });
