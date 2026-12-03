// The painter: one canvas, one camera that follows the player, and a HUD that stays off
// the road. Everything is flat vector drawing — no images, no fonts to load — so the same
// draw call paints the browser game and the screenshot renders. The camera zooms out a
// little with speed, skid marks and lanterns sell the motion, and the HUD carries the lap
// counter, the speed, the timer and the live positions the race is judged on.

import { CAR, FONT, LAPS, PALETTE, VIEW } from './config.js';
import { pointAt, tangentAt } from './track.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CAMERA_BASE = 0.62;
const CAMERA_SPEED = 0.00016;

/** Format seconds as M:SS.mmm. */
export function formatTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** Speed in km/h for the readout: the world runs at about 0.7 km/h per unit/s. */
export function speedKmh(car) {
  return Math.round(Math.abs(car.forwardSpeed || 0) * 0.7);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTrack(ctx, state) {
  const track = state.track;
  const pts = track.points;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Grass: two-tone mowing stripes across the whole world (and well past its edges,
  // so the camera never shows the void when a car hugs the boundary).
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(-2000, -2000, 7600, 6400);
  ctx.fillStyle = PALETTE.grassLight;
  for (let y = -1920; y < 4320; y += 240) {
    ctx.fillRect(-2000, y, 7600, 120);
  }

  // Grandstands beside the start straight.
  for (const stand of state.stands) {
    ctx.save();
    ctx.translate(stand.x, stand.y);
    ctx.rotate(stand.angle);
    ctx.fillStyle = PALETTE.stand;
    ctx.fillRect(-stand.w / 2, -stand.h / 2, stand.w, stand.h);
    ctx.fillStyle = '#8a5a35';
    for (let i = 0; i < 6; i += 1) ctx.fillRect(-stand.w / 2 + 12, -stand.h / 2 + 8 + i * 10, stand.w - 24, 5);
    ctx.restore();
  }

  // Trees.
  for (const tree of state.trees) {
    ctx.fillStyle = tree.shade > 0.5 ? PALETTE.treeLight : PALETTE.tree;
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // The road: kerb, asphalt, centre dashes.
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  ctx.closePath();
  ctx.strokeStyle = PALETTE.kerbRed;
  ctx.lineWidth = 158;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.kerbWhite;
  ctx.lineWidth = 150;
  ctx.setLineDash([46, 46]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = 144;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.asphaltEdge;
  ctx.lineWidth = 144;
  ctx.globalAlpha = 0.25;
  ctx.setLineDash([2, 26]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.setLineDash([]);

  // The start/finish line: a chequered band across the road.
  const start = pointAt(track, 0);
  const tan = tangentAt(track, 0);
  const nx = -tan[1];
  const ny = tan[0];
  ctx.save();
  ctx.translate(start[0], start[1]);
  ctx.rotate(Math.atan2(tan[1], tan[0]));
  const half = 72;
  const rows = 8;
  const cols = 4;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
      ctx.fillRect(-8 + c * 4, -half + r * (half * 2 / rows), 4, half * 2 / rows);
    }
  }
  ctx.restore();

  // Lanterns along both edges.
  for (const lamp of state.lanterns) {
    ctx.fillStyle = lamp.warm ? '#ffb347' : '#ff7a6b';
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 179, 71, 0.25)';
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, 13, 0, Math.PI * 2);
    ctx.fill();
  }

  // Skid marks, fading with age.
  for (const skid of state.skids) {
    ctx.strokeStyle = `rgba(20, 18, 16, ${0.55 * skid.life})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(skid.x, skid.y);
    ctx.lineTo(skid.x + skid.vx * 0.03, skid.y + skid.vy * 0.03);
    ctx.stroke();
  }
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(2, 4, CAR.length / 2 + 3, CAR.width / 2 + 3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#16181c';
  const wl = 12;
  const ww = 6;
  ctx.fillRect(-CAR.length / 2 + 4, -CAR.width / 2 - 3, wl, ww);
  ctx.fillRect(CAR.length / 2 - 14, -CAR.width / 2 - 3, wl, ww);
  ctx.fillRect(-CAR.length / 2 + 4, CAR.width / 2 - 3, wl, ww);
  ctx.fillRect(CAR.length / 2 - 14, CAR.width / 2 - 3, wl, ww);
  // Body: a long nose, a cabin, a rear wing — one silhouette per car, told apart by colour.
  ctx.fillStyle = car.color;
  roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 8);
  ctx.fill();
  ctx.fillStyle = car.dark;
  roundRect(ctx, -CAR.length / 2 + 4, -CAR.width / 2 + 3, 10, CAR.width - 6, 4);
  ctx.fill();
  // Cabin and windshield.
  ctx.fillStyle = '#1d2733';
  roundRect(ctx, -6, -CAR.width / 2 + 4, 16, CAR.width - 8, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(190, 225, 245, 0.85)';
  ctx.fillRect(6, -CAR.width / 2 + 6, 4, CAR.width - 12);
  // Headlights and number.
  ctx.fillStyle = '#fff8c9';
  ctx.fillRect(CAR.length / 2 - 3, -CAR.width / 2 + 4, 3, 5);
  ctx.fillRect(CAR.length / 2 - 3, CAR.width / 2 - 9, 3, 5);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -CAR.length / 2 + 13, 0);
  ctx.restore();

  if (car.you) {
    // A small marker over the player's car so the eye finds it at once.
    ctx.save();
    ctx.translate(car.x, car.y - CAR.width - 12);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-7, -4);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawMinimap(ctx, state) {
  const track = state.track;
  const b = track.bounds;
  const box = { x: VIEW.width - 218, y: 14, w: 204, h: 128 };
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, box.x, box.y, box.w, box.h, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  const scale = Math.min((box.w - 20) / (b.maxX - b.minX), (box.h - 20) / (b.maxY - b.minY));
  const ox = box.x + 10 + ((box.w - 20) - (b.maxX - b.minX) * scale) / 2;
  const oy = box.y + 10 + ((box.h - 20) - (b.maxY - b.minY) * scale) / 2;
  const mapX = (x) => ox + (x - b.minX) * scale;
  const mapY = (y) => oy + (y - b.minY) * scale;
  ctx.beginPath();
  track.points.forEach((p, i) => (i === 0 ? ctx.moveTo(mapX(p[0]), mapY(p[1])) : ctx.lineTo(mapX(p[0]), mapY(p[1]))));
  ctx.closePath();
  ctx.strokeStyle = '#8b93a3';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#e8e4d2';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const car of state.cars) {
    ctx.fillStyle = car.you ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(mapX(car.x), mapY(car.y), car.you ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (car.you) {
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

function drawHud(ctx, state) {
  const player = state.cars.find((c) => c.you);
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap, race time, best lap.
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, 14, 14, 250, 108, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('LAP', 30, 40);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(`${Math.min(player.lap, LAPS)} / ${LAPS}`, 78, 44);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText('TIME', 30, 72);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(formatTime(state.raceTime), 92, 74);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText('BEST LAP', 30, 102);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(formatTime(player.bestLap), 118, 104);

  // Positions, top-right under the minimap.
  const ordered = [...state.cars].sort((a, b) => a.position - b.position);
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, VIEW.width - 218, 152, 204, 30 + ordered.length * 26, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.stroke();
  ctx.font = `bold 15px ${FONT}`;
  ordered.forEach((car, i) => {
    const y = 176 + i * 26;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(VIEW.width - 196, y - 5, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'left';
    ctx.fillText(`P${i + 1}`, VIEW.width - 182, y);
    ctx.fillText(`${car.name} ${car.number}${car.you ? ' (YOU)' : ''}`, VIEW.width - 148, y);
  });

  drawMinimap(ctx, state);

  // Bottom-right: the speed readout.
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, VIEW.width - 218, VIEW.height - 96, 204, 82, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.stroke();
  ctx.fillStyle = PALETTE.speed;
  ctx.font = `bold 46px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(String(speedKmh(player)), VIEW.width - 84, VIEW.height - 34);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('km/h', VIEW.width - 76, VIEW.height - 36);
  // Speed bar.
  const frac = Math.min(1, Math.abs(player.forwardSpeed || 0) / CAR.topSpeed);
  ctx.fillStyle = '#2a2f38';
  roundRect(ctx, VIEW.width - 202, VIEW.height - 24, 172, 8, 4);
  ctx.fill();
  ctx.fillStyle = player.offTrack ? '#e8a33d' : PALETTE.speed;
  roundRect(ctx, VIEW.width - 202, VIEW.height - 24, 172 * frac, 8, 4);
  ctx.fill();

  // Bottom-left: position and controls.
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, 14, VIEW.height - 96, 250, 82, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.stroke();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('POSITION', 30, VIEW.height - 68);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(`P${player.position}`, 30, VIEW.height - 32);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `12px ${FONT}`;
  ctx.fillText('Arrows / WASD drive · Space drift', 108, VIEW.height - 44);
  ctx.fillText('P pause · R restart', 108, VIEW.height - 28);

  if (player.offTrack && state.phase === PHASE_RACING) {
    ctx.fillStyle = '#e8a33d';
    ctx.font = `bold 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('OFF TRACK — SLOW DOWN', VIEW.width / 2, 176);
  }
}

function drawCountdown(ctx, state) {
  const lit = Math.max(0, Math.ceil(state.countdown));
  const cx = VIEW.width / 2;
  const cy = 190;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, cx - 150, cy - 44, 300, 88, 12);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  for (let i = 0; i < 3; i += 1) {
    const x = cx - 84 + i * 84;
    ctx.fillStyle = i < lit ? '#e8443a' : '#3a3f47';
    ctx.beginPath();
    ctx.arc(x, cy, 26, 0, Math.PI * 2);
    ctx.fill();
    if (i < lit) {
      ctx.fillStyle = 'rgba(232, 68, 58, 0.3)';
      ctx.beginPath();
      ctx.arc(x, cy, 32, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 20px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(lit > 0 ? 'GET READY' : 'GO!', cx, cy + 78);
}

function drawTitle(ctx, state, best) {
  ctx.fillStyle = 'rgba(10, 14, 10, 0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText('LANTERN LOOP  ·  3 LAPS  ·  4 RACERS', VIEW.width / 2, 168);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 84px ${FONT}`;
  ctx.fillText('EMBERLINE', VIEW.width / 2, 258);
  ctx.fillStyle = '#e8443a';
  ctx.font = `bold 84px ${FONT}`;
  ctx.fillText('GRAND PRIX', VIEW.width / 2, 344);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `20px ${FONT}`;
  ctx.fillText('Out-drive Kestrel, Foxglove and Moss. Brake early for the hairpin,', VIEW.width / 2, 396);
  ctx.fillText('drift the S-curve, and take the chequered flag first.', VIEW.width / 2, 424);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText('Press ENTER or click to start', VIEW.width / 2, 500);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `18px ${FONT}`;
  ctx.fillText('Arrows / WASD — drive      Space — handbrake drift      P — pause      R — restart', VIEW.width / 2, 548);
  if (best > 0) {
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText(`Best lap: ${formatTime(best)}`, VIEW.width / 2, 592);
  }
}

function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(10, 14, 10, 0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const player = state.cars.find((c) => c.you);
  const box = { x: VIEW.width / 2 - 300, y: 110, w: 600, h: 440 };
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, box.x, box.y, box.w, box.h, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = player.position === 1 ? PALETTE.gold : PALETTE.text;
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText(player.position === 1 ? 'YOU WIN!' : `P${player.position} — RACE OVER`, VIEW.width / 2, box.y + 62);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `18px ${FONT}`;
  ctx.fillText(`Your time ${formatTime(player.finishTime)}  ·  Best lap ${formatTime(player.bestLap)}`, VIEW.width / 2, box.y + 96);
  ctx.textAlign = 'left';
  state.results.forEach((row, i) => {
    const y = box.y + 140 + i * 52;
    ctx.fillStyle = row.you ? 'rgba(126, 231, 135, 0.16)' : 'rgba(255,255,255,0.04)';
    roundRect(ctx, box.x + 24, y - 26, box.w - 48, 44, 8);
    ctx.fill();
    ctx.fillStyle = row.color;
    ctx.beginPath();
    ctx.arc(box.x + 52, y - 4, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(`P${row.position}`, box.x + 76, y);
    ctx.fillText(`${row.name} ${row.number}${row.you ? '  (YOU)' : ''}`, box.x + 140, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = row.time ? PALETTE.gold : PALETTE.muted;
    ctx.fillText(row.time ? formatTime(row.time) : '—', box.x + box.w - 40, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText('Press R to race again', VIEW.width / 2, box.y + box.h - 28);
}

/** Paint the whole frame for the given screen onto ctx (a browser or node canvas). */
export function drawGame(ctx, state, screen, best) {
  const player = state.cars.find((c) => c.you) ?? state.cars[0];
  const zoom = CAMERA_BASE + Math.min(0.1, Math.abs(player.forwardSpeed || 0) * CAMERA_SPEED);
  const camX = player.x - VIEW.width / 2 / zoom;
  const camY = player.y - VIEW.height / 2 / zoom;
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);
  drawTrack(ctx, state);
  for (const car of state.cars) drawCar(ctx, car);
  ctx.restore();

  if (screen === SCREEN_TITLE) {
    drawTitle(ctx, state, best);
    return;
  }
  drawHud(ctx, state);
  if (screen === SCREEN_COUNTDOWN) drawCountdown(ctx, state);
  if (screen === SCREEN_OVER) drawResults(ctx, state);
  if (screen === SCREEN_PAUSED) {
    ctx.fillStyle = 'rgba(10, 14, 10, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 52px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 8);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `20px ${FONT}`;
    ctx.fillText('Press P to keep racing', VIEW.width / 2, VIEW.height / 2 + 34);
  }
}

/** Browser helper: bind a canvas element and return a draw(state, screen, best). */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  return {
    draw(state, screen, best) {
      ctx.clearRect(0, 0, VIEW.width, VIEW.height);
      drawGame(ctx, state, screen, best);
    },
  };
}
