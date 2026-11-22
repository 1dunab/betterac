registerGame({ key: 'spielzug', label: '📋 Spielzug', min: 1, about: 'Alle zeichnen heimlich eine Route, dann laufen alle zugleich. Wer holt die meisten Bälle?', cat: 'duell', settings: {
  zuege: { label: 'Züge', type: 'number', default: 8, min: 4, max: 14, step: 2 },
  zeit: { label: 'Zeit zum Zeichnen', type: 'number', default: 25, min: 10, max: 60, step: 5, unit: 's' }
} });
