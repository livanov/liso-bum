import { COLS, ROWS, TICK, cellKey } from '../src/core/grid.ts';
import type { Cell, Dir } from '../src/core/grid.ts';
import type { Level } from '../src/core/levels.ts';
import { STARTING_LOADOUT } from '../src/core/upgrades.ts';
import type { Loadout } from '../src/core/upgrades.ts';
import { World } from '../src/core/world.ts';
import type { Bomb, GameEvent, PlayerInput } from '../src/core/world.ts';

export const NO_INPUT: PlayerInput = { dir: null, bomb: false, detonate: false };
export const press = (input: Partial<PlayerInput>): PlayerInput => ({ ...NO_INPUT, ...input });

const EMPTY_LEVEL: Level = { name: '', hint: '', floorTint: 0, crateDensity: 0, enemies: ['slime'], items: [] };

/** Pillars only: no crates and no enemies, so that a test places exactly what it needs. */
export function emptyWorld(loadout: Partial<Loadout> = {}, players = 1, level: Partial<Level> = {}): World {
  const full = { ...STARTING_LOADOUT, lives: 3, ...loadout };
  const world = new World({ ...EMPTY_LEVEL, crateDensity: 0.02, ...level }, 5, Array.from({ length: players }, () => ({ ...full })));
  world.enemies = [];
  world.tiles.forEach((t, i) => { if (t === 'crate') world.tiles[i] = 'floor'; });
  world.players.forEach((p) => { p.grace = 0; });
  return world;
}

export function run(world: World, seconds: number, ...inputs: PlayerInput[]): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / TICK); i++) events.push(...world.step(inputs));
  return events;
}

export function addBomb(world: World, cell: Cell, extra: Partial<Bomb> = {}): Bomb {
  const bomb: Bomb = {
    id: 1000 + world.bombs.length, owner: 0, ...cell, fuse: 2.5, range: 2, remote: false,
    passableFor: new Set(), slide: null, lag: 0, ...extra,
  };
  world.bombs.push(bomb);
  return bomb;
}

const TOLERANCE = 1e-4;

export function obstacleTouching(world: World, playerId = 0): string | null {
  const p = world.players[playerId];
  for (const x of [Math.floor(p.x + TOLERANCE), Math.ceil(p.x - TOLERANCE)]) {
    for (const y of [Math.floor(p.y + TOLERANCE), Math.ceil(p.y - TOLERANCE)]) {
      if (world.tileAt(x, y) !== 'floor') return `${world.tileAt(x, y)} at ${x},${y}`;
      if (world.bombs.some((b) => b.x === x && b.y === y && !b.passableFor.has(p.id))) return `bomb at ${x},${y}`;
    }
  }
  return null;
}

/** Everything that must be sane at every tick, whatever the players do. */
export function brokenRule(world: World): string | null {
  for (const p of world.players) {
    if (p.dying > 0 || p.lives === 0) continue;
    const obstacle = obstacleTouching(world, p.id);
    if (obstacle) return `hero ${p.id} at ${p.x.toFixed(3)},${p.y.toFixed(3)} overlaps ${obstacle}`;
  }
  const seen = new Set<number>();
  for (const b of world.bombs) {
    const key = cellKey(b.x, b.y);
    if (!Number.isInteger(b.x) || !Number.isInteger(b.y)) return `bomb off the grid at ${b.x},${b.y}`;
    if (!['floor', 'tunnel'].includes(world.tileAt(b.x, b.y))) return `bomb inside ${world.tileAt(b.x, b.y)}`;
    if (seen.has(key)) return `two bombs at ${b.x},${b.y}`;
    if (b.lag < 0 || b.lag > (world.level.lowGravity ? 2 : 1) || (!b.slide && b.lag !== 0)) return `bomb lag ${b.lag}`;
    seen.add(key);
  }
  for (const e of [...world.enemies, ...(world.boss ? [world.boss] : [])]) {
    if (!(e.x >= 1 && e.x <= COLS - 2 && e.y >= 1 && e.y <= ROWS - 2)) return `${e.kind} outside at ${e.x},${e.y}`;
    const tile = world.tileAt(Math.round(e.x), Math.round(e.y));
    if (tile === 'wall' || tile === 'tunnel') return `${e.kind} inside ${tile}`;
  }
  return null;
}

export function noise(seed: number) {
  let state = Math.imul(seed, 2654435761) >>> 0;
  return (n: number) => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state >>> 16) % n; };
}

export const DIR_LIST: Dir[] = ['up', 'down', 'left', 'right'];
