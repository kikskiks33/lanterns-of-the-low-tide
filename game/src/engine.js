// The rules of the game: movement, combat forecasts, the tide clock, enemy
// thinking, and whose turn it is. No drawing happens in here — render.js
// reads the state this file mutates, and main.js feeds it clicks and keys.

import { TERRAIN, CREW, FOES, MISSIONS } from './data.js';

export const W = 10, H = 8;
export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Small seeded RNG so a run (and every screenshot) is reproducible.
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newRun(seed = 7) {
  return {
    seed, rng: makeRng(seed), missionIdx: 0, phase: 'title',
    units: [], map: [], round: 1, order: [], turnIdx: 0,
    log: [], floaters: [], particles: [], relics: [],
    crewHp: {}, kills: 0, shotsFired: 0,
  };
}

function spawn(state, side, kind, x, y) {
  const base = side === 'crew' ? CREW.find(c => c.id === kind) : FOES[kind];
  const u = {
    uid: side + '-' + kind + '-' + x + '-' + y, side, kind,
    name: base.name, role: base.role, blurb: base.blurb,
    x, y, dx: x, dy: y, // dx/dy are the drawn position, eased toward x/y
    maxHp: base.hp, hp: base.hp, move: base.move, speed: base.speed, def: base.def,
    basic: base.basic, ability: base.ability || null,
    cd: 0, rooted: false, rally: 0, alive: true, flash: 0, lunge: 0, lungeDir: [0, 0],
  };
  if (side === 'crew' && state.crewHp[kind] != null) u.hp = Math.min(u.maxHp, state.crewHp[kind]);
  if (side === 'crew' && state.relics.includes('compass')) u.move += 1;
  state.units.push(u);
  return u;
}

export function startMission(state, idx) {
  const m = MISSIONS[idx];
  state.missionIdx = idx;
  state.map = m.map;
  state.units = [];
  state.round = 1;
  state.phase = 'play';
  for (const [id, x, y] of m.crew) spawn(state, 'crew', id, x, y);
  for (const [id, x, y] of m.foes) spawn(state, 'foe', id, x, y);
  say(state, m.title + ' — ' + m.goal);
  beginRound(state, true);
}

export function say(state, text, tone = '') {
  state.log.push({ text, tone });
  if (state.log.length > 40) state.log.shift();
}

export function tileAt(state, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return '#';
  return state.map[y][x];
}
export const terrainAt = (state, x, y) => TERRAIN[tileAt(state, x, y)];
export const unitAt = (state, x, y) => state.units.find(u => u.alive && u.x === x && u.y === y);
export const alive = (state, side) => state.units.filter(u => u.alive && u.side === side);
export const current = state => state.units.find(u => u.uid === state.order[state.turnIdx]);

// The tide runs on a 6-round clock: two dry rounds, a warning round, two
// flooded rounds, one receding. Low sand ('f') is the flood line.
export function tideInfo(round) {
  const p = (round - 1) % 6;
  if (p <= 1) return { phase: p, flooded: false, warn: false, label: 'Tide out — low sand is safe', next: 2 - p };
  if (p === 2) return { phase: p, flooded: false, warn: true, label: 'TIDE COMING — low sand floods next round!', next: 1 };
  if (p <= 4) return { phase: p, flooded: true, warn: false, label: 'FLOODED — low sand is deep water', next: 5 - p };
  return { phase: p, flooded: false, warn: false, label: 'Tide receding — low sand is safe again', next: 3 };
}
export const isFlooded = (state, x, y) => tileAt(state, x, y) === 'f' && tideInfo(state.round).flooded;

function enterCost(state, x, y) {
  if (isFlooded(state, x, y)) return 99;
  return terrainAt(state, x, y).cost;
}

// Breadth-first over movement costs; returns every tile the unit can end on,
// with the cost and the path (for the little cost numbers on the blue tiles).
export function reachable(state, unit) {
  const out = new Map();
  if (unit.rooted) { out.set(key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [] }); return out; }
  const best = new Map([[key(unit.x, unit.y), 0]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0, path: [] }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y))) continue;
    out.set(key(cur.x, cur.y), cur);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const c = enterCost(state, nx, ny);
      if (c >= 99) continue;
      const blocker = unitAt(state, nx, ny);
      if (blocker && blocker !== unit) continue;
      const total = cur.cost + c;
      if (total > unit.move) continue;
      if (best.has(key(nx, ny)) && best.get(key(nx, ny)) <= total) continue;
      best.set(key(nx, ny), total);
      queue.push({ x: nx, y: ny, cost: total, path: [...cur.path, [nx, ny]] });
    }
  }
  return out;
}

