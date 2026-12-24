import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIRS, cellAt, cellKey, manhattan, neighbour, seededRandom } from '../src/core/grid.ts';
import type { Cell } from '../src/core/grid.ts';
import { buildLayout } from '../src/core/layout.ts';
import { LEVELS } from '../src/core/levels.ts';
import { STARTING_LOADOUT, applyUpgrade, isMaxed, offerUpgrades } from '../src/core/upgrades.ts';
import type { Loadout, UpgradeKind } from '../src/core/upgrades.ts';
import { towerLevel } from '../src/core/tower.ts';
import { World } from '../src/core/world.ts';
import { addBomb, brokenRule, emptyWorld, press, run } from './helpers.ts';

const SPAWNS = [{ x: 1, y: 1 }, { x: 11, y: 9 }];
const right = press({ dir: 'right' });
const teleportWorld = (loadout = {}) => {
  const world = emptyWorld(loadout);
  world.teleports.set(cellKey(5, 1), cellKey(7, 7)).set(cellKey(7, 7), cellKey(5, 1));
  return world;
};

function reachable(from: Cell, open: (c: Cell) => boolean, teleports = new Map<number, number>()): Set<number> {
  const seen = new Set([cellKey(from.x, from.y)]);
  const queue = [from];
  for (const c of queue) {
    for (const d of DIRS) {
      const step = neighbour(c, d);
      if (!open(step)) continue;
      const entered = cellKey(step.x, step.y);
      const key = teleports.get(entered) ?? entered;
      if (!seen.has(key)) { seen.add(key); queue.push(cellAt(key)); }
    }
  }
  return seen;
}

const FLOORS_TESTED = 30;
const TOWER = Array.from({ length: FLOORS_TESTED }, (_, i) => towerLevel(i + 1, i * 977));

for (const [i, level] of [...LEVELS, ...TOWER].entries()) {
  const exits = level.boss || level.goal === 'survive' ? 0 : 1;
  test(`level ${i + 1} can always be finished without any skill`, () => {
    for (let seed = 0; seed < 300; seed++) {
      const spawns = SPAWNS.slice(0, 1 + (seed % 2));
      const layout = buildLayout(level, spawns.map(() => STARTING_LOADOUT), spawns, seededRandom(seed));
      const tile = (c: Cell) => layout.tiles[cellKey(c.x, c.y)];
      const byBlasting = reachable(SPAWNS[0], (c) => tile(c) === 'floor' || tile(c) === 'crate');
      const byWalking = reachable(SPAWNS[0], (c) => tile(c) === 'floor' || tile(c) === 'crate', layout.teleports);
      assert.deepEqual([...byWalking].sort(), [...byBlasting].sort(), `seed ${seed}: a teleport blocks the way`);
      layout.tiles.forEach((t, key) => {
        if (t === 'floor' || t === 'crate') assert.ok(byBlasting.has(key), `seed ${seed}: cell ${key} is cut off`);
      });
      assert.equal(layout.tiles.filter((t) => t === 'tunnel').length, level.tunnels ?? 0);
      assert.equal(layout.teleports.size, 2 * (level.teleportPairs ?? 0));
      assert.equal([...layout.hidden.values()].filter((h) => h === 'exit').length, exits);
      assert.equal(layout.hidden.size, level.items.length + (level.surprise ? 1 : 0) + exits);
      for (const key of layout.hidden.keys()) assert.equal(layout.tiles[key], 'crate');
      for (const [from, to] of layout.teleports) {
        assert.equal(layout.teleports.get(to), from);
        // Every direction out of a teleport is open or solid wall, never a crate that could trap the hero.
        const around = DIRS.map((d) => tile(neighbour(cellAt(from), d)));
        assert.ok(tile(cellAt(from)) === 'floor' && !around.includes('crate'));
        assert.ok(around.filter((t) => t === 'floor').length >= 2);
      }
      for (const s of spawns) {
        for (const c of [s, ...DIRS.map((d) => neighbour(s, d))]) assert.ok(['floor', 'wall'].includes(tile(c)));
        for (const e of layout.enemies) assert.ok(manhattan(e.cell, s) >= 6);
      }
    }
  });
}

