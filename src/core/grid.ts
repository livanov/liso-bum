export const COLS = 13;
export const ROWS = 11;
export const TICK = 1 / 60;
export const EPS = 1e-6;

export type Dir = 'up' | 'down' | 'left' | 'right';
export type Tile = 'floor' | 'wall' | 'crate' | 'burning' | 'tunnel';
export interface Cell { x: number; y: number }

export const VECTORS: Record<Dir, Cell> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};
export const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
export const DIRS = Object.keys(VECTORS) as Dir[];

export const cellKey = (x: number, y: number) => y * COLS + x;
export const cellAt = (key: number): Cell => ({ x: key % COLS, y: Math.floor(key / COLS) });
export const cellOf = (e: Cell): Cell => ({ x: Math.round(e.x), y: Math.round(e.y) });
export const neighbour = (c: Cell, dir: Dir): Cell => ({ x: c.x + VECTORS[dir].x, y: c.y + VECTORS[dir].y });
export const manhattan = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const overlaps = (a: Cell, b: Cell) => Math.abs(a.x - b.x) < 1 - EPS && Math.abs(a.y - b.y) < 1 - EPS;
// Browsers may round Math.hypot differently, which would split two synchronised games.
export const within = (a: Cell, b: Cell, distance: number) => {
  return (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) < distance * distance;
};

export type Random = () => number;

export function seededRandom(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(list: T[], random: Random): T => list[Math.floor(random() * list.length)];

export function shuffle<T>(list: T[], random: Random): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export interface Walker extends Cell { dir: Dir | null; target: Cell }

/** Walks from cell centre to cell centre, asking for a direction only at a centre. */
export function walk(w: Walker, distance: number, chooseDir: () => Dir | null) {
  const remaining = manhattan(w, w.target);
  let budget = distance;
  if (remaining <= budget) {
    w.x = w.target.x;
    w.y = w.target.y;
    budget -= remaining;
    w.dir = chooseDir();
    if (w.dir) w.target = neighbour(w, w.dir);
  }
  if (!w.dir) return;
  w.x += VECTORS[w.dir].x * budget;
  w.y += VECTORS[w.dir].y * budget;
}