// Attack range from a tile, remembering high rock stretches it by one.
export function rangeOf(state, unit, weapon, from = unit) {
  const bonus = tileAt(state, from.x, from.y) === '^' ? 1 : 0;
  return [weapon.range[0], weapon.range[1] + bonus];
}
export function inRange(state, unit, weapon, target, from = unit) {
  const [lo, hi] = rangeOf(state, unit, weapon, from);
  const d = Math.abs(from.x - target.x) + Math.abs(from.y - target.y);
  return d >= lo && d <= hi;
}

// The forecast panel and the real resolution share this math, so what the
// player is promised is what the dice then argue about.
export function forecast(state, attacker, defender, weapon) {
  const ground = terrainAt(state, defender.x, defender.y);
  const pierce = !!weapon.pierce;
  let hit = weapon.hit + (pierce ? 0 : ground.hit);
  if (tileAt(state, attacker.x, attacker.y) === '^') hit += 5;
  hit = Math.max(30, Math.min(98, hit));
  const bonus = (attacker.rally || 0) + (attacker.side === 'crew' && state.relics.includes('salt') ? 2 : 0);
  const soak = defender.def + (pierce ? 0 : ground.def);
  const dmg = Math.max(1, weapon.dmg + bonus - soak);
  let counter = null;
  if (weapon === attacker.basic && defender.alive && inRange(state, defender, defender.basic, attacker)) {
    const cGround = terrainAt(state, attacker.x, attacker.y);
    counter = {
      hit: Math.max(25, Math.min(95, defender.basic.hit - 10 + (defender.basic.pierce ? 0 : cGround.hit))),
      dmg: Math.max(1, Math.round(defender.basic.dmg * 0.6) - attacker.def - (defender.basic.pierce ? 0 : cGround.def)),
    };
  }
  return { hit, dmg, critDmg: Math.round(dmg * 1.5), counter, groundName: ground.name,
           coverNote: pierce ? 'harpoon pierces cover' : ground.def || ground.hit ? ground.name + ' protects the target' : 'open ground' };
}

function floater(state, x, y, text, color) {
  state.floaters.push({ x, y, text, color, t: 0 });
}
function burst(state, x, y, color, n = 10) {
  for (let i = 0; i < n; i++) {
    state.particles.push({ x, y, vx: (state.rng() - 0.5) * 3.2, vy: -state.rng() * 2.6 - 0.4,
                           t: 0, life: 0.5 + state.rng() * 0.4, color });
  }
}

export function hurt(state, unit, amount, why) {
  unit.hp -= amount;
  unit.flash = 1;
  floater(state, unit.x, unit.y, '-' + amount, '#ffdf6b');
  burst(state, unit.x, unit.y, unit.side === 'crew' ? '#ffd166' : '#ff7b6b', 8);
  if (unit.hp <= 0 && unit.alive) {
    unit.alive = false;
    if (unit.side === 'foe') state.kills++;
    say(state, unit.name + ' goes down' + (why ? ' (' + why + ')' : '') + '.', unit.side === 'crew' ? 'bad' : 'good');
    floater(state, unit.x, unit.y, 'DOWN', '#ffffff');
    burst(state, unit.x, unit.y, '#ffffff', 18);
  }
}

function resolveHit(state, attacker, defender, weapon, label) {
  const f = forecast(state, attacker, defender, weapon);
  state.shotsFired++;
  attacker.lunge = 1;
  attacker.lungeDir = [Math.sign(defender.x - attacker.x), Math.sign(defender.y - attacker.y)];
  if (state.rng() * 100 >= f.hit) {
    const why = f.coverNote.includes('protects') ? 'the ' + f.groundName.toLowerCase() + ' spoiled the shot'
      : tileAt(state, defender.x, defender.y) === '~' ? 'splashing pool water hid the target'
      : defender.name + ' dodged';
    say(state, attacker.name + "'s " + label + ' missed ' + defender.name + ' — ' + why + ' (' + f.hit + '% to hit).');
    floater(state, defender.x, defender.y, 'MISS', '#bfe3ff');
    return { hit: false, forecast: f };
  }
  const crit = state.rng() < 0.1;
  const dmg = crit ? f.critDmg : f.dmg;
  say(state, attacker.name + ' hits ' + defender.name + ' with ' + label + ' for ' + dmg + (crit ? ' — CRITICAL!' : '') + '.',
      attacker.side === 'crew' ? 'good' : 'bad');
  hurt(state, defender, dmg, label);
  if (weapon.splash) { // the Mother's slam catches everyone beside her target
    for (const u of state.units.filter(u => u.alive && u !== defender && u.side === defender.side && dist(u, defender) === 1)) {
      say(state, 'The slam splashes ' + u.name + ' for 5.');
      hurt(state, u, 5, 'splash');
    }
  }
  return { hit: true, crit, forecast: f };
}

