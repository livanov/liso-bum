import { BOSS_CELL, buildLayout } from './layout.ts';
import { createBoss, hurtBoss, updateBoss } from './boss.ts';
import type { Arena, Avoidance, Boss } from './boss.ts';
import {
  COLS, DIRS, EPS, OPPOSITE, ROWS, TICK, VECTORS, cellAt, cellKey, cellOf, manhattan, neighbour, overlaps, pick, seededRandom,
  walk, within,
} from './grid.ts';
import type { Cell, Dir, Random, Tile, Walker } from './grid.ts';
import type { EnemyKind, ItemKind, Level } from './levels.ts';
import { applyUpgrade } from './upgrades.ts';
import type { Loadout } from './upgrades.ts';

const FUSE = 2.5;
const REMOTE_FUSE = 10;
const FLAME_TIME = 0.45;
const DEATH_PAUSE = 1.1;
const RESPAWN_GRACE = 2.5;
const SHIELD_BREAK_GRACE = 1.5;
export const REVIVE_TIME = 2;
const REVIVE_REACH = 1.2;
const HUNTER_SMELL = 7;
const TOUCH_DISTANCE = 0.65;
const BOSS_TOUCH_DISTANCE = 0.85;
const EXIT_REACH = 0.35;
const TELEPORT_REACH = 0.2;
const KICK_LANE = 0.3;
// Faster than any hero, so a kicked bomb always gets away from whoever kicked it.
const KICKED_SPEED = 9;
const CURSE_TIME = 10;
const CURSE_DROP_EVERY = 1.2;
const FRENZY_SPEED = 7;
const MINION_DISTANCE = 4;
const AMBUSH_SIZE = 3;
const MOST_ENEMIES = 10;
const ENEMY_SPEED: Record<EnemyKind, number> = { slime: 1.3, hunter: 1.9, ghost: 1.4 };
const CURSES: CurseKind[] = ['reverse', 'drop', 'frenzy'];
const SPAWNS: Cell[] = [{ x: 1, y: 1 }, { x: COLS - 2, y: ROWS - 2 }];

export type Item = ItemKind | 'exit';
export type Status = 'playing' | 'won' | 'lost';
export type CurseKind = 'reverse' | 'drop' | 'frenzy';
export type GameEvent = 'place' | 'explode' | 'pickup' | 'hurt' | 'enemyDown' | 'exitOpen' | 'won' | 'lost'
  | 'kick' | 'teleport' | 'shieldBreak' | 'curse' | 'bossWarn' | 'bossStrike' | 'bossHit' | 'down' | 'revive' | 'ambush';

export interface PlayerInput { dir: Dir | null; bomb: boolean; detonate: boolean }
export interface Player extends Loadout {
  id: number; x: number; y: number; spawn: Cell; facing: Dir; moving: boolean;
  /** Seconds left in which nothing can hurt the player. */
  grace: number;
  dying: number;
  curse: { kind: CurseKind; left: number; dropIn: number } | null;
  /** The last heading, which ice does not let go of. */
  slide: Dir | null;
  /** The teleport the player stands on after using it; it works again once they step off. */
  usedTeleport: number | null;
  /** Seconds a partner has already spent bringing this player back. */
  revival: number;
}
export interface Enemy extends Walker { id: number; kind: EnemyKind }
export interface Bomb {
  id: number; owner: number; x: number; y: number; fuse: number; range: number; remote: boolean; passableFor: Set<number>;
  slide: Dir | null;
  /** A sliding bomb already belongs to the cell it enters; this is how far it still is from its centre. */
  lag: number;
}

/** A player with none left gets one from the partner, or a free one when the partner has none to spare. */
export function shareLives(lives: number[]): number[] {
  const shared = [...lives];
  shared.forEach((own, i) => {
    if (own > 0) return;
    const donor = shared.findIndex((l) => l > 1);
    if (donor >= 0) shared[donor]--;
    shared[i] = 1;
  });
  return shared;
}

const IDLE: PlayerInput = { dir: null, bomb: false, detonate: false };

