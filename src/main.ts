import * as Phaser from 'phaser';
import './style.css';
import { LEVELS } from './core/levels.ts';
import { STARTING_LOADOUT, applyUpgrade, offerUpgrades } from './core/upgrades.ts';
import type { Loadout, UpgradeKind } from './core/upgrades.ts';
import { World } from './core/world.ts';
import type { GameEvent } from './core/world.ts';
import { Coop } from './net/coop.ts';
import type { Round } from './net/coop.ts';
import type { Link } from './net/link.ts';
import { BoardScene } from './render/BoardScene.ts';
import type { BoardHost } from './render/BoardScene.ts';
import { CELL } from './render/textures.ts';
import { View } from './render/view.ts';
import { Choices } from './ui/choices.ts';
import { Controls } from './ui/input.ts';
import { Lobby, backToTitle, invitedTo } from './ui/lobby.ts';
import { Sound } from './ui/sound.ts';

const el = (id: string) => document.getElementById(id)!;

const HERO_NAMES = ['оранжевото', 'синьото'];
const HERO_ICONS = ['🟠', '🔵'];
const WAITING_AFTER_MS = 700;

class Game implements BoardHost {
  running = false;
  readonly view = new View();
  world!: World;
  private coop: Coop | null = null;
  private round!: Round;
  private paused = false;
  private againAsked = false;
  private waitingSince: number | null = null;
  private onContinue = () => {};
  private readonly controls = new Controls(el('stick-zone'), el('bomb'), el('detonate'));
  private readonly choices = new Choices(el('dialog-choices'));
  private readonly sound = new Sound();
  private readonly lobby = new Lobby((link, player) => this.playTogether(link, player));

