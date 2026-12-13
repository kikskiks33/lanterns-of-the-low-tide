// Everything the game is made of, as plain tables: the crew, the things the
// tide brings in, the three maps, and what each kind of ground does. Keeping
// this separate from the engine means balancing is editing numbers here, not
// hunting through logic.

// Terrain letters used in the mission maps below.
// cost = movement points to enter, def = damage soaked, hit = hit-chance
// change for someone shooting at a unit standing here.
export const TERRAIN = {
  '.': { name: 'Dry sand',        cost: 1, def: 0, hit: 0,   note: 'Open ground. No bonus, no risk.' },
  'f': { name: 'Low sand',        cost: 1, def: 0, hit: 0,   note: 'FLOODS when the tide comes in: 3 damage and a shove. Watch the tide clock.' },
  '~': { name: 'Tide pool',       cost: 2, def: 0, hit: -10, note: 'Slow to wade (2 move) but splashing water spoils aim: -10% to be hit.' },
  'c': { name: 'Kelp cover',      cost: 1, def: 2, hit: -20, note: 'Cover: soak 2 damage, -20% to be hit. Harpoons pierce it.' },
  '^': { name: 'High rock',       cost: 2, def: 1, hit: -10, note: 'High ground: +1 attack range, soak 1, -10% to be hit. Costs 2 move.' },
  'L': { name: 'Lantern shrine',  cost: 1, def: 1, hit: 0,   note: 'Start your turn here to heal 4. The light also soaks 1 damage.' },
  '#': { name: 'Reef',            cost: 99, def: 0, hit: 0,  note: 'Impassable reef. Being shoved into it hurts.' },
  'w': { name: 'Deep water',      cost: 99, def: 0, hit: 0,  note: 'Too deep to stand in. Being shoved in hurts a lot.' },
};

// The crew. ability is the special move on a cooldown; basic is the everyday
// attack. range is [min, max] in tiles (Manhattan).
export const CREW = [
  { id: 'mara',  name: 'Captain Mara', role: 'Sword & Rally',   hp: 30, move: 4, speed: 7, def: 2,
    basic:   { name: 'Cutlass',      dmg: 9, range: [1, 1], hit: 90 },
    ability: { name: 'Rally!',       cd: 3, range: [0, 0], desc: 'Allies within 2 tiles deal +3 damage until next round.' },
    blurb: 'Front line. Her Rally turns a good round into a rout.' },
  { id: 'pip',   name: 'Pip the Netter', role: 'Net & Root',    hp: 23, move: 5, speed: 9, def: 1,
    basic:   { name: 'Net slap',     dmg: 6, range: [1, 1], hit: 95 },
    ability: { name: 'Throw net',    cd: 2, range: [1, 2], dmg: 2, hit: 90, desc: 'Root an enemy: it cannot move on its next turn. 2 damage.' },
    blurb: 'Fastest feet on the breakwater. Pins brutes where the tide can reach them.' },
  { id: 'sella', name: 'Sella', role: 'Lantern-Keeper',         hp: 22, move: 4, speed: 6, def: 1,
    basic:   { name: 'Light bolt',   dmg: 7, range: [1, 2], hit: 85 },
    ability: { name: 'Lantern mend', cd: 2, range: [1, 3], heal: 9, desc: 'Heal an ally for 9 HP, range 3.' },
    blurb: 'Keeps the crew lit and standing. Fragile — keep her behind Mara.' },
  { id: 'bram',  name: 'Bram', role: 'Harpooner',               hp: 25, move: 4, speed: 5, def: 1,
    basic:   { name: 'Harpoon',      dmg: 10, range: [2, 3], hit: 82, pierce: true },
    ability: { name: 'Barbed throw', cd: 2, range: [2, 3], dmg: 12, hit: 85, pierce: true, desc: '12 damage, ignores cover. Range 2–3, cannot hit adjacent.' },
    blurb: 'Kills from three tiles away and ignores kelp cover. Useless up close.' },
  { id: 'juno',  name: 'Juno', role: 'Tide-Caller',             hp: 23, move: 5, speed: 8, def: 1,
    basic:   { name: 'Splash',       dmg: 6, range: [1, 2], hit: 90 },
    ability: { name: 'Call the wave', cd: 3, range: [1, 2], dmg: 3, hit: 95, push: 2, desc: 'Shove an enemy 2 tiles away. Into reef or deep water: +5 damage.' },
    blurb: 'The tide is her weapon. Shove things into reef, water, or the flood line.' },
];

