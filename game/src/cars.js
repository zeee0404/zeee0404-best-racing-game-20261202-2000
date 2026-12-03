// Car physics and the racing line. One car is a point with a heading and a velocity: the
// engine pushes along the heading, steering turns the heading, and lateral grip bleeds off
// sideways slide — less grip on grass, much less with the handbrake held, which is how a
// drift happens. AI cars chase a lookahead point on the centreline and brake for the
// curvature ahead, so corners reward braking early for them as well as for the player.

import { CAR, TRACK } from './config.js';
import { curvatureAt, nearestOnTrack, pointAt, tangentAt, wrapS } from './track.js';

/** Wrap an angle difference into (-PI, PI]. */
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

/** A fresh car on the grid: s is its arc-length position, lateral its offset from the line. */
export function createCar(racer, track, s, lateral) {
  const p = pointAt(track, s);
  const t = tangentAt(track, s);
  const nx = -t[1];
  const ny = t[0];
  return {
    name: racer.name,
    number: racer.number,
    color: racer.color,
    dark: racer.dark,
    you: racer.you,
    x: p[0] + nx * lateral,
    y: p[1] + ny * lateral,
    angle: Math.atan2(t[1], t[0]),
    vx: 0,
    vy: 0,
    s: wrapS(track, s),
    prevS: wrapS(track, s),
    dist: Math.abs(lateral),
    offTrack: false,
    drifting: false,
    lap: 1,
    nextGate: 0,
    progress: wrapS(track, s),
    position: 1,
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    skill: 0.92 + Math.random() * 0.08,
  };
}

/** Step one car for dt seconds under the given driving input. */
export function stepCar(car, input, dt, track) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vr = car.vx * rx + car.vy * ry;

  // Steering bites harder the faster the car goes, and not at all standing still.
  const speedFactor = Math.max(-1, Math.min(1, vf / 220));
  car.angle += input.steer * CAR.steerRate * speedFactor * dt * (vf < -5 ? -1 : 1);
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;
  vf = car.vx * nfx + car.vy * nfy;
  vr = car.vx * nrx + car.vy * nry;

  const top = car.offTrack ? CAR.offTrackTopSpeed : CAR.topSpeed;
  if (input.throttle && vf < top) vf += CAR.accel * dt;
  if (input.brake) {
    vf -= (vf > 20 ? CAR.brake : CAR.accel * 0.55) * dt;
    if (vf < -140) vf = -140;
  }
  vf -= vf * CAR.drag * dt;
  if (!input.throttle && !input.brake) vf -= vf * 0.35 * dt;

  const grip = input.handbrake ? CAR.gripDrift : car.offTrack ? CAR.gripGrass : CAR.gripRoad;
  vr *= Math.exp(-grip * dt);
  car.drifting = input.handbrake && Math.abs(vr) > 55 && !car.offTrack;
  if (car.drifting) vf -= vf * 0.12 * dt;

  car.vx = nfx * vf + nrx * vr;
  car.vy = nfy * vf + nry * vr;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.forwardSpeed = vf;
}

/** Refresh a car's track position after it moved; returns true when it crossed the line. */
export function updateTrackPosition(car, track, now) {
  car.prevS = car.s;
  const near = nearestOnTrack(track, car.x, car.y);
  car.s = near.s;
  car.dist = near.dist;
  car.offTrack = near.dist > TRACK.halfWidth + 8;
  car.progress = (car.lap - 1) * track.length + car.s;

  // Gates in order: a lap only counts once every gate has been passed.
  const gate = track.gates[car.nextGate];
  if (gate !== undefined) {
    const crossed = car.prevS < gate && car.s >= gate;
    if (crossed) car.nextGate += 1;
  }
  // Crossed the start line forward: prevS near the end, s near the start.
  if (car.prevS > track.length * 0.85 && car.s < track.length * 0.15) {
    if (car.nextGate >= track.gates.length) {
      const lapTime = now - car.lapStart;
      car.lastLap = lapTime;
      if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lap += 1;
      car.nextGate = 0;
      car.lapStart = now;
      car.progress = (car.lap - 1) * track.length + car.s;
      return true;
    }
    // Jumped the line without the gates: hold the lap, keep the gates.
    car.nextGate = 0;
  }
  return false;
}

/**
 * The AI (and the screenshot autopilot): chase a point ahead on the racing line and brake
 * for the bend coming up. `targetSpeed` is the corner speed the curvature ahead allows;
 * `rivalProgress` rubber-bands the field so the race stays close to the player.
 */
export function aiInput(car, track, rivalProgress) {
  const speed = car.forwardSpeed || 0;
  const lookahead = 110 + speed * 0.45;
  const target = pointAt(track, car.s + lookahead);
  const want = Math.atan2(target[1] - car.y, target[0] - car.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(want, car.angle) * 2.4));

  // The sharpest bend in the next stretch sets the corner speed: the lateral grip
  // allows about 520 units/s^2, so v = sqrt(grip / curvature) is the speed that holds it.
  let worst = 0;
  for (let d = 60; d <= 420; d += 60) {
    const c = Math.abs(curvatureAt(track, car.s + d));
    if (c > worst) worst = c;
  }
  let cornerSpeed = worst > 0.0004 ? Math.sqrt(380 / worst) : CAR.topSpeed;
  cornerSpeed = Math.min(cornerSpeed, CAR.topSpeed);
  // Rubber-band: a car trailing the player gets a little more pace, a leader a little less.
  if (rivalProgress !== undefined) {
    const gap = rivalProgress - car.progress;
    cornerSpeed *= 1 + Math.max(-0.09, Math.min(0.12, gap / track.length * 1.6));
  }
  cornerSpeed *= car.skill;

  const throttle = speed < cornerSpeed;
  const brake = speed > cornerSpeed * 1.12;
  return { steer, throttle, brake, handbrake: false };
}

/** Push two overlapping cars apart so the field cannot drive through itself. */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR.radius * 2;
  if (d >= min || d === 0) return;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const damp = 0.6;
  a.vx -= nx * push * damp;
  a.vy -= ny * push * damp;
  b.vx += nx * push * damp;
  b.vy += ny * push * damp;
}
