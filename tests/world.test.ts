import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellKey, manhattan, overlaps } from '../src/core/grid.ts';
import { createEnemy } from '../src/core/enemies.ts';
import { LEVELS } from '../src/core/levels.ts';
import { STARTING_LOADOUT } from '../src/core/upgrades.ts';
import { World } from '../src/core/world.ts';
import type { CurseKind, PlayerInput } from '../src/core/world.ts';
import { DIR_LIST, addBomb, brokenRule, emptyWorld, noise, press, run } from './helpers.ts';

const SPEEDS = [3.2, 3.7, 4.2, 4.7, 5];
const CURSES: (CurseKind | null)[] = [null, 'reverse', 'drop', 'frenzy'];

function randomPlayer(next: (n: number) => number) {
  let dir = DIR_LIST[next(4)];
  return (): PlayerInput => {
    if (next(25) === 0) dir = DIR_LIST[next(4)];
    return { dir: next(12) === 0 ? null : dir, bomb: next(70) === 0, detonate: next(200) === 0 };
  };
}

for (const speed of SPEEDS) {
  test(`nothing ever overlaps or leaves the grid on any level at speed ${speed}`, () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 54; seed++) {
      const skills = { kick: seed % 3 !== 0, remote: seed % 4 === 0, shield: seed % 5 === 0 };
      const loadout = { ...STARTING_LOADOUT, ...skills, bombs: 3, speed, lives: 1000 };
      const world = new World(LEVELS[seed % LEVELS.length], seed, seed % 2 ? [loadout] : [loadout, loadout]);
      const next = noise(seed);
      const players = world.players.map(() => randomPlayer(next));
      for (let tick = 0; tick < 3600 && world.status === 'playing'; tick++) {
        if (tick % 900 === 450) {
          const kind = CURSES[(seed + tick / 450) % CURSES.length];
          for (const p of world.players) p.curse = kind && { kind, left: 10, dropIn: 0 };
        }
        const walkers = [...world.enemies, ...(world.boss ? [world.boss] : [])].map((w) => ({ w, x: w.x, y: w.y }));
        const bombs = world.bombs.map((bomb) => ({ bomb, x: bomb.x, y: bomb.y }));
        world.step(players.map((p) => p())).forEach((e) => seen.add(e));
        for (const { w, x, y } of walkers) {
          if (w.kind === 'thief' || Math.abs(w.x - x) + Math.abs(w.y - y) > 0.5) continue;
          for (const b of bombs) {
            // A bomb kicked or washed away during this very tick is no longer there.
            if (!world.bombs.includes(b.bomb) || b.bomb.x !== b.x || b.bomb.y !== b.y) continue;
            const closer = manhattan(w, b) < manhattan({ x, y }, b) - 1e-9;
            assert.ok(!(overlaps(w, b) && closer), `seed ${seed}, tick ${tick}: ${w.kind} walks onto a bomb`);
          }
        }
        const broken = brokenRule(world);
        assert.equal(broken, null, `seed ${seed}, tick ${tick}: ${broken}`);
      }
    }
    for (const event of ['kick', 'teleport', 'bossStrike', 'shieldBreak', 'hurt', 'ambush'] as const) {
      assert.ok(seen.has(event), `the fuzz never reached "${event}"`);
    }
  });
}

test('holding a direction walks the full corridor and stops at its end', () => {
  const world = emptyWorld();
  const at = () => [world.players[0].x, world.players[0].y];
  run(world, 7, press({ dir: 'right' }));
  assert.deepEqual(at(), [11, 1]);
  run(world, 7, press({ dir: 'down' }));
  assert.deepEqual(at(), [11, 9]);
  run(world, 7, press({ dir: 'left' }));
  run(world, 7, press({ dir: 'up' }));
  assert.deepEqual(at(), [1, 1]);
});

const snapshot = (world: World) => JSON.stringify(world, (_, v) => (v instanceof Map || v instanceof Set ? [...v] : v));

for (const count of [1, 2]) {
  test(`the same seed and inputs give the same game with ${count} player(s)`, () => {
    LEVELS.forEach((level, i) => {
      const play = () => {
        const loadout = { ...STARTING_LOADOUT, kick: true, remote: i % 2 === 0, bombs: 3, lives: 50 };
        const world = new World(level, 77 + i, Array.from({ length: count }, () => loadout));
        const next = noise(i + 1);
        const players = world.players.map(() => randomPlayer(next));
        const history: string[] = [];
        for (let tick = 0; tick < 3000; tick++) {
          const events = world.step(players.map((p) => p()));
          if (tick % 100 === 0 || events.length) history.push(events.join() + snapshot(world));
        }
        return history;
      };
      assert.deepEqual(play(), play());
    });
  });
}

test('a respawning hero is not trapped by a bomb on the spawn cell', () => {
  const world = emptyWorld({ lives: 5, bombs: 2 });
  const [p] = world.players;
  world.step([press({ bomb: true })]);
  p.dying = 0.02;
  run(world, 0.1);
  assert.equal(brokenRule(world), null);
  run(world, 1, press({ dir: 'right' }));
  assert.ok(p.x > 2, `stayed at ${p.x}`);
});

test('the level is lost only when every player is out of lives', () => {
  const world = emptyWorld({ lives: 1 }, 2);
  world.flames.set(cellKey(1, 1), 0.3);
  run(world, 3);
  assert.equal(world.status, 'playing');
  world.flames.set(cellKey(11, 9), 0.3);
  run(world, 3);
  assert.equal(world.status, 'lost');
});

test('an enemy turns back from a bomb dropped in the cell it is entering', () => {
  const world = emptyWorld();
  world.enemies = [{ ...createEnemy(1, 'slime', { x: 5.4, y: 1 }), dir: 'right', target: { x: 6, y: 1 } }];
  addBomb(world, { x: 6, y: 1 }, { fuse: 60 });
  let furthest = 0;
  for (let i = 0; i < 600; i++) {
    world.step([]);
    furthest = Math.max(furthest, world.enemies[0].y === 1 && world.enemies[0].x < 6 ? world.enemies[0].x : 0);
  }
  assert.ok(furthest <= 5.4, `reached ${furthest}`);
});

test('blowing up the uncovered door lets enemies out after the flames, and closes it', () => {
  const world = emptyWorld();
  world.items.set(cellKey(7, 1), 'exit');
  addBomb(world, { x: 7, y: 1 }, { fuse: 0.1 });
  assert.equal(run(world, 0.3).includes('ambush'), false);
  assert.ok(run(world, 0.4).includes('ambush'));
  assert.equal(world.enemies.length, 3);
  assert.equal(world.items.get(cellKey(7, 1)), 'exit');
  assert.equal(world.exitOpen, false);
});

test('the blast that uncovers the door does not let enemies out', () => {
  const world = emptyWorld();
  const hidden = (world as unknown as { hidden: Map<number, string> }).hidden;
  world.tiles[cellKey(7, 1)] = 'crate';
  hidden.set(cellKey(7, 1), 'exit');
  addBomb(world, { x: 6, y: 1 }, { fuse: 0.1 });
  run(world, 1);
  assert.equal(world.items.get(cellKey(7, 1)), 'exit');
  assert.equal(world.enemies.length, 0);
});
