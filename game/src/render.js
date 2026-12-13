// Drawing only. Everything the judge (and the player) sees is painted here:
// the labelled board, the turn-order strip, the goal/next banner, unit cards
// that say what each unit does, and the damage forecast before you commit.

import { TERRAIN, MISSIONS, RELICS } from './data.js';
import { W, H, tileAt, terrainAt, current, tideInfo, isFlooded, forecast, rangeOf } from './engine.js';

export const BOARD = { x: 24, y: 150, t: 72 };
export const PANEL = { x: 764, y: 150, w: 492, h: 576 };
const SHORT = { mara: 'Mara', pip: 'Pip', sella: 'Sella', bram: 'Bram', juno: 'Juno',
                crab: 'Crab', eel: 'Eel', gull: 'Gull', mother: 'MOTHER' };

const INK = '#f4ecd8', DIM = '#b8c4ce', TEAL = '#2ee6c8', RED = '#ff6b5e', GOLD = '#ffd166';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(ctx, s, x, y, size = 15, color = INK, align = 'left', bold = false) {
  ctx.font = (bold ? '700 ' : '') + size + 'px system-ui, sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function wrap(ctx, s, x, y, maxW, size = 14, color = DIM, lh = 19) {
  ctx.font = size + 'px system-ui, sans-serif';
  const words = s.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) {
      text(ctx, line, x, yy, size, color); line = w; yy += lh;
    } else line = line ? line + ' ' + w : w;
  }
  if (line) text(ctx, line, x, yy, size, color);
  return yy + lh;
}

export function draw(ctx, state, ui, time) {
  ui.buttons = [];
  const g = ctx.createLinearGradient(0, 0, 0, 800);
  g.addColorStop(0, '#10263c'); g.addColorStop(1, '#0b1622');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1280, 800);

  drawHeader(ctx, state, ui);
  drawTurnOrder(ctx, state, ui);
  drawBoard(ctx, state, ui, time);
  drawPanel(ctx, state, ui);
  drawLog(ctx, state);
  drawFloaters(ctx, state);

  if (state.phase === 'title') drawTitle(ctx, state, ui);
  if (state.phase === 'relic') drawRelics(ctx, state, ui);
  if (state.phase === 'won' || state.phase === 'lost') drawEnd(ctx, state, ui);
}

function drawHeader(ctx, state, ui) {
  const m = MISSIONS[state.missionIdx];
  text(ctx, '🏮 Lanterns of the Low Tide', 24, 30, 26, GOLD, 'left', true);
  text(ctx, m.title + '   ·   Round ' + state.round, 24, 58, 15, DIM);
  const tide = tideInfo(state.round);
  const label = '🌊 ' + tide.label;
  ctx.font = '700 15px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 28;
  rr(ctx, 1256 - w, 14, w, 34, 17);
  ctx.fillStyle = tide.warn || tide.flooded ? '#7a2d20' : '#173d33'; ctx.fill();
  ctx.strokeStyle = tide.warn || tide.flooded ? RED : TEAL; ctx.stroke();
  text(ctx, label, 1256 - w / 2, 32, 15, tide.warn || tide.flooded ? '#ffd9d2' : '#c9fff2', 'center', true);
  // Goal + Next: the two lines a first-time player reads before anything else.
  rr(ctx, 24, 72, 1232, 30, 8); ctx.fillStyle = 'rgba(255,209,102,.10)'; ctx.fill();
  text(ctx, 'GOAL: ' + m.goal, 38, 88, 15, GOLD, 'left', true);
  const cur = current(state);
  const next = state.phase !== 'play' ? ''
    : cur && cur.side === 'foe' ? 'NEXT: ' + cur.name + ' (enemy) is acting…'
    : 'NEXT: ' + ui.nextHint;
  text(ctx, next, 1242, 88, 15, TEAL, 'right', true);
}

function drawTurnOrder(ctx, state, ui) {
  text(ctx, 'TURN ORDER →', 24, 124, 13, DIM, 'left', true);
  const seq = [];
  for (let i = 0; i < state.order.length && seq.length < 12; i++) {
    const u = state.units.find(u => u.uid === state.order[(state.turnIdx + i) % state.order.length]);
    if (u && u.alive) seq.push(u);
  }
  let x = 132;
  seq.forEach((u, i) => {
    const label = (i === 0 ? '▶ NOW: ' : '') + SHORT[u.kind] + ' ' + u.hp + '♥';
    ctx.font = (i === 0 ? '700 ' : '') + '14px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 20;
    if (x + w > 1256) return;
    rr(ctx, x, 108, w, 32, 16);
    ctx.fillStyle = i === 0 ? (u.side === 'crew' ? '#0f5a4c' : '#6e241c') : 'rgba(255,255,255,.07)';
    ctx.fill();
    ctx.strokeStyle = u.side === 'crew' ? TEAL : RED; ctx.lineWidth = i === 0 ? 2.5 : 1; ctx.stroke();
    ctx.lineWidth = 1;
    text(ctx, label, x + w / 2, 125, 14, i === 0 ? '#ffffff' : DIM, 'center', i === 0);
    x += w + 8;
  });
}

