import * as Phaser from 'phaser';
import './style.css';
import { ARENA, LEVELS } from './core/levels.ts';
import type { Level } from './core/levels.ts';
import { towerLevel } from './core/tower.ts';
import { STARTING_LOADOUT, applyUpgrade, offerUpgrades } from './core/upgrades.ts';
import type { Loadout, UpgradeKind } from './core/upgrades.ts';
import { World, shareLives } from './core/world.ts';
import type { GameEvent } from './core/world.ts';
import { Coop } from './net/coop.ts';
import type { Mode, Round } from './net/coop.ts';
import type { Link } from './net/link.ts';
import { BoardScene } from './render/BoardScene.ts';
import type { BoardHost } from './render/BoardScene.ts';
import { CELL } from './render/textures.ts';
import { View } from './render/view.ts';
import { Choices } from './ui/choices.ts';
import { Controls } from './ui/input.ts';
import { Lobby, backToTitle, invitedTo } from './ui/lobby.ts';
import { reach, recordOf } from './ui/records.ts';
import { Sound } from './ui/sound.ts';

const el = (id: string) => document.getElementById(id)!;

const HERO_NAMES = ['оранжевото', 'синьото'];
const HERO_ICONS = ['🟠', '🔵'];
const WAITING_AFTER_MS = 700;
const ARENA_WINS = 3;
const ARENA_LOADOUT: Loadout = { ...STARTING_LOADOUT, lives: 1 };

function levelOf({ mode, level, seed }: Round): Level {
  switch (mode) {
    case 'story': return LEVELS[level];
    case 'tower': return towerLevel(level + 1, seed);
    case 'arena': return ARENA;
  }
}

class Game implements BoardHost {
  running = false;
  readonly view = new View();
  world!: World;
  private coop: Coop | null = null;
  private round!: Round;
  private paused = false;
  private againAsked = false;
  private waitingSince: number | null = null;
  private newRecord = false;
  private onContinue = () => {};
  private onQuit = () => {};
  private readonly controls = new Controls(el('stick-zone'), el('bomb'), el('detonate'));
  private readonly choices = new Choices(el('dialog-choices'));
  private readonly sound = new Sound();
  private readonly lobby = new Lobby((link, player) => this.playTogether(link, player));

