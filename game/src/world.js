// The race itself: phases (title, countdown, racing, finished), the grid, lap and
// position bookkeeping, skid marks, and the scenery (trees, stands, lanterns) that makes
// the Lantern Loop a place rather than a line. The world is pure data: the renderer only
// reads it, so the same world can be drawn in a browser or into a screenshot canvas.

import { CAR, LAPS, RACERS, STEP, WORLD } from './config.js';
import { aiInput, createCar, separateCars, stepCar, updateTrackPosition } from './cars.js';
import { buildTrack, nearestOnTrack, pointAt, tangentAt, wrapS } from './track.js';

export const EVENT_FINISH = 1;
export const EVENT_LAP = 2;

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

const COUNTDOWN_SECONDS = 3;

/** How many skid-mark segments are kept; older ones fade out. */
const MAX_SKIDS = 500;

/** Where each car starts: two rows, staggered, behind the line. */
const GRID = [
  { s: -95, lateral: -34 },
  { s: -95, lateral: 34 },
  { s: -160, lateral: -34 },
  { s: -160, lateral: 34 },
];

export function createWorld(random) {
  const track = buildTrack();
  const state = {
    random,
    track,
    phase: PHASE_TITLE,
    countdown: COUNTDOWN_SECONDS,
    time: 0,
    raceTime: 0,
    cars: [],
    skids: [],
    trees: [],
    lanterns: [],
    stands: [],
    results: [],
    playerFinished: false,
    message: '',
    messageUntil: 0,
  };
  placeScenery(state);
  resetRace(state);
  return { state, reset, step };

  function reset() {
    resetRace(state);
  }

  function step(dt, playerInput, autopilotPlayer) {
    return stepWorld(state, dt, playerInput, autopilotPlayer);
  }
}

function resetRace(state) {
  const track = state.track;
  state.cars = RACERS.map((racer, i) => {
    const slot = GRID[i];
    const car = createCar(racer, track, slot.s, slot.lateral);
    // The player starts at the back of the grid; the AI ahead of them.
    car.skill = racer.you ? 1 : 0.88 + state.random() * 0.09;
    return car;
  });
  // Player last on the grid, AI in front: reorder so the player is slot 3.
  const player = state.cars[0];
  state.cars = [state.cars[1], state.cars[2], state.cars[3], player];
  state.cars.forEach((car, i) => {
    const slot = GRID[i];
    const p = pointAt(track, slot.s);
    const t = tangentAt(track, slot.s);
    car.x = p[0] - t[1] * slot.lateral;
    car.y = p[1] + t[0] * slot.lateral;
    car.angle = Math.atan2(t[1], t[0]);
    car.s = wrapS(track, slot.s);
    car.prevS = car.s;
    car.progress = car.s;
  });
  state.skids = [];
  state.phase = PHASE_TITLE;
  state.countdown = COUNTDOWN_SECONDS;
  state.time = 0;
  state.raceTime = 0;
  state.results = [];
  state.playerFinished = false;
  state.message = '';
  state.messageUntil = 0;
  updatePositions(state);
}

function placeScenery(state) {
  const track = state.track;
  const rand = state.random;
  // Trees: scattered on the grass, never on the road or the run-off.
  for (let i = 0; i < 260; i += 1) {
    const x = 80 + rand() * (WORLD.width - 160);
    const y = 80 + rand() * (WORLD.height - 160);
    if (nearestOnTrack(track, x, y).dist < 165) continue;
    state.trees.push({ x, y, r: 16 + rand() * 18, shade: rand() });
  }
  // Paper lanterns line both edges of the circuit: the loop's namesake.
  for (let s = 60; s < track.length; s += 130) {
    const p = pointAt(track, s);
    const t = tangentAt(track, s);
    const nx = -t[1];
    const ny = t[0];
    state.lanterns.push({ x: p[0] + nx * 96, y: p[1] + ny * 96, warm: (s / 130) % 2 < 1 });
    state.lanterns.push({ x: p[0] - nx * 96, y: p[1] - ny * 96, warm: (s / 130) % 2 >= 1 });
  }
  // Two grandstands watch the start straight.
  state.stands = [
    { x: 700, y: 2080, w: 420, h: 70, angle: 0.06 },
    { x: 1500, y: 2120, w: 380, h: 70, angle: -0.04 },
  ];
}

function updatePositions(state) {
  // A car that has finished is ahead of every car still racing, in finish-time order;
  // the rest are ordered by how far around the circuit they have travelled.
  const ordered = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  ordered.forEach((car, i) => {
    car.position = i + 1;
  });
}

function recordSkids(state, car, dt) {
  if (!car.drifting) return;
  const bx = car.x - Math.cos(car.angle) * (CAR.length / 2 - 4);
  const by = car.y - Math.sin(car.angle) * (CAR.length / 2 - 4);
  const rx = -Math.sin(car.angle);
  const ry = Math.cos(car.angle);
  for (const side of [-1, 1]) {
    state.skids.push({
      x: bx + rx * (CAR.width / 2) * side,
      y: by + ry * (CAR.width / 2) * side,
      vx: car.vx,
      vy: car.vy,
      life: 1,
    });
  }
  if (state.skids.length > MAX_SKIDS) state.skids.splice(0, state.skids.length - MAX_SKIDS);
}

function stepWorld(state, dt, playerInput, autopilotPlayer) {
  let events = 0;
  state.time += dt;
  if (state.phase === PHASE_TITLE) {
    // The title screen idles the cars on the grid; the world still breathes.
    return events;
  }
  if (state.phase === PHASE_COUNTDOWN) {
    state.countdown -= dt;
    if (state.countdown <= 0) {
      state.phase = PHASE_RACING;
      state.raceTime = 0;
      state.cars.forEach((car) => {
        car.lapStart = 0;
      });
    }
    return events;
  }
  if (state.phase === PHASE_FINISHED) return events;

  state.raceTime += dt;
  const player = state.cars.find((c) => c.you);
  for (const car of state.cars) {
    if (car.finished) continue;
    const input = car.you
      ? autopilotPlayer
        ? aiInput(car, state.track, undefined)
        : playerInput
      : aiInput(car, state.track, player.progress);
    stepCar(car, input, dt, state.track);
    const crossed = updateTrackPosition(car, state.track, state.raceTime);
    if (crossed && car.you) events |= EVENT_LAP;
    recordSkids(state, car, dt);
    if (car.lap > LAPS) {
      car.finished = true;
      car.finishTime = state.raceTime;
      if (car.you) {
        events |= EVENT_FINISH;
        state.playerFinished = true;
      }
    }
  }
  for (let i = 0; i < state.cars.length; i += 1) {
    for (let j = i + 1; j < state.cars.length; j += 1) {
      separateCars(state.cars[i], state.cars[j]);
    }
  }
  for (const skid of state.skids) skid.life -= dt * 0.12;
  state.skids = state.skids.filter((s) => s.life > 0);
  updatePositions(state);

  if (state.playerFinished) {
    state.phase = PHASE_FINISHED;
    // AI cars that have not finished yet are placed by progress with estimated times.
    state.results = [...state.cars]
      .sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.progress - a.progress;
      })
      .map((car, i) => ({
        position: i + 1,
        name: car.name,
        number: car.number,
        color: car.color,
        you: car.you,
        time: car.finished ? car.finishTime : null,
        bestLap: car.bestLap,
      }));
  }
  return events;
}

/** Start the countdown from the title screen. */
export function startRace(world) {
  const state = world.state;
  state.phase = PHASE_COUNTDOWN;
  state.countdown = COUNTDOWN_SECONDS;
}

export { STEP };
