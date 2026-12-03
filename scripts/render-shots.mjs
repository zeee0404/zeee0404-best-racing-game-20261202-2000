// Screenshot tooling (NOT shipped in game/): renders the game's own code into JPEGs with
// @napi-rs/canvas — no browser, no Playwright. Each scene stages a real race through the
// game's rules (see game/src/shots.js), draws it with the game's renderer, and writes a
// 1280x720 JPEG, lowering the quality until it fits the 256 KiB cap.
//   node scripts/render-shots.mjs [seed]
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '/home/hatch/workspace/makefun/tools/node_modules/@napi-rs/canvas/index.js';
import { createRandom } from '../game/src/random.js';
import { createWorld } from '../game/src/world.js';
import { drawGame, formatTime, speedKmh } from '../game/src/render.js';
import { stageShot } from '../game/src/shots.js';
import { VIEW } from '../game/src/config.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const outDir = join(root, 'screenshots');
const seed = Number.parseInt(process.argv[2] ?? '20261202', 10);

const SCENES = [
  { name: '1-start.jpg', scene: 'start' },
  { name: '2-race.jpg', scene: 'race' },
  { name: '3-finish.jpg', scene: 'finish' },
];

for (const { name, scene } of SCENES) {
  const canvas = createCanvas(VIEW.width, VIEW.height);
  const ctx = canvas.getContext('2d');
  const world = createWorld(createRandom(seed));
  const staged = stageShot(scene, world);
  const player = world.state.cars.find((c) => c.you);
  console.log(
    `${name}: scene=${scene} screen=${staged.screen} phase=${world.state.phase} ` +
      `lap=${player.lap} pos=P${player.position} speed=${speedKmh(player)}km/h ` +
      `time=${formatTime(world.state.raceTime)} bestLap=${formatTime(player.bestLap)}`,
  );
  drawGame(ctx, world.state, staged.screen, staged.best);
  let quality = 92;
  let buffer = await canvas.encode('jpeg', quality);
  while (buffer.length > 262144 && quality > 40) {
    quality -= 6;
    buffer = await canvas.encode('jpeg', quality);
  }
  writeFileSync(join(outDir, name), buffer);
  console.log(`  wrote ${name}: ${buffer.length} bytes at quality ${quality}`);
}
