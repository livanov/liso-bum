import type { Mode } from '../net/coop.ts';
import type { Link } from '../net/link.ts';
import { explainLinkFailure } from './linkErrors.ts';

const el = (id: string) => document.getElementById(id)!;
const CODE_LENGTH = 4;

/** The code of the room that the page was opened to join, if any. */
export function invitedTo(): string | null {
  const code = location.hash.slice(1).toUpperCase();
  return /^[A-Z0-9]{4}$/.test(code) ? code : null;
}

export function backToTitle() {
  history.replaceState(null, '', location.pathname + location.search);
  location.reload();
}

export class Lobby {
  private readonly onLink: (link: Link, player: 0 | 1) => void;
  private onMode: (mode: Mode) => void = () => {};

  constructor(onLink: (link: Link, player: 0 | 1) => void) {
    this.onLink = onLink;
    el('lobby-host').addEventListener('click', () => void this.host());
    el('lobby-join').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = (el('lobby-input') as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length === CODE_LENGTH) void this.join(code);
      else this.say(`Кодът е от ${CODE_LENGTH} знака.`, true);
    });
    el('lobby-share').addEventListener('click', () => void this.share());
    el('lobby-back').addEventListener('click', backToTitle);
    for (const button of el('lobby-modes').querySelectorAll('button')) {
      button.addEventListener('click', () => this.onMode(button.dataset.mode as Mode));
    }
  }

  open() {
    this.showOnly('lobby-start');
    this.say('');
  }

  chooseMode(onMode: (mode: Mode) => void) {
    this.onMode = onMode;
    this.showOnly('lobby-modes');
    this.say('');
  }

  waitForMode() {
    this.showOnly(null);
    this.say('Свързани! Приятелят ти избира игра…');
  }

  private showOnly(part: string | null) {
    el('lobby').hidden = false;
    for (const id of ['lobby-start', 'lobby-room', 'lobby-modes']) el(id).hidden = id !== part;
  }

  async join(code: string) {
    this.say('Търсим стаята…');
    await this.connect(1, (net) => net.join(code, () => this.say('Намерихме стаята! Свързваме двете устройства, може да отнеме до 40 секунди…')));
  }

  private async host() {
    this.say('Създаваме стая…');
    await this.connect(0, (net) => net.host((code) => {
      el('lobby-code').textContent = code;
      el('lobby-room').hidden = false;
      this.say('Чакаме приятеля ти…');
    }));
  }

  private async connect(player: 0 | 1, open: (net: typeof import('../net/link.ts')) => Promise<Link>) {
    el('lobby-start').hidden = true;
    try {
      const link = await open(await import('../net/link.ts'));
      el('lobby-room').hidden = true;
      this.say('Свързани!');
      this.onLink(link, player);
    } catch (error) {
      // An old invitation must not come back on the next reload.
      history.replaceState(null, '', location.pathname + location.search);
      this.open();
      this.say(explainLinkFailure(error), true);
    }
  }

  private async share() {
    const url = `${location.origin}${location.pathname}#${el('lobby-code').textContent}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Лисо Бум', url });
      else {
        await navigator.clipboard.writeText(url);
        this.say('Линкът е копиран. Чакаме приятеля ти…');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') this.say(url);
    }
  }

  private say(text: string, bad = false) {
    el('lobby-status').textContent = text;
    el('lobby-status').toggleAttribute('data-bad', bad);
  }
}
