import type { Arena } from './boss.ts';
import { COLS, DIRS, ROWS, TICK, cellKey, manhattan, neighbour, pick, walk } from './grid.ts';
import type { Cell, Dir, Walker } from './grid.ts';
import type { EnemyKind } from './levels.ts';

const SPEED: Record<EnemyKind, number> = { slime: 1.3, hunter: 1.9, ghost: 1.4, hedgehog: 1.2, mole: 1.7, thief: 2.1 };
const ANGRY_HEDGEHOG_SPEED = 2.3;
export const HEDGEHOG_GRACE = 1.2;
const HUNTER_SMELL = 7;
const THIEF_SMELL = 6;
const THIEF_FULL_FOR = 5;
const MOLE_ABOVE = 3.5;
const MOLE_BELOW = 1.8;
const MOLE_RETRY = 0.2;
const MOLE_NEAREST = 2;
const MOLE_FARTHEST = 4;

export interface Enemy extends Walker {
  id: number; kind: EnemyKind; hp: number; grace: number;
  /** Seconds a mole still spends under the ground, where nothing touches it and it touches nobody. */
  buried: number;
  /** Until a mole digs in again, or until a thief wants another bomb. */
  timer: number;
}

/** What an enemy may know about and do to the world it lives in. */
export interface Field extends Arena {
  /** Players who can be hurt right now. */
  readonly prey: Cell[];
  readonly bombs: Cell[];
  stealBomb(cell: Cell): boolean;
}

export const createEnemy = (id: number, kind: EnemyKind, cell: Cell): Enemy => ({
  id, kind, ...cell, dir: null, target: { ...cell }, hp: kind === 'hedgehog' ? 2 : 1, grace: 0, buried: 0,
  timer: kind === 'mole' ? MOLE_ABOVE : 0,
});

export function updateEnemy(e: Enemy, field: Field, haste: number) {
  e.grace = Math.max(0, e.grace - TICK);
  if (e.buried > 0) return digOut(e, field);
  e.timer -= TICK;
  const afterBombs = e.kind === 'thief' && e.timer <= 0;
  if (!afterBombs && field.avoidBomb(e) === 'stuck') return;
  const speed = e.kind === 'hedgehog' && e.hp === 1 ? ANGRY_HEDGEHOG_SPEED : SPEED[e.kind];
  walk(e, speed * haste * TICK, () => chooseDir(e, field));
}

function chooseDir(e: Enemy, field: Field): Dir | null {
  const free = (c: Cell) => field.canEnter(c, false);
  if (e.kind === 'hunter') {
    const scent = seek(e, field.prey, HUNTER_SMELL, free);
    if (scent) return scent;
  }
  if (e.kind === 'mole' && e.timer <= 0 && digIn(e, field)) return null;
  if (e.kind === 'thief' && e.timer <= 0) {
    if (field.stealBomb(e)) e.timer = THIEF_FULL_FOR;
    else {
      const loot = seek(e, field.bombs, THIEF_SMELL, (c) => free(c) || field.bombs.some((b) => b.x === c.x && b.y === c.y));
      if (loot) return loot;
    }
  }
  const open = DIRS.filter((d) => field.canEnter(neighbour(e, d), e.kind === 'ghost'));
  if (open.length === 0) return null;
  if (e.dir && open.includes(e.dir) && field.random() < 0.7) return e.dir;
  return pick(open, field.random);
}

/** The first step of the shortest way to any of the goals. */
function seek(from: Cell, goals: Cell[], reach: number, open: (c: Cell) => boolean): Dir | null {
  const wanted = new Set(goals.map((g) => cellKey(Math.round(g.x), Math.round(g.y))));
  if (wanted.size === 0) return null;
  const seen = new Set([cellKey(from.x, from.y)]);
  let frontier: { cell: Cell; first: Dir | null }[] = [{ cell: { x: from.x, y: from.y }, first: null }];
  for (let depth = 0; depth < reach; depth++) {
    const next: typeof frontier = [];
    for (const c of frontier) {
      for (const d of DIRS) {
        const cell = neighbour(c.cell, d);
        const key = cellKey(cell.x, cell.y);
        if (seen.has(key) || !open(cell)) continue;
        seen.add(key);
        const first = c.first ?? d;
        if (wanted.has(key)) return first;
        next.push({ cell, first });
      }
    }
    frontier = next;
  }
  return null;
}

function digIn(e: Enemy, field: Field): boolean {
  const landings: Cell[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const cell = { x, y };
      const distances = field.targets.map((t) => manhattan(t, cell));
      if (distances.every((d) => d >= MOLE_NEAREST) && distances.some((d) => d <= MOLE_FARTHEST) && field.canEnter(cell, false)) {
        landings.push(cell);
      }
    }
  }
  e.timer = MOLE_ABOVE;
  if (landings.length === 0) return false;
  const landing = pick(landings, field.random);
  Object.assign(e, landing, { target: { ...landing }, buried: MOLE_BELOW });
  return true;
}

function digOut(e: Enemy, field: Field) {
  e.buried -= TICK;
  if (e.buried > 0) return;
  if (!field.canEnter(e, false)) e.buried = MOLE_RETRY;
  else {
    e.buried = 0;
    e.timer = MOLE_ABOVE;
  }
}
