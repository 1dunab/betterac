// ===== Münzjagd levels =====
// 30 × 17 tiles of 32 px, drawn below the HUD strip. The world wraps: out on the left is in on the right,
// and who falls through a gap in the floor comes back down from the top.
//   #  solid          =  platform you can jump up through          ^  spring (in the cell above solid ground)
//   o  a place where the coin can appear                           p  a place where figures start
// Jumps reach a bit over three tiles, so floors are three rows apart (rows 16, 13, 10, 7, 4). Above a gap in the floor the top two
// rows stay empty (that is where people fall back in), and further down something catches the fall, or
// somebody who lets go of the phone would fall for ever. test-muenzjagd.js checks all of this.
(function (root) {
  const LEVELS = {
    wiese: {
      label: '🌼 Wiese',
      rows: [
        '..............................',
        '..............................',
        '..............................',
        '..o...........o............o..',
        '=====......========......=====',
        '..............................',
        '......o.................o.....',
        '....=====.............=====...',
        '..............................',
        'o.............o..............o',
        '====.......========.......====',
        '..............................',
        '.......o..............o.......',
        '......=====.........=====.....',
        '..............................',
        '..p....p......^.....p......p..',
        '#########..##########..#######'
      ]
    },
    burg: {
      label: '🏰 Burg',
      rows: [
        '..............................',
        '..............................',
        '..............................',
        '...o..........o...........o...',
        '.=====......======......=====.',
        '..............................',
        '......o...o........o...o......',
        '.....===..==......==..===.....',
        '..............................',
        '...o......o.......o.......o...',
        '.=====...###.....###....=====.',
        '.........###.....###..........',
        '....o....###..o..###.....o....',
        '..=====..###=====###...=====..',
        '.........###.....###..........',
        '.p.^..p..###..p..###..p...^.p.',
        '####..#################..#####'
      ]
    },
    wolken: {
      label: '☁️ Wolken',
      rows: [
        '..............................',
        '..............................',
        '..............................',
        '.......o......o.......o.......',
        '.....=====..======..=====.....',
        '..............................',
        '.o...........o..o...........o.',
        '====.......========.......====',
        '..............................',
        '.......o......^.......o.......',
        '.....=====...###....=====.....',
        '..............................',
        '.o........o........o........o.',
        '====....=====..=====......====',
        '..............................',
        '..p..^..p............p..^..p..',
        '.#########..........#########.'
      ]
    }
  };
  const api = { T: 32, COLS: 30, ROWS: 17, LEVELS, KEYS: Object.keys(LEVELS) };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.MuenzjagdLevels = api;
})(typeof window !== 'undefined' ? window : globalThis);
