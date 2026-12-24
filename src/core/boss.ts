import { COLS, DIRS, ROWS, TICK, cellAt, cellKey, cellOf, manhattan, neighbour, pick, walk } from './grid.ts';
import type { Cell, Dir, Random, Tile, Walker } from './grid.ts';
import type { BossKind, EnemyKind } from './levels.ts';

export type BossMood = 'roam' | 'warn' | 'dash' | 'rest';
export type BossAttack = 'splash' | 'dash' | 'marks' | 'blink' | 'breath' | 'beam';

export interface Boss extends Walker {
  kind: BossKind; hp: number; maxHp: number; grace: number;
  mood: BossMood; timer: number; attack: BossAttack;
  /** Cells shown as dangerous while the boss is warning. */
  aim: number[];
}

export type Avoidance = 'clear' | 'turned' | 'stuck';

/** What a boss may know about and do to the world it lives in. */
export interface Arena {
  readonly random: Random;
  readonly hazards: Map<number, number>;
  readonly targets: Cell[];
  tileAt(x: number, y: number): Tile;
  canEnter(cell: Cell, throughCrates: boolean): boolean;
  spawnEnemy(kind: EnemyKind): void;
  avoidBomb(w: Walker): Avoidance;
  emit(event: 'bossWarn' | 'bossStrike'): void;
}

const TRAITS: Record<BossKind, {
  hp: number; speed: number; cooldown: number; warn: number; rest: number; attacks: BossAttack[]; minion: EnemyKind;
}> = {
  blob: { hp: 3, speed: 1.1, cooldown: 3.2, warn: 1.4, rest: 1.6, attacks: ['splash'], minion: 'slime' },
  bat: { hp: 5, speed: 1.8, cooldown: 1.8, warn: 1.1, rest: 2, attacks: ['dash'], minion: 'hunter' },
  spook: { hp: 7, speed: 1.6, cooldown: 1.5, warn: 1.2, rest: 1, attacks: ['marks', 'blink'], minion: 'ghost' },
  crab: { hp: 6, speed: 1.5, cooldown: 1.8, warn: 1.25, rest: 1.6, attacks: ['splash', 'dash'], minion: 'hedgehog' },
  dragon: { hp: 8, speed: 1.5, cooldown: 1.5, warn: 1.2, rest: 1.3, attacks: ['breath', 'marks'], minion: 'mole' },
  alien: { hp: 9, speed: 1.8, cooldown: 1.3, warn: 1.2, rest: 1.1, attacks: ['beam', 'blink'], minion: 'thief' },
};
const FIRST_COOLDOWN = 4;
const DASH_SPEED = 7;
const SPLASH_REACH = 3;
const HAZARD_TIME = 0.5;
const RANDOM_MARKS = 8;
const MINION_AT_HP: Record<BossKind, number[]> = {
  blob: [2, 1], bat: [3, 1], spook: [5, 3, 1], crab: [5, 3, 1], dragon: [6, 4, 2], alien: [7, 5, 3, 1],
};
export const BOSS_GRACE = 1.6;

export function createBoss(kind: BossKind, cell: Cell): Boss {
  const { hp, attacks } = TRAITS[kind];
  return {
    kind, ...cell, dir: null, target: cell, hp, maxHp: hp, grace: 0,
    mood: 'roam', timer: FIRST_COOLDOWN, attack: attacks[0], aim: [],
  };
}

export function hurtBoss(b: Boss, arena: Arena) {
  b.hp--;
  b.grace = BOSS_GRACE;
  const { minion } = TRAITS[b.kind];
  if (MINION_AT_HP[b.kind].includes(b.hp)) arena.spawnEnemy(minion);
}

export function updateBoss(b: Boss, arena: Arena) {
  const traits = TRAITS[b.kind];
  const throughCrates = b.kind === 'spook';
  const canGo = (d: Dir) => arena.canEnter(neighbour(b, d), throughCrates);
  b.grace = Math.max(0, b.grace - TICK);
  b.timer -= TICK;
  switch (b.mood) {
    case 'roam': {
      if (arena.avoidBomb(b) === 'stuck') return;
      walk(b, traits.speed * TICK, () => (b.timer > 0 ? chooseStep(b, arena, DIRS.filter(canGo)) : null));
      if (b.timer <= 0 && b.dir === null) startWarning(b, arena, DIRS.filter(canGo));
      return;
    }
    case 'warn': {
      if (b.timer > 0) return;
      strike(b, arena);
      return;
    }
    case 'dash': {
      if (arena.avoidBomb(b) !== 'clear') return rest(b);
      walk(b, DASH_SPEED * TICK, () => (b.dir && canGo(b.dir) ? b.dir : null));
      if (b.dir === null) rest(b);
      return;
    }
    case 'rest': {
      if (b.timer > 0) return;
      b.mood = 'roam';
      b.timer = traits.cooldown;
    }
  }
}

