import type { Dir } from '../core/grid.ts';

const DEAD_ZONE_PX = 10;
// Without it, a thumb held near a diagonal flickers between two directions.
const AXIS_SWITCH_RATIO = 1.25;

/** Appears under the thumb wherever it lands in the zone, and trails it when it slides past the rim. */
export class Joystick {
  dir: Dir | null = null;
  private readonly base: HTMLElement;
  private readonly knob: HTMLElement;
  private pointer: number | null = null;
  private center = { x: 0, y: 0 };
  private rest = { x: 0, y: 0 };

  constructor(zone: HTMLElement) {
    this.base = zone.firstElementChild as HTMLElement;
    this.knob = this.base.firstElementChild as HTMLElement;
    zone.addEventListener('pointerdown', (e) => {
      if (this.pointer !== null) return;
      e.preventDefault();
      zone.setPointerCapture(e.pointerId);
      const box = this.base.getBoundingClientRect();
      this.rest = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      this.pointer = e.pointerId;
      this.center = { x: e.clientX, y: e.clientY };
      this.base.classList.add('held');
      this.steer(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.pointer) this.steer(e); });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      zone.addEventListener(type, (e) => { if (e.pointerId === this.pointer) this.release(); });
    }
  }

  release() {
    this.pointer = null;
    this.dir = null;
    this.base.classList.remove('held');
    this.base.style.translate = '';
    this.knob.style.translate = '';
  }

  private steer({ clientX, clientY }: PointerEvent) {
    const radius = this.base.offsetWidth / 2;
    let dx = clientX - this.center.x;
    let dy = clientY - this.center.y;
    const distance = Math.hypot(dx, dy);
    if (distance > radius) {
      dx *= radius / distance;
      dy *= radius / distance;
      this.center = { x: clientX - dx, y: clientY - dy };
    }
    this.base.style.translate = `${this.center.x - this.rest.x}px ${this.center.y - this.rest.y}px`;
    this.knob.style.translate = `${dx}px ${dy}px`;
    this.dir = distance < DEAD_ZONE_PX ? null : this.toDir(dx, dy);
  }

  private toDir(dx: number, dy: number): Dir {
    const wasHorizontal = this.dir === 'left' || this.dir === 'right';
    const bias = this.dir === null ? 1 : wasHorizontal ? AXIS_SWITCH_RATIO : 1 / AXIS_SWITCH_RATIO;
    const horizontal = Math.abs(dx) * bias > Math.abs(dy);
    return horizontal ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  }
}
