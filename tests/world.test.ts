import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellKey } from '../src/core/grid.ts';
import { LEVELS } from '../src/core/levels.ts';
import { STARTING_LOADOUT } from '../src/core/upgrades.ts';
import { World } from '../src/core/world.ts';
import type { CurseKind, PlayerInput } from '../src/core/world.ts';
import { DIR_LIST, brokenRule, emptyWorld, noise, press, run } from './helpers.ts';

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
        world.step(players.map((p) => p())).forEach((e) => seen.add(e));
        const broken = brokenRule(world);
        assert.equal(broken, null, `seed ${seed}, tick ${tick}: ${broken}`);
      }
    }
    for (const event of ['kick', 'teleport', 'bossStrike', 'shieldBreak', 'hurt'] as const) {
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
