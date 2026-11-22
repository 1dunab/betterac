registerGame({ key: 'eisstock', label: '🥌 Eisstock', min: 1, about: 'Alle schieben zugleich Steine aufs Eis. Wer in den Ringen liegen bleibt, punktet.', cat: 'action',
  settings: {
    kehren: { label: 'Kehren', type: 'number', default: 4, min: 2, max: 8, step: 1 },
    steine: { label: 'Steine pro Kehre', type: 'number', default: 3, min: 2, max: 5, step: 1 }
  } });
