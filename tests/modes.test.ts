import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEnemy } from '../src/core/enemies.ts';
import { cellKey } from '../src/core/grid.ts';
import type { Cell } from '../src/core/grid.ts';
import { ARENA } from '../src/core/levels.ts';
import { towerLevel } from '../src/core/tower.ts';
import { STARTING_LOADOUT } from '../src/core/upgrades.ts';
import { World } from '../src/core/world.ts';
import type { GameEvent } from '../src/core/world.ts';
import { DIR_LIST, addBomb, brokenRule, emptyWorld, noise, press, run } from './helpers.ts';

const burn = (world: World, { x, y }: Cell) => world.flames.set(cellKey(Math.round(x), Math.round(y)), 0.45);

test('a hedgehog survives one explosion but not a second one', () => {
  const world = emptyWorld();
  const hedgehog = createEnemy(1, 'hedgehog', { x: 7, y: 5 });
  world.enemies = [hedgehog];
  burn(world, hedgehog);
  run(world, 1);
  assert.equal(hedgehog.hp, 1);
  run(world, 1);
  burn(world, hedgehog);
  assert.ok(run(world, 0.1).includes('enemyDown'));
});

test('a mole goes under, cannot be hurt there, and comes up near a hero but not under one', () => {
  for (let seed = 0; seed < 30; seed++) {
    const world = emptyWorld({ lives: 99 });
    for (let i = 0; i < seed; i++) world.random();
    const mole = createEnemy(1, 'mole', { x: 5, y: 5 });
    world.enemies = [mole];
    for (let i = 0; i < 600 && mole.buried <= 0; i++) world.step([]);
    assert.ok(mole.buried > 0);
    const distance = Math.abs(mole.x - world.players[0].x) + Math.abs(mole.y - world.players[0].y);
    assert.ok(distance >= 2 && distance <= 4, `dug out ${distance} cells away`);
    burn(world, mole);
    run(world, 0.2);
    assert.equal(world.enemies.length, 1);
    run(world, 2);
    assert.ok(mole.buried <= 0);
  }
});

test('a thief eats a bomb, gives it back to the owner to place, and then rests', () => {
  const world = emptyWorld({ bombs: 1 });
  const thief = createEnemy(1, 'thief', { x: 7, y: 9 });
  world.enemies = [thief];
  addBomb(world, { x: 9, y: 9 }, { fuse: 60 });
  addBomb(world, { x: 5, y: 9 }, { fuse: 60, owner: 1 });
  assert.ok(run(world, 1.5).includes('steal'));
  assert.equal(world.bombs.length, 1);
  assert.ok(!run(world, 3).includes('steal'));
});

test('keys open the door even with enemies around, and flames do not burn them', () => {
  const world = emptyWorld({}, 1, { goal: 'keys', items: ['key', 'key'] });
  world.enemies = [createEnemy(1, 'slime', { x: 11, y: 9 })];
  world.items.set(cellKey(2, 1), 'key').set(cellKey(3, 1), 'key').set(cellKey(5, 1), 'exit');
  burn(world, { x: 3, y: 1 });
  run(world, 0.5);
  assert.equal(world.items.get(cellKey(3, 1)), 'key');
  assert.equal(world.exitOpen, false);
  world.players[0].grace = 9;
  const events = run(world, 2, press({ dir: 'right' }));
  assert.deepEqual([events.filter((e) => e === 'key').length, events.includes('exitOpen'), world.status], [2, true, 'won']);
});

test('the cub follows whoever found it, waits when they fall, and must reach the door', () => {
  const world = emptyWorld({}, 2, { goal: 'rescue' });
  const [hero, partner] = world.players;
  world.items.set(cellKey(9, 1), 'exit');
  world.cub = { x: 3, y: 1, leader: null };
  Object.assign(partner, { x: 9, y: 1 });
  run(world, 0.1);
  assert.equal(world.status, 'playing');
  Object.assign(partner, { x: 11, y: 9 });
  assert.ok(run(world, 1, press({ dir: 'right' })).includes('rescue'));
  assert.equal(world.exitOpen, true);
  burn(world, hero);
  assert.ok(run(world, 0.1).includes('cubLost'));
  assert.equal(world.exitOpen, false);
  run(world, 0.5);
  Object.assign(partner, { x: world.cub!.x, y: 1 });
  run(world, 3, press({}), press({ dir: 'right' }));
  assert.equal(world.status, 'won');
});

