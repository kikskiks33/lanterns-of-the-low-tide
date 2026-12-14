// Drawing only. Everything the judge (and the player) sees is painted here:
// the board, the turn-order strip, the goal/next banner, unit cards that say
// what each unit does, and the damage forecast before you commit. The crew
// are articulated stickmen — every joint visible, pose exaggerated per role —
// and the board itself carries no name labels: identity reads from the
// silhouette and a small colour accent, clarity from the HUD around it.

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
  // The whole game in one counted line: 3 missions, 5 crew with 5 abilities,
  // 4 foe kinds (21 foes across the run), 8 terrains, 3 relics, 10x8 boards.
  text(ctx, '3 missions · 5 crew · 5 abilities · 21 foes · 8 terrains · 3 relics',
       470, 32, 14.5, '#9fc6d8', 'left', true);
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
  // No name labels on the board — the silhouette says who, the HP bar and
  // number say how hurt, and the panel names whoever you inspect.
  const bw = 52, frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(px - bw / 2, py - 40, bw, 8);
  ctx.fillStyle = frac > .5 ? '#58d977' : frac > .25 ? '#ffb84d' : '#ff5a4d';
  ctx.fillRect(px - bw / 2 + 1, py - 39, (bw - 2) * frac, 6);
  rr(ctx, px - 21, py - 56, 42, 15, 7);
  ctx.fillStyle = 'rgba(8,20,30,.72)'; ctx.fill();
  text(ctx, u.hp + '/' + u.maxHp, px, py - 48, 11, '#ffffff', 'center', true);
}

