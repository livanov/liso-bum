export interface Cell { mine: boolean; open: boolean; flag: boolean; near: number }

export class Minefield {
  status: 'ready' | 'playing' | 'won' | 'lost' = 'ready';
  readonly cells: Cell[];
  readonly cols: number;
  readonly rows: number;
  readonly mines: number;
  private readonly random: () => number;

  constructor(cols: number, rows: number, mines: number, random: () => number = Math.random) {
    this.cols = cols;
    this.rows = rows;
    this.mines = mines;
    this.random = random;
    this.cells = Array.from({ length: cols * rows }, () => ({ mine: false, open: false, flag: false, near: 0 }));
  }

  get flagsLeft() { return this.mines - this.cells.filter((c) => c.flag).length; }
  private get over() { return this.status === 'won' || this.status === 'lost'; }

  around(index: number): number[] {
    const x = index % this.cols;
    const y = Math.floor(index / this.cols);
    const found: number[] = [];
    for (let ny = Math.max(0, y - 1); ny <= Math.min(this.rows - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(this.cols - 1, x + 1); nx++) {
        if (nx !== x || ny !== y) found.push(ny * this.cols + nx);
      }
    }
    return found;
  }

  toggleFlag(index: number) {
    const cell = this.cells[index];
    if (!this.over && !cell.open) cell.flag = !cell.flag;
  }

  /** On an opened number whose mines are all flagged, opens the rest around it. */
  dig(index: number) {
    const cell = this.cells[index];
    if (this.over || cell.flag) return;
    if (this.status === 'ready') this.layMines(index);
    if (!cell.open) this.open([index]);
    else if (this.around(index).filter((i) => this.cells[i].flag).length === cell.near) this.open(this.around(index));
  }

  /** Mines are laid after the first dig, so that it always clears some ground. */
  private layMines(first: number) {
    const safe = new Set([first, ...this.around(first)]);
    const free = this.cells.map((_, i) => i).filter((i) => !safe.has(i));
    for (let n = 0; n < this.mines; n++) {
      const [index] = free.splice(Math.floor(this.random() * free.length), 1);
      this.cells[index].mine = true;
      for (const i of this.around(index)) this.cells[i].near++;
    }
    this.status = 'playing';
  }

  private open(queue: number[]) {
    for (let index = queue.pop(); index !== undefined; index = queue.pop()) {
      const cell = this.cells[index];
      if (cell.open || cell.flag) continue;
      cell.open = true;
      if (cell.mine) this.status = 'lost';
      else if (cell.near === 0) queue.push(...this.around(index));
    }
    if (this.status === 'playing' && this.cells.every((c) => c.mine || c.open)) this.status = 'won';
  }
}
