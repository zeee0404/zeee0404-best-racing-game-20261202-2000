// The screenshot scenes behind ?shot=start|race|finish. Each one plays the real rules
// forward from a fresh world for a fixed time, the player steered by the same AI that
// drives the opponents, so the frame is what a real race looks like and the same seed
// always gives the same frame. The start scene stops mid-countdown on the grid under red
// lights; the race scene stops mid-lap two in a pack; the finish scene runs until the
// player takes the chequered flag and the results go up.

import { STEP } from './config.js';
import { startRace } from './world.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY } from './render.js';

const START_SECONDS = 1.6;
const RACE_SECONDS = 38;
const FINISH_LIMIT_SECONDS = 300;

/**
 * Set `world` to the named scene (start, race or finish; any other name is start) and
 * return the screen to draw over it and the best lap to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'race' && name !== 'finish') {
    startRace(world);
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, null, true);
    return { screen: SCREEN_COUNTDOWN, best: 0 };
  }
  startRace(world);
  const limit = name === 'finish' ? FINISH_LIMIT_SECONDS : RACE_SECONDS;
  for (let i = 0; i < limit / STEP; i += 1) {
    if (world.step(STEP, null, true) & EVENT_FINISH) break;
  }
  const player = world.state.cars.find((c) => c.you);
  const over = world.state.phase === 'finished';
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: player.bestLap };
}
