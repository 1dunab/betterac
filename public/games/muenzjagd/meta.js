// choice settings show their options only, without the label: every option has to say what it is about
registerGame({ key: 'muenzjagd', label: '🪙 Münzjagd', min: 1, about: 'Jump-and-Run: Alle jagen dieselbe Münze. Wer anderen auf den Kopf springt, plättet sie.', cat: 'action', settings: {
  welt: { label: 'Welt', type: 'choice', default: 'zufall', options: [{ v: 'zufall', label: '🎲 Zufallswelt' }, { v: 'wiese', label: '🌼 Wiese' }, { v: 'burg', label: '🏰 Burg' }, { v: 'wolken', label: '☁️ Wolken' }] },
  ziel: { label: 'Münzen bis zum Sieg', type: 'number', default: 10, min: 5, max: 30, step: 5 }
} });
