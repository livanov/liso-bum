import * as Phaser from 'phaser';
import { COLS, ROWS, TICK, cellKey } from '../core/world.ts';
import type { GameEvent, PlayerInput, World } from '../core/world.ts';
import { CELL, createTextures } from './textures.ts';
import type { View } from './view.ts';

export interface BoardHost {
  readonly world: World;
  readonly floorTint: number;
  readonly running: boolean;
  readonly view: View;
  readInputs(): PlayerInput[];
  onEvents(events: GameEvent[]): void;
}

const centre = (cell: number) => (cell + 0.5) * CELL;
const DEPTH = { floor: 0, item: 1, bomb: 2, flame: 3, actor: 10 };
const HERO_LIFT = CELL * 0.08;
const MAX_FRAME = 0.1;

export class BoardScene extends Phaser.Scene {
  private readonly host: BoardHost;
  private sprites = new Map<string, Phaser.GameObjects.Image>();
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
  }

  private advance(seconds: number) {
    this.accumulator += seconds;
    while (this.accumulator >= TICK && this.host.running) {
      this.accumulator -= TICK;
      const events = this.host.world.step(this.host.readInputs());
      if (events.includes('explode')) this.cameras.main.shake(120, 0.004);
      if (events.length) this.host.onEvents(events);
    }
  }

  private draw(time: number) {
    const { world, floorTint, view } = this.host;
    const stale = new Set(this.sprites.keys());
    const show = (id: string, texture: string, x: number, y: number, depth: number) => {
      stale.delete(id);
      let sprite = this.sprites.get(id);
      if (!sprite) this.sprites.set(id, sprite = this.add.image(0, 0, texture));
      if (sprite.texture.key !== texture) sprite.setTexture(texture);
      const at = view.toScreen({ x, y });
      return sprite.setPosition(centre(at.x), centre(at.y)).setDepth(depth === DEPTH.actor ? depth + at.y : depth);
    };

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const key = cellKey(x, y);
        const tile = world.tileAt(x, y);
        show(`floor${key}`, 'floor', x, y, DEPTH.floor).setTint(floorTint);
        if (tile === 'wall') show(`tile${key}`, 'wall', x, y, DEPTH.item);
        if (tile === 'crate' || tile === 'burning') {
          show(`tile${key}`, 'crate', x, y, DEPTH.item).setAlpha(tile === 'burning' ? 0.5 : 1);
        }
        const item = world.items.get(key);
        if (item === 'exit') show(`item${key}`, world.exitOpen ? 'exit-open' : 'exit-closed', x, y, DEPTH.item);
        else if (item) show(`item${key}`, `item-${item}`, x, y, DEPTH.item).setScale(1 + Math.sin(time * 5) * 0.05);
        const flame = world.flames.get(key);
        if (flame) show(`flame${key}`, 'flame', x, y, DEPTH.flame).setAlpha(Math.min(1, flame * 5));
      }
    }
    for (const b of world.bombs) {
      const urgency = b.fuse < 0.7 ? 24 : 9;
      show(`bomb${b.id}`, 'bomb', b.x, b.y, DEPTH.bomb).setScale(1 + Math.sin(time * urgency) * 0.08);
    }
    for (const e of world.enemies) {
      const wobble = Math.sin(time * 7 + e.id) * 0.06;
      const sprite = show(`enemy${e.id}`, e.kind, e.x, e.y, DEPTH.actor).setScale(1 + wobble, 1 - wobble);
      if (e.kind === 'ghost') sprite.setAlpha(0.85);
    }
    for (const p of world.players) {
      if (p.lives === 0 && p.dying <= 0) continue;
      const hero = show(`hero${p.id}`, 'hero', p.x, p.y, DEPTH.actor);
      hero.y -= HERO_LIFT;
      const dying = p.dying > 0;
      hero.setAngle(dying ? p.dying * 720 : p.moving ? Math.sin(time * 16) * 6 : 0);
      hero.setScale(dying ? Math.max(0, p.dying) : 1);
      hero.setAlpha(!dying && p.shield > 0 && Math.sin(time * 25) > 0 ? 0.4 : 1);
      hero.setFlipX(view.mapDir(p.facing) === 'left');
    }
    for (const id of stale) {
      this.sprites.get(id)!.destroy();
      this.sprites.delete(id);
    }
  }
}
