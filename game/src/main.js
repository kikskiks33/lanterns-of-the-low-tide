// Input, pacing and sound. The engine decides what is legal; this file
// turns clicks and keys into engine calls, gives enemies their moment on
// stage, and stages the four screenshot scenes (?shot=1..4) out of real
// game states so the pictures are honest renders of play.

import { newRun, startMission, current, reachable, inRange, doAttack, doAbility,
         endActivation, aiTakeTurn, unitAt, say, checkEnd } from './engine.js';
import { draw, BOARD } from './render.js';
import { RELICS } from './data.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);

let state = newRun(seed);
startMission(state, 0);
state.phase = 'title';

const ui = {
  mode: 'move', inspect: null, hover: null, cursor: { x: 4, y: 6 },
  reach: new Map(), moved: false, undoPos: null, forecast: null,
  nextHint: '', frozen: false, muted: false,
};
let aiAt = 0;

// --- tiny WebAudio blips; no audio files, nothing to load -----------------
let audio = null;
function beep(freq, dur = 0.09, type = 'sine', gain = 0.05) {
  if (ui.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  } catch { /* sound is decoration; never break the game for it */ }
}
const sfx = {
  move: () => beep(330, .07, 'triangle'),
  hit: () => { beep(160, .12, 'square', .06); beep(90, .16, 'sawtooth', .04); },
  miss: () => beep(520, .1, 'sine', .03),
  heal: () => { beep(660, .12); setTimeout(() => beep(880, .14), 90); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, .22), i * 130)),
  lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => beep(f, .3), i * 180)),
};

function refresh() {
  const cur = current(state);
  ui.reach = cur && cur.side === 'crew' && state.phase === 'play' ? reachable(state, cur) : new Map();
  if (cur && ui.inspect == null) ui.inspect = cur.uid;
  if (cur) ui.cursor = { x: cur.x, y: cur.y };
  ui.nextHint = !cur ? ''
    : ui.forecast ? 'check the forecast, then ✔ DO IT or ✖ Back'
    : ui.mode === 'attack' ? cur.name + ': click a red-outlined enemy to preview the hit'
    : ui.mode === 'ability' ? cur.name + ': click a purple-outlined target for ' + cur.ability.name
    : ui.moved ? cur.name + ' moved — now Attack [1], Ability [2], or End turn [Space]'
    : cur.name + ': click a blue tile to move, or Attack [1] from here';
}

function afterAction() {
  ui.mode = 'move'; ui.moved = false; ui.undoPos = null; ui.forecast = null;
  const wasPhase = state.phase;
  endActivation(state);
  const cur = current(state);
  ui.inspect = cur ? cur.uid : null;
  if (state.phase === 'won') sfx.win();
  if (state.phase === 'lost') sfx.lose();
  if (wasPhase === 'play' && state.phase === 'relic') sfx.win();
  aiAt = performance.now() + 700;
  refresh();
}

function tileClick(x, y) {
  if (state.phase !== 'play' || ui.forecast) return;
  const cur = current(state);
  if (!cur || cur.side !== 'crew') return;
  const clicked = unitAt(state, x, y);
  if (clicked) ui.inspect = clicked.uid;

  if (ui.mode === 'ability') {
    const ab = cur.ability;
    if (cur.kind === 'sella' && clicked && clicked.side === 'crew' && inRange(state, cur, ab, clicked)) {
      doAbility(state, cur, clicked); sfx.heal(); afterAction();
    } else if (clicked && clicked.side === 'foe' && inRange(state, cur, ab, clicked)) {
      ui.forecast = { kind: 'ability', target: clicked.uid }; refresh();
    } else { ui.mode = 'move'; refresh(); }
    return;
  }
  if (ui.mode === 'attack') {
    if (clicked && clicked.side === 'foe' && inRange(state, cur, cur.basic, clicked)) {
      ui.forecast = { kind: 'attack', target: clicked.uid }; refresh();
    } else { ui.mode = 'move'; refresh(); }
    return;
  }
  // move mode: an enemy in range is an attack preview, a blue tile is a move
  if (clicked && clicked.side === 'foe' && inRange(state, cur, cur.basic, clicked)) {
    ui.forecast = { kind: 'attack', target: clicked.uid }; refresh(); return;
  }
  const spot = ui.reach.get(x + ',' + y);
  if (!ui.moved && spot && spot.cost > 0 && !clicked) {
    ui.undoPos = { x: cur.x, y: cur.y };
    cur.x = x; cur.y = y; ui.moved = true;
    say(state, cur.name + ' moves to (' + (x + 1) + ',' + (y + 1) + ').');
    sfx.move(); refresh();
  }
}

