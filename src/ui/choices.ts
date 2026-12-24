import type { UpgradeKind } from '../core/upgrades.ts';

const CARDS: Record<UpgradeKind, { icon: string; name: string; text: string }> = {
  bomb: { icon: '💣', name: 'Още една бомба', text: 'Слагаш повече наведнъж' },
  range: { icon: '🔥', name: 'По-силен взрив', text: 'Пламъкът стига по-далеч' },
  speed: { icon: '⚡', name: 'Бързи лапи', text: 'Лисо тича по-бързо' },
  life: { icon: '❤️', name: 'Още един живот', text: 'Пазиш го за следващите нива' },
  shield: { icon: '🛡️', name: 'Щит', text: 'Спира един удар' },
  kick: { icon: '👢', name: 'Ритник', text: 'Върви срещу бомба и я ритни' },
  remote: { icon: '📡', name: 'Дистанционно', text: 'Бомбите гърмят, когато кажеш' },
};
const STEPS: Record<string, number> = {
  ArrowUp: -1, ArrowLeft: -1, KeyW: -1, KeyA: -1, ArrowDown: 1, ArrowRight: 1, KeyS: 1, KeyD: 1,
};
// The level can end in the middle of a tap or a key press, which must not pick a reward by accident.
const SETTLE_MS = 450;

export class Choices {
  private readonly box: HTMLElement;
  private kinds: UpgradeKind[] = [];
  private selected = 0;
  private shownAt = 0;
  private onPick: (kind: UpgradeKind) => void = () => {};

  constructor(box: HTMLElement) {
    this.box = box;
    window.addEventListener('keydown', (e) => {
      if (box.hidden || e.repeat) return;
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (digit) this.pick(Number(digit[1]) - 1);
      else if (e.code in STEPS) this.select((this.selected + STEPS[e.code] + this.kinds.length) % this.kinds.length);
      else if (e.code === 'Enter' || e.code === 'NumpadEnter') this.pick(this.selected);
      else return;
      e.preventDefault();
    });
  }

  show(kinds: UpgradeKind[], onPick: (kind: UpgradeKind) => void) {
    this.kinds = kinds;
    this.onPick = onPick;
    this.shownAt = performance.now();
    this.box.replaceChildren(...kinds.map((kind, i) => {
      const { icon, name, text } = CARDS[kind];
      const button = document.createElement('button');
      const parts = { i: icon, b: name, small: text };
      for (const [tag, content] of Object.entries(parts)) {
        button.appendChild(document.createElement(tag)).textContent = content;
      }
      button.addEventListener('click', () => this.pick(i));
      return button;
    }));
    this.box.hidden = false;
    this.select(0);
  }

  hide() { this.box.hidden = true; }

  private select(index: number) {
    this.selected = index;
    [...this.box.children].forEach((b, i) => b.classList.toggle('selected', i === index));
  }

  private pick(index: number) {
    const kind = this.kinds[index];
    if (!kind || this.box.hidden || performance.now() - this.shownAt < SETTLE_MS) return;
    this.hide();
    this.onPick(kind);
  }
}