test('skills promised by a level are there unless every player already has them', () => {
  const hiddenItems = (l: Loadout) => [...buildLayout(LEVELS[7], [l], [SPAWNS[0]], seededRandom(3)).hidden.values()];
  assert.ok(hiddenItems(STARTING_LOADOUT).includes('kick'));
  assert.ok(!hiddenItems({ ...STARTING_LOADOUT, kick: true }).includes('kick'));
});

test('ice carries the hero on until it ends', () => {
  const world = emptyWorld();
  for (const x of [3, 4, 5]) world.ice.add(cellKey(x, 1));
  const [p] = world.players;
  while (p.x < 2.7) world.step([right]);
  run(world, 2);
  assert.ok(p.x >= 5.5 && p.x < 5.7, `stopped at ${p.x}`);
});

test('ice lets the hero turn at a crossing, and stops at a wall', () => {
  const world = emptyWorld();
  for (let x = 2; x <= 11; x++) world.ice.add(cellKey(x, 1));
  const [p] = world.players;
  while (p.x < 2.2) world.step([right]);
  run(world, 1, press({ dir: 'down' }));
  assert.deepEqual([p.x, p.y > 1], [3, true]);

  Object.assign(p, { x: 9, y: 1, slide: 'right' });
  run(world, 2);
  assert.deepEqual([p.x, p.slide], [11, null]);
  run(world, 0.5, press({ dir: 'left' }));
  assert.ok(p.x < 11);
});

test('a teleport moves the hero once, and again only after stepping off', () => {
  const world = teleportWorld();
  const [p] = world.players;
  while (!world.step([right]).includes('teleport'));
  assert.deepEqual([p.x, p.y], [7, 7]);
  run(world, 1);
  assert.deepEqual([p.x, p.y], [7, 7]);
  run(world, 0.4, right);
  run(world, 0.4, press({ dir: 'left' }));
  assert.ok(p.y === 1, `at ${p.x},${p.y}`);
});

test('a teleport with a bomb on the other side does not work', () => {
  const world = teleportWorld();
  addBomb(world, { x: 7, y: 7 }, { fuse: 60 });
  run(world, 3, right);
  assert.equal(world.players[0].y, 1);
  assert.equal(brokenRule(world), null);
});

test('a kicked bomb goes through a teleport and rolls over a blocked one', () => {
  const through = teleportWorld({ kick: true });
  const bomb = addBomb(through, { x: 3, y: 1 });
  run(through, 1.5, right);
  assert.deepEqual([bomb.x, bomb.y], [11, 7]);

  const over = teleportWorld({ kick: true });
  addBomb(over, { x: 7, y: 7 });
  const rolling = addBomb(over, { x: 3, y: 1 });
  run(over, 1.5, right);
  assert.deepEqual([rolling.x, rolling.y], [11, 1]);
});

test('a tunnel stops heroes and enemies but not bombs or flames', () => {
  const world = emptyWorld({ kick: true });
  world.tiles[cellKey(4, 1)] = 'tunnel';
  const bomb = addBomb(world, { x: 3, y: 1 });
  run(world, 1.5, right);
  assert.deepEqual([bomb.x, world.players[0].x], [11, 3]);
  assert.ok(!world.canEnter({ x: 4, y: 1 }, true));
  addBomb(world, { x: 5, y: 1 }, { fuse: 0 });
  world.step([]);
  assert.ok(world.flames.has(cellKey(4, 1)) && world.flames.has(cellKey(3, 1)));
  assert.equal(world.tileAt(4, 1), 'tunnel');
});