function rest(b: Boss) {
  b.mood = 'rest';
  b.timer = TRAITS[b.kind].rest;
}

const nearest = (b: Cell, targets: Cell[]): Cell | null => {
  return targets.reduce<Cell | null>((best, t) => (best && manhattan(b, best) <= manhattan(b, t) ? best : t), null);
};

function chooseStep(b: Boss, arena: Arena, open: Dir[]): Dir | null {
  if (open.length === 0) return null;
  const prey = nearest(b, arena.targets);
  if (prey && arena.random() < 0.5) return closest(b, prey, open);
  if (b.dir && open.includes(b.dir) && arena.random() < 0.6) return b.dir;
  return pick(open, arena.random);
}

const closest = (from: Cell, prey: Cell, open: Dir[]): Dir => {
  const distance = (d: Dir) => manhattan(neighbour(from, d), prey);
  return open.reduce((best, d) => (distance(d) < distance(best) ? d : best));
};

function lane(from: Cell, dir: Dir, reach: number, open: (c: Cell) => boolean): Cell[] {
  const cells: Cell[] = [];
  for (let c = neighbour(from, dir); cells.length < reach && open(c); c = neighbour(c, dir)) cells.push(c);
  return cells;
}

function startWarning(b: Boss, arena: Arena, open: Dir[]) {
  const { attacks, warn } = TRAITS[b.kind];
  const isFloor = (c: Cell) => arena.tileAt(c.x, c.y) === 'floor';
  const aimed: Cell[] = [];
  if (b.attack === 'splash') {
    aimed.push({ x: b.x, y: b.y }, ...DIRS.flatMap((d) => lane(b, d, SPLASH_REACH, isFloor)));
  } else if (b.attack === 'dash') {
    const prey = nearest(b, arena.targets);
    if (open.length > 0) {
      const lanes = open.map((d) => ({ d, cells: lane(b, d, Infinity, (c) => arena.canEnter(c, false)) }));
      const hitting = prey && lanes.find(({ cells }) => cells.some((c) => manhattan(c, prey) < 1));
      b.dir = hitting ? hitting.d : prey ? closest(b, prey, open) : pick(open, arena.random);
      aimed.push(...lanes.find(({ d }) => d === b.dir)!.cells);
    }
  } else if (b.attack === 'breath') {
    const prey = nearest(b, arena.targets);
    const lanes = DIRS.map((d) => ({ d, cells: lane(b, d, Infinity, isFloor) })).filter(({ cells }) => cells.length > 0);
    const away = ({ d }: { d: Dir }) => (prey ? manhattan(neighbour(b, d), prey) : 0);
    aimed.push(...lanes.sort((one, other) => away(one) - away(other)).slice(0, 2).flatMap(({ cells }) => cells));
  } else if (b.attack === 'beam') {
    for (const { x, y } of arena.targets.map(cellOf)) {
      for (let i = 0; i < COLS; i++) aimed.push({ x: i, y });
      for (let i = 0; i < ROWS; i++) aimed.push({ x, y: i });
    }
    aimed.splice(0, aimed.length, ...aimed.filter(isFloor));
  } else {
    const floor: Cell[] = [];
    for (let key = 0; key < COLS * ROWS; key++) if (isFloor(cellAt(key))) floor.push(cellAt(key));
    if (b.attack === 'marks') {
      for (const t of arena.targets) {
        const at = cellOf(t);
        aimed.push(at, ...DIRS.map((d) => neighbour(at, d)).filter(isFloor));
      }
      for (let i = 0; i < RANDOM_MARKS; i++) aimed.push(pick(floor, arena.random));
    } else {
      const landings = floor.filter((c) => arena.canEnter(c, false)
        && arena.targets.every((t) => manhattan(t, c) >= 3) && manhattan(b, c) >= 3);
      if (landings.length > 0) aimed.push(pick(landings, arena.random));
    }
  }
  if (aimed.length === 0) {
    b.attack = attacks[(attacks.indexOf(b.attack) + 1) % attacks.length];
    b.timer = 0.5;
    return;
  }
  b.aim = [...new Set(aimed.map((c) => cellKey(c.x, c.y)))];
  b.mood = 'warn';
  b.timer = warn;
  arena.emit('bossWarn');
}

function strike(b: Boss, arena: Arena) {
  const { attacks } = TRAITS[b.kind];
  const { attack, aim } = b;
  b.aim = [];
  b.attack = attacks[(attacks.indexOf(attack) + 1) % attacks.length];
  arena.emit('bossStrike');
  if (attack === 'dash') {
    b.mood = 'dash';
    return;
  }
  if (attack === 'blink') {
    const landing = cellAt(aim[0]);
    if (arena.canEnter(landing, false)) Object.assign(b, landing, { target: landing, dir: null });
  } else {
    for (const key of aim) arena.hazards.set(key, HAZARD_TIME);
  }
  rest(b);
}