function pressButton(id) {
  const cur = current(state);
  if (id === 'begin') { state.phase = 'play'; ui.inspect = cur?.uid; refresh(); return; }
  if (id === 'restart') {
    state = newRun(seed); startMission(state, 0);
    ui.inspect = current(state)?.uid; ui.mode = 'move'; ui.forecast = null; refresh(); return;
  }
  if (id.startsWith('relic-')) {
    const relic = RELICS.find(r => 'relic-' + r.id === id);
    state.relics.push(relic.id);
    for (const k of Object.keys(state.crewHp)) state.crewHp[k] += 6;
    say(state, 'Relic chosen: ' + relic.name + ' — ' + relic.desc, 'good');
    startMission(state, state.missionIdx + 1);
    ui.inspect = current(state)?.uid; ui.mode = 'move'; refresh(); return;
  }
  if (!cur || cur.side !== 'crew' || state.phase !== 'play') return;
  if (id === 'attack') { ui.mode = ui.mode === 'attack' ? 'move' : 'attack'; refresh(); }
  if (id === 'ability') {
    if (cur.kind === 'mara') { doAbility(state, cur, null); sfx.heal(); afterAction(); }
    else { ui.mode = ui.mode === 'ability' ? 'move' : 'ability'; refresh(); }
  }
  if (id === 'undo' && ui.moved && ui.undoPos) {
    cur.x = ui.undoPos.x; cur.y = ui.undoPos.y; ui.moved = false; ui.undoPos = null;
    say(state, cur.name + ' steps back.'); refresh();
  }
  if (id === 'wait') { say(state, cur.name + ' waits, lantern raised.'); afterAction(); }
  if (id === 'cancel') { ui.forecast = null; refresh(); }
  if (id === 'confirm' && ui.forecast) {
    const target = state.units.find(u => u.uid === ui.forecast.target);
    const before = target.hp;
    if (ui.forecast.kind === 'attack') doAttack(state, cur, target);
    else doAbility(state, cur, target);
    if (target.hp < before) sfx.hit(); else sfx.miss();
    afterAction();
  }
}

canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * 1280 / r.width, my = (e.clientY - r.top) * 800 / r.height;
  const x = Math.floor((mx - BOARD.x) / BOARD.t), y = Math.floor((my - BOARD.y) / BOARD.t);
  ui.hover = x >= 0 && x < 10 && y >= 0 && y < 8 ? { x, y } : null;
  canvas.style.cursor = (ui.buttons || []).some(b => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h)
    ? 'pointer' : 'default';
});
canvas.addEventListener('click', e => {
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * 1280 / r.width, my = (e.clientY - r.top) * 800 / r.height;
  const btn = (ui.buttons || []).find(b => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
  if (btn) { pressButton(btn.id); return; }
  const x = Math.floor((mx - BOARD.x) / BOARD.t), y = Math.floor((my - BOARD.y) / BOARD.t);
  if (x >= 0 && x < 10 && y >= 0 && y < 8) tileClick(x, y);
});

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'm') { ui.muted = !ui.muted; return; }
  if (state.phase === 'title' && (k === 'enter' || k === ' ')) { pressButton('begin'); return; }
  if (k === 'tab') {
    e.preventDefault();
    const aliveUnits = state.units.filter(u => u.alive);
    const i = aliveUnits.findIndex(u => u.uid === ui.inspect);
    const next = aliveUnits[(i + 1) % aliveUnits.length];
    if (next) { ui.inspect = next.uid; ui.cursor = { x: next.x, y: next.y }; }
    return;
  }
  const moves = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
                  arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
  if (moves[k]) {
    e.preventDefault();
    ui.cursor = { x: Math.max(0, Math.min(9, ui.cursor.x + moves[k][0])),
                  y: Math.max(0, Math.min(7, ui.cursor.y + moves[k][1])) };
    const u = unitAt(state, ui.cursor.x, ui.cursor.y);
    if (u) ui.inspect = u.uid;
    return;
  }
  if (k === 'enter') { if (ui.forecast) pressButton('confirm'); else tileClick(ui.cursor.x, ui.cursor.y); }
  if (k === 'escape') { if (ui.forecast) pressButton('cancel'); else { ui.mode = 'move'; refresh(); } }
  if (k === '1') pressButton('attack');
  if (k === '2') pressButton('ability');
  if (k === ' ') { e.preventDefault(); pressButton('wait'); }
});