  constructor() {
    this.prepare(this.newRound('story', 0, [STARTING_LOADOUT]));
    this.showTitle();
    el('dialog-button').addEventListener('click', () => this.proceed());
    el('dialog-quit').addEventListener('click', () => this.onQuit());
    el('dialog-tower').addEventListener('click', () => {
      this.sound.unlock();
      this.begin(this.firstRound('tower'));
    });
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

  get floorTint() { return this.world.level.floorTint; }
  private get me() { return this.coop?.me ?? 0; }

  readInputs() {
    const read = () => {
      const input = this.controls.read();
      return { ...input, dir: input.dir && this.view.mapDir(input.dir) };
    };
    const inputs = this.coop ? this.coop.nextInputs(this.world, read) : [read()];
    if (this.world.goal === 'survive') this.showObjective();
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
      const record = this.newRecord ? ' Това е нов рекорд! 🏆' : '';
      this.showDialog('Край на играта', `Животите свършиха на ${this.placeName()}.${record}`, 'Отначало', () => this.playAgain());
      this.offerQuit();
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
    const records = [
      recordOf('story') > 1 && `ниво ${recordOf('story')}`, recordOf('tower') > 0 && `етаж ${recordOf('tower')} в кулата`,
    ].filter(Boolean);
    const text = records.length ? `Рекорд: ${records.join(' и ')}. Можеш ли повече?` : 'Помогни на Лисо да излезе от лабиринта!';
    this.showDialog('Лисо Бум', text, 'Играй', () => this.introduceLevel());
    el('dialog-title-menu').hidden = false;
  }

  private openLobby() {
    this.sound.unlock();
    this.showDialog('Играй с приятел', 'Двете устройства трябва да са в една и съща Wi-Fi мрежа.', '', () => {});
    this.lobby.open();
  }

  private openModes() {
    this.showDialog('Какво ще играем?', '', '', () => {});
    this.lobby.chooseMode((mode) => this.start(this.firstRound(mode)));
  }

  private playTogether(link: Link, player: 0 | 1) {
    const leave = (title: string, text: string) => {
      el('waiting').hidden = true;
      this.showDialog(title, text, 'Към началото', backToTitle);
    };
    const coop = new Coop(link, player, __BUILD__, {
      onReady: () => {
        if (coop.isHost) this.openModes();
        else this.lobby.waitForMode();
      },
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
      onDrift: () => { if (coop.isHost) coop.start({ ...this.round }); },
      onOtherBuild: () => leave('Различни версии', 'Презаредете играта и на двете устройства и опитайте пак.'),
      onClosed: () => leave('Връзката прекъсна', 'Другият играч вече не е тук.'),
    });
    this.coop = coop;
    document.body.classList.add('coop');
  }

  private newRound(mode: Mode, level: number, loadouts: Loadout[], score = [0, 0]): Round {
    return { mode, level, seed: Math.floor(Math.random() * 2 ** 32), loadouts, score };
  }

  private firstRound(mode: Mode): Round {
    const loadout = mode === 'arena' ? ARENA_LOADOUT : STARTING_LOADOUT;
    return this.newRound(mode, 0, this.coop ? [loadout, loadout] : [loadout]);
  }

  private start(round: Round) {
    if (this.coop) this.coop.start(round);
    else this.begin(round);
  }

  private begin(round: Round) {
    this.prepare(round);
    if (round.level === 0) this.newRecord = false;
    if (round.mode !== 'arena' && reach(round.mode, round.level + 1)) this.newRecord = true;
    this.introduceLevel();
  }

  private prepare(round: Round) {
    this.round = round;
    this.againAsked = false;
    this.waitingSince = null;
    this.world = new World(levelOf(round), round.seed, round.loadouts);
    this.updateHud();
  }

  private placeName() { return this.round.mode === 'tower' ? `етаж ${this.round.level + 1}` : `ниво ${this.round.level + 1}`; }

  private introduceLevel() {
    const { mode, level } = this.round;
    const { name, hint } = this.world.level;
    const whoAmI = this.coop && level === 0 ? `Ти си ${HERO_NAMES[this.me]} Лисо. ` : '';
    const howToHelp = whoAmI && mode !== 'arena'
      ? 'Ако приятелят ти падне, застани до него 2 секунди и ще му дадеш един от твоите животи. ' : '';
    this.showDialog(mode === 'story' ? `Ниво ${level + 1}: ${name}` : name, whoAmI + howToHelp + hint, 'Напред', () => this.resume());
  }

  private completeLevel() {
    const { mode, level } = this.round;
    if (mode === 'arena') this.finishFight();
    else if (mode === 'story' && level + 1 === LEVELS.length) {
      this.showDialog('Победа! 🎉', 'Лисо избяга от лабиринта! Но някъде горе свети една кула…', 'Към кулата', () => this.playAgain());
    } else return this.chooseUpgrade(level + 1);
    if (this.againAsked) this.playAgain();
  }

  private scoreNow() { return this.round.score.map((wins, player) => wins + (this.world.winner === player ? 1 : 0)); }

  private finishFight() {
    const { winner } = this.world;
    const score = this.scoreNow();
    const result = `${HERO_ICONS[0]} ${score[0]} : ${score[1]} ${HERO_ICONS[1]}`;
    if (winner === null) this.showDialog('Равен!', result, 'Следващ рунд', () => this.playAgain());
    else if (score[winner] === ARENA_WINS) {
      this.showDialog(winner === this.me ? 'Ти си шампион! 🏆' : 'Приятелят ти е шампион! 🏆', result, 'Нова битка', () => this.playAgain());
    } else this.showDialog(winner === this.me ? 'Печелиш рунда!' : 'Губиш рунда!', result, 'Следващ рунд', () => this.playAgain());
    this.offerQuit();
  }

  private carried(player: number): Loadout {
    const { bombs, range, speed, shield, kick, remote } = this.world.players[player];
    return { bombs, range, speed, shield, kick, remote, lives: shareLives(this.world.players.map((p) => p.lives))[player] };
  }

  private offers(player: number) {
    return offerUpgrades(this.carried(player), this.round.level + 1, this.round.seed, player);
  }

  private chooseUpgrade(finished: number) {
    const title = this.round.mode === 'tower' ? `Етаж ${finished} е минат!` : `Ниво ${finished} е минато!`;
    const choose = (kind: UpgradeKind | null) => {
      if (!this.coop) return this.nextLevel([kind]);
      this.showWaiting(title);
      this.coop.pick(kind);
    };
    const offers = this.offers(this.me);
    if (offers.length === 0) return choose(null);
    this.showDialog(title, 'Избери си награда:', '', () => {});
    this.choices.show(offers, choose);
  }

  private nextLevel(picks: (UpgradeKind | null)[]) {
    const loadouts = picks.map((kind, player) => {
      const loadout = this.carried(player);
      if (kind && this.offers(player).includes(kind)) applyUpgrade(loadout, kind);
      return loadout;
    });
    this.start(this.newRound(this.round.mode, this.round.level + 1, loadouts));
  }

  private playAgain() {
    if (this.coop && !this.coop.isHost) {
      this.showWaiting('Още малко');
      this.coop.askAgain();
    } else this.start(this.roundAfterThis());
  }

  private roundAfterThis(): Round {
    const { mode, level, loadouts } = this.round;
    if (mode === 'arena') {
      const score = this.scoreNow();
      return this.newRound(mode, level + 1, loadouts, score.includes(ARENA_WINS) ? [0, 0] : score);
    }
    if (this.world.status === 'won') return this.newRound('tower', 0, loadouts.map((_, player) => this.carried(player)));
    return this.firstRound(mode);
  }

  private offerQuit() {
    const canChoose = this.coop?.isHost;
    el('dialog-quit').textContent = canChoose ? 'Друга игра' : 'Към началото';
    el('dialog-quit').hidden = false;
    this.onQuit = canChoose ? () => this.openModes() : backToTitle;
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
    this.offerQuit();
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
    el('dialog-title-menu').hidden = true;
    el('dialog-quit').hidden = true;
    el('lobby').hidden = true;
    el('waiting').hidden = true;
    this.choices.hide();
    el('dialog').hidden = false;
  }

  private updateHud() {
    const p = this.world.players[this.me];
    const partner = this.world.players[1 - this.me];
    const { mode, level, score } = this.round;
    const fight = mode === 'arena';
    el('level').textContent = fight ? 'Арена' : `${mode === 'tower' ? 'Етаж' : 'Ниво'} ${level + 1}`;
    el('lives').textContent = fight ? `${HERO_ICONS[0]} ${score[0]} : ${score[1]} ${HERO_ICONS[1]}` : `❤️ ${p.lives}`;
    el('partner').textContent = partner && !fight ? `${HERO_ICONS[1 - this.me]} ${partner.lives || '🆘'}` : '';
    el('bombs').textContent = `💣 ${p.bombs}`;
    el('range').textContent = `🔥 ${p.range}`;
    this.showObjective();
    el('skills').textContent = [p.kick && '👢', p.remote && '📡', p.shield && '🛡️'].filter(Boolean).join('');
    el('detonate').hidden = !p.remote;
  }

  /** The HUD shows what is still left to do before the level ends. */
  private showObjective() {
    const { boss, enemies, goal, keysLeft, timeLeft, cub, level } = this.world;
    const left = boss ? `👑 ${boss.hp}`
      : goal === 'keys' ? `🔑 ${keysLeft}`
      : goal === 'survive' ? `⏱️ ${Math.ceil(timeLeft)}`
      : goal === 'rescue' ? (cub?.leader === null ? '🐾 ?' : '🐾 ✔️')
      : `👾 ${enemies.length}`;
    const text = level.arena ? '' : left;
    if (el('enemies').textContent !== text) el('enemies').textContent = text;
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
