import * as Phaser from 'phaser';
import { COLS, ROWS, TICK, VECTORS, cellAt, cellKey } from '../core/grid.ts';
import type { Boss } from '../core/boss.ts';
import type { BossKind } from '../core/levels.ts';
import { REVIVE_TIME } from '../core/world.ts';
import type { GameEvent, Player, PlayerInput, World } from '../core/world.ts';
import { CELL, createTextures } from './textures.ts';
import type { View } from './view.ts';

export interface BoardHost {
  readonly world: World;
  readonly floorTint: number;
  readonly running: boolean;
  readonly view: View;
  /** Null while another device's input for this tick is still on its way. */
  readInputs(): PlayerInput[] | null;
  onEvents(events: GameEvent[]): void;
}

const centre = (cell: number) => (cell + 0.5) * CELL;
const HAZARD: Record<BossKind, string> = {
  blob: 'hazard-blob', bat: 'hazard-spook', spook: 'hazard-spook', crab: 'water', dragon: 'hazard-lava', alien: 'hazard-beam',
};
const DARKNESS = { color: 0x080a18, alpha: 0.94, depth: 35 };
const LIGHT = { hero: 1, bomb: 0.45, flame: 0.5, exit: 0.4 };
const DEPTH = { floor: 0, ground: 0.5, water: 4, item: 1, warning: 1.5, bomb: 2, flame: 3, actor: 10, badge: 40 };
const TELEPORT_TINTS = [0x7d5cff, 0xff8a1f];
const FRENZY_TINT = 0xffa0a0;
const CURSE_TINT = 0xc9a0ff;
const CURSE_FADES = 2.5;
const BADGE_LIFT = 0.8;
const PIP_GAP = 0.3;
const REVIVE_PIPS = 4;
const HERO_LIFT = CELL * 0.08;
const MAX_FRAME = 0.1;

const SHAKING: GameEvent[] = ['explode', 'bossStrike', 'erupt'];

export class BoardScene extends Phaser.Scene {
  private readonly host: BoardHost;
  private sprites = new Map<string, Phaser.GameObjects.Image>();
  private stale = new Set<string>();
  private darkness: Phaser.GameObjects.RenderTexture | null = null;
  private accumulator = 0;
  private lastFrameAt = 0;

  constructor(host: BoardHost) {
    super('board');
    this.host = host;
  }

  create() {
    createTextures(this);
    this.fitView();
    this.host.view.onChange(() => this.fitView());
  }

  override update(time: number) {
    // Phaser's own delta is smoothed, which slows the game down on devices below 60 fps.
    const elapsed = (time - this.lastFrameAt) / 1000;
    this.lastFrameAt = time;
    if (this.host.running) this.advance(Math.min(elapsed, MAX_FRAME));
    this.draw(time / 1000);
  }

  private fitView() {
    const { cols, rows, trim } = this.host.view;
    this.scale.setGameSize(cols * CELL, rows * CELL);
    this.cameras.main.setSize(cols * CELL, rows * CELL).setScroll(trim * CELL, trim * CELL);
    this.darkness?.destroy();
    this.darkness = null;
  }

  private advance(seconds: number) {
    this.accumulator += seconds;
    while (this.accumulator >= TICK && this.host.running) {
      const inputs = this.host.readInputs();
      if (!inputs) {
        this.accumulator = TICK;
        return;
      }
      this.accumulator -= TICK;
      const events = this.host.world.step(inputs);
      if (SHAKING.some((e) => events.includes(e))) this.cameras.main.shake(120, 0.004);
      if (events.length) this.host.onEvents(events);
    }
  }

  private show(id: string, texture: string, x: number, y: number, depth: number) {
    this.stale.delete(id);
    let sprite = this.sprites.get(id);
    if (!sprite) this.sprites.set(id, sprite = this.add.image(0, 0, texture));
    if (sprite.texture.key !== texture) sprite.setTexture(texture);
    const at = this.host.view.toScreen({ x, y });
    return sprite.setPosition(centre(at.x), centre(at.y)).setDepth(depth === DEPTH.actor ? depth + at.y : depth);
  }

