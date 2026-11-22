registerGame({ key: 'maskenball', label: '🎭 Maskenball', min: 1, about: 'Alle Gäste sehen gleich aus, einer bist du. Stiehl Juwelen und enttarne die anderen.', cat: 'action',
  settings: {
    siege: { label: 'Rundensiege', type: 'number', default: 3, min: 1, max: 5, step: 1 },
    zeit: { label: 'Zeit pro Runde', type: 'number', default: 90, min: 45, max: 150, step: 15, unit: 's' }
  } });