// A basic attack, plus the defender's counter if it survives in range.
export function doAttack(state, attacker, defender) {
  const r = resolveHit(state, attacker, defender, attacker.basic, attacker.basic.name);
  if (defender.alive && r.forecast.counter) {
    const c = r.forecast.counter;
    defender.lunge = 1;
    defender.lungeDir = [Math.sign(attacker.x - defender.x), Math.sign(attacker.y - defender.y)];
    if (state.rng() * 100 < c.hit) {
      say(state, defender.name + ' counters ' + attacker.name + ' for ' + c.dmg + '.');
      hurt(state, attacker, c.dmg, 'counter');
    } else {
      say(state, defender.name + "'s counter missed — " + attacker.name + ' slipped it.');
      floater(state, attacker.x, attacker.y, 'MISS', '#bfe3ff');
    }
  }
  checkEnd(state);
  return r;
}

export function doAbility(state, unit, target) {
  const ab = unit.ability;
  unit.cd = ab.cd;
  if (unit.kind === 'mara') { // Rally: no target, everyone close gets +3
    let n = 0;
    for (const u of alive(state, 'crew')) if (dist(u, unit) <= 2) { u.rally = 3; n++; floater(state, u.x, u.y, '+3 DMG', '#ffe9a3'); }
    say(state, 'Mara rallies the crew — ' + n + ' allies deal +3 damage until next round.', 'good');
    burst(state, unit.x, unit.y, '#ffe9a3', 16);
  } else if (unit.kind === 'sella') {
    const healed = Math.min(ab.heal, target.maxHp - target.hp);
    target.hp += healed;
    say(state, 'Sella mends ' + target.name + ' for ' + healed + ' HP.', 'good');
    floater(state, target.x, target.y, '+' + healed + ' HP', '#9dffb0');
    burst(state, target.x, target.y, '#9dffb0', 12);
  } else if (unit.kind === 'pip') {
    const r = resolveHit(state, unit, target, ab, ab.name);
    if (r.hit && target.alive) { target.rooted = true; say(state, target.name + ' is rooted in the net — no moving next turn.', 'good'); }
  } else if (unit.kind === 'juno') {
    const r = resolveHit(state, unit, target, ab, ab.name);
    if (r.hit && target.alive) pushUnit(state, target, Math.sign(target.x - unit.x), Math.sign(target.y - unit.y), ab.push);
  } else { // Bram's barbed throw is just a bigger harpoon
    resolveHit(state, unit, target, ab, ab.name);
  }
  checkEnd(state);
}

// Shove a unit tile by tile; reef, deep water and other bodies stop the
// shove and add damage — that is the whole point of Juno.
export function pushUnit(state, unit, dx, dy, tiles) {
  if (!dx && !dy) dx = 1;
  for (let i = 0; i < tiles; i++) {
    const nx = unit.x + dx, ny = unit.y + dy;
    const t = tileAt(state, nx, ny);
    if (t === '#' || t === 'w' || isFlooded(state, nx, ny) || unitAt(state, nx, ny)) {
      const bonus = t === 'w' || isFlooded(state, nx, ny) ? 5 : 4;
      say(state, unit.name + ' is slammed into ' + (t === '#' ? 'the reef' : 'deep water') + ' for +' + bonus + '.');
      hurt(state, unit, bonus, 'shove');
      return;
    }
    unit.x = nx; unit.y = ny;
  }
  say(state, unit.name + ' is shoved back to (' + (unit.x + 1) + ',' + (unit.y + 1) + ').');
}

function beginRound(state, first = false) {
  // Initiative: speed order, crew wins ties so the player usually opens.
  state.order = state.units.filter(u => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === 'crew' ? -1 : 1) || a.name.localeCompare(b.name))
    .map(u => u.uid);
  state.turnIdx = 0;
  for (const u of state.units) u.rally = 0;
  if (!first && state.relics.includes('oil')) {
    for (const u of alive(state, 'crew')) u.hp = Math.min(u.maxHp, u.hp + 3);
    say(state, "Keeper's Oil: the crew recover 3 HP.");
  }
  const tide = tideInfo(state.round);
  if (tide.warn) say(state, 'The water is rising — low sand (striped) floods next round. Move off it!', 'warn');
  if (tide.flooded && tide.phase === 3) applyFlood(state);
  startActivation(state);
}

