registerGame({ key: 'papageienpost', label: '🦜 Papageienpost', min: 2, about: 'Der Kapitän schickt per Papagei ein Wort, die Crew gräbt nach den passenden Schätzen.', cat: 'raten',
  settings: {
    modus: { label: 'Modus', type: 'choice', default: 'teams', options: [{ v: 'teams', label: '⚔️ Zwei Crews' }, { v: 'coop', label: '🤝 Koop gegen die Flut' }] },
    fluch: { label: 'Fluchgräber', type: 'choice', default: '1', options: [{ v: '1', label: '☠️ 1 Fluchgrab' }, { v: '2', label: '☠️ 2 Fluchgräber' }, { v: '3', label: '☠️ 3 Fluchgräber' }] },
    koop: { label: 'Koop', type: 'choice', default: 'normal', options: [{ v: 'leicht', label: '🌊 Koop: 9 Hinweise' }, { v: 'normal', label: '🌊 Koop: 7 Hinweise' }, { v: 'schwer', label: '🌊 Koop: 5 Hinweise' }] },
    sanduhr: { label: 'Sanduhr', type: 'choice', default: '0', options: [{ v: '0', label: '⏳ Ohne Sanduhr' }, { v: '60', label: '⏳ 60 s Hinweis' }, { v: '90', label: '⏳ 90 s Hinweis' }, { v: '120', label: '⏳ 120 s Hinweis' }] },
    eigene: { label: 'Eigene Wörter (mit Komma)', type: 'text', default: '', max: 200 },
    stimme: { label: 'Stimme', type: 'choice', default: 'on', options: [{ v: 'on', label: '🦜 Papagei spricht' }, { v: 'off', label: '🤐 Papagei stumm' }] }
  } });
