import { COLS, DIRS, ROWS, cellAt, cellKey, manhattan, neighbour, pick, shuffle } from './grid.ts';
import type { Cell, Random, Tile } from './grid.ts';
import type { EnemyKind, ItemKind, Level } from './levels.ts';
import { isMaxed } from './upgrades.ts';
import type { Loadout, UpgradeKind } from './upgrades.ts';

export interface Layout {
  tiles: Tile[];
  hidden: Map<number, ItemKind | 'exit'>;
  ice: Set<number>;
  teleports: Map<number, number>;
  enemies: { kind: EnemyKind; cell: Cell }[];
  /** The lost cub of a 'rescue' level. */
  cub: Cell | null;
}

export const BOSS_CELL: Cell = { x: 7, y: 5 };

const SPAWN_CLEARING = 2;
const ENEMY_DISTANCE = 6;
const TELEPORT_DISTANCE = 6;
const ICE_PATCH_RADIUS = 2;
const FALLBACK_ITEMS: UpgradeKind[] = ['bomb', 'range', 'speed', 'shield'];

const isJunction = (c: Cell) => c.x % 2 === 1 && c.y % 2 === 1;

function staysConnected(tiles: Tile[], closed: number): boolean {
  const open = (key: number) => key !== closed && tiles[key] === 'floor';
  const start = tiles.findIndex((_, key) => open(key));
  const seen = new Set([start]);
  const queue: Cell[] = [cellAt(start)];
  for (const cell of queue) {
    for (const d of DIRS) {
      const next = neighbour(cell, d);
      const key = cellKey(next.x, next.y);
      if (seen.has(key) || !open(key)) continue;
      seen.add(key);
      queue.push(next);
    }
  }
  return seen.size === tiles.filter((_, key) => open(key)).length;
}

export function buildLayout(level: Level, loadouts: Loadout[], spawns: Cell[], random: Random): Layout {
  const tiles: Tile[] = [];
  const hidden: Layout['hidden'] = new Map();
  const ice: Layout['ice'] = new Set();
  const teleports: Layout['teleports'] = new Map();

  let free: Cell[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const border = x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1;
      const wall = border || (x % 2 === 0 && y % 2 === 0);
      tiles.push(wall ? 'wall' : 'floor');
      if (!wall && spawns.every((s) => manhattan(s, { x, y }) > SPAWN_CLEARING)) free.push({ x, y });
    }
  }
  shuffle(free, random);
  const keepClear = (centre: Cell, radius: number) => {
    free = free.filter((c) => manhattan(c, centre) > radius);
  };
  if (level.boss) keepClear(BOSS_CELL, 2);

  // A teleport stands on a junction with clear cells around it: whoever arrives can always
  // drop a bomb beside it and hide around the corner.
  for (let pair = 0; pair < (level.teleportPairs ?? 0); pair++) {
    const from = free.find(isJunction)!;
    const to = free.find((c) => isJunction(c) && manhattan(c, from) >= TELEPORT_DISTANCE);
    if (!to) break;
    teleports.set(cellKey(from.x, from.y), cellKey(to.x, to.y));
    teleports.set(cellKey(to.x, to.y), cellKey(from.x, from.y));
    keepClear(from, 1);
    keepClear(to, 1);
  }

  const passages = free.filter((c) => !isJunction(c));
  for (let dug = 0; dug < (level.tunnels ?? 0) && passages.length > 0;) {
    const cell = passages.pop()!;
    const key = cellKey(cell.x, cell.y);
    if (!staysConnected(tiles, key)) continue;
    tiles[key] = 'tunnel';
    keepClear(cell, 0);
    dug++;
  }

  const distant = (c: Cell) => spawns.every((s) => manhattan(s, c) >= ENEMY_DISTANCE);
  const takeDistant = (from: Cell[]) => from.splice(Math.max(0, from.findIndex(distant)), 1)[0];
  const cub = level.goal === 'rescue' ? takeDistant(free) : null;
  const enemies = level.enemies.map((kind) => ({ kind, cell: takeDistant(free) }));

  const crates = free.slice(0, Math.round(free.length * level.crateDensity));
  crates.forEach((c) => { tiles[cellKey(c.x, c.y)] = 'crate'; });
  const hide = (item: ItemKind | 'exit', c: Cell | undefined) => { if (c) hidden.set(cellKey(c.x, c.y), item); };
  if (!level.boss && !level.arena && level.goal !== 'survive') hide('exit', takeDistant(crates));
  const useful = (kind: ItemKind) => kind === 'skull' || kind === 'key' || loadouts.some((l) => !isMaxed(l, kind));
  const usefulOnly = <T extends ItemKind>(kinds: T[]) => {
    const left = kinds.filter(useful);
    return left.length > 0 ? pick<ItemKind>(left, random) : null;
  };
  const items = level.items.map((item) => (useful(item) ? item : usefulOnly(FALLBACK_ITEMS)));
  if (level.surprise) items.push(usefulOnly(level.surprise));
  for (const item of items) if (item) hide(item, crates.shift());

  for (let patch = 0; patch < (level.icePatches ?? 0); patch++) {
    const centre = pick(free, random);
    for (const c of free) if (manhattan(c, centre) <= ICE_PATCH_RADIUS) ice.add(cellKey(c.x, c.y));
  }
  return { tiles, hidden, ice, teleports, enemies, cub };
}