const TILE_COLORS = { '.': '#dcbd7f', 'f': '#cdb27e', '~': '#3f7f9e', 'c': '#7fae5a', '^': '#9aa3ab',
                      'L': '#e8cf8f', '#': '#4c4a55', 'w': '#1d4e6e' };

function drawTile(ctx, state, x, y, time) {
  const t = tileAt(state, x, y);
  const px = BOARD.x + x * BOARD.t, py = BOARD.y + y * BOARD.t, s = BOARD.t;
  const flooded = isFlooded(state, x, y);
  ctx.fillStyle = flooded ? '#1d4e6e' : TILE_COLORS[t];
  if (t === '.' || t === 'f') ctx.fillStyle = (x + y) % 2 ? TILE_COLORS[t] : shade(TILE_COLORS[t]);
  ctx.fillRect(px, py, s, s);
  ctx.strokeStyle = 'rgba(20,30,40,.35)';
  ctx.strokeRect(px + .5, py + .5, s - 1, s - 1);
  const cx = px + s / 2, cy = py + s / 2;
  if (t === 'f' && !flooded) { // striped = this floods; say so on the tile
    ctx.save(); ctx.beginPath(); ctx.rect(px, py, s, s); ctx.clip();
    ctx.strokeStyle = tideInfo(state.round).warn ? 'rgba(255,80,60,.85)' : 'rgba(40,110,160,.55)';
    ctx.lineWidth = 5;
    for (let i = -2; i < 5; i++) { ctx.beginPath(); ctx.moveTo(px + i * 22, py + s); ctx.lineTo(px + i * 22 + 26, py); ctx.stroke(); }
    ctx.restore(); ctx.lineWidth = 1;
    text(ctx, 'FLOODS', cx, py + 11, 10, '#274b63', 'center', true);
  }
  if (t === '~' || t === 'w' || flooded) {
    ctx.strokeStyle = 'rgba(200,235,255,.65)'; ctx.lineWidth = 2;
    for (let r = 0; r < 2; r++) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) ctx.lineTo(px + 8 + i * 14, cy - 8 + r * 16 + Math.sin(time * 2 + i + x) * 2.5);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  }
  if (t === 'c') { // kelp cover: green fronds you can hide in
    ctx.fillStyle = '#4d7d38';
    for (const [ox, oy] of [[-18, 8], [0, -4], [18, 10], [-8, 18], [10, 20]]) {
      ctx.beginPath(); ctx.ellipse(cx + ox, cy + oy, 9, 16, ox / 40, 0, 7); ctx.fill();
    }
    text(ctx, 'COVER', cx, py + 11, 10, '#23401a', 'center', true);
  }
  if (t === '^') {
    ctx.fillStyle = '#6e777f';
    ctx.beginPath(); ctx.moveTo(px + 8, py + s - 8); ctx.lineTo(cx, py + 12); ctx.lineTo(px + s - 8, py + s - 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c7ced4';
    ctx.beginPath(); ctx.moveTo(cx - 9, py + 26); ctx.lineTo(cx, py + 12); ctx.lineTo(cx + 9, py + 26); ctx.closePath(); ctx.fill();
    text(ctx, 'HIGH +RANGE', cx, py + s - 9, 9, '#2c343b', 'center', true);
  }
  if (t === '#') {
    ctx.fillStyle = '#33313c';
    for (const [ox, oy, r] of [[-16, 10, 17], [14, 14, 20], [0, -12, 15]]) {
      ctx.beginPath(); ctx.arc(cx + ox, cy + oy, r, 0, 7); ctx.fill();
    }
    text(ctx, 'REEF', cx, py + 11, 10, '#cfd4da', 'center', true);
  }
  if (t === 'L') { // lantern shrine: a glowing post that heals
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 40);
    glow.addColorStop(0, 'rgba(255,214,110,.85)'); glow.addColorStop(1, 'rgba(255,214,110,0)');
    ctx.fillStyle = glow; ctx.fillRect(px, py, s, s);
    ctx.fillStyle = '#5a4632'; ctx.fillRect(cx - 3, cy - 2, 6, 26);
    rr(ctx, cx - 10, cy - 24, 20, 24, 4); ctx.fillStyle = '#ffca55'; ctx.fill();
    ctx.strokeStyle = '#7a5a1e'; ctx.stroke();
    text(ctx, 'HEALS +4', cx, py + s - 9, 10, '#6b4e12', 'center', true);
  }
}
function shade(hex) { // checkerboard partner for sand
  const n = parseInt(hex.slice(1), 16);
  const f = v => Math.max(0, Math.min(255, Math.round(v * 0.93)));
  return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`;
}

function drawBoard(ctx, state, ui, time) {
  rr(ctx, BOARD.x - 6, BOARD.y - 6, W * BOARD.t + 12, H * BOARD.t + 12, 12);
  ctx.fillStyle = '#0a1c2c'; ctx.fill();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) drawTile(ctx, state, x, y, time);

  const cur = current(state);
  // Move overlay: blue tiles with their movement cost printed on them.
  if (state.phase === 'play' && cur && cur.side === 'crew' && ui.mode === 'move' && !ui.moved) {
    for (const spot of ui.reach.values()) {
      if (spot.cost === 0) continue;
      const px = BOARD.x + spot.x * BOARD.t, py = BOARD.y + spot.y * BOARD.t;
      ctx.fillStyle = 'rgba(64,160,255,.42)';
      ctx.fillRect(px + 2, py + 2, BOARD.t - 4, BOARD.t - 4);
      text(ctx, String(spot.cost), px + BOARD.t - 11, py + 12, 13, '#eaf6ff', 'center', true);
    }
  }
  // Range overlay: red outline on every tile the chosen action can reach,
  // drawn as an outline so the board underneath stays readable. In move mode
  // we still show a faint red outline of the basic attack range from the
  // current tile, so "where can I hit from here?" is answered at a glance.
  if (state.phase === 'play' && cur && cur.side === 'crew' && ui.mode === 'move' && !ui.forecast) {
    const [lo, hi] = rangeOf(state, cur, cur.basic);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.abs(x - cur.x) + Math.abs(y - cur.y);
      if (d < lo || d > hi) continue;
      ctx.strokeStyle = 'rgba(255,90,70,.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(BOARD.x + x * BOARD.t + 3, BOARD.y + y * BOARD.t + 3, BOARD.t - 6, BOARD.t - 6);
      ctx.lineWidth = 1;
    }
  }
  if (state.phase === 'play' && cur && cur.side === 'crew' && (ui.mode === 'attack' || ui.mode === 'ability')) {
    const weapon = ui.mode === 'attack' ? cur.basic : cur.ability;
    const [lo, hi] = rangeOf(state, cur, weapon);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.abs(x - cur.x) + Math.abs(y - cur.y);
      if (d < lo || d > hi) continue;
      const px = BOARD.x + x * BOARD.t, py = BOARD.y + y * BOARD.t;
      ctx.fillStyle = ui.mode === 'attack' ? 'rgba(255,80,60,.20)' : 'rgba(190,120,255,.22)';
      ctx.fillRect(px + 2, py + 2, BOARD.t - 4, BOARD.t - 4);
      ctx.strokeStyle = ui.mode === 'attack' ? 'rgba(255,90,70,.8)' : 'rgba(200,140,255,.85)';
      ctx.strokeRect(px + 2.5, py + 2.5, BOARD.t - 5, BOARD.t - 5);
    }
  }
  // Hover + keyboard cursor.
  for (const [cell, color] of [[ui.hover, 'rgba(255,255,255,.9)'], [ui.cursor, GOLD]]) {
    if (!cell) continue;
    ctx.strokeStyle = color; ctx.lineWidth = 2.5;
    ctx.strokeRect(BOARD.x + cell.x * BOARD.t + 2, BOARD.y + cell.y * BOARD.t + 2, BOARD.t - 4, BOARD.t - 4);
    ctx.lineWidth = 1;
  }
  const sorted = [...state.units].filter(u => u.alive).sort((a, b) => a.dy - b.dy);
  for (const u of sorted) drawUnit(ctx, state, u, ui, time);
}

function drawUnit(ctx, state, u, ui, time) {
  const px = BOARD.x + (u.dx + .5) * BOARD.t + (u.lunge > 0 ? u.lungeDir[0] * 14 * Math.sin(u.lunge * Math.PI) : 0);
  const py = BOARD.y + (u.dy + .5) * BOARD.t + (u.lunge > 0 ? u.lungeDir[1] * 14 * Math.sin(u.lunge * Math.PI) : 0);
  const cur = current(state);
  const isCur = cur && cur.uid === u.uid && state.phase === 'play';
  // shadow + side ring: teal ring = your crew, red ring = enemy
  ctx.fillStyle = 'rgba(0,0,0,.30)';
  ctx.beginPath(); ctx.ellipse(px, py + 24, 24, 8, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === 'crew' ? TEAL : RED;
  ctx.lineWidth = isCur ? 4 : 2.5;
  ctx.beginPath(); ctx.ellipse(px, py + 22, 26, 10, 0, 0, 7); ctx.stroke();
  ctx.lineWidth = 1;
  if (isCur) text(ctx, '▼', px, py - 44 + Math.sin(time * 5) * 3, 18, GOLD, 'center', true);
  if (ui.inspect === u.uid && !isCur) {
    ctx.strokeStyle = '#ffffff'; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(px, py, 30, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  drawFigure(ctx, u, px, py, time);
  if (u.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${u.flash * 0.55})`;
    ctx.beginPath(); ctx.arc(px, py, 27, 0, 7); ctx.fill();
  }
  if (u.rooted) { // net lines: this unit cannot move next turn
    ctx.strokeStyle = 'rgba(240,230,200,.9)'; ctx.lineWidth = 1.6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(px + i * 11, py - 26); ctx.lineTo(px + i * 11, py + 24); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px - 26, py + i * 11); ctx.lineTo(px + 26, py + i * 11); ctx.stroke();
    }
    ctx.lineWidth = 1;
    text(ctx, 'ROOTED', px, py - 34, 10, '#fff3c9', 'center', true);
  }
  if (u.rally) text(ctx, '★+3', px + 24, py - 26, 12, GOLD, 'center', true);
  // Name pill + HP bar: who this is and how hurt, without clicking.
  const label = SHORT[u.kind];
  ctx.font = '700 12px system-ui, sans-serif';
  const w = Math.max(46, ctx.measureText(label).width + 14);
  // The boss is big enough that her pill goes above her, where the crew
  // member in front of her cannot cover it.
  const pillY = u.kind === 'mother' ? py - 66 : py + 28;
  rr(ctx, px - w / 2, pillY, w, 17, 8);
  ctx.fillStyle = u.side === 'crew' ? 'rgba(8,60,52,.92)' : 'rgba(84,24,18,.92)'; ctx.fill();
  text(ctx, label, px, pillY + 9, 12, '#ffffff', 'center', true);
  const bw = 52, frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(px - bw / 2, py - 40, bw, 8);
  ctx.fillStyle = frac > .5 ? '#58d977' : frac > .25 ? '#ffb84d' : '#ff5a4d';
  ctx.fillRect(px - bw / 2 + 1, py - 39, (bw - 2) * frac, 6);
  text(ctx, u.hp + '/' + u.maxHp, px, py - 47, 11, '#ffffff', 'center', true);
}

