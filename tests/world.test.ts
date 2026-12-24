import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from '../src/core/levels.ts';
import { STARTING_LOADOUT, World } from '../src/core/world.ts';
import type { Dir } from '../src/core/world.ts';

const DIRS: Dir[] = ['up', 'down', 'left', 'right'];
const SPEEDS = [3.2, 3.7, 4.2, 4.7, 5];
const TOLERANCE = 1e-4;

function obstacleTouching(world: World): string | null {
  const p = world.players[0];
  for (const x of [Math.floor(p.x + TOLERANCE), Math.ceil(p.x - TOLERANCE)]) {
    for (const y of [Math.floor(p.y + TOLERANCE), Math.ceil(p.y - TOLERANCE)]) {
      if (world.tileAt(x, y) !== 'floor') return `${world.tileAt(x, y)} at ${x},${y}`;
      if (world.bombs.some((b) => b.x === x && b.y === y && !b.passableFor.has(p.id))) return `bomb at ${x},${y}`;
    }
  }
  return null;
}

for (const speed of SPEEDS) {
  test(`the hero never overlaps walls, crates or bombs at speed ${speed}`, () => {
    for (let seed = 1; seed <= 60; seed++) {
      const world = new World(LEVELS[seed % LEVELS.length], seed, [{ ...STARTING_LOADOUT, bombs: 3, speed }], 1000);
      let noise = seed * 2654435761;
      const next = (n: number) => { noise = (Math.imul(noise, 1103515245) + 12345) >>> 0; return (noise >>> 16) % n; };
      let dir: Dir = 'right';
      for (let tick = 0; tick < 3600 && world.status === 'playing'; tick++) {
        if (next(25) === 0) dir = DIRS[next(4)];
        world.step([{ dir, bomb: next(90) === 0 }]);
        const { x, y } = world.players[0];
        assert.equal(obstacleTouching(world), null, `seed ${seed}, tick ${tick}, hero ${x.toFixed(3)},${y.toFixed(3)} moving ${dir}`);
      }
    }
  });
}

test('holding a direction walks the full corridor and stops at its end', () => {
  const world = new World({ ...LEVELS[0], crateDensity: 0.02, items: [], enemies: ['slime'] }, 5, [STARTING_LOADOUT], 1000);
  world.enemies = [];
  world.tiles.forEach((t, i) => { if (t === 'crate') world.tiles[i] = 'floor'; });
  const hold = (dir: Dir) => { for (let i = 0; i < 400; i++) world.step([{ dir, bomb: false }]); };
  hold('right');
  assert.deepEqual([world.players[0].x, world.players[0].y], [11, 1]);
  hold('down');
  assert.deepEqual([world.players[0].x, world.players[0].y], [11, 9]);
  hold('left');
  hold('up');
  assert.deepEqual([world.players[0].x, world.players[0].y], [1, 1]);
});