  constructor() {
    this.prepare(this.newRound(0, [STARTING_LOADOUT]));
    this.showTitle();
    el('dialog-button').addEventListener('click', () => this.proceed());
    el('dialog-friend').addEventListener('click', () => this.openLobby());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' && !e.repeat && !e.defaultPrevented && !this.running && !el('dialog-button').hidden) { e.preventDefault(); this.proceed(); }
      if ((e.code === 'Escape' || e.code === 'KeyP') && this.running) this.pause();
    });
    window.addEventListener('hashchange', () => { if (invitedTo()) location.reload(); });
    window.addEventListener('pagehide', () => this.coop?.close());
    window.addEventListener('pageshow', (e) => { if (e.persisted && this.coop) backToTitle(); });
    el('pause').addEventListener('click', () => { if (this.running) this.pause(); });
    el('mute').addEventListener('click', (e) => {
      this.sound.muted = !this.sound.muted;
      const button = e.currentTarget as HTMLElement;
      button.textContent = this.sound.muted ? '🔇' : '🔊';
      button.blur();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.running) this.pause(); });
  }

  get floorTint() { return LEVELS[this.round.level].floorTint; }
  private get me() { return this.coop?.me ?? 0; }

  readInputs() {
    const read = () => {
      const input = this.controls.read();
      return { ...input, dir: input.dir && this.view.mapDir(input.dir) };
    };
    const inputs = this.coop ? this.coop.nextInputs(this.world, read) : [read()];
    if (inputs) this.waitingSince = null;
    else this.waitingSince ??= performance.now();
    el('waiting').hidden = this.waitingSince === null || performance.now() - this.waitingSince < WAITING_AFTER_MS;
    return inputs;
  }

  onEvents(events: GameEvent[]) {
    events.forEach((e) => this.sound.play(e));
    this.updateHud();
    if (events.includes('won')) this.completeLevel();
    if (events.includes('lost')) {
      this.showDialog('Опа!', 'Животите свършиха, но нивото те чака.', 'Пробвай пак', () => this.playAgain());
      if (this.againAsked) this.playAgain();
    }
  }

  private showTitle() {
    const code = invitedTo();
    if (code) {
      this.showDialog('Лисо Бум', `Канят те да играете заедно в стая ${code}.`, 'Влез', () => {
        this.openLobby();
        void this.lobby.join(code);
      });
      return;
    }
    this.showDialog('Лисо Бум', 'Помогни на Лисо да излезе от лабиринта!', 'Играй', () => this.introduceLevel());
    el('dialog-friend').hidden = false;
  }

  private openLobby() {
    this.sound.unlock();
    this.showDialog('Играй с приятел', 'Двете устройства трябва да са в една и съща Wi-Fi мрежа.', '', () => {});
    this.lobby.open();
  }

  private playTogether(link: Link, player: 0 | 1) {
    const leave = (title: string, text: string) => {
      el('waiting').hidden = true;
      this.showDialog(title, text, 'Към началото', backToTitle);
    };
    const coop = new Coop(link, player, __BUILD__, {
      onReady: () => { if (coop.isHost) coop.start(this.newRound(0, [STARTING_LOADOUT, STARTING_LOADOUT])); },
      onRound: (round) => this.begin(round),
      onPicks: (picks) => { if (coop.isHost) this.nextLevel(picks); },
      onAgain: () => {
        if (this.world.status === 'playing') this.againAsked = true;
        else this.playAgain();
      },
      onPause: () => { if (this.running) this.showPause('Другият играч си почива.'); },
      onResume: () => {
        if (!this.paused) return;
        el('dialog').hidden = true;
        this.resume();
      },
      onDrift: () => { if (coop.isHost) coop.start(this.newRound(this.round.level, this.round.loadouts)); },
      onOtherBuild: () => leave('Различни версии', 'Презаредете играта и на двете устройства и опитайте пак.'),
      onClosed: () => leave('Връзката прекъсна', 'Другият играч вече не е тук.'),
    });
    this.coop = coop;
    document.body.classList.add('coop');
  }

  private newRound(level: number, loadouts: Loadout[], intro = true): Round {
    return { level, seed: Math.floor(Math.random() * 2 ** 32), loadouts, intro };
  }

  private start(round: Round) {
    if (this.coop) this.coop.start(round);
    else this.begin(round);
  }

  private begin(round: Round) {
    this.prepare(round);
    if (round.intro) return this.introduceLevel();
    el('dialog').hidden = true;
    this.resume();
  }

  private prepare(round: Round) {
    this.round = round;
    this.againAsked = false;
    this.waitingSince = null;
    this.world = new World(LEVELS[round.level], round.seed, round.loadouts);
    this.updateHud();
  }

  private introduceLevel() {
    const { name, hint } = LEVELS[this.round.level];
    const together = this.coop && this.round.level === 0
      ? `Ти си ${HERO_NAMES[this.me]} Лисо. Ако приятелят ти падне, застани до него за 2 секунди. ` : '';
    this.showDialog(`Ниво ${this.round.level + 1}: ${name}`, together + hint, 'Напред', () => this.resume());
  }

  private completeLevel() {
    const finished = this.round.level + 1;
    if (finished < LEVELS.length) return this.chooseUpgrade(finished);
    this.showDialog('Победа! 🎉', 'Лисо избяга от лабиринта!', 'Отначало', () => this.playAgain());
    if (this.againAsked) this.playAgain();
  }

  /** What a player keeps after a level: the skills found in it, but the full lives they entered with. */
  private carried(player: number): Loadout {
    const { bombs, range, speed, shield, kick, remote } = this.world.players[player];
    return { bombs, range, speed, shield, kick, remote, lives: this.round.loadouts[player].lives };
  }

  private offers(player: number) {
    return offerUpgrades(this.carried(player), this.round.level + 1, this.round.seed, player);
  }

  private chooseUpgrade(finished: number) {
    const choose = (kind: UpgradeKind | null) => {
      if (!this.coop) return this.nextLevel([kind]);
      this.showWaiting(`Ниво ${finished} е минато!`);
      this.coop.pick(kind);
    };
    const offers = this.offers(this.me);
    if (offers.length === 0) return choose(null);
    this.showDialog(`Ниво ${finished} е минато!`, 'Избери си награда:', '', () => {});
    this.choices.show(offers, choose);
  }

  private nextLevel(picks: (UpgradeKind | null)[]) {
    const loadouts = picks.map((kind, player) => {
      const loadout = this.carried(player);
      if (kind && this.offers(player).includes(kind)) applyUpgrade(loadout, kind);
      return loadout;
    });
    this.start(this.newRound(this.round.level + 1, loadouts));
  }

  private playAgain() {
    if (this.coop && !this.coop.isHost) {
      this.showWaiting('Още малко');
      this.coop.askAgain();
    } else if (this.world.status === 'won') {
      this.start(this.newRound(0, this.round.loadouts.map(() => STARTING_LOADOUT)));
    } else {
      this.start(this.newRound(this.round.level, this.round.loadouts, false));
    }
  }

  private pause() {
    this.coop?.pause();
    this.showPause('Лисо си почива.');
  }

  private showPause(text: string) {
    this.showDialog('Пауза', text, 'Продължи', () => {
      this.coop?.resume();
      this.resume();
    });
    this.paused = true;
  }

  private showWaiting(title: string) { this.showDialog(title, 'Чакаме другия играч…', '', () => {}); }

  private resume() {
    this.paused = false;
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
    this.paused = false;
    this.onContinue = onContinue;
    el('dialog-title').textContent = title;
    el('dialog-text').textContent = text;
    el('dialog-button').textContent = button;
    el('dialog-button').hidden = button === '';
    el('dialog-friend').hidden = true;
    el('lobby').hidden = true;
    el('waiting').hidden = true;
    this.choices.hide();
    el('dialog').hidden = false;
  }

  private updateHud() {
    const p = this.world.players[this.me];
    const partner = this.world.players[1 - this.me];
    el('level').textContent = `Ниво ${this.round.level + 1}`;
    el('lives').textContent = `❤️ ${p.lives}`;
    el('partner').textContent = partner ? `${HERO_ICONS[1 - this.me]} ${partner.lives || '🆘'}` : '';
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
