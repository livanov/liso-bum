import './style.css';
import { Sound } from '../ui/sound.ts';
import { Minefield } from './field.ts';

const el = (id: string) => document.getElementById(id)!;

const LEVELS = [
  { key: 'easy', name: '🐣 Лесно', cols: 8, rows: 8, mines: 8 },
  { key: 'medium', name: '🦊 Средно', cols: 9, rows: 12, mines: 17 },
  { key: 'hard', name: '🐲 Трудно', cols: 11, rows: 16, mines: 32 },
];
type Level = (typeof LEVELS)[number];

const HOLD_MS = 350;
const HOLD_SLACK_PX = 12;
const RESULT_DELAY_MS = 1400;
const HOW_TO = 'Числото показва колко мини има около квадратчето. Сложи флагче, където мислиш, че има мина.';

// Private browsing may forbid storage; the game goes on without records then.
function bestTime(level: Level): number | null {
  try {
    return Number(localStorage.getItem(`minichki-best-${level.key}`)) || null;
  } catch {
    return null;
  }
}

function saveBestTime(level: Level, seconds: number) {
  try {
    localStorage.setItem(`minichki-best-${level.key}`, String(seconds));
  } catch { /* no storage */ }
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

class Mines {
  field!: Minefield;
  private level: Level = LEVELS[0];
  private buttons: HTMLButtonElement[] = [];
  private flagging = false;
  private seconds = 0;
  private hold = 0;
  private heldAt = { x: 0, y: 0 };
  private wasHeld = false;
  private result = 0;
  private readonly sound = new Sound();

  constructor() {
    this.start(LEVELS[0]);
    this.showMenu('Минички', HOW_TO);
    el('again').addEventListener('click', () => {
      if (this.field.status === 'playing') el('dialog').hidden = true;
      else this.play(this.level);
    });
    el('dig').addEventListener('click', () => this.useFlags(false));
    el('flag').addEventListener('click', () => this.useFlags(true));
    el('menu').addEventListener('click', () => {
      clearTimeout(this.result);
      if (this.field.status === 'playing') this.showMenu('Пауза', HOW_TO, 'Продължи');
      else this.showMenu('Минички', HOW_TO);
    });
    el('mute').addEventListener('click', () => {
      this.sound.muted = !this.sound.muted;
      el('mute').textContent = this.sound.muted ? '🔇' : '🔊';
    });
    this.listenToField(el('field'));
    setInterval(() => {
      if (this.field.status !== 'playing' || document.hidden || !el('dialog').hidden) return;
      this.seconds++;
      this.updateHud();
    }, 1000);
    new ResizeObserver(() => this.fitField()).observe(el('field').parentElement!);
  }

  private listenToField(field: HTMLElement) {
    const indexOf = (e: Event) => this.buttons.indexOf((e.target as HTMLElement).closest('button')!);
    const release = () => clearTimeout(this.hold);
    field.addEventListener('pointerdown', (e) => {
      const index = indexOf(e);
      release();
      this.wasHeld = false;
      if (index < 0) return;
      if (e.button === 2) return this.flag(index);
      if (e.button !== 0) return;
      this.heldAt = { x: e.clientX, y: e.clientY };
      this.hold = window.setTimeout(() => {
        this.wasHeld = true;
        this.flag(index);
        navigator.vibrate?.(30);
      }, HOLD_MS);
    });
    field.addEventListener('pointermove', (e) => {
      if (Math.hypot(e.clientX - this.heldAt.x, e.clientY - this.heldAt.y) > HOLD_SLACK_PX) release();
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) field.addEventListener(type, release);
    field.addEventListener('contextmenu', (e) => e.preventDefault());
    field.addEventListener('click', (e) => {
      const index = indexOf(e);
      if (index < 0 || this.wasHeld) {
        this.wasHeld = false;
        return;
      }
      if (this.flagging && !this.field.cells[index].open) this.flag(index);
      else this.dig(index);
    });
    field.addEventListener('keydown', (e) => {
      const index = indexOf(e);
      if (index < 0) return;
      if (e.code === 'KeyF') return this.flag(index);
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
      if (!step) return;
      e.preventDefault();
      const [dx, dy] = this.turned ? [step[1], step[0]] : step;
      const { cols, rows } = this.field;
      const x = (index % cols) + dx;
      const y = Math.floor(index / cols) + dy;
      if (x >= 0 && x < cols && y >= 0 && y < rows) this.buttons[y * cols + x].focus();
    });
  }

  /** The long side of the field follows the long side of the screen. */
  private get turned() {
    const { clientWidth, clientHeight } = el('field').parentElement!;
    return clientWidth > clientHeight;
  }

  private fitField() {
    const { cols, rows } = this.field;
    const [across, down] = this.turned ? [rows, cols] : [cols, rows];
    const field = el('field');
    field.style.setProperty('--across', String(across));
    field.style.setProperty('--down', String(down));
    field.style.gridAutoFlow = this.turned ? 'column' : 'row';
  }

  private play(level: Level) {
    this.sound.unlock();
    this.start(level);
    el('dialog').hidden = true;
  }

  private start(level: Level) {
    clearTimeout(this.result);
    this.level = level;
    this.field = new Minefield(level.cols, level.rows, level.mines);
    this.seconds = 0;
    this.buttons = this.field.cells.map(() => document.createElement('button'));
    el('field').replaceChildren(...this.buttons);
    this.useFlags(false);
    this.fitField();
    this.draw();
  }

  private useFlags(on: boolean) {
    this.flagging = on;
    el('dig').setAttribute('aria-pressed', String(!on));
    el('flag').setAttribute('aria-pressed', String(on));
  }

  private flag(index: number) {
    const before = this.field.flagsLeft;
    this.field.toggleFlag(index);
    if (this.field.flagsLeft === before) return;
    this.sound.play('kick');
    this.draw();
  }

  private dig(index: number) {
    const isOver = () => this.field.status === 'won' || this.field.status === 'lost';
    if (isOver()) return;
    const opened = () => this.field.cells.filter((c) => c.open).length;
    const before = opened();
    this.field.dig(index);
    if (opened() === before) return;
    this.draw();
    if (isOver()) this.finish();
    else this.sound.play('place');
  }

  private finish() {
    const won = this.field.status === 'won';
    this.sound.play(won ? 'won' : 'explode');
    let title = 'Бум! 💥';
    let text = 'Настъпи мина. Опитай пак!';
    if (won) {
      const best = bestTime(this.level);
      const isRecord = best === null || this.seconds < best;
      if (isRecord) saveBestTime(this.level, Math.max(1, this.seconds));
      title = 'Победа! 🎉';
      text = `Разчисти поляната за ${clock(this.seconds)}.${isRecord && best !== null ? ' Това е нов рекорд! 🏆' : ''}`;
    }
    this.result = window.setTimeout(() => this.showMenu(title, text, 'Отначало'), RESULT_DELAY_MS);
  }

  private showMenu(title: string, text: string, button = '') {
    el('title').textContent = title;
    el('text').textContent = text;
    el('again').textContent = button;
    el('again').hidden = button === '';
    el('levels').replaceChildren(...LEVELS.map((level) => {
      const choice = document.createElement('button');
      const best = bestTime(level);
      choice.textContent = level.name;
      if (best !== null) choice.append(Object.assign(document.createElement('small'), { textContent: ` 🏆 ${clock(best)}` }));
      choice.addEventListener('click', () => this.play(level));
      return choice;
    }));
    el('dialog').hidden = false;
  }

  private draw() {
    const { cells, status } = this.field;
    cells.forEach((cell, i) => {
      const button = this.buttons[i];
      const over = status === 'lost' || status === 'won';
      const showMine = cell.mine && over && !cell.flag;
      const wrongFlag = status === 'lost' && cell.flag && !cell.mine;
      const text = wrongFlag ? '❌' : cell.flag ? '🚩' : cell.open && cell.mine ? '💥' : showMine ? '💣' : cell.open && cell.near ? String(cell.near) : '';
      button.textContent = text;
      button.className = cell.open ? `open near-${cell.near}` : '';
      button.ariaLabel = cell.flag ? 'флагче' : !cell.open ? 'неразкопано' : text || 'празно';
    });
    this.updateHud();
  }

  private updateHud() {
    el('left').textContent = `💣 ${this.field.flagsLeft}`;
    el('time').textContent = `⏱️ ${clock(this.seconds)}`;
  }
}

const mines = new Mines();
if (import.meta.env.DEV) Object.assign(window, { mines });
