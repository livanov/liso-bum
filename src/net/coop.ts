import { DIRS, TICK } from '../core/grid.ts';
import type { Dir } from '../core/grid.ts';
import type { Loadout, UpgradeKind } from '../core/upgrades.ts';
import type { PlayerInput, World } from '../core/world.ts';
import type { Link } from './link.ts';
import { Lockstep } from './lockstep.ts';

const PING_EVERY_MS = 100;
const PINGS_KEPT = 50;
const PINGS_BEFORE_START = 8;
const MIN_DELAY = 3;
const MAX_DELAY = 12;
const SPARE_TICKS = 2;
const CHECK_EVERY_TICKS = 120;

export type Mode = 'story' | 'tower' | 'arena';
export interface Round {
  mode: Mode; level: number; seed: number; loadouts: Loadout[];
  /** Rounds won so far in the arena. */
  score: number[];
}

type Message =
  | { kind: 'hello'; build: string }
  | { kind: 'ping' | 'pong'; at: number }
  | { kind: 'start'; round: number; delay: number; setup: Round }
  | { kind: 'input'; round: number; tick: number; dir: Dir | null; bomb: boolean; detonate: boolean }
  | { kind: 'pick'; round: number; upgrade: UpgradeKind | null }
  | { kind: 'again' | 'pause' | 'resume'; round: number }
  | { kind: 'check'; round: number; tick: number; sum: number };

export interface CoopEvents {
  onReady(): void;
  onRound(round: Round): void;
  onPicks(picks: (UpgradeKind | null)[]): void;
  onAgain(): void;
  onPause(): void;
  onResume(): void;
  onDrift(): void;
  onOtherBuild(): void;
  onClosed(): void;
}

export function checksum({ players, enemies, bombs, boss, status }: World): number {
  const state = JSON.stringify([
    players.map((p) => [p.x, p.y, p.lives, p.revival]), enemies.map((e) => [e.x, e.y]),
    bombs.map((b) => [b.x, b.y, b.fuse]), boss && [boss.x, boss.y, boss.hp], status,
  ]);
  let sum = 0;
  for (let i = 0; i < state.length; i++) sum = (Math.imul(sum, 31) + state.charCodeAt(i)) | 0;
  return sum;
}

/** The host (player 0) decides when rounds start and with what; everything inside a round is symmetrical. */
export class Coop {
  readonly me: number;
  private readonly link: Link;
  private readonly events: CoopEvents;
  private readonly pinging: ReturnType<typeof setInterval>;
  private lockstep: Lockstep | null = null;
  private round = 0;
  private picks: (UpgradeKind | null | undefined)[] = [];
  private checks = new Map<number, number>();
  private trips: number[] = [];
  private greeted = false;
  private ready = false;
  private closed = false;

  constructor(link: Link, me: 0 | 1, build: string, events: CoopEvents) {
    this.link = link;
    this.me = me;
    this.events = events;
    link.onMessage((raw) => this.receive(raw as Message, build));
    link.onClose(() => this.end(() => events.onClosed()));
    this.send({ kind: 'hello', build });
    this.pinging = setInterval(() => this.send({ kind: 'ping', at: performance.now() }), PING_EVERY_MS);
  }

  get isHost() { return this.me === 0; }

  start(setup: Round) {
    const message = { kind: 'start', round: this.round + 1, delay: this.delay(), setup } as const;
    this.send(message);
    this.begin(message.round, message.delay, setup);
  }

  nextInputs(world: World, read: () => PlayerInput): PlayerInput[] | null {
    if (!this.lockstep) return null;
    const { tick } = this.lockstep;
    const inputs = this.lockstep.next(read);
    if (inputs && tick % CHECK_EVERY_TICKS === 0) {
      const sum = checksum(world);
      this.send({ kind: 'check', round: this.round, tick, sum });
      this.compare(tick, sum);
    }
    return inputs;
  }

  pick(upgrade: UpgradeKind | null) {
    this.send({ kind: 'pick', round: this.round, upgrade });
    this.recordPick(this.me, upgrade);
  }

  askAgain() { this.send({ kind: 'again', round: this.round }); }
  pause() { this.send({ kind: 'pause', round: this.round }); }
  resume() { this.send({ kind: 'resume', round: this.round }); }

  close() { this.end(() => {}); }

  private end(then: () => void) {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pinging);
    this.link.close();
    then();
  }

  private send(message: Message) { if (!this.closed) this.link.send(message); }

  private delay() {
    const sorted = [...this.trips].sort((a, b) => a - b);
    const slow = sorted[Math.floor(sorted.length * 0.9)] ?? 0;
    return Math.min(MAX_DELAY, Math.max(MIN_DELAY, Math.ceil(slow / 2 / (TICK * 1000)) + SPARE_TICKS));
  }

  private begin(round: number, delay: number, setup: Round) {
    this.round = round;
    this.picks = [];
    this.checks.clear();
    this.lockstep = new Lockstep(this.me, delay, (tick, input) => this.send({ kind: 'input', round, tick, ...input }));
    this.events.onRound(setup);
  }

  private receive(message: Message, build: string) {
    if (this.closed) return;
    switch (message.kind) {
      case 'hello':
        if (message.build !== build) return this.end(() => this.events.onOtherBuild());
        this.greeted = true;
        return;
      case 'ping': return this.send({ kind: 'pong', at: message.at });
      case 'pong':
        this.trips = [...this.trips, performance.now() - message.at].slice(-PINGS_KEPT);
        if (this.ready || !this.greeted || this.trips.length < PINGS_BEFORE_START) return;
        this.ready = true;
        return this.events.onReady();
      case 'start':
        if (!this.isHost) this.begin(message.round, message.delay, message.setup);
        return;
    }
    // The other device may still be finishing the previous round.
    if (message.round !== this.round) return;
    switch (message.kind) {
      case 'input': {
        const { tick, dir, bomb, detonate } = message;
        return this.lockstep?.receive(tick, { dir: dir && DIRS.includes(dir) ? dir : null, bomb, detonate });
      }
      case 'pick': return this.recordPick(1 - this.me, message.upgrade);
      case 'again': return this.events.onAgain();
      case 'pause': return this.events.onPause();
      case 'resume': return this.events.onResume();
      case 'check': return this.compare(message.tick, message.sum);
    }
  }

  private recordPick(player: number, upgrade: UpgradeKind | null) {
    this.picks[player] = upgrade;
    const [first, second] = this.picks;
    if (first !== undefined && second !== undefined) this.events.onPicks([first, second]);
  }

  private compare(tick: number, sum: number) {
    const other = this.checks.get(tick);
    if (other === undefined) this.checks.set(tick, sum);
    else {
      this.checks.delete(tick);
      if (other !== sum) this.events.onDrift();
    }
  }
}