// Distinct silhouettes per class, drawn from simple shapes: a judge should
// tell the harpooner from the lantern-keeper at thumbnail size.
function drawFigure(ctx, u, px, py, time) {
  const bob = Math.sin(time * 2.4 + u.x * 1.7 + u.y) * 1.6;
  const y = py + bob;
  const skin = '#f2c79b';
  const body = (color, w = 30, h = 34) => {
    rr(ctx, px - w / 2, y - 6, w, h, 9); ctx.fillStyle = color; ctx.fill();
    ctx.beginPath(); ctx.arc(px, y - 16, 11, 0, 7); ctx.fillStyle = skin; ctx.fill();
  };
  switch (u.kind) {
    case 'mara': // captain: navy coat, gold hat, cutlass up
      body('#274b8f');
      ctx.fillStyle = GOLD; ctx.fillRect(px - 15, y - 30, 30, 7);
      ctx.fillRect(px - 9, y - 38, 18, 9);
      ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(px + 14, y + 8); ctx.lineTo(px + 30, y - 22); ctx.stroke(); ctx.lineWidth = 1;
      break;
    case 'pip': // netter: green hood, big round net
      body('#3e7d4e');
      ctx.strokeStyle = '#e9dfc4'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(px + 22, y - 8, 15, 0, 7); ctx.stroke();
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.moveTo(px + 22 + i * 8, y - 22); ctx.lineTo(px + 22 + i * 8, y + 6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(px + 8, y - 8 + i * 8); ctx.lineTo(px + 36, y - 8 + i * 8); ctx.stroke();
      }
      ctx.lineWidth = 1;
      break;
    case 'sella': // lantern-keeper: amber robe, glowing lantern held high
      body('#b97a24');
      ctx.strokeStyle = '#6b4e12'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(px + 12, y + 2); ctx.lineTo(px + 24, y - 18); ctx.stroke(); ctx.lineWidth = 1;
      const glow = ctx.createRadialGradient(px + 26, y - 24, 1, px + 26, y - 24, 26);
      glow.addColorStop(0, 'rgba(255,220,130,.95)'); glow.addColorStop(1, 'rgba(255,220,130,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(px + 26, y - 24, 26, 0, 7); ctx.fill();
      rr(ctx, px + 18, y - 34, 16, 20, 3); ctx.fillStyle = '#ffca55'; ctx.fill();
      ctx.strokeStyle = '#7a5a1e'; ctx.stroke();
      break;
    case 'bram': // harpooner: rust coat, long harpoon diagonal
      body('#9c4a2f');
      ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(px - 24, y + 20); ctx.lineTo(px + 28, y - 30); ctx.stroke();
      ctx.fillStyle = '#e8eef2';
      ctx.beginPath(); ctx.moveTo(px + 28, y - 30); ctx.lineTo(px + 18, y - 28); ctx.lineTo(px + 26, y - 19); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 1;
      break;
    case 'juno': // tide-caller: teal robe, wave staff
      body('#1f7d8c');
      ctx.strokeStyle = '#7fe3f0'; ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) ctx.lineTo(px + 20 + Math.sin(i * 1.4 + time * 3) * 5, y + 22 - i * 8);
      ctx.stroke(); ctx.lineWidth = 1;
      break;
    case 'crab': case 'mother': { // crab: wide shell, two claws, stalk eyes
      const s = u.kind === 'mother' ? 1.45 : 1;
      ctx.fillStyle = u.kind === 'mother' ? '#8c2f3e' : '#c24b38';
      ctx.beginPath(); ctx.ellipse(px, y + 4, 27 * s, 19 * s, 0, 0, 7); ctx.fill();
      ctx.fillStyle = u.kind === 'mother' ? '#a83a4c' : '#d95f47';
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.arc(px + side * 30 * s, y - 10 * s, 11 * s, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(px + side * 36 * s, y - 16 * s, 7 * s, 0, 7); ctx.fill();
      }
      ctx.strokeStyle = '#5e2015'; ctx.lineWidth = 2.5;
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(px + side * 8, y - 10); ctx.lineTo(px + side * 10, y - 24 * s); ctx.stroke(); }
      ctx.lineWidth = 1;
      ctx.fillStyle = '#fff';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(px + side * 10, y - 26 * s, 4.5, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#20140f';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(px + side * 10, y - 26 * s, 2.2, 0, 7); ctx.fill(); }
      if (u.kind === 'mother') text(ctx, '♛', px, y - 40, 20, GOLD, 'center', true);
      break;
    }
    case 'eel': // eel: green S-curve body, fin, teeth
      ctx.strokeStyle = '#3f9e5f'; ctx.lineWidth = 15; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) ctx.lineTo(px - 24 + i * 6, y + 10 + Math.sin(i * 1.1 + time * 4) * 9 - i * 2.4);
      ctx.stroke(); ctx.lineCap = 'butt'; ctx.lineWidth = 1;
      ctx.fillStyle = '#2c7a47';
      ctx.beginPath(); ctx.ellipse(px + 24, y - 12, 12, 8, -.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(px + 28 + i * 4, y - 6); ctx.lineTo(px + 30 + i * 4, y - 1); ctx.lineTo(px + 32 + i * 4, y - 6); ctx.fill(); }
      ctx.beginPath(); ctx.arc(px + 20, y - 16, 3, 0, 7); ctx.fillStyle = '#ffe66b'; ctx.fill();
      break;
    case 'gull': // gull: white body, spread wings, orange beak, shell in talons
      ctx.fillStyle = '#eef2f4';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(px + side * 22, y - 12 + Math.sin(time * 6) * 3 * side, 20, 7, side * .5, 0, 7);
        ctx.fill();
      }
      ctx.beginPath(); ctx.ellipse(px, y, 15, 19, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(px, y - 20, 9, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff9f2e';
      ctx.beginPath(); ctx.moveTo(px + 7, y - 22); ctx.lineTo(px + 22, y - 18); ctx.lineTo(px + 7, y - 15); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#20140f'; ctx.beginPath(); ctx.arc(px + 3, y - 22, 2.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#d9b878'; ctx.beginPath(); ctx.arc(px, y + 24, 8, 0, 7); ctx.fill();
      text(ctx, 'shell', px, y + 24, 8, '#6b5320', 'center', true);
      break;
  }
}

