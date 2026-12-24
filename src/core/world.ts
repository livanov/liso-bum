import type { EnemyKind, ItemKind, Level } from './levels.ts';

export const COLS = 13;
export const ROWS = 11;
export const TICK = 1 / 60;

const FUSE = 2.5;
const FLAME_TIME = 0.45;
const DEATH_PAUSE = 1.1;
const SHIELD_TIME = 2.5;
const HUNTER_SMELL = 7;
const TOUCH_DISTANCE = 0.65;
const EPS = 1e-6;
const ENEMY_SPEED: Record<EnemyKind, number> = { slime: 1.3, hunter: 1.9, ghost: 1.4 };
const LIMITS = { bombs: 6, range: 6, speed: 5 };

export type Dir = 'up' | 'down' | 'left' | 'right';
export type Tile = 'floor' | 'wall' | 'crate' | 'burning';
export type Item = ItemKind | 'exit';
export type Status = 'playing' | 'won' | 'lost';
export type GameEvent = 'place' | 'explode' | 'pickup' | 'hurt' | 'enemyDown' | 'exitOpen' | 'won' | 'lost';

export interface PlayerInput { dir: Dir | null; bomb: boolean }
export interface Loadout { bombs: number; range: number; speed: number }
export interface Player extends Loadout {
  id: number; x: number; y: number; spawn: Cell; facing: Dir; moving: boolean;
  lives: number; shield: number; dying: number;
}
export interface Enemy { id: number; kind: EnemyKind; x: number; y: number; dir: Dir | null; target: Cell }
export interface Bomb { id: number; owner: number; x: number; y: number; fuse: number; range: number; passableFor: Set<number> }
export interface Cell { x: number; y: number }

export const STARTING_LOADOUT: Loadout = { bombs: 1, range: 2, speed: 3.2 };

const VECTORS: Record<Dir, Cell> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};
const DIRS = Object.keys(VECTORS) as Dir[];
const SPAWNS: Cell[] = [{ x: 1, y: 1 }, { x: COLS - 2, y: ROWS - 2 }];

export const cellKey = (x: number, y: number) => y * COLS + x;
const cellOf = (e: Cell): Cell => ({ x: Math.round(e.x), y: Math.round(e.y) });
const manhattan = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Free of rendering, clocks and Math.random so that two devices can later replay the same inputs. */
export class World {
  readonly tiles: Tile[] = [];
  readonly items = new Map<number, Item>();
  readonly flames = new Map<number, number>();
  readonly players: Player[];
  enemies: Enemy[] = [];
  bombs: Bomb[] = [];
  status: Status = 'playing';
  private readonly hidden = new Map<number, Item>();
  private readonly random: () => number;
  private events: GameEvent[] = [];
  private nextId = 1;

  constructor(level: Level, seed: number, loadouts: Loadout[], lives = 3) {
    this.random = seededRandom(seed);
    this.players = loadouts.map((loadout, id) => ({
      ...loadout, id, ...SPAWNS[id], spawn: SPAWNS[id], facing: 'down', moving: false,
      lives, shield: SHIELD_TIME, dying: 0,
    }));
    this.build(level);
  }

  get exitOpen() { return this.enemies.length === 0; }

  tileAt(x: number, y: number): Tile { return this.tiles[cellKey(x, y)] ?? 'wall'; }

  step(inputs: PlayerInput[]): GameEvent[] {
    this.events = [];
    if (this.status !== 'playing') return this.events;
    this.updateFlames();
    this.players.forEach((p, i) => this.updatePlayer(p, inputs[i] ?? { dir: null, bomb: false }));
    this.enemies.forEach((e) => this.updateEnemy(e));
    this.updateBombs();
    this.resolveHits();
    this.resolveOutcome();
    return this.events;
  }