function applyFlood(state) {
  say(state, 'THE TIDE COMES IN. Low sand is now deep water.', 'warn');
  for (const u of state.units.filter(u => u.alive && tileAt(state, u.x, u.y) === 'f')) {
    say(state, u.name + ' is caught by the flood: 3 damage and shoved to dry ground.', 'bad');
    hurt(state, u, 3, 'flood');
    if (!u.alive) continue;
    // shove to the nearest dry, empty tile (breadth-first)
    const seen = new Set([key(u.x, u.y)]), q = [[u.x, u.y]];
    let placed = false;
    while (q.length && !placed) {
      const [cx, cy] = q.shift();
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(key(nx, ny))) continue;
        seen.add(key(nx, ny));
        if (enterCost(state, nx, ny) < 99 && !unitAt(state, nx, ny)) { u.x = nx; u.y = ny; placed = true; break; }
        q.push([nx, ny]);
      }
    }
  }
}

function startActivation(state) {
  const u = current(state);
  if (!u) return;
  if (u.cd > 0) u.cd--;
  if (tileAt(state, u.x, u.y) === 'L' && u.hp < u.maxHp) {
    u.hp = Math.min(u.maxHp, u.hp + 4);
    say(state, u.name + ' rests in the lantern light: +4 HP.');
    floater(state, u.x, u.y, '+4 HP', '#9dffb0');
  }
}

export function endActivation(state) {
  const u = current(state);
  if (u) u.rooted = false; // root lasts exactly one activation
  if (state.phase !== 'play') return;
  do {
    state.turnIdx++;
    if (state.turnIdx >= state.order.length) {
      state.round++;
      say(state, '— Round ' + state.round + ' — ' + tideInfo(state.round).label + '.');
      beginRound(state);
      return;
    }
  } while (!current(state)?.alive);
  startActivation(state);
}

export function checkEnd(state) {
  if (state.phase !== 'play') return;
  if (!alive(state, 'crew').length) {
    state.phase = 'lost';
    say(state, 'The last lantern goes out. The tide keeps the breakwater.', 'bad');
  } else if (!alive(state, 'foe').length) {
    for (const u of alive(state, 'crew')) state.crewHp[u.kind] = u.hp;
    state.phase = state.missionIdx >= MISSIONS.length - 1 ? 'won' : 'relic';
    say(state, state.phase === 'won'
      ? 'The Mother of Wrecks sinks. The lanterns stay lit tonight.'
      : 'Mission clear! The crew catch their breath and pick a relic.', 'good');
  }
}

// Enemy thinking: look at every tile it could end on and every crew member
// it could hit from there; take the best expected damage, preferring kills
// and soft targets, and not standing somewhere stupid. If nothing is in
// reach, close the distance (gulls keep their shooting distance instead).
export function aiTakeTurn(state, unit) {
  const reach = reachable(state, unit);
  const targets = alive(state, 'crew');
  let best = null;
  for (const spot of reach.values()) {
    for (const t of targets) {
      if (!inRange(state, unit, unit.basic, t, spot)) continue;
      const save = { x: unit.x, y: unit.y };
      unit.x = spot.x; unit.y = spot.y;
      const f = forecast(state, unit, t, unit.basic);
      unit.x = save.x; unit.y = save.y;
      let score = f.dmg * f.hit / 100 + (f.dmg >= t.hp ? 30 : 0) + (t.maxHp - t.hp) * 0.15;
      score += terrainAt(state, spot.x, spot.y).def * 1.5 - spot.cost * 0.2;
      if (tileAt(state, spot.x, spot.y) === 'f' && tideInfo(state.round).warn) score -= 8;
      if (!best || score > best.score) best = { score, spot, target: t };
    }
  }
  if (best) {
    unit.x = best.spot.x; unit.y = best.spot.y;
    doAttack(state, unit, best.target);
    return;
  }
  // Nothing to hit: move toward the nearest crew member.
  let bestSpot = null, bestScore = -1e9;
  for (const spot of reach.values()) {
    const near = Math.min(...targets.map(t => Math.abs(spot.x - t.x) + Math.abs(spot.y - t.y)));
    let score = -near * 3 + terrainAt(state, spot.x, spot.y).def * 2 - spot.cost * 0.1;
    if (unit.kind === 'gull' && near < 2) score -= 12; // too close to shoot
    if (tileAt(state, spot.x, spot.y) === 'f' && tideInfo(state.round).warn) score -= 10;
    if (score > bestScore) { bestScore = score; bestSpot = spot; }
  }
  if (bestSpot) { unit.x = bestSpot.x; unit.y = bestSpot.y; }
  say(state, unit.name + ' closes in.');
}