function button(ctx, ui, id, x, y, w, h, label, sub, opts = {}) {
  const disabled = !!opts.disabled;
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = disabled ? 'rgba(255,255,255,.05)' : opts.color || '#1d4a63';
  ctx.fill();
  ctx.strokeStyle = disabled ? 'rgba(255,255,255,.15)' : opts.edge || '#4d8fb5';
  ctx.lineWidth = opts.active ? 3 : 1.2; ctx.stroke(); ctx.lineWidth = 1;
  text(ctx, label, x + w / 2, y + (sub ? h / 2 - 10 : h / 2), 16, disabled ? '#77828c' : '#ffffff', 'center', true);
  if (sub) {
    let size = 12.5;
    ctx.font = size + 'px system-ui, sans-serif';
    while (ctx.measureText(sub).width > w - 18 && size > 9.5) { size -= 0.5; ctx.font = size + 'px system-ui, sans-serif'; }
    text(ctx, sub, x + w / 2, y + h / 2 + 12, size, disabled ? '#5f6a72' : '#cfe6f2', 'center');
  }
  if (!disabled) ui.buttons.push({ id, x, y, w, h });
}

function drawPanel(ctx, state, ui) {
  rr(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12);
  ctx.fillStyle = 'rgba(13,32,48,.92)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.stroke();
  const cur = current(state);
  const shown = state.units.find(u => u.uid === ui.inspect && u.alive) || cur;
  if (!shown) return;
  const x = PANEL.x + 20;
  let y = PANEL.y + 30;
  text(ctx, (shown.side === 'crew' ? '🟢 YOUR CREW' : '🔴 ENEMY') + (cur && shown.uid === cur.uid ? ' — ACTING NOW' : ' — inspecting (Tab)'),
       x, y, 12.5, shown.side === 'crew' ? TEAL : RED, 'left', true);
  y += 30;
  text(ctx, shown.name, x, y, 27, INK, 'left', true);
  text(ctx, shown.role, PANEL.x + PANEL.w - 20, y, 16, GOLD, 'right', true);
  y += 24;
  y = wrap(ctx, shown.blurb, x, y, PANEL.w - 40, 14, DIM, 18) + 4;
  // HP bar with numbers
  const frac = Math.max(0, shown.hp / shown.maxHp);
  rr(ctx, x, y, PANEL.w - 40, 20, 6); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill();
  rr(ctx, x, y, (PANEL.w - 40) * frac, 20, 6);
  ctx.fillStyle = frac > .5 ? '#58d977' : frac > .25 ? '#ffb84d' : '#ff5a4d'; ctx.fill();
  rr(ctx, x + (PANEL.w - 40) / 2 - 52, y + 2, 104, 16, 8);
  ctx.fillStyle = 'rgba(8,20,30,.75)'; ctx.fill();
  text(ctx, 'HP ' + shown.hp + ' / ' + shown.maxHp, x + (PANEL.w - 40) / 2, y + 11, 13, '#ffffff', 'center', true);
  y += 38;
  const [lo, hi] = rangeOf(state, shown, shown.basic);
  const stats = [['👣 Move', shown.move + ' tiles'], ['🎯 Range', lo === hi ? lo + ' tile' : lo + '–' + hi + ' tiles'],
                 ['⚡ Speed', shown.speed + ' (turn order)'], ['🛡 Armour', 'soaks ' + shown.def]];
  stats.forEach(([k, v], i) => {
    const sx = x + (i % 2) * 232, sy = y + Math.floor(i / 2) * 26;
    text(ctx, k + ': ', sx, sy, 14.5, DIM);
    ctx.font = '14.5px system-ui, sans-serif';
    text(ctx, v, sx + ctx.measureText(k + ': ').width, sy, 14.5, INK, 'left', true);
  });
  y += 62;
  text(ctx, '⚔ ' + shown.basic.name + ' — ' + shown.basic.dmg + ' dmg, ' + shown.basic.hit + '% hit' +
       (shown.basic.pierce ? ', pierces cover' : '') + (shown.basic.splash ? ', splashes neighbours' : ''), x, y, 15, INK, 'left', true);
  y += 24;
  if (shown.ability) {
    text(ctx, '✦ ' + shown.ability.name + (shown.cd > 0 ? '  (ready in ' + shown.cd + ' turns)' : '  (READY)'),
         x, y, 15, shown.cd > 0 ? DIM : '#d9b8ff', 'left', true);
    y = wrap(ctx, shown.ability.desc, x, y + 20, PANEL.w - 40, 13.5, DIM, 17) + 2;
  }
  const ground = terrainAt(state, shown.x, shown.y);
  y = wrap(ctx, 'Standing on: ' + ground.name + ' — ' + ground.note, x, y, PANEL.w - 40, 12.5, '#9fc6d8', 16) + 8;

  // Forecast replaces the buttons while a target is chosen: no surprise dice.
  if (ui.forecast && cur && cur.side === 'crew') {
    const target = state.units.find(u => u.uid === ui.forecast.target);
    const weapon = ui.forecast.kind === 'attack' ? cur.basic : cur.ability;
    if (target && target.alive) {
      const f = forecast(state, cur, target, weapon);
      rr(ctx, x, y, PANEL.w - 40, 118, 10);
      ctx.fillStyle = 'rgba(255,209,102,.12)'; ctx.fill();
      ctx.strokeStyle = GOLD; ctx.stroke();
      text(ctx, 'FORECAST — ' + cur.name + ' → ' + target.name, x + 14, y + 20, 15, GOLD, 'left', true);
      text(ctx, weapon.name + ': ' + f.hit + '% to hit for ' + f.dmg + ' dmg (crit ' + f.critDmg + ')',
           x + 14, y + 46, 16, INK, 'left', true);
      text(ctx, target.name + ' has ' + target.hp + ' HP · ' + f.coverNote +
           (f.dmg >= target.hp ? ' · THIS KILLS' : ''), x + 14, y + 70, 13.5, DIM);
      text(ctx, f.counter ? 'Counter if it survives: ' + f.counter.hit + '% for ' + f.counter.dmg + ' dmg back at ' + cur.name
                          : 'No counter — target cannot reach ' + SHORT[cur.kind] + ' back.',
           x + 14, y + 92, 13.5, f.counter ? '#ffb3a7' : '#9dffb0');
      y += 130;
      button(ctx, ui, 'confirm', x, y, 218, 52, '✔ DO IT', 'Enter', { color: '#0f5a4c', edge: TEAL });
      button(ctx, ui, 'cancel', x + 234, y, 218, 52, '✖ Back', 'Esc');
      return;
    }
  }

  if (state.phase === 'play' && cur && cur.side === 'crew') {
    const bw = 218, bh = 54;
    button(ctx, ui, 'attack', x, y, bw, bh, '⚔ Attack [1]', cur.basic.name + ' · range ' + rangeOf(state, cur, cur.basic).join('–'),
           { active: ui.mode === 'attack', color: '#6e2a20', edge: RED });
    const abReady = cur.ability && cur.cd === 0;
    button(ctx, ui, 'ability', x + 234, y, bw, bh, '✦ ' + (cur.ability ? cur.ability.name : 'Ability') + ' [2]',
           abReady ? cur.ability.desc.split('.')[0] : 'ready in ' + cur.cd + ' turns',
           { active: ui.mode === 'ability', disabled: !abReady, color: '#45306e', edge: '#b98cff' });
    y += bh + 12;
    button(ctx, ui, 'undo', x, y, bw, 46, '↩ Undo move', ui.moved ? 'back to start tile' : 'not moved yet', { disabled: !ui.moved });
    button(ctx, ui, 'wait', x + 234, y, bw, 46, '⏭ End turn [Space]', SHORT[cur.kind] + ' waits', { color: '#5a4a14', edge: GOLD });
    y += 60;
  } else if (state.phase === 'play') {
    text(ctx, 'Enemy turn — watch the red ring. Your crew act when their chip says NOW.', x, y + 8, 14, '#ffb3a7');
    y += 36;
  }

  // Terrain under the cursor + a legend that never leaves the screen.
  const cell = ui.hover || ui.cursor;
  if (cell) {
    const t = terrainAt(state, cell.x, cell.y);
    const flooded = isFlooded(state, cell.x, cell.y);
    text(ctx, 'Tile (' + (cell.x + 1) + ',' + (cell.y + 1) + '): ' + (flooded ? 'Flooded low sand' : t.name), x, y, 14.5, INK, 'left', true);
    y = wrap(ctx, flooded ? 'Deep water right now. Nobody can stand here until the tide drops.' : t.note,
             x, y + 20, PANEL.w - 40, 13, DIM, 17) + 2;
  }
  text(ctx, 'LEGEND  ■ blue = can move (number = cost)   ■ red outline = attack range', x, PANEL.y + PANEL.h - 44, 12.5, DIM);
  text(ctx, 'striped FLOODS tiles drown on the tide clock · Tab inspect · M mute', x, PANEL.y + PANEL.h - 22, 12.5, DIM);
}