test('surviving until the time is up wins, and reinforcements keep coming', () => {
  const world = new World({ ...towerLevel(1, 1), goal: 'survive', seconds: 20 }, 3, [{ ...STARTING_LOADOUT, lives: 99 }]);
  world.enemies = [];
  run(world, 15);
  assert.equal(world.enemies.length, 2);
  assert.equal(world.status, 'playing');
  run(world, 5.1);
  assert.equal(world.status, 'won');
});

test('high tide washes bombs away and stops flames', () => {
  const world = emptyWorld({}, 1, { tide: true });
  const [wet] = world.tide!.cells;
  assert.ok(run(world, 9.1).includes('tideWarn'));
  addBomb(world, { x: wet % 13, y: Math.floor(wet / 13) }, { fuse: 60 });
  assert.ok(!run(world, 1.5).includes('splash'));
  assert.ok(run(world, 1).includes('splash'));
  assert.equal(world.bombs.length, 0);
});

test('an eruption warns more than a second before the lava', () => {
  const world = emptyWorld({ lives: 99 }, 1, { eruptions: 4 });
  let warned = 0;
  let count = 0;
  for (let tick = 0; tick < 1800; tick++) {
    const events: GameEvent[] = world.step([]);
    if (events.includes('rumble')) warned = tick;
    if (events.includes('erupt')) { count++; assert.ok(tick - warned >= 80, `only ${tick - warned} ticks`); }
  }
  assert.ok(count >= 5);
});

test('in low gravity a kicked bomb flies over a crate, but never out of the board', () => {
  const world = emptyWorld({}, 1, { lowGravity: true });
  world.tiles[cellKey(4, 1)] = 'crate';
  const bomb = addBomb(world, { x: 3, y: 1 }, { fuse: 60 });
  Object.assign(world.players[0], { x: 2, y: 1 });
  run(world, 3, press({ dir: 'right' }));
  assert.deepEqual([bomb.x, bomb.y], [11, 1]);
  assert.equal(world.tileAt(4, 1), 'crate');
});

const arena = (seed: number) => new World(ARENA, seed, [0, 1].map(() => ({ ...STARTING_LOADOUT, lives: 1 })));

test('the last hero standing wins the arena, and falling together is a draw', () => {
  const world = arena(1);
  world.players.forEach((p) => { p.grace = 0; });
  burn(world, world.players[0]);
  run(world, 1.5);
  assert.deepEqual([world.status, world.winner], ['won', 1]);
  const draw = arena(1);
  draw.players.forEach((p) => { p.grace = 0; burn(draw, p); });
  run(draw, 1.5);
  assert.deepEqual([draw.status, draw.winner], ['won', null]);
});

test('the walls of the arena close in and end every fight', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const world = arena(seed);
    const next = noise(seed);
    const dirs = [DIR_LIST[0], DIR_LIST[1]];
    let fell = 0;
    for (let tick = 0; tick < 60 * 100 && world.status === 'playing'; tick++) {
      if (tick % 20 === 0) dirs[next(2)] = DIR_LIST[next(4)];
      fell += world.step(dirs.map((dir) => press({ dir }))).filter((e) => e === 'wallFall').length;
      assert.equal(brokenRule(world), null, `seed ${seed}, tick ${tick}`);
    }
    if (world.status === 'playing') assert.ok(fell > 50, `seed ${seed}: only ${fell} walls`);
  }
});

test('tower floors are repeatable, bring a boss every fifth floor and get harder', () => {
  for (let floor = 1; floor <= 60; floor++) {
    for (let seed = 1; seed < 20; seed++) {
      const level = towerLevel(floor, seed);
      assert.deepEqual(level, towerLevel(floor, seed));
      assert.equal(level.boss !== undefined, floor % 5 === 0);
      if (level.boss) assert.equal(level.goal, 'clear');
      else assert.ok(level.enemies.length >= 2);
    }
  }
  assert.ok(towerLevel(40, 1).haste! > towerLevel(9, 1).haste!);
});
