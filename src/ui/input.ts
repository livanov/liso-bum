import type { Dir, PlayerInput } from '../core/world.ts';

// Physical key codes, so the controls work on a Cyrillic layout too.
const KEY_DIRS: Record<string, Dir> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};

export class Controls {
  private held: Dir[] = [];
  private touchDir: Dir | null = null;
  private bombQueued = false;

  constructor(pad: HTMLElement, bombButton: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      const dir = KEY_DIRS[e.code];
      if (dir) {
        e.preventDefault();
        if (!e.repeat) this.held = [dir, ...this.held.filter((d) => d !== dir)];
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.bombQueued = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      const dir = KEY_DIRS[e.code];
      if (dir) this.held = this.held.filter((d) => d !== dir);
    });
    window.addEventListener('blur', () => this.reset());

    const steer = (e: PointerEvent) => this.steer(pad, e);
    pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); steer(e); });
    pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) steer(e); });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      pad.addEventListener(type, () => this.setTouchDir(pad, null));
    }
    bombButton.addEventListener('pointerdown', (e) => { e.preventDefault(); this.bombQueued = true; });
  }

  read(): PlayerInput {
    const input = { dir: this.touchDir ?? this.held[0] ?? null, bomb: this.bombQueued };
    this.bombQueued = false;
    return input;
  }

  reset() {
    this.held = [];
    this.touchDir = null;
    this.bombQueued = false;
  }

  private steer(pad: HTMLElement, e: PointerEvent) {
    const box = pad.getBoundingClientRect();
    const dx = e.clientX - (box.left + box.width / 2);
    const dy = e.clientY - (box.top + box.height / 2);
    if (Math.hypot(dx, dy) < box.width * 0.1) return this.setTouchDir(pad, null);
    const horizontal = Math.abs(dx) > Math.abs(dy);
    this.setTouchDir(pad, horizontal ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  }

  private setTouchDir(pad: HTMLElement, dir: Dir | null) {
    this.touchDir = dir;
    pad.dataset.dir = dir ?? '';
  }
}
