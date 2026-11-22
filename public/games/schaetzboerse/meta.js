registerGame({ key: 'schaetzboerse', label: '💰 Schätzbörse', min: 1, about: 'Alle schätzen eine Zahl. Dann setzt jeder Chips darauf, wessen Tipp am nächsten liegt.', cat: 'raten',
  settings: {
    fragen: { label: 'Fragen', type: 'number', default: 7, min: 3, max: 15, step: 1 },
    zeit: { label: 'Zeit zum Tippen und Setzen', type: 'number', default: 30, min: 15, max: 60, step: 5, unit: 's' }
  } });
