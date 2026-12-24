import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellKey } from '../src/core/grid.ts';
import { LEVELS } from '../src/core/levels.ts';
import { STARTING_LOADOUT } from '../src/core/upgrades.ts';
import { World, shareLives } from '../src/core/world.ts';
import type { PlayerInput } from '../src/core/world.ts';
import { checksum } from '../src/net/coop.ts';
import { Lockstep } from '../src/net/lockstep.ts';
import { DIR_LIST, addBomb, brokenRule, emptyWorld, noise, press, run } from './helpers.ts';

function downSecondPlayer() {
  const world = emptyWorld({ lives: 1 }, 2);
  const [helper, fallen] = world.players;
  helper.lives = 3;
  world.flames.set(cellKey(fallen.x, fallen.y), 0.1);
  run(world, 1.5);
  assert.equal(fallen.lives, 0);
  return { world, helper, fallen };
}

test('standing next to a fallen partner for two seconds brings them back with one life', () => {
  const { world, helper, fallen } = downSecondPlayer();
  assert.ok(!run(world, 3).includes('revive'), 'revived from afar');
  Object.assign(helper, { x: 10, y: 9 });
  assert.ok(!run(world, 1.9).includes('revive'), 'revived too early');
  assert.ok(run(world, 0.2).includes('revive'));
  assert.deepEqual([helper.lives, fallen.lives], [2, 1]);
  assert.ok(fallen.grace > 0);
});

test('a revived hero is not trapped by a bomb lying on them', () => {
  const { world, helper, fallen } = downSecondPlayer();
  Object.assign(helper, { x: 10, y: 9 });
  addBomb(world, { x: fallen.x, y: fallen.y }, { fuse: 60 });
  run(world, 2.1);
  assert.equal(brokenRule(world), null);
  run(world, 1, press({}), press({ dir: 'up' }));
  assert.ok(fallen.y < 9, `stayed at ${fallen.y}`);
});

test('a partner on the last life has none to give', () => {
  const { world, helper, fallen } = downSecondPlayer();
  Object.assign(helper, { x: 10, y: 9, lives: 1 });
  assert.ok(!run(world, 4).includes('revive'));
  assert.deepEqual([helper.lives, fallen.lives, fallen.revival], [1, 0, 0]);
});

test('between levels a fallen player also takes a life from the partner', () => {
  assert.deepEqual(shareLives([3, 0]), [2, 1]);
  assert.deepEqual(shareLives([0, 5]), [1, 4]);
  assert.deepEqual(shareLives([1, 0]), [1, 1]);
  assert.deepEqual(shareLives([2, 3]), [2, 3]);
});

for (const latency of [0, 2, 9]) {
  test(`two devices stay identical at every tick with ${latency} frames of latency`, () => {
    for (let seed = 1; seed <= 18; seed++) {
      const loadout = { ...STARTING_LOADOUT, bombs: 3, kick: true, remote: seed % 2 === 0, lives: 50 };
      const mail: { to: number; at: number; tick: number; input: PlayerInput }[] = [];
      let frame = 0;
      const devices = [0, 1].map((me) => {
        const next = noise(seed * 2 + me);
        let dir = DIR_LIST[next(4)];
        const read = () => {
          if (next(25) === 0) dir = DIR_LIST[next(4)];
          return { dir, bomb: next(70) === 0, detonate: next(150) === 0 };
        };
        const lockstep = new Lockstep(me, 3, (tick, input) => mail.push({ to: 1 - me, at: frame + latency, tick, input }));
        return { read, lockstep, world: new World(LEVELS[seed % LEVELS.length], seed, [loadout, loadout]), sums: [] as number[] };
      });
      for (; frame < 2400; frame++) {
        while (mail.length && mail[0].at <= frame) {
          const { to, tick, input } = mail.shift()!;
          devices[to].lockstep.receive(tick, input);
        }
        devices.forEach((d, i) => {
          // The second device skips frames, like a phone that cannot keep up.
          if (i === 1 && frame % 5 === 0) return;
          const inputs = d.lockstep.next(d.read);
          if (!inputs) return;
          d.world.step(inputs);
          d.sums.push(checksum(d.world));
        });
      }
      const [a, b] = devices.map((d) => d.sums);
      const shared = Math.min(a.length, b.length);
      assert.ok(shared > 500, `only ${shared} ticks played`);
      assert.deepEqual(a.slice(0, shared), b.slice(0, shared), `seed ${seed}`);
    }
  });
}
