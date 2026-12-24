import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Minefield } from '../src/mines/field.ts';

function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

test('the first dig always clears ground and lays exactly the promised mines', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const first = seed % 64;
    const field = new Minefield(8, 8, 8, seeded(seed));
    field.dig(first);
    assert.notEqual(field.status, 'lost');
    assert.equal(field.cells[first].near, 0);
    assert.equal(field.cells.filter((c) => c.mine).length, 8);
    field.cells.forEach((c, i) => assert.equal(c.near, field.around(i).filter((n) => field.cells[n].mine).length));
  }
});

test('opening every safe cell wins, a mine loses', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const [winner, loser] = [1, 2].map(() => new Minefield(11, 16, 32, seeded(seed)));
    winner.dig(0);
    winner.cells.forEach((c, i) => { if (!c.mine && !c.open) winner.dig(i); });
    assert.equal(winner.status, 'won');
    loser.dig(0);
    loser.dig(loser.cells.findIndex((c) => c.mine));
    assert.equal(loser.status, 'lost');
  }
});

test('a flagged cell cannot be dug until the flag is removed', () => {
  const field = new Minefield(8, 8, 8, seeded(5));
  field.toggleFlag(0);
  assert.equal(field.flagsLeft, 7);
  field.dig(0);
  assert.equal(field.cells[0].open, false);
  field.toggleFlag(0);
  field.dig(0);
  assert.equal(field.cells[0].open, true);
});

test('digging a number opens around it only when its mines are flagged', () => {
  const field = new Minefield(8, 8, 8, seeded(9));
  field.dig(0);
  const number = field.cells.findIndex((c, i) => c.open && c.near > 0 && field.around(i).some((n) => !field.cells[n].open && !field.cells[n].mine));
  const opened = () => field.cells.filter((c) => c.open).length;
  const before = opened();
  field.dig(number);
  assert.equal(opened(), before);
  for (const i of field.around(number)) if (field.cells[i].mine) field.toggleFlag(i);
  field.dig(number);
  assert.ok(opened() > before);
  assert.notEqual(field.status, 'lost');
});