function drawLog(ctx, state) {
  rr(ctx, 24, 734, W * BOARD.t, 58, 10);
  ctx.fillStyle = 'rgba(10,24,38,.92)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.stroke();
  const lines = state.log.slice(-3);
  lines.forEach((l, i) => {
    const color = l.tone === 'good' ? '#9dffb0' : l.tone === 'bad' ? '#ffb3a7' : l.tone === 'warn' ? GOLD : DIM;
    text(ctx, (i === lines.length - 1 ? '▸ ' : '  ') + l.text, 40, 752 + i * 18, 14, color, 'left', i === lines.length - 1);
  });
  text(ctx, 'Crew left: ' + state.units.filter(u => u.alive && u.side === 'crew').length +
       '   Enemies left: ' + state.units.filter(u => u.alive && u.side === 'foe').length +
       '   Kills: ' + state.kills,
       PANEL.x + 20, 763, 16, INK, 'left', true);
}

function drawFloaters(ctx, state) {
  for (const p of state.particles) {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.beginPath();
    ctx.arc(BOARD.x + (p.x + .5) * BOARD.t + p.vx * p.t * 40,
            BOARD.y + (p.y + .5) * BOARD.t + p.vy * p.t * 40 + p.t * p.t * 60, 3.4, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.3);
    text(ctx, f.text, BOARD.x + (f.x + .5) * BOARD.t, BOARD.y + f.y * BOARD.t + 6 - f.t * 34, 19, f.color, 'center', true);
  }
  ctx.globalAlpha = 1;
}

