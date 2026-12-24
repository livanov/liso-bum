import type { PlayerInput } from '../core/world.ts';

const IDLE: PlayerInput = { dir: null, bomb: false, detonate: false };

/**
 * Both devices run the whole game and exchange only button presses. Each press takes effect a few
 * ticks later, which hides the time it needs to reach the other device.
 */
export class Lockstep {
  tick = 0;
  private readonly inputs: Map<number, PlayerInput>[] = [new Map(), new Map()];
  private sampled: number;
  private readonly me: number;
  private readonly delay: number;
  private readonly send: (tick: number, input: PlayerInput) => void;

  constructor(me: number, delay: number, send: (tick: number, input: PlayerInput) => void) {
    this.me = me;
    this.delay = delay;
    this.send = send;
    this.sampled = delay;
  }

  receive(tick: number, input: PlayerInput) { this.inputs[1 - this.me].set(tick, input); }

  /** The inputs of the next tick, or null while the other device's are still on their way. */
  next(read: () => PlayerInput): PlayerInput[] | null {
    if (this.sampled <= this.tick + this.delay) {
      const input = read();
      this.inputs[this.me].set(this.sampled, input);
      this.send(this.sampled, input);
      this.sampled++;
    }
    const { tick } = this;
    const ready = this.inputs.map((q) => q.get(tick) ?? (tick < this.delay ? IDLE : null));
    if (ready.includes(null)) return null;
    this.inputs.forEach((q) => q.delete(tick));
    this.tick++;
    return ready as PlayerInput[];
  }
}
