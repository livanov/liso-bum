import { COLS, ROWS } from '../core/world.ts';
import type { Cell, Dir } from '../core/world.ts';

const TRANSPOSED: Record<Dir, Dir> = { up: 'left', left: 'up', down: 'right', right: 'down' };
const TOUCH_TRIM = 0.75;

/**
 * Touch screens are small, so there the outer wall is trimmed to a thin frame, and in portrait
 * the board is mirrored along its diagonal so that its long side follows the long side of the phone.
 */
export class View {
  private readonly touch = window.matchMedia('(any-pointer: coarse)');
  private readonly portrait = window.matchMedia('(orientation: portrait)');

  get transposed() { return this.touch.matches && this.portrait.matches; }
  get trim() { return this.touch.matches ? TOUCH_TRIM : 0; }
  get cols() { return (this.transposed ? ROWS : COLS) - 2 * this.trim; }
  get rows() { return (this.transposed ? COLS : ROWS) - 2 * this.trim; }

  toScreen({ x, y }: Cell): Cell { return this.transposed ? { x: y, y: x } : { x, y }; }

  /** The mirroring is its own inverse, so this maps both screen to board and board to screen. */
  mapDir(dir: Dir): Dir { return this.transposed ? TRANSPOSED[dir] : dir; }

  onChange(listener: () => void) {
    this.touch.addEventListener('change', listener);
    this.portrait.addEventListener('change', listener);
  }
}