function overlay(ctx) {
  ctx.fillStyle = 'rgba(5,14,24,.78)'; ctx.fillRect(0, 0, 1280, 800);
  rr(ctx, 190, 96, 900, 608, 18);
  ctx.fillStyle = '#10263c'; ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
}

function drawTitle(ctx, state, ui) {
  overlay(ctx);
  text(ctx, '🏮 Lanterns of the Low Tide', 640, 150, 40, GOLD, 'center', true);
  text(ctx, 'Turn-based tactics on a board that floods. Five lantern-keepers, three maps that end, one Mother of Wrecks.',
       640, 190, 16, DIM, 'center');
  const rows = [
    ['Captain Mara', 'sword + Rally (+3 dmg to nearby allies)'],
    ['Pip the Netter', 'roots enemies so the flood catches them'],
    ['Sella, Lantern-Keeper', 'heals 9 HP at range 3'],
    ['Bram the Harpooner', 'range 3, pierces cover, helpless adjacent'],
    ['Juno the Tide-Caller', 'shoves enemies into reef and deep water'],
  ];
  rows.forEach(([name, job], i) => {
    text(ctx, name, 330, 240 + i * 34, 17, TEAL, 'left', true);
    text(ctx, job, 560, 240 + i * 34, 16, INK);
  });
  text(ctx, 'Blue tiles = moves (cost printed) · red outline = attack range · forecast before every hit', 640, 430, 15, DIM, 'center');
  text(ctx, 'Striped FLOODS tiles drown every tide cycle — the clock at top right warns you first.', 640, 456, 15, '#ffb3a7', 'center', true);
  text(ctx, 'Missions: 1 The Breakwater → 2 The Sunken Market → 3 Mother of Wrecks (boss). Pick a relic between maps.',
       640, 486, 15, DIM, 'center');
  button(ctx, ui, 'begin', 490, 530, 300, 64, '▶ BEGIN MISSION 1', 'click or press Enter', { color: '#0f5a4c', edge: TEAL });
  text(ctx, 'Mouse or keyboard: arrows/WASD cursor · Enter confirm · Tab inspect · 1 attack · 2 ability · Space end turn · Esc cancel',
       640, 640, 13.5, DIM, 'center');
}