test('a bomb that stops inside a tunnel explodes there', () => {
  const world = emptyWorld({ kick: true });
  world.tiles[cellKey(4, 1)] = 'tunnel';
  world.tiles[cellKey(5, 1)] = 'crate';
  addBomb(world, { x: 3, y: 1 });
  run(world, 2.6, right);
  assert.deepEqual([world.bombs.length, world.tileAt(4, 1), world.tileAt(5, 1)], [0, 'tunnel', 'burning']);
});

for (const [i, level] of LEVELS.entries()) {
  if (!level.boss) continue;
  test(`boss of level ${i + 1} warns before every strike, takes all its hits and leaves an exit`, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const world = new World(level, seed, [{ ...STARTING_LOADOUT, lives: 1000 }, { ...STARTING_LOADOUT, lives: 1000 }]);
      let warnedAt = -Infinity;
      let strikes = 0;
      for (let tick = 0; tick < 3600; tick++) {
        const events = world.step([]);
        if (events.includes('bossWarn')) warnedAt = tick;
        if (events.includes('bossStrike')) {
          strikes++;
          assert.ok(tick - warnedAt >= 60 && tick - warnedAt < 100, `seed ${seed}: warned ${tick - warnedAt} ticks before`);
        }
        assert.equal(brokenRule(world), null);
      }
      assert.ok(strikes >= 5, `seed ${seed}: only ${strikes} strikes`);
      let hits = 0;
      while (world.boss && hits < 10) {
        const key = cellKey(Math.round(world.boss.x), Math.round(world.boss.y));
        if (world.tiles[key] === 'crate') world.tiles[key] = 'burning';
        world.flames.set(key, 0.1);
        if (world.step([]).includes('bossHit')) hits++;
      }
      assert.equal(hits, { blob: 3, bat: 5, spook: 7, crab: 6, dragon: 8, alien: 9 }[level.boss!]);
      run(world, 1);
      world.enemies = [];
      const exit = [...world.items].find(([, item]) => item === 'exit');
      assert.ok(exit && world.tiles[exit[0]] === 'floor', `seed ${seed}: no exit`);
      Object.assign(world.players[1], cellAt(exit[0]), { dying: 0, usedTeleport: exit[0] });
      world.step([]);
      assert.equal(world.status, 'won');
    }
  });
}

test('offers are repeatable, distinct, in season and never maxed', () => {
  for (let seed = 0; seed < 300; seed++) {
    const loadout = { ...STARTING_LOADOUT, shield: seed % 2 === 0 };
    for (let finished = 1; finished <= 8; finished++) {
      const offers = offerUpgrades(loadout, finished, seed);
      assert.deepEqual(offers, offerUpgrades(loadout, finished, seed));
      assert.equal(new Set(offers).size, 3);
      assert.ok(offers.every((k) => !isMaxed(loadout, k)));
      if (finished < 5) assert.ok(!offers.includes('remote'));
      applyUpgrade(loadout, offers[seed % 3]);
    }
  }
});

test('offers shrink to nothing once everything is maxed', () => {
  const loadout = { ...STARTING_LOADOUT };
  const kinds: UpgradeKind[] = ['bomb', 'range', 'speed', 'life', 'shield', 'kick', 'remote'];
  kinds.slice(1).forEach((k) => { for (let i = 0; i < 10; i++) applyUpgrade(loadout, k); });
  assert.deepEqual(offerUpgrades(loadout, 8, 1), ['bomb']);
  for (let i = 0; i < 10; i++) applyUpgrade(loadout, 'bomb');
  assert.deepEqual(offerUpgrades(loadout, 8, 1), []);
  assert.deepEqual([loadout.bombs, loadout.range, loadout.speed, loadout.lives], [6, 6, 5, 9]);
});

test('the core uses no function that two browser engines may round differently', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const dir = new URL('../src/core/', import.meta.url);
  for (const file of await readdir(dir)) {
    const banned = (await readFile(new URL(file, dir), 'utf8')).match(/Math\.(random|sin|cos|tan|atan2?|pow|exp|log|hypot|sqrt)\(|\w \*\* \w|Date\b|performance/);
    assert.equal(banned, null, `${file}: ${banned}`);
  }
});