  private draw(time: number) {
    const { world, floorTint, view } = this.host;
    this.stale = new Set(this.sprites.keys());
    const show = this.show.bind(this);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const key = cellKey(x, y);
        const tile = world.tileAt(x, y);
        show(`floor${key}`, 'floor', x, y, DEPTH.floor).setTint(floorTint);
        if (world.ice.has(key)) show(`ice${key}`, 'ice', x, y, DEPTH.ground);
        if (tile === 'tunnel') {
          const screenDir = view.mapDir(y % 2 === 1 ? 'right' : 'down');
          show(`tile${key}`, 'tunnel', x, y, DEPTH.item).setAngle(screenDir === 'right' ? 0 : 90);
        }
        if (tile === 'wall') show(`tile${key}`, 'wall', x, y, DEPTH.item);
        if (tile === 'crate' || tile === 'burning') {
          show(`tile${key}`, 'crate', x, y, DEPTH.item).setAlpha(tile === 'burning' ? 0.5 : 1);
        }
        const item = world.items.get(key);
        if (item === 'exit') show(`item${key}`, world.exitOpen ? 'exit-open' : 'exit-closed', x, y, DEPTH.item);
        else if (item) show(`item${key}`, `item-${item}`, x, y, DEPTH.item).setScale(1 + Math.sin(time * 5) * 0.05);
        if (world.tide && world.tide.phase !== 'low' && tile !== 'wall' && world.tide.cells.has(key)) {
          const high = world.tide.phase === 'high';
          show(`water${key}`, high ? 'water' : 'water-edge', x, y, DEPTH.water).setAlpha(0.85 + Math.sin(time * 3 + x + y) * 0.15);
        }
        if (world.danger.has(key)) show(`danger${key}`, 'warning', x, y, DEPTH.warning).setAlpha(0.78 + Math.sin(time * 14) * 0.22);
        const flame = world.flames.get(key);
        if (flame) show(`flame${key}`, 'flame', x, y, DEPTH.flame).setAlpha(Math.min(1, flame * 5));
        const hazard = world.hazards.get(key);
        if (hazard) show(`hazard${key}`, world.boss ? HAZARD[world.boss.kind] : 'hazard-lava', x, y, DEPTH.flame).setAlpha(Math.min(1, hazard * 5));
      }
    }
    [...world.teleports.keys()].forEach((key, i) => {
      const { x, y } = cellAt(key);
      show(`teleport${key}`, 'teleport', x, y, DEPTH.ground).setTint(TELEPORT_TINTS[i >> 1]).setAngle((time * 90) % 360);
    });
    for (const b of world.bombs) {
      const urgency = b.fuse < 0.7 ? 24 : 9;
      const behind = b.slide ? VECTORS[b.slide] : { x: 0, y: 0 };
      const x = b.x - behind.x * b.lag;
      const y = b.y - behind.y * b.lag;
      const hop = b.lag > 1 || world.tileAt(Math.round(x), Math.round(y)) !== 'floor' ? CELL * 0.45 : 0;
      show(`bomb${b.id}`, b.remote ? 'bomb-remote' : 'bomb', x, y, hop ? DEPTH.badge : DEPTH.bomb)
        .setScale(1 + Math.sin(time * urgency) * 0.08).y -= hop;
    }
    for (const e of world.enemies) {
      if (e.buried > 0) {
        show(`mound${e.id}`, 'mound', e.x, e.y, DEPTH.item).setScale(1 + Math.sin(time * 18) * 0.06);
        continue;
      }
      const wobble = Math.sin(time * 7 + e.id) * 0.06;
      const sprite = show(`enemy${e.id}`, e.kind, e.x, e.y, DEPTH.actor).setScale(1 + wobble, 1 - wobble);
      sprite.setAlpha(e.grace > 0 && Math.sin(time * 25) > 0 ? 0.4 : e.kind === 'ghost' ? 0.85 : 1);
      sprite.setTint(e.kind === 'hedgehog' && e.hp === 1 ? 0xff9a8a : 0xffffff);
    }
    if (world.cub) {
      const { x, y, leader } = world.cub;
      const hop = Math.abs(Math.sin(time * (leader === null ? 3 : 9))) * CELL * 0.12;
      show('cub', 'cub', x, y, DEPTH.actor).y -= hop;
    }
    if (world.boss) this.drawBoss(world.boss, time);
    for (const p of world.players) {
      if (p.lives === 0 && p.dying <= 0) {
        if (world.players.length > 1) this.drawDowned(p, world.targets.some((o) => o.lives > 1), time);
        continue;
      }
      const hero = show(`hero${p.id}`, `hero${p.id}`, p.x, p.y, DEPTH.actor);
      hero.y -= HERO_LIFT;
      const dying = p.dying > 0;
      hero.setAngle(dying ? p.dying * 720 : p.moving ? Math.sin(time * 16) * 6 : 0);
      hero.setScale(dying ? Math.max(0, p.dying) : 1);
      hero.setAlpha(!dying && p.grace > 0 && Math.sin(time * 25) > 0 ? 0.4 : 1);
      hero.setTint(p.curse ? (p.curse.kind === 'frenzy' ? FRENZY_TINT : CURSE_TINT) : 0xffffff);
      hero.setFlipX(view.mapDir(p.facing) === 'left');
      if (!dying) this.drawBadges(p, time);
    }
    this.drawDarkness();
    for (const id of this.stale) {
      this.sprites.get(id)!.destroy();
      this.sprites.delete(id);
    }
  }

  private drawDarkness() {
    const { world, view } = this.host;
    if (!world.level.dark) {
      this.darkness?.setVisible(false);
      return;
    }
    const { color, alpha, depth } = DARKNESS;
    this.darkness ??= this.add.renderTexture(0, 0, this.scale.width, this.scale.height).setOrigin(0).setScrollFactor(0).setDepth(depth);
    const night = this.darkness.setVisible(true).clear().fill(color, alpha);
    const light = (cell: { x: number; y: number }, size: number) => {
      const at = view.toScreen(cell);
      const { scrollX, scrollY } = this.cameras.main;
      night.stamp('light', undefined, centre(at.x) - scrollX, centre(at.y) - scrollY, { scale: size, blendMode: Phaser.BlendModes.ERASE });
    };
    world.players.forEach((p) => light(p, LIGHT.hero));
    world.bombs.forEach((b) => light(b, LIGHT.bomb));
    for (const key of [...world.flames.keys(), ...world.hazards.keys()]) light(cellAt(key), LIGHT.flame);
    for (const [key, item] of world.items) if (item === 'exit') light(cellAt(key), LIGHT.exit);
    night.render();
  }

  private drawDowned(p: Player, canBeHelped: boolean, time: number) {
    const hero = this.show(`hero${p.id}`, `hero${p.id}`, p.x, p.y, DEPTH.item);
    hero.setAngle(90).setScale(0.9).setAlpha(0.6 + Math.sin(time * 5) * 0.2).setTint(0xb8bcd0).setFlipX(false);
    if (!canBeHelped) return;
    for (let i = 0; i < REVIVE_PIPS; i++) {
      const done = p.revival >= (REVIVE_TIME * (i + 1)) / REVIVE_PIPS;
      const pip = this.show(`revive${p.id}-${i}`, done ? 'pip-revived' : 'pip-empty', p.x, p.y, DEPTH.badge);
      this.placeAbove(pip, 0.6);
      pip.x += (i - (REVIVE_PIPS - 1) / 2) * PIP_GAP * CELL;
    }
  }

  private drawBadges(p: Player, time: number) {
    if (p.shield) {
      const bubble = this.show(`bubble${p.id}`, 'bubble', p.x, p.y, DEPTH.actor).setScale(1.12 + Math.sin(time * 4) * 0.04);
      bubble.setDepth(bubble.depth + 0.1).y -= HERO_LIFT;
    }
    if (!p.curse) return;
    const badge = this.show(`curse${p.id}`, `curse-${p.curse.kind}`, p.x, p.y, DEPTH.badge);
    this.placeAbove(badge, BADGE_LIFT + Math.sin(time * 6) * 0.05);
    badge.setAlpha(p.curse.left < CURSE_FADES && Math.sin(time * 14) > 0 ? 0.35 : 1);
  }

  /** Lifts a sprite above what it belongs to, or drops it below when the edge of the board would cut it. */
  private placeAbove(sprite: Phaser.GameObjects.Image, cells: number) {
    const top = (this.host.view.trim + 0.3) * CELL;
    const lifted = sprite.y - cells * CELL;
    sprite.y = lifted < top ? sprite.y + cells * CELL : lifted;
  }

  private drawBoss(b: Boss, time: number) {
    const warning = b.attack === 'blink' ? 'landing' : 'warning';
    for (const key of b.aim) {
      const { x, y } = cellAt(key);
      this.show(`aim${key}`, warning, x, y, DEPTH.warning).setAlpha(0.78 + Math.sin(time * 14) * 0.22);
    }
    const shiver = b.mood === 'warn' ? Math.sin(time * 40) * 0.05 : 0;
    const wobble = Math.sin(time * (b.mood === 'rest' ? 2 : 6)) * 0.05;
    const sprite = this.show('boss', `boss-${b.kind}`, b.x + shiver, b.y, DEPTH.actor);
    sprite.setScale(1 + wobble, 1 - wobble).setAlpha(b.grace > 0 && Math.sin(time * 25) > 0 ? 0.4 : 1);
    sprite.y -= HERO_LIFT * 2;
    if (b.mood === 'rest' && (b.kind === 'bat' || b.kind === 'crab')) {
      this.show('dizzy', 'dizzy', b.x, b.y, DEPTH.badge).setAngle(Math.sin(time * 5) * 20).y -= CELL * 0.5;
    }
    for (let i = 0; i < b.maxHp; i++) {
      const pip = this.show(`pip${i}`, i < b.hp ? 'pip-full' : 'pip-empty', b.x, b.y, DEPTH.badge);
      this.placeAbove(pip, 1.15);
      pip.x += (i - (b.maxHp - 1) / 2) * PIP_GAP * CELL;
    }
  }
}