  private build(level: Level) {
    const free: Cell[] = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const border = x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1;
        const wall = border || (x % 2 === 0 && y % 2 === 0);
        this.tiles.push(wall ? 'wall' : 'floor');
        if (!wall && this.players.every((p) => manhattan(p.spawn, { x, y }) > 2)) free.push({ x, y });
      }
    }
    this.shuffle(free);
    const distant = (c: Cell) => this.players.every((p) => manhattan(p.spawn, c) >= 6);
    for (const kind of level.enemies) {
      const cell = free.splice(free.findIndex(distant), 1)[0];
      this.enemies.push({ id: this.nextId++, kind, ...cell, dir: null, target: cell });
    }
    const crates = free.slice(0, Math.round(free.length * level.crateDensity));
    crates.forEach((c) => { this.tiles[cellKey(c.x, c.y)] = 'crate'; });
    const exit = crates.splice(Math.max(0, crates.findIndex(distant)), 1)[0];
    this.hidden.set(cellKey(exit.x, exit.y), 'exit');
    level.items.forEach((item, i) => this.hidden.set(cellKey(crates[i].x, crates[i].y), item));
  }

  private shuffle<T>(list: T[]) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }

  private updateFlames() {
    for (const [key, left] of this.flames) {
      if (left > TICK) { this.flames.set(key, left - TICK); continue; }
      this.flames.delete(key);
      if (this.tiles[key] !== 'burning') continue;
      this.tiles[key] = 'floor';
      const item = this.hidden.get(key);
      if (item) this.items.set(key, item);
    }
  }

  private updatePlayer(p: Player, input: PlayerInput) {
    if (p.dying > 0) {
      p.dying -= TICK;
      if (p.dying <= 0 && p.lives > 0) {
        Object.assign(p, { ...p.spawn, shield: SHIELD_TIME, dying: 0 });
        this.bombs.find((b) => b.x === p.x && b.y === p.y)?.passableFor.add(p.id);
      }
      return;
    }
    p.shield = Math.max(0, p.shield - TICK);
    p.moving = input.dir !== null;
    if (input.dir) {
      p.facing = input.dir;
      this.movePlayer(p, input.dir, p.speed * TICK);
    }
    for (const b of this.bombs) {
      if (Math.abs(b.x - p.x) >= 1 - EPS || Math.abs(b.y - p.y) >= 1 - EPS) b.passableFor.delete(p.id);
    }
    if (input.bomb) this.placeBomb(p);
    this.pickUp(p);
  }

  private movePlayer(p: Player, dir: Dir, distance: number) {
    const along = dir === 'left' || dir === 'right' ? 'x' : 'y';
    const across = along === 'x' ? 'y' : 'x';
    const sign = VECTORS[dir][along];
    const current = sign > 0 ? Math.floor(p[along] + EPS) : Math.ceil(p[along] - EPS);
    const next = current + sign;
    const isOpen = (lane: number, cell = next) => {
      return along === 'x' ? !this.blocksPlayer(p, cell, lane) : !this.blocksPlayer(p, lane, cell);
    };

    let lane = Math.round(p[across]);
    if (!isOpen(lane)) {
      // Corner assist: holding a direction against a pillar slides around it.
      const offset = p[across] - lane;
      const neighbour = lane + Math.sign(offset);
      if (Math.abs(offset) > 0.12 && isOpen(neighbour)) lane = neighbour;
      else return;
    }
    const drift = lane - p[across];
    const correction = Math.min(Math.abs(drift), distance);
    p[across] += Math.sign(drift) * correction;
    if (Math.abs(lane - p[across]) < EPS) p[across] = lane;
    const destination = p[along] + sign * (distance - correction);
    const overshoots = (destination - next) * sign > 0;
    p[along] = overshoots && !isOpen(lane, next + sign) ? next : destination;
  }

  private blocksPlayer(p: Player, x: number, y: number) {
    return this.tileAt(x, y) !== 'floor'
      || this.bombs.some((b) => b.x === x && b.y === y && !b.passableFor.has(p.id));
  }

  private placeBomb(p: Player) {
    const { x, y } = cellOf(p);
    if (this.bombs.filter((b) => b.owner === p.id).length >= p.bombs) return;
    if (this.tileAt(x, y) !== 'floor' || this.bombs.some((b) => b.x === x && b.y === y)) return;
    const overlapping = this.players.filter((o) => Math.abs(o.x - x) < 1 && Math.abs(o.y - y) < 1);
    this.bombs.push({
      id: this.nextId++, owner: p.id, x, y, fuse: FUSE, range: p.range,
      passableFor: new Set(overlapping.map((o) => o.id)),
    });
    this.events.push('place');
  }

  private pickUp(p: Player) {
    const { x, y } = cellOf(p);
    const key = cellKey(x, y);
    const item = this.items.get(key);
    if (!item || item === 'exit') return;
    if (item === 'bomb') p.bombs = Math.min(LIMITS.bombs, p.bombs + 1);
    if (item === 'range') p.range = Math.min(LIMITS.range, p.range + 1);
    if (item === 'speed') p.speed = Math.min(LIMITS.speed, p.speed + 0.5);
    this.items.delete(key);
    this.events.push('pickup');
  }

  private updateEnemy(e: Enemy) {
    let budget = ENEMY_SPEED[e.kind] * TICK;
    const remaining = manhattan(e, e.target);
    if (remaining <= budget) {
      e.x = e.target.x;
      e.y = e.target.y;
      budget -= remaining;
      e.dir = this.chooseDir(e);
      if (!e.dir) return;
      e.target = { x: e.x + VECTORS[e.dir].x, y: e.y + VECTORS[e.dir].y };
    }
    if (!e.dir) return;
    e.x += VECTORS[e.dir].x * budget;
    e.y += VECTORS[e.dir].y * budget;
  }

  private canEnter(kind: EnemyKind, x: number, y: number) {
    const tile = this.tileAt(x, y);
    const passable = tile === 'floor' || (kind === 'ghost' && tile === 'crate');
    return passable && !this.bombs.some((b) => b.x === x && b.y === y);
  }

  private chooseDir(e: Enemy): Dir | null {
    if (e.kind === 'hunter') {
      const scent = this.dirTowardsPlayer(e);
      if (scent) return scent;
    }
    const open = DIRS.filter((d) => this.canEnter(e.kind, e.x + VECTORS[d].x, e.y + VECTORS[d].y));
    if (open.length === 0) return null;
    if (e.dir && open.includes(e.dir) && this.random() < 0.7) return e.dir;
    return open[Math.floor(this.random() * open.length)];
  }

  private dirTowardsPlayer(e: Enemy): Dir | null {
    const prey = new Set(this.players.filter((p) => p.dying <= 0 && p.shield <= 0)
      .map((p) => cellKey(cellOf(p).x, cellOf(p).y)));
    if (prey.size === 0) return null;
    const seen = new Set([cellKey(e.x, e.y)]);
    let frontier: { x: number; y: number; first: Dir | null }[] = [{ x: e.x, y: e.y, first: null }];
    for (let depth = 0; depth < HUNTER_SMELL; depth++) {
      const next: typeof frontier = [];
      for (const c of frontier) {
        for (const d of DIRS) {
          const x = c.x + VECTORS[d].x;
          const y = c.y + VECTORS[d].y;
          const key = cellKey(x, y);
          if (seen.has(key) || !this.canEnter(e.kind, x, y)) continue;
          seen.add(key);
          const first = c.first ?? d;
          if (prey.has(key)) return first;
          next.push({ x, y, first });
        }
      }
      frontier = next;
    }
    return null;
  }

  private updateBombs() {
    this.bombs.forEach((b) => { b.fuse -= TICK; });
    const queue = this.bombs.filter((b) => b.fuse <= 0);
    if (queue.length === 0) return;
    const exploded = new Set(queue);
    const ignite = (x: number, y: number): boolean => {
      const key = cellKey(x, y);
      const tile = this.tileAt(x, y);
      if (tile === 'wall') return false;
      this.flames.set(key, FLAME_TIME);
      if (tile === 'crate') this.tiles[key] = 'burning';
      if (tile !== 'floor') return false;
      if (this.items.has(key) && this.items.get(key) !== 'exit') this.items.delete(key);
      const chained = this.bombs.find((b) => b.x === x && b.y === y);
      if (chained && !exploded.has(chained)) { exploded.add(chained); queue.push(chained); }
      return true;
    };
    for (const b of queue) {
      ignite(b.x, b.y);
      for (const d of DIRS) {
        for (let i = 1; i <= b.range; i++) {
          if (!ignite(b.x + VECTORS[d].x * i, b.y + VECTORS[d].y * i)) break;
        }
      }
    }
    this.bombs = this.bombs.filter((b) => !exploded.has(b));
    this.events.push('explode');
  }

  private resolveHits() {
    const inFlames = (e: Cell) => { const c = cellOf(e); return this.flames.has(cellKey(c.x, c.y)); };
    const survivors = this.enemies.filter((e) => !inFlames(e));
    if (survivors.length < this.enemies.length) {
      this.enemies = survivors;
      this.events.push('enemyDown');
      if (this.exitOpen) this.events.push('exitOpen');
    }
    for (const p of this.players) {
      if (p.dying > 0 || p.shield > 0 || p.lives === 0) continue;
      const touched = this.enemies.some((e) => Math.hypot(e.x - p.x, e.y - p.y) < TOUCH_DISTANCE);
      if (!touched && !inFlames(p)) continue;
      p.lives--;
      p.dying = DEATH_PAUSE;
      this.events.push('hurt');
    }
  }

  private resolveOutcome() {
    if (this.players.every((p) => p.lives === 0 && p.dying <= 0)) {
      this.status = 'lost';
      this.events.push('lost');
      return;
    }
    const atExit = (p: Player) => {
      const { x, y } = cellOf(p);
      return p.dying <= 0 && p.lives > 0 && this.items.get(cellKey(x, y)) === 'exit' && Math.hypot(p.x - x, p.y - y) < 0.35;
    };
    if (this.exitOpen && this.players.some(atExit)) {
      this.status = 'won';
      this.events.push('won');
    }
  }
}
