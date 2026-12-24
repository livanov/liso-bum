import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEnemy } from '../src/core/enemies.ts';
import { TICK, cellKey } from '../src/core/grid.ts';
import type { CurseKind } from '../src/core/world.ts';
import { addBomb, brokenRule, emptyWorld, press, run } from './helpers.ts';

const right = press({ dir: 'right' });

test('without the kick skill a bomb is a wall', () => {
  const world = emptyWorld();
  const bomb = addBomb(world, { x: 3, y: 1 });
  run(world, 1, right);
  assert.deepEqual([bomb.x, world.players[0].x], [3, 2]);
});

test('a kicked bomb slides to the wall, keeps its fuse and explodes on a grid cell', () => {
  const world = emptyWorld({ kick: true });
  const bomb = addBomb(world, { x: 3, y: 1 });
  run(world, 1.6, right);
  assert.deepEqual([bomb.x, bomb.y, bomb.slide, bomb.lag], [11, 1, null, 0]);
  assert.ok(Math.abs(bomb.fuse - 0.9) < 0.02, `fuse ${bomb.fuse}`);
  run(world, 1);
  assert.equal(world.bombs.length, 0);
  assert.ok(world.flames.has(cellKey(11, 1)) && world.flames.has(cellKey(9, 1)));
});

test('a kicked bomb stops before crates, bombs, enemies and players', () => {
  const stops: [string, (world: ReturnType<typeof emptyWorld>) => void][] = [
    ['crate', (w) => { w.tiles[cellKey(7, 1)] = 'crate'; }],
    ['bomb', (w) => { addBomb(w, { x: 7, y: 1 }); }],
    ['enemy', (w) => {
      w.enemies = [createEnemy(9, 'slime', { x: 7, y: 1 })];
      for (const c of [[6, 1], [8, 1], [7, 2]]) if (c[0] !== 6) w.tiles[cellKey(c[0], c[1])] = 'crate';
    }],
    ['player', (w) => { Object.assign(w.players[1], { x: 7, y: 1 }); }],
  ];
  for (const [name, place] of stops) {
    const world = emptyWorld({ kick: true }, 2);
    place(world);
    const bomb = addBomb(world, { x: 3, y: 1 });
    let farthest = 0;
    for (let i = 0; i < 90; i++) {
      world.step([right]);
      farthest = Math.max(farthest, bomb.x);
      assert.equal(brokenRule(world), null);
    }
    assert.ok(farthest >= 5 && farthest <= 6, `${name}: reached ${farthest}`);
  }
});

test('a kicked bomb is set off by another explosion', () => {
  const world = emptyWorld({ kick: true });
  addBomb(world, { x: 3, y: 1 });
  addBomb(world, { x: 9, y: 1 }, { fuse: 1.2 });
  run(world, 1.25, right);
  assert.equal(world.bombs.length, 0);
});

test('remote bombs wait for the button, and go off by themselves in the end', () => {
  const world = emptyWorld({ remote: true, bombs: 2 });
  Object.assign(world.players[0], { grace: 100 });
  world.step([press({ bomb: true })]);
  run(world, 5);
  assert.equal(world.bombs.length, 1);
  assert.ok(world.step([press({ detonate: true })]).includes('explode'));
  world.step([press({ bomb: true })]);
  run(world, 9.9);
  assert.equal(world.bombs.length, 1);
  run(world, 0.2);
  assert.equal(world.bombs.length, 0);
});

test('the button sets off only the bombs of the player who pressed it', () => {
  const world = emptyWorld({ remote: true }, 2);
  world.step([press({ bomb: true }), press({ bomb: true })]);
  world.step([press({ detonate: true })]);
  assert.deepEqual(world.bombs.map((b) => b.owner), [1]);
});

test('a shield absorbs one hit, then breaks', () => {
  const world = emptyWorld({ shield: true });
  const [p] = world.players;
  world.flames.set(cellKey(1, 1), 0.45);
  assert.deepEqual(world.step([]), ['shieldBreak']);
  run(world, 1);
  assert.deepEqual([p.lives, p.shield], [3, false]);
  run(world, 1);
  world.flames.set(cellKey(1, 1), 0.45);
  assert.ok(world.step([]).includes('hurt'));
  assert.equal(p.lives, 2);
});

test('a skull curses for 10 seconds and then lets go', () => {
  const kinds = new Set<string>();
  const world = emptyWorld();
  const [p] = world.players;
  for (let i = 0; i < 20; i++) {
    world.items.set(cellKey(Math.round(p.x), Math.round(p.y)), 'skull');
    assert.ok(world.step([]).includes('curse'));
    kinds.add(p.curse!.kind);
  }
  assert.deepEqual([...kinds].sort(), ['drop', 'frenzy', 'reverse']);
  world.bombs = [];
  p.curse!.kind = 'frenzy';
  run(world, 9.9);
  assert.ok(p.curse);
  run(world, 0.2);
  assert.equal(p.curse, null);
});

test('each curse does its mischief', () => {
  const cursed = (kind: CurseKind) => {
    const world = emptyWorld();
    Object.assign(world.players[0], { x: 5, curse: { kind, left: 10, dropIn: 0 } });
    run(world, 0.5, right);
    return { world, x: world.players[0].x };
  };
  assert.ok(cursed('reverse').x < 4);
  assert.ok(cursed('frenzy').x > 8);
  assert.equal(cursed('drop').world.bombs.length, 1);
});

test('dropped bombs explode by themselves even with the remote skill', () => {
  const world = emptyWorld({ remote: true });
  Object.assign(world.players[0], { grace: 100, curse: { kind: 'drop', left: 5 * TICK, dropIn: 0 } });
  run(world, 1);
  assert.equal(world.bombs.length, 1);
  run(world, 2);
  assert.equal(world.bombs.length, 0);
});
