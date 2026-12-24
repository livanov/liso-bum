import * as Phaser from 'phaser';
import './style.css';
import { LEVELS } from './core/levels.ts';
import { STARTING_LOADOUT, applyUpgrade, offerUpgrades } from './core/upgrades.ts';
import type { Loadout } from './core/upgrades.ts';
import { World } from './core/world.ts';
import type { GameEvent } from './core/world.ts';
import { BoardScene } from './render/BoardScene.ts';
import type { BoardHost } from './render/BoardScene.ts';
import { CELL } from './render/textures.ts';
import { View } from './render/view.ts';
import { Choices } from './ui/choices.ts';
import { Controls } from './ui/input.ts';
import { Sound } from './ui/sound.ts';

const el = (id: string) => document.getElementById(id)!;

class Game implements BoardHost {
  running = false;
  readonly view = new View();
  world!: World;
  private levelIndex = 0;
  private seed = 0;
  private loadout: Loadout = STARTING_LOADOUT;
  private onContinue = () => {};
  private readonly controls = new Controls(el('stick-zone'), el('bomb'), el('detonate'));
  private readonly choices = new Choices(el('dialog-choices'));
  private readonly sound = new Sound();

  constructor() {
    this.loadLevel(0, STARTING_LOADOUT);
    this.showDialog('Лисо Бум', 'Помогни на Лисо да излезе от лабиринта!', 'Играй', () => this.introduceLevel());
    el('dialog-button').addEventListener('click', () => this.proceed());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' && !e.repeat && !e.defaultPrevented && !this.running && !el('dialog-button').hidden) { e.preventDefault(); this.proceed(); }
      if ((e.code === 'Escape' || e.code === 'KeyP') && this.running) this.pause();
    });
    el('pause').addEventListener('click', () => { if (this.running) this.pause(); });
    el('mute').addEventListener('click', (e) => {
      this.sound.muted = !this.sound.muted;
      const button = e.currentTarget as HTMLElement;
      button.textContent = this.sound.muted ? '🔇' : '🔊';
      button.blur();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.running) this.pause(); });
  }

  get floorTint() { return LEVELS[this.levelIndex].floorTint; }

  readInputs() {
    const input = this.controls.read();
    return [{ ...input, dir: input.dir && this.view.mapDir(input.dir) }];
  }

  onEvents(events: GameEvent[]) {
    events.forEach((e) => this.sound.play(e));
    this.updateHud();
    if (events.includes('won')) this.completeLevel();
    if (events.includes('lost')) {
      this.showDialog('Опа!', 'Животите свършиха, но нивото те чака.', 'Пробвай пак', () => {
        this.loadLevel(this.levelIndex, this.loadout);
        this.resume();
      });
    }
  }

  private loadLevel(index: number, loadout: Loadout) {
    this.levelIndex = index;
    this.loadout = loadout;
    this.seed = Math.floor(Math.random() * 2 ** 32);
    this.world = new World(LEVELS[index], this.seed, [loadout]);
    this.updateHud();
  }

  private introduceLevel() {
    const { name, hint } = LEVELS[this.levelIndex];
    this.showDialog(`Ниво ${this.levelIndex + 1}: ${name}`, hint, 'Напред', () => this.resume());
  }

  private completeLevel() {
    if (this.levelIndex + 1 < LEVELS.length) {
      const { bombs, range, speed, shield, kick, remote } = this.world.players[0];
      this.chooseUpgrade({ bombs, range, speed, shield, kick, remote, lives: this.loadout.lives });
      return;
    }
    this.showDialog('Победа! 🎉', 'Лисо избяга от лабиринта!', 'Отначало', () => {
      this.loadLevel(0, STARTING_LOADOUT);
      this.introduceLevel();
    });
  }

  private chooseUpgrade(loadout: Loadout) {
    const finished = this.levelIndex + 1;
    const advance = () => {
      this.loadLevel(finished, loadout);
      this.introduceLevel();
    };
    const offers = offerUpgrades(loadout, finished, this.seed);
    if (offers.length === 0) return advance();
    this.showDialog(`Ниво ${finished} е минато!`, 'Избери си награда:', '', () => {});
    el('dialog-button').hidden = true;
    this.choices.show(offers, (kind) => {
      applyUpgrade(loadout, kind);
      advance();
    });
  }

  private pause() { this.showDialog('Пауза', 'Лисо си почива.', 'Продължи', () => this.resume()); }

  private resume() {
    this.controls.reset();
    this.running = true;
  }

  private proceed() {
    this.sound.unlock();
    el('dialog').hidden = true;
    this.onContinue();
  }

  private showDialog(title: string, text: string, button: string, onContinue: () => void) {
    this.running = false;
    this.onContinue = onContinue;
    el('dialog-title').textContent = title;
    el('dialog-text').textContent = text;
    el('dialog-button').textContent = button;
    el('dialog-button').hidden = false;
    this.choices.hide();
    el('dialog').hidden = false;
  }

  private updateHud() {
    const p = this.world.players[0];
    el('level').textContent = `Ниво ${this.levelIndex + 1}`;
    el('lives').textContent = `❤️ ${p.lives}`;
    el('bombs').textContent = `💣 ${p.bombs}`;
    el('range').textContent = `🔥 ${p.range}`;
    const { boss, enemies } = this.world;
    el('enemies').textContent = boss ? `👑 ${boss.hp}` : `👾 ${enemies.length}`;
    el('skills').textContent = [p.kick && '👢', p.remote && '📡', p.shield && '🛡️'].filter(Boolean).join('');
    el('detonate').hidden = !p.remote;
  }
}

const game = new Game();
if (import.meta.env.DEV) Object.assign(window, { game });

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'board',
  width: game.view.cols * CELL,
  height: game.view.rows * CELL,
  backgroundColor: '#20243a',
  banner: false,
  audio: { noAudio: true },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: new BoardScene(game),
});