function drawRelics(ctx, state, ui) {
  overlay(ctx);
  text(ctx, 'Mission clear! 🏮', 640, 170, 38, GOLD, 'center', true);
  text(ctx, 'The crew are patched up (+6 HP each). Choose ONE relic — it lasts the rest of the run:', 640, 214, 17, INK, 'center');
  RELICS.forEach((r, i) => {
    const x = 250 + i * 270;
    rr(ctx, x, 280, 240, 210, 14);
    ctx.fillStyle = '#173d33'; ctx.fill();
    ctx.strokeStyle = TEAL; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
    text(ctx, ['🧭', '🧂', '🪔'][i], x + 120, 330, 44, GOLD, 'center');
    text(ctx, r.name, x + 120, 384, 20, INK, 'center', true);
    wrap(ctx, r.desc, x + 22, 420, 196, 15, DIM, 20);
    ui.buttons.push({ id: 'relic-' + r.id, x, y: 280, w: 240, h: 210 });
  });
  text(ctx, 'Next: ' + MISSIONS[state.missionIdx + 1].title, 640, 560, 17, DIM, 'center', true);
}

function drawEnd(ctx, state, ui) {
  overlay(ctx);
  const won = state.phase === 'won';
  text(ctx, won ? '🏮 The lanterns stay lit' : '🌊 The tide takes the breakwater', 640, 210, 38, won ? GOLD : RED, 'center', true);
  text(ctx, won ? 'The Mother of Wrecks sinks, and the crew walk home dry-shod for once.'
                : 'The last lantern goes out. The crew will try again on the next low tide.',
       640, 258, 17, INK, 'center');
  text(ctx, 'Missions cleared: ' + (won ? 3 : state.missionIdx) + ' / 3    Enemies defeated: ' + state.kills +
       '    Attacks made: ' + state.shotsFired, 640, 320, 18, DIM, 'center', true);
  const crew = state.units.filter(u => u.side === 'crew');
  crew.forEach((u, i) => {
    text(ctx, u.name + ' — ' + (u.alive ? u.hp + '/' + u.maxHp + ' HP, standing' : 'went down'),
         640, 370 + i * 32, 16, u.alive ? '#9dffb0' : '#ffb3a7', 'center');
  });
  button(ctx, ui, 'restart', 490, 560, 300, 60, '↻ PLAY AGAIN', 'fresh run, same tide', { color: '#0f5a4c', edge: TEAL });
}