/** Free of rendering, clocks and Math.random so that two devices can later replay the same inputs. */
export class World implements Arena {
  readonly tiles: Tile[];
  readonly ice: Set<number>;
  readonly teleports: Map<number, number>;
  readonly items = new Map<number, Item>();
  readonly flames = new Map<number, number>();
  /** Like flames, but made by a boss: they hurt only players. */
  readonly hazards = new Map<number, number>();
  readonly players: Player[];
  readonly random: Random;
  enemies: Enemy[];
  boss: Boss | null;
  bombs: Bomb[] = [];
  status: Status = 'playing';
  private readonly hidden: Map<number, Item>;
  private readonly ambushers: EnemyKind[];
  private doorHit = false;
  private events: GameEvent[] = [];
  private nextId = 1;

  constructor(level: Level, seed: number, loadouts: Loadout[]) {
    this.random = seededRandom(seed);
    this.players = loadouts.map((loadout, id) => ({
      ...loadout, id, ...SPAWNS[id], spawn: SPAWNS[id], facing: 'down', moving: false,
      grace: RESPAWN_GRACE, dying: 0, curse: null, slide: null, usedTeleport: null, revival: 0,
    }));
    const layout = buildLayout(level, loadouts, SPAWNS.slice(0, loadouts.length), this.random);
    this.tiles = layout.tiles;
    this.ice = layout.ice;
    this.teleports = layout.teleports;
    this.hidden = layout.hidden;
    this.enemies = layout.enemies.map(({ kind, cell }) => ({ id: this.nextId++, kind, ...cell, dir: null, target: cell }));
    this.ambushers = level.enemies.length > 0 ? level.enemies : ['slime'];
    this.boss = level.boss ? createBoss(level.boss, BOSS_CELL) : null;
  }

  get exitOpen() { return this.enemies.length === 0 && !this.boss; }
  get targets(): Player[] { return this.players.filter((p) => p.dying <= 0 && p.lives > 0); }

  tileAt(x: number, y: number): Tile { return this.tiles[cellKey(x, y)] ?? 'wall'; }

  step(inputs: PlayerInput[]): GameEvent[] {
    this.events = [];
    if (this.status !== 'playing') return this.events;
    this.updateFlames();
    this.players.forEach((p, i) => this.updatePlayer(p, inputs[i] ?? IDLE));
    for (const e of this.enemies) {
      if (this.avoidBomb(e) !== 'stuck') walk(e, ENEMY_SPEED[e.kind] * TICK, () => this.chooseDir(e));
    }
    if (this.boss) updateBoss(this.boss, this);
    this.updateBombs();
    this.resolveHits();
    this.resolveOutcome();
    return this.events;
  }

  emit(event: GameEvent) { this.events.push(event); }

  canEnter({ x, y }: Cell, throughCrates: boolean) {
    const tile = this.tileAt(x, y);
    return (tile === 'floor' || (throughCrates && tile === 'crate')) && !this.bombAt(x, y);
  }

  /** Turns a walker back when a bomb has landed in the cell it was already heading for. */
  avoidBomb(w: Walker): Avoidance {
    if (!w.dir || !this.bombAt(w.target.x, w.target.y) || manhattan(w, w.target) < EPS) return 'clear';
    const back = OPPOSITE[w.dir];
    const retreat = neighbour(w.target, back);
    if (this.bombAt(retreat.x, retreat.y)) return 'stuck';
    w.dir = back;
    w.target = retreat;
    return 'turned';
  }

  /** Blowing up the uncovered door lets out more enemies, once its flames die down. */
  private springAmbush(key: number) {
    this.doorHit = false;
    const count = Math.min(AMBUSH_SIZE, MOST_ENEMIES - this.enemies.length);
    if (count <= 0) return;
    const cell = cellAt(key);
    for (let i = 0; i < count; i++) {
      this.enemies.push({ id: this.nextId++, kind: pick(this.ambushers, this.random), ...cell, dir: null, target: cell });
    }
    this.emit('ambush');
  }

