import type { GameEvent } from '../core/world.ts';

type Note = [frequency: number, start: number, length: number];

const TUNES: Partial<Record<GameEvent, Note[]>> = {
  place: [[180, 0, 0.07]],
  pickup: [[660, 0, 0.08], [990, 0.08, 0.12]],
  kick: [[240, 0, 0.05], [420, 0.05, 0.06]],
  teleport: [[500, 0, 0.05], [750, 0.05, 0.05], [1100, 0.1, 0.08]],
  shieldBreak: [[900, 0, 0.06], [600, 0.06, 0.06], [400, 0.12, 0.1]],
  curse: [[320, 0, 0.12], [300, 0.12, 0.12], [240, 0.24, 0.25]],
  bossWarn: [[220, 0, 0.12], [220, 0.2, 0.12]],
  bossStrike: [[140, 0, 0.18]],
  bossHit: [[700, 0, 0.08], [500, 0.08, 0.08], [350, 0.16, 0.14]],
  hurt: [[300, 0, 0.12], [200, 0.12, 0.2]],
  down: [[260, 0, 0.15], [180, 0.15, 0.3]],
  revive: [[440, 0, 0.08], [660, 0.08, 0.08], [880, 0.16, 0.16]],
  ambush: [[330, 0, 0.1], [260, 0.1, 0.1], [330, 0.2, 0.1], [200, 0.3, 0.25]],
  steal: [[700, 0, 0.05], [500, 0.06, 0.05], [700, 0.12, 0.05], [350, 0.18, 0.12]],
  key: [[880, 0, 0.07], [1175, 0.07, 0.14]],
  rescue: [[660, 0, 0.09], [880, 0.09, 0.09], [1100, 0.18, 0.16]],
  cubLost: [[600, 0, 0.12], [420, 0.12, 0.2]],
  tideWarn: [[260, 0, 0.2], [330, 0.2, 0.2], [400, 0.4, 0.25]],
  splash: [[900, 0, 0.04], [600, 0.04, 0.06], [300, 0.1, 0.1]],
  rumble: [[90, 0, 0.3], [80, 0.3, 0.3]],
  erupt: [[120, 0, 0.2]],
  wallFall: [[150, 0, 0.06]],
  enemyDown: [[500, 0, 0.06], [350, 0.06, 0.1]],
  exitOpen: [[520, 0, 0.1], [660, 0.1, 0.1], [780, 0.2, 0.2]],
  won: [[520, 0, 0.12], [660, 0.12, 0.12], [780, 0.24, 0.12], [1040, 0.36, 0.3]],
  lost: [[400, 0, 0.2], [300, 0.2, 0.2], [200, 0.4, 0.4]],
};

export class Sound {
  muted = false;
  private context: AudioContext | null = null;

  /** Mobile browsers only allow audio that was started from a tap. */
  unlock() {
    this.context ??= new AudioContext();
    void this.context.resume();
  }

  play(event: GameEvent) {
    if (this.muted || !this.context) return;
    if (event === 'explode') return this.boom(this.context);
    for (const note of TUNES[event] ?? []) this.beep(this.context, note);
  }

  private beep(ctx: AudioContext, [frequency, start, length]: Note) {
    const at = ctx.currentTime + start;
    const osc = new OscillatorNode(ctx, { type: 'square', frequency });
    const gain = new GainNode(ctx, { gain: 0.06 });
    gain.gain.setValueAtTime(0.06, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length);
  }

  private boom(ctx: AudioContext) {
    const length = 0.45;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const source = new AudioBufferSourceNode(ctx, { buffer });
    const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 500 });
    source.connect(filter).connect(new GainNode(ctx, { gain: 0.5 })).connect(ctx.destination);
    source.start();
  }
}