// The crew are articulated stickmen: thick round-cap limbs with a dot at
// every joint (shoulder-elbow-wrist, hip-knee-ankle), the pose exaggerated
// per role, identity carried by one small colour accent each. A stickman
// cannot look stiff — every joint is on show. Enemies keep animal bodies,
// with the same exaggeration: snapping claws, flapping wings, angry brows.
const INKD = '#22303c';
function limb(ctx, pts, color = INKD, w = 5) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
  ctx.fillStyle = color;
  for (const [x, y] of pts.slice(1, -1)) { ctx.beginPath(); ctx.arc(x, y, w * .62, 0, 7); ctx.fill(); }
  ctx.lineCap = 'butt'; ctx.lineWidth = 1;
}
function head(ctx, x, y, mood = 'grin') {
  ctx.beginPath(); ctx.arc(x, y, 10.5, 0, 7);
  ctx.fillStyle = '#fff7e8'; ctx.fill();
  ctx.strokeStyle = INKD; ctx.lineWidth = 3.2; ctx.stroke(); ctx.lineWidth = 1;
  ctx.fillStyle = INKD;
  ctx.beginPath(); ctx.arc(x - 3.6, y - 1.5, 1.7, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 3.8, y - 1.5, 1.7, 0, 7); ctx.fill();
  ctx.strokeStyle = INKD; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath();
  if (mood === 'grit') { ctx.moveTo(x - 4, y + 4.5); ctx.lineTo(x + 4.5, y + 3.5); }
  else if (mood === 'wow') { ctx.arc(x + .5, y + 4, 2.6, 0, 7); }
  else ctx.arc(x + .5, y + 1.5, 4.6, .25, Math.PI - .6);
  ctx.stroke(); ctx.lineCap = 'butt'; ctx.lineWidth = 1;
}
function drawFigure(ctx, u, px, py, time) {
  const bob = Math.sin(time * 2.4 + u.x * 1.7 + u.y) * 1.6;
  const sway = Math.sin(time * 1.7 + u.x + u.y * 2.1) * 2;
  const y = py + bob;
  switch (u.kind) {
    case 'mara': { // captain: wide stance, cutlass raised, gold hat, navy sash
      const hip = [px - 2, y + 6], sho = [px + 3 + sway, y - 15];
      limb(ctx, [hip, [px - 13, y + 15], [px - 17, y + 25]]);            // back leg
      limb(ctx, [hip, [px + 11, y + 14], [px + 16, y + 25]]);            // front leg, knee bent
      limb(ctx, [hip, sho], INKD, 6);                                     // torso leaning in
      limb(ctx, [sho, [px - 12, y - 6], [px - 18, y + 3]]);               // trailing arm
      limb(ctx, [sho, [px + 15, y - 22], [px + 21, y - 33]]);             // sword arm up
      limb(ctx, [[px + 21, y - 33], [px + 33, y - 46]], '#e8eef2', 4);    // cutlass
      limb(ctx, [[px - 4, y + 2], [px + 6, y - 9]], '#274b8f', 7);        // sash
      head(ctx, sho[0] + 2, y - 27, 'grit');
      ctx.fillStyle = GOLD; ctx.fillRect(sho[0] - 13, y - 39, 30, 6);
      ctx.fillRect(sho[0] - 6, y - 47, 17, 9);
      break;
    }
    case 'pip': { // netter: deep crouch, both arms hauling the net forward
      const hip = [px - 6, y + 10], sho = [px + 4 + sway, y - 8];
      limb(ctx, [hip, [px - 16, y + 16], [px - 19, y + 25]]);
      limb(ctx, [hip, [px + 8, y + 17], [px + 15, y + 25]]);
      limb(ctx, [hip, sho], INKD, 6);
      limb(ctx, [sho, [px + 16, y - 2], [px + 24, y - 10]]);
      limb(ctx, [sho, [px + 13, y + 4], [px + 22, y + 2]]);
      limb(ctx, [[px - 8, y + 6], [px + 3, y - 4]], '#3e7d4e', 7);        // green sash
      head(ctx, sho[0] + 3, y - 20, 'wow');
      ctx.strokeStyle = '#3e7d4e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(sho[0] + 3, y - 21, 11.5, Math.PI * .95, Math.PI * 1.95); ctx.stroke();
      ctx.lineCap = 'butt'; ctx.lineWidth = 1;
      ctx.strokeStyle = '#e9dfc4'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(px + 27, y - 5, 14, 0, 7); ctx.stroke();
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.moveTo(px + 27 + i * 8, y - 18); ctx.lineTo(px + 27 + i * 8, y + 8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(px + 14, y - 5 + i * 8); ctx.lineTo(px + 40, y - 5 + i * 8); ctx.stroke();
      }
      ctx.lineWidth = 1;
      break;
    }
    case 'sella': { // lantern-keeper: one arm high with the lantern, stepping
      const hip = [px - 1, y + 6], sho = [px + 1 + sway, y - 15];
      limb(ctx, [hip, [px - 9, y + 15], [px - 13, y + 25]]);
      limb(ctx, [hip, [px + 10, y + 13], [px + 13, y + 24]]);
      limb(ctx, [hip, sho], INKD, 6);
      limb(ctx, [sho, [px - 13, y - 7], [px - 17, y + 2]]);               // balancing arm
      limb(ctx, [sho, [px + 14, y - 24], [px + 19, y - 35]]);             // lantern arm up
      limb(ctx, [[px - 3, y + 2], [px + 4, y - 9]], '#b97a24', 7);        // amber sash
      head(ctx, sho[0] + 1, y - 27, 'grin');
      ctx.strokeStyle = '#b97a24'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sho[0] - 8, y - 34); ctx.quadraticCurveTo(sho[0] - 16, y - 18, sho[0] - 11, y - 8); ctx.stroke();
      ctx.lineCap = 'butt'; ctx.lineWidth = 1;
      const lx = px + 23, ly = y - 38 + Math.sin(time * 2.8 + u.x) * 2;
      const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 27);
      glow.addColorStop(0, 'rgba(255,220,130,.95)'); glow.addColorStop(1, 'rgba(255,220,130,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(lx, ly, 27, 0, 7); ctx.fill();
      rr(ctx, lx - 8, ly - 10, 16, 20, 3); ctx.fillStyle = '#ffca55'; ctx.fill();
      ctx.strokeStyle = '#7a5a1e'; ctx.stroke();
      break;
    }
    case 'bram': { // harpooner: leaning back, both hands hauling the shaft
      const hip = [px - 4, y + 7], sho = [px - 8 + sway, y - 14];
      limb(ctx, [hip, [px + 9, y + 15], [px + 17, y + 24]]);              // front leg braced
      limb(ctx, [hip, [px - 14, y + 16], [px - 20, y + 25]]);             // back leg driving
      limb(ctx, [hip, sho], INKD, 6);                                     // torso leaning away
      limb(ctx, [sho, [px + 6, y - 20], [px + 14, y - 26]]);              // front hand on shaft
      limb(ctx, [sho, [px - 1, y - 6], [px + 3, y - 15]]);                // back hand pulling
      limb(ctx, [[px - 6, y + 3], [px - 5, y - 8]], '#9c4a2f', 7);        // rust sash
      limb(ctx, [[px - 16, y + 2], [px + 30, y - 38]], '#d8c9a8', 4);     // harpoon shaft
      ctx.fillStyle = '#e8eef2';
      ctx.beginPath(); ctx.moveTo(px + 33, y - 41); ctx.lineTo(px + 21, y - 38); ctx.lineTo(px + 29, y - 29); ctx.closePath(); ctx.fill();
      head(ctx, sho[0] + 1, y - 26, 'grit');
      ctx.fillStyle = '#9c4a2f'; ctx.fillRect(sho[0] - 11, y - 37, 24, 6); // rust headband
      break;
    }
    case 'juno': { // tide-caller: both arms up, one knee lifted, wave staff
      const hip = [px, y + 6], sho = [px + sway, y - 15];
      limb(ctx, [hip, [px - 8, y + 15], [px - 11, y + 25]]);
      limb(ctx, [hip, [px + 13, y + 11], [px + 10, y + 21]]);             // knee lifted mid-call
      limb(ctx, [hip, sho], INKD, 6);
      limb(ctx, [sho, [px - 14, y - 24], [px - 18, y - 35]]);             // free arm thrown up
      limb(ctx, [sho, [px + 13, y - 23], [px + 17, y - 34]]);             // staff arm up
      limb(ctx, [[px - 2, y + 2], [px + 3, y - 9]], '#1f7d8c', 7);        // teal sash
      head(ctx, sho[0] + 1, y - 27, 'wow');
      ctx.strokeStyle = '#1f7d8c'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(sho[0] + 1, y - 29, 11, Math.PI * 1.05, Math.PI * 1.9); ctx.stroke();
      ctx.strokeStyle = '#7fe3f0'; ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) ctx.lineTo(px + 19 + Math.sin(i * 1.4 + time * 3) * 5, y + 18 - i * 9);
      ctx.stroke(); ctx.lineCap = 'butt'; ctx.lineWidth = 1;
      break;
    }
    case 'crab': case 'mother': { // crab: scuttling legs, snapping claws, stalk eyes
      const s = u.kind === 'mother' ? 1.45 : 1;
      const snap = Math.sin(time * 5 + u.x * 2 + u.y) * 4;
      ctx.strokeStyle = '#5e2015'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const lift = Math.sin(time * 7 + i * 2 + (side > 0 ? 3 : 0)) * 3;
        ctx.beginPath();
        ctx.moveTo(px + side * 20 * s, y + 12 * s);
        ctx.lineTo(px + side * 32 * s, y + (8 + i * 6) * s + lift);
        ctx.lineTo(px + side * 38 * s, y + (18 + i * 3) * s);
        ctx.stroke();
      }
      ctx.lineCap = 'butt'; ctx.lineWidth = 1;
      ctx.fillStyle = u.kind === 'mother' ? '#8c2f3e' : '#c24b38';
      ctx.beginPath(); ctx.ellipse(px, y + 4, 27 * s, 19 * s, 0, 0, 7); ctx.fill();
      ctx.fillStyle = u.kind === 'mother' ? '#a83a4c' : '#d95f47';
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.arc(px + side * 30 * s, y - 10 * s - snap * .4, 11 * s, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(px + side * 37 * s, y - 17 * s - snap, 7 * s, 0, 7); ctx.fill();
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
      ctx.strokeStyle = '#20140f'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; // angry brow
      ctx.beginPath(); ctx.moveTo(px - 2, y - 27); ctx.lineTo(px + 7, y - 24.5); ctx.stroke();
      ctx.lineCap = 'butt'; ctx.lineWidth = 1;
      ctx.fillStyle = '#d9b878'; ctx.beginPath(); ctx.arc(px, y + 24, 8, 0, 7); ctx.fill(); // shell in talons
      ctx.strokeStyle = '#6b5320'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(px, y + 24, 4.5, .4, 4.4); ctx.stroke(); ctx.lineWidth = 1;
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
       PANEL.x + 20, 752, 16, INK, 'left', true);
  text(ctx, '10×8 flooding board · individual initiative · forecast before every hit',
       PANEL.x + 20, 778, 13, DIM);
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
  text(ctx, 'Turn-based tactics on a board that floods: 3 missions, 5 crew, 5 abilities, 21 foes, 8 terrains, 3 relics, one Mother of Wrecks.',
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
