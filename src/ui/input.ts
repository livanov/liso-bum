import type { Dir } from '../core/grid.ts';
import type { PlayerInput } from '../core/world.ts';
import { Joystick } from './joystick.ts';

// Physical key codes, so the controls work on a Cyrillic layout too.
const KEY_DIRS: Record<string, Dir> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};
// Two keys, so that a hand on the arrows and a hand on WASD both reach one.
const DETONATE_KEYS = new Set(['KeyE', 'KeyX']);

export class Controls {
  private held: Dir[] = [];
  private readonly stick: Joystick;
  private bombQueued = false;
  private detonateQueued = false;

  constructor(stickZone: HTMLElement, bombButton: HTMLElement, detonateButton: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      const dir = KEY_DIRS[e.code];
      if (dir) {
        e.preventDefault();
        if (!e.repeat) this.held = [dir, ...this.held.filter((d) => d !== dir)];
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.bombQueued = true;
      } else if (DETONATE_KEYS.has(e.code) && !e.repeat) {
        this.detonateQueued = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      const dir = KEY_DIRS[e.code];
      if (dir) this.held = this.held.filter((d) => d !== dir);
    });
    window.addEventListener('blur', () => this.reset());

    this.stick = new Joystick(stickZone);
    bombButton.addEventListener('pointerdown', (e) => { e.preventDefault(); this.bombQueued = true; });
    detonateButton.addEventListener('pointerdown', (e) => { e.preventDefault(); this.detonateQueued = true; });
  }

  read(): PlayerInput {
    const input = {
      dir: this.stick.dir ?? this.held[0] ?? null, bomb: this.bombQueued, detonate: this.detonateQueued,
    };
    this.bombQueued = false;
    this.detonateQueued = false;
    return input;
  }

  reset() {
    this.held = [];
    this.stick.release();
    this.bombQueued = false;
    this.detonateQueued = false;
  }
}