// --- screenshot staging: real states, arranged to teach the game ---------
function place(kind, x, y, hp, nth = 0) {
  const u = state.units.filter(u => u.kind === kind)[nth];
  if (!u) return null;
  u.x = x; u.y = y; u.dx = x; u.dy = y;
  if (hp != null) u.hp = hp;
  return u;
}
function setTurn(kind) {
  const u = state.units.find(u => u.kind === kind);
  const i = state.order.indexOf(u.uid);
  if (i >= 0) state.turnIdx = i;
  ui.inspect = u.uid;
  return u;
}
function stageShot(n) {
  ui.frozen = true;
  if (n === 1) { // cover: mid-battle, Mara to move, blue moves + red range
    startMission(state, 0);
    place('mara', 4, 4, 22); place('pip', 3, 5, 20); place('sella', 5, 6, 17);
    place('bram', 6, 5, 22); place('juno', 2, 4, 18);
    place('eel', 3, 3, 9, 0); place('crab', 5, 3, 16, 0); place('gull', 7, 2, 14, 0);
    place('eel', 7, 4, 14, 1); place('crab', 2, 2, 20, 1); place('gull', 1, 3, 11, 1);
    state.round = 2;
    say(state, 'Pip nets the Eel Skirmisher — rooted where the flood will find it.', 'good');
    say(state, 'Crab Brute crushes Mara for 4. Kelp cover soaked the rest.', 'bad');
    setTurn('mara'); ui.mode = 'move';
  } else if (n === 2) { // forecast: Bram's harpoon vs a gull in kelp cover
    startMission(state, 0);
    place('bram', 5, 5, 22); place('mara', 4, 4, 24); place('pip', 3, 5, 20);
    place('sella', 5, 7, 19); place('juno', 2, 5, 20);
    place('gull', 7, 5, 14, 0); place('crab', 5, 2, 20, 0); place('eel', 3, 3, 14, 0);
    place('eel', 8, 4, 14, 1); place('crab', 2, 2, 20, 1); place('gull', 1, 3, 14, 1);
    state.map = state.map.map((row, y) => y === 5 ? row.slice(0, 7) + 'c' + row.slice(8) : row);
    setTurn('bram'); ui.mode = 'attack';
    const gull = state.units.filter(u => u.kind === 'gull')[0];
    ui.forecast = { kind: 'attack', target: gull.uid };
    say(state, 'Bram lines up the harpoon — cover does not stop a harpoon.', 'good');
  } else if (n === 3) { // the flood: mission 2, tide in, Juno about to shove
    startMission(state, 1);
    state.round = 4; // flooded phase of the tide clock
    place('juno', 4, 4, 20); place('mara', 3, 5, 20); place('pip', 2, 6, 16);
    place('sella', 5, 6, 19); place('bram', 7, 5, 18);
    place('crab', 5, 4, 13, 0); place('eel', 6, 3, 8, 0); place('gull', 8, 2, 14, 0);
    place('gull', 1, 2, 14, 1); place('eel', 1, 4, 14, 1); place('crab', 6, 6, 20, 1);
    place('eel', 8, 5, 14, 2); place('crab', 2, 3, 18, 2);
    say(state, 'THE TIDE COMES IN. Low sand is now deep water.', 'warn');
    say(state, 'Eel Skirmisher is caught by the flood: 3 damage and shoved to dry ground.', 'bad');
    setTurn('juno'); ui.mode = 'ability';
  } else if (n === 4) { // boss: Mother of Wrecks surrounded, rally up
    startMission(state, 2);
    state.round = 5;
    place('mother', 6, 3, 21); place('mara', 6, 4, 15); place('pip', 5, 2, 12);
    place('juno', 5, 5, 14); place('sella', 4, 6, 16); place('bram', 7, 4, 22);
    place('crab', 2, 2, 10, 0); place('crab', 7, 2, 20, 1);
    place('gull', 1, 1, 14, 0); place('gull', 8, 1, 6, 1);
    place('eel', 2, 5, 7, 0); place('eel', 8, 5, 14, 1);
    for (const u of state.units.filter(u => u.side === 'crew')) u.rally = 3;
    const crab = state.units.filter(u => u.kind === 'crab')[0];
    crab.rooted = true;
    say(state, 'Mara rallies the crew — 5 allies deal +3 damage until next round.', 'good');
    say(state, 'Mother of Wrecks slams Mara for 7 — the splash catches Juno for 5.', 'bad');
    setTurn('mara'); ui.mode = 'attack';
    const mother = state.units.find(u => u.kind === 'mother');
    ui.forecast = { kind: 'attack', target: mother.uid };
  }
  state.phase = 'play';
  refresh();
}

const shot = Number(params.get('shot') || 0);
if (shot >= 1 && shot <= 4) stageShot(shot); else refresh();

// Exposed for the headless play-test; harmless in the browser. stepEnemy
// runs one enemy activation immediately instead of waiting for the pacing
// timer, so a test can drive a whole round without a real clock.
window.__game = {
  get state() { return state; }, ui, pressButton, tileClick, refresh,
  stepEnemy() {
    const cur = current(state);
    if (state.phase === 'play' && cur && cur.side === 'foe') {
      aiTakeTurn(state, cur); checkEnd(state); afterAction(); return true;
    }
    return false;
  },
};

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // Ease drawn positions toward grid positions; decay flashes and lunges.
  for (const u of state.units) {
    u.dx += (u.x - u.dx) * Math.min(1, dt * 9);
    u.dy += (u.y - u.dy) * Math.min(1, dt * 9);
    u.flash = Math.max(0, u.flash - dt * 3);
    u.lunge = Math.max(0, u.lunge - dt * 3.2);
  }
  for (const f of state.floaters) f.t += dt;
  for (const p of state.particles) p.t += dt;
  state.floaters = state.floaters.filter(f => f.t < 1.3);
  state.particles = state.particles.filter(p => p.t < p.life);

  // Enemies act one at a time, with a beat so the player can follow.
  const cur = current(state);
  if (!ui.frozen && state.phase === 'play' && cur && cur.side === 'foe' && now >= aiAt) {
    aiTakeTurn(state, cur);
    checkEnd(state);
    afterAction();
  }
  draw(ctx, state, ui, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