  spawnEnemy(kind: EnemyKind) {
    const cells: Cell[] = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const cell = { x, y };
        const near = this.players.some((p) => manhattan(p, cell) < MINION_DISTANCE || manhattan(p.spawn, cell) < MINION_DISTANCE);
        if (!near && !this.flames.has(cellKey(x, y)) && this.canEnter(cell, false)) cells.push(cell);
      }
    }
    if (cells.length === 0) return;
    const cell = pick(cells, this.random);
    this.enemies.push({ id: this.nextId++, kind, ...cell, dir: null, target: cell });
  }

  private bombAt(x: number, y: number) { return this.bombs.find((b) => b.x === x && b.y === y); }

  private updateFlames() {
    for (const [key, left] of this.hazards) {
      if (left > TICK) this.hazards.set(key, left - TICK);
      else this.hazards.delete(key);
    }
    for (const [key, left] of this.flames) {
      if (left > TICK) { this.flames.set(key, left - TICK); continue; }
      this.flames.delete(key);
      if (this.doorHit && this.items.get(key) === 'exit') this.springAmbush(key);
      if (this.tiles[key] !== 'burning') continue;
      this.tiles[key] = 'floor';
      const item = this.hidden.get(key);
      if (item) this.items.set(key, item);
    }
  }

  private updatePlayer(p: Player, input: PlayerInput) {
    if (p.dying > 0) {
      p.dying -= TICK;
      if (p.dying > 0) return;
      if (p.lives > 0) this.respawn(p);
      else {
        Object.assign(p, cellOf(p));
        if (this.players.length > 1) this.emit('down');
      }
      return;
    }
    if (p.lives === 0) return this.awaitRevival(p);
    p.grace = Math.max(0, p.grace - TICK);
    const distance = (p.curse?.kind === 'frenzy' ? FRENZY_SPEED : p.speed) * TICK;
    const wanted = input.dir && p.curse?.kind === 'reverse' ? OPPOSITE[input.dir] : input.dir;
    const dir = this.steer(p, wanted, distance);
    p.moving = dir !== null;
    if (dir) {
      const { x, y } = p;
      p.facing = dir;
      if (p.kick) this.kickBomb(p, dir);
      this.movePlayer(p, dir, distance);
      if (p.x === x && p.y === y) p.slide = null;
    }
    this.useTeleport(p);
    for (const b of this.bombs) if (!overlaps(b, p)) b.passableFor.delete(p.id);
    if (input.bomb) this.placeBomb(p, p.remote);
    if (input.detonate) for (const b of this.bombs) if (b.remote && b.owner === p.id) b.fuse = 0;
    this.sufferCurse(p);
    this.pickUp(p);
  }

  private awaitRevival(p: Player) {
    const donor = this.targets.find((o) => o.lives > 1 && within(o, p, REVIVE_REACH));
    p.revival = donor ? p.revival + TICK : Math.max(0, p.revival - TICK);
    if (!donor || p.revival < REVIVE_TIME) return;
    donor.lives--;
    Object.assign(p, { lives: 1, revival: 0, grace: RESPAWN_GRACE, slide: null, usedTeleport: null });
    for (const b of this.bombs) if (overlaps(b, p)) b.passableFor.add(p.id);
    this.emit('revive');
  }

  private respawn(p: Player) {
    Object.assign(p, { ...p.spawn, grace: RESPAWN_GRACE, dying: 0, curse: null, slide: null, usedTeleport: null });
    this.bombAt(p.x, p.y)?.passableFor.add(p.id);
  }

  /** On ice a hero keeps going without input and can turn only at the centre of a cell. */
  private steer(p: Player, wanted: Dir | null, distance: number): Dir | null {
    const cell = cellOf(p);
    if (!p.slide || !this.ice.has(cellKey(cell.x, cell.y))) return p.slide = wanted;
    const along = VECTORS[p.slide].x ? 'x' : 'y';
    const centred = Math.abs(p[along] - cell[along]) <= distance / 2 + EPS;
    if (wanted && centred) {
      const next = neighbour(cell, wanted);
      if (!this.blocksPlayer(p, next.x, next.y)) p.slide = wanted;
    }
    return p.slide;
  }

  private movePlayer(p: Player, dir: Dir, distance: number) {
    const along = VECTORS[dir].x ? 'x' : 'y';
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
      const beside = lane + Math.sign(offset);
      if (Math.abs(offset) > 0.12 && isOpen(beside)) lane = beside;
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
    if (this.tileAt(x, y) !== 'floor') return true;
    const bomb = this.bombAt(x, y);
    return bomb !== undefined && !bomb.passableFor.has(p.id);
  }

  private kickBomb(p: Player, dir: Dir) {
    const along = VECTORS[dir].x ? 'x' : 'y';
    const across = along === 'x' ? 'y' : 'x';
    const cell = cellOf(p);
    const ahead = neighbour(cell, dir);
    const bomb = this.bombAt(ahead.x, ahead.y);
    if (!bomb || bomb.slide || bomb.passableFor.has(p.id)) return;
    const touching = Math.abs(p[along] - cell[along]) < EPS && Math.abs(p[across] - cell[across]) < KICK_LANE;
    if (touching && this.slideInto(bomb, neighbour(bomb, dir))) {
      bomb.slide = dir;
      this.emit('kick');
    }
  }

  private isFreeForBomb(cell: Cell) {
    const tile = this.tileAt(cell.x, cell.y);
    return (tile === 'floor' || tile === 'tunnel') && !this.bombAt(cell.x, cell.y)
      && !this.targets.some((p) => overlaps(p, cell))
      && !this.enemies.some((e) => overlaps(e, cell))
      && !(this.boss && overlaps(this.boss, cell));
  }

  private slideInto(b: Bomb, cell: Cell): boolean {
    if (!this.isFreeForBomb(cell)) return false;
    Object.assign(b, cell);
    b.lag += 1;
    b.passableFor.clear();
    if (this.flames.has(cellKey(cell.x, cell.y))) b.fuse = 0;
    return true;
  }

  private slideBomb(b: Bomb) {
    if (!b.slide) return;
    b.lag -= KICKED_SPEED * TICK;
    if (b.lag > 0) return;
    const exit = this.teleportExit(b);
    if (exit && this.isFreeForBomb(exit)) {
      Object.assign(b, exit);
      this.emit('teleport');
    }
    if (this.slideInto(b, neighbour(b, b.slide))) return;
    b.slide = null;
    b.lag = 0;
  }

  private teleportExit(from: Cell): Cell | null {
    const key = this.teleports.get(cellKey(from.x, from.y));
    return key === undefined ? null : cellAt(key);
  }

  private useTeleport(p: Player) {
    const cell = cellOf(p);
    const key = cellKey(cell.x, cell.y);
    if (p.usedTeleport !== key) p.usedTeleport = null;
    const exit = this.teleportExit(cell);
    if (!exit || p.usedTeleport === key || !within(p, cell, TELEPORT_REACH)) return;
    p.usedTeleport = key;
    if (this.bombAt(exit.x, exit.y)) return;
    Object.assign(p, exit);
    p.usedTeleport = cellKey(exit.x, exit.y);
    this.emit('teleport');
  }

  private sufferCurse(p: Player) {
    if (!p.curse) return;
    p.curse.left -= TICK;
    p.curse.dropIn -= TICK;
    if (p.curse.kind === 'drop' && p.curse.dropIn <= 0) {
      p.curse.dropIn = CURSE_DROP_EVERY;
      this.placeBomb(p, false);
    }
    if (p.curse.left <= 0) p.curse = null;
  }

  private placeBomb(p: Player, remote: boolean) {
    const { x, y } = cellOf(p);
    if (this.bombs.filter((b) => b.owner === p.id).length >= p.bombs) return;
    if (this.tileAt(x, y) !== 'floor' || this.bombAt(x, y)) return;
    this.bombs.push({
      id: this.nextId++, owner: p.id, x, y, fuse: remote ? REMOTE_FUSE : FUSE, range: p.range, remote,
      passableFor: new Set(this.players.filter((o) => overlaps(o, { x, y })).map((o) => o.id)),
      slide: null, lag: 0,
    });
    this.emit('place');
  }

  private pickUp(p: Player) {
    const { x, y } = cellOf(p);
    const key = cellKey(x, y);
    const item = this.items.get(key);
    if (!item || item === 'exit') return;
    this.items.delete(key);
    if (item === 'skull') {
      p.curse = { kind: pick(CURSES, this.random), left: CURSE_TIME, dropIn: 0 };
      this.emit('curse');
      return;
    }
    applyUpgrade(p, item);
    this.emit('pickup');
  }

  private chooseDir(e: Enemy): Dir | null {
    if (e.kind === 'hunter') {
      const scent = this.dirTowardsPlayer(e);
      if (scent) return scent;
    }
    const open = DIRS.filter((d) => this.canEnter(neighbour(e, d), e.kind === 'ghost'));
    if (open.length === 0) return null;
    if (e.dir && open.includes(e.dir) && this.random() < 0.7) return e.dir;
    return pick(open, this.random);
  }

  private dirTowardsPlayer(e: Enemy): Dir | null {
    const prey = new Set(this.targets.filter((p) => p.grace <= 0).map((p) => cellKey(cellOf(p).x, cellOf(p).y)));
    if (prey.size === 0) return null;
    const seen = new Set([cellKey(e.x, e.y)]);
    let frontier: { cell: Cell; first: Dir | null }[] = [{ cell: { x: e.x, y: e.y }, first: null }];
    for (let depth = 0; depth < HUNTER_SMELL; depth++) {
      const next: typeof frontier = [];
      for (const c of frontier) {
        for (const d of DIRS) {
          const cell = neighbour(c.cell, d);
          const key = cellKey(cell.x, cell.y);
          if (seen.has(key) || !this.canEnter(cell, false)) continue;
          seen.add(key);
          const first = c.first ?? d;
          if (prey.has(key)) return first;
          next.push({ cell, first });
        }
      }
      frontier = next;
    }
    return null;
  }

  private updateBombs() {
    for (const b of this.bombs) {
      b.fuse -= TICK;
      this.slideBomb(b);
    }
    const queue = this.bombs.filter((b) => b.fuse <= 0);
    if (queue.length === 0) return;
    const exploded = new Set(queue);
    const ignite = (x: number, y: number): boolean => {
      const key = cellKey(x, y);
      const tile = this.tileAt(x, y);
      if (tile === 'wall') return false;
      this.flames.set(key, FLAME_TIME);
      if (tile === 'crate') this.tiles[key] = 'burning';
      if (tile === 'crate' || tile === 'burning') return false;
      if (this.items.get(key) === 'exit') this.doorHit = true;
      else this.items.delete(key);
      const chained = this.bombAt(x, y);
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
    this.emit('explode');
  }

  private resolveHits() {
    const isIn = (area: Map<number, number>, e: Cell) => { const c = cellOf(e); return area.has(cellKey(c.x, c.y)); };
    const wasOpen = this.exitOpen;
    const survivors = this.enemies.filter((e) => !isIn(this.flames, e));
    if (survivors.length < this.enemies.length) {
      this.enemies = survivors;
      this.emit('enemyDown');
    }
    const { boss } = this;
    if (boss && boss.grace <= 0 && isIn(this.flames, boss)) {
      hurtBoss(boss, this);
      this.emit('bossHit');
      if (boss.hp === 0) {
        this.boss = null;
        this.hazards.clear();
        this.revealExit(cellOf(boss));
      }
    }
    if (this.exitOpen && !wasOpen) this.emit('exitOpen');

    for (const p of this.targets) {
      if (p.grace > 0) continue;
      const touched = this.enemies.some((e) => within(e, p, TOUCH_DISTANCE))
        || (this.boss !== null && within(this.boss, p, BOSS_TOUCH_DISTANCE));
      if (!touched && !isIn(this.flames, p) && !isIn(this.hazards, p)) continue;
      if (p.shield) {
        p.shield = false;
        p.grace = SHIELD_BREAK_GRACE;
        this.emit('shieldBreak');
        continue;
      }
      p.lives--;
      p.dying = DEATH_PAUSE;
      p.curse = null;
      this.emit('hurt');
    }
  }

  private revealExit({ x, y }: Cell) {
    const key = cellKey(x, y);
    if (this.tiles[key] === 'floor') this.items.set(key, 'exit');
    else this.hidden.set(key, 'exit');
  }

  private resolveOutcome() {
    if (this.players.every((p) => p.lives === 0 && p.dying <= 0)) {
      this.status = 'lost';
      this.emit('lost');
      return;
    }
    const atExit = (p: Player) => {
      const cell = cellOf(p);
      return this.items.get(cellKey(cell.x, cell.y)) === 'exit' && within(p, cell, EXIT_REACH);
    };
    if (this.exitOpen && this.targets.some(atExit)) {
      this.status = 'won';
      this.emit('won');
    }
  }
}