export const FOES = {
  crab:  { name: 'Crab Brute',    role: 'Melee bruiser',  hp: 20, move: 3, speed: 4, def: 2,
           basic: { name: 'Claw crush', dmg: 8, range: [1, 1], hit: 82 },
           blurb: 'Slow, armoured, hits like a falling mast. Net it or drown it.' },
  eel:   { name: 'Eel Skirmisher', role: 'Fast melee',    hp: 14, move: 6, speed: 10, def: 0,
           basic: { name: 'Bite', dmg: 5, range: [1, 1], hit: 88 },
           blurb: 'Acts first, darts in, bites the softest target it can reach.' },
  gull:  { name: 'Gull Sniper',   role: 'Ranged',         hp: 14, move: 4, speed: 6, def: 0,
           basic: { name: 'Dropped shell', dmg: 6, range: [2, 3], hit: 72 },
           blurb: 'Drops shells from range 2–3. Rush it: it cannot shoot adjacent.' },
  mother:{ name: 'Mother of Wrecks', role: 'BOSS',        hp: 56, move: 3, speed: 3, def: 2,
           basic: { name: 'Wreck slam', dmg: 11, range: [1, 1], hit: 82, splash: true },
           blurb: 'The thing that eats ships. Her slam splashes everyone beside the target.' },
};

// Three missions that end. Rows are the 10x8 board, letters per TERRAIN.
// crew/foes list [id, x, y] starting tiles.
export const MISSIONS = [
  {
    title: 'Mission 1 — The Breakwater',
    goal: 'Defeat all 6 tide-things. Keep the crew alive.',
    map: [
      'ww..cc..ww',
      'w..f..f..w',
      '..c.##.c..',
      '.f..LL..f.',
      '..~....~..',
      '.c..ff..c.',
      '..f....f..',
      'w...^^...w',
    ],
    crew: [['mara', 4, 6], ['pip', 3, 7], ['sella', 5, 7], ['bram', 6, 6], ['juno', 2, 6]],
    foes: [['eel', 2, 1], ['crab', 5, 1], ['gull', 8, 2], ['eel', 7, 3], ['crab', 3, 2], ['gull', 1, 3]],
  },
  {
    title: 'Mission 2 — The Sunken Market',
    goal: 'Defeat all 8 tide-things among the drowned stalls.',
    map: [
      'w.cc..cc.w',
      '..f.##.f..',
      '.c..~~..c.',
      '..#fLLf#..',
      '.~~....~~.',
      'c..f##f..c',
      '..c....c..',
      'w..^^^^..w',
    ],
    crew: [['mara', 4, 6], ['pip', 2, 6], ['sella', 5, 7], ['bram', 7, 6], ['juno', 3, 7]],
    foes: [['gull', 1, 1], ['crab', 4, 1], ['eel', 8, 2], ['gull', 8, 1], ['eel', 1, 4],
           ['crab', 6, 3], ['eel', 5, 2], ['crab', 2, 3]],
  },
  {
    title: 'Mission 3 — Mother of Wrecks',
    goal: 'Kill the Mother of Wrecks and her brood. This map ends the story.',
    map: [
      'ww.cccc.ww',
      'w..f##f..w',
      '..c....c..',
      '.f..ww..f.',
      '..~.ww.~..',
      '.c..LL..c.',
      '..f....f..',
      'w..^^^^..w',
    ],
    crew: [['mara', 4, 6], ['pip', 2, 7], ['sella', 5, 7], ['bram', 7, 6], ['juno', 3, 6]],
    foes: [['mother', 4, 1], ['crab', 2, 2], ['crab', 7, 2], ['gull', 1, 1],
           ['gull', 8, 1], ['eel', 3, 3], ['eel', 6, 3]],
  },
];

// Offered between missions; pick one, it lasts the rest of the run.
export const RELICS = [
  { id: 'compass', name: 'Brass Compass',  desc: 'Every crew member moves +1 tile.' },
  { id: 'salt',    name: 'Salt Charm',     desc: 'Every crew attack deals +2 damage.' },
  { id: 'oil',     name: "Keeper's Oil",   desc: 'Crew heal 3 HP at the start of each round.' },
];
