import type * as Phaser from 'phaser';

export const CELL = 64;

type Paint = (g: Phaser.GameObjects.Graphics) => void;

const eyes = (g: Phaser.GameObjects.Graphics, y: number, gap = 10, size = 6) => {
  for (const x of [32 - gap, 32 + gap]) {
    g.fillStyle(0xffffff).fillCircle(x, y, size);
    g.fillStyle(0x1c1c2b).fillCircle(x + 1, y + 1, size * 0.55);
  }
};

const badge = (color: number): Paint => (g) => {
  g.fillStyle(0x000000, 0.2).fillRoundedRect(9, 12, 46, 46, 12);
  g.fillStyle(0xffffff).fillRoundedRect(9, 8, 46, 46, 12);
  g.fillStyle(color).fillRoundedRect(13, 12, 38, 38, 9);
};

const exit = (open: boolean): Paint => (g) => {
  g.fillStyle(0x5b3a21).fillRoundedRect(10, 4, 44, 58, { tl: 22, tr: 22, bl: 2, br: 2 });
  g.fillStyle(open ? 0xfff3a0 : 0x8b5a33).fillRoundedRect(16, 10, 32, 52, { tl: 16, tr: 16, bl: 0, br: 0 });
  if (open) g.fillStyle(0xffffff).fillRoundedRect(23, 20, 18, 42, { tl: 9, tr: 9, bl: 0, br: 0 });
  else g.fillStyle(0xf2c14e).fillCircle(41, 38, 3);
};

const PAINTS: Record<string, Paint> = {
  floor: (g) => {
    g.fillStyle(0xffffff).fillRect(0, 0, 64, 64);
    g.fillStyle(0xe9e9e9).fillRect(0, 0, 32, 32).fillRect(32, 32, 32, 32);
  },
  wall: (g) => {
    g.fillStyle(0x3b4258).fillRect(0, 0, 64, 64);
    g.fillStyle(0x6d7896).fillRoundedRect(2, 2, 60, 52, 8);
    g.fillStyle(0x8592b5).fillRoundedRect(7, 6, 50, 38, 6);
  },
  crate: (g) => {
    g.fillStyle(0x7a4a22).fillRoundedRect(2, 2, 60, 60, 6);
    g.fillStyle(0xc98a4b).fillRoundedRect(6, 5, 52, 50, 4);
    g.lineStyle(6, 0xa66a33).lineBetween(10, 10, 54, 50).lineBetween(54, 10, 10, 50);
    g.lineStyle(4, 0x8c5628).strokeRoundedRect(6, 5, 52, 50, 4);
  },
  flame: (g) => {
    g.fillStyle(0xff6b1a).fillRoundedRect(0, 0, 64, 64, 14);
    g.fillStyle(0xffb52e).fillRoundedRect(8, 8, 48, 48, 14);
    g.fillStyle(0xfff6c2).fillCircle(32, 32, 15);
  },
  bomb: (g) => {
    g.fillStyle(0x000000, 0.2).fillEllipse(32, 56, 40, 10);
    g.lineStyle(5, 0xc9a26b).lineBetween(40, 18, 48, 8);
    g.fillStyle(0xffd34d).fillCircle(49, 8, 5);
    g.fillStyle(0x25253a).fillCircle(32, 36, 21);
    g.fillStyle(0x6a6a8c).fillCircle(25, 28, 6);
  },
  hero: (g) => {
    g.fillStyle(0x000000, 0.2).fillEllipse(32, 59, 36, 8);
    g.fillStyle(0xf07f2e).fillTriangle(10, 26, 14, 2, 32, 16).fillTriangle(54, 26, 50, 2, 32, 16);
    g.fillStyle(0x3a2230).fillTriangle(15, 18, 17, 8, 25, 15).fillTriangle(49, 18, 47, 8, 39, 15);
    g.fillStyle(0x2f7fd6).fillRoundedRect(19, 42, 26, 17, 8);
    g.fillStyle(0xf07f2e).fillCircle(32, 29, 21);
    g.fillStyle(0xfff4e6).fillEllipse(32, 39, 26, 16);
    eyes(g, 28, 9, 6);
    g.fillStyle(0x3a2230).fillCircle(32, 38, 3.5);
  },
  slime: (g) => {
    g.fillStyle(0x000000, 0.2).fillEllipse(32, 57, 46, 10);
    g.fillStyle(0x7b3fc4).fillRoundedRect(9, 18, 46, 39, { tl: 23, tr: 23, bl: 9, br: 9 });
    g.fillStyle(0xa871ea).fillEllipse(24, 27, 14, 8);
    eyes(g, 38, 9, 7);
  },
  hunter: (g) => {
    g.fillStyle(0x000000, 0.2).fillEllipse(32, 59, 30, 7);
    g.fillStyle(0x9c1f33).fillTriangle(20, 34, 0, 14, 4, 46).fillTriangle(44, 34, 64, 14, 60, 46);
    g.fillStyle(0xd9344e).fillTriangle(18, 22, 20, 4, 32, 16).fillTriangle(46, 22, 44, 4, 32, 16);
    g.fillStyle(0xd9344e).fillCircle(32, 33, 18);
    eyes(g, 30, 7, 6);
    g.fillStyle(0xffffff).fillTriangle(25, 41, 30, 41, 27, 48).fillTriangle(34, 41, 39, 41, 37, 48);
  },
  ghost: (g) => {
    g.fillStyle(0xf3f6ff, 0.92).fillRoundedRect(11, 6, 42, 44, { tl: 21, tr: 21, bl: 0, br: 0 });
    for (const x of [18, 32, 46]) g.fillCircle(x, 50, 7);
    g.fillStyle(0x2d3560).fillEllipse(24, 27, 9, 13).fillEllipse(40, 27, 9, 13).fillEllipse(32, 40, 8, 6);
  },
  'item-bomb': (g) => {
    badge(0x5bb0ff)(g);
    g.fillStyle(0x25253a).fillCircle(31, 33, 11);
    g.lineStyle(4, 0x25253a).lineBetween(36, 25, 42, 18);
  },
  'item-range': (g) => {
    badge(0xffd34d)(g);
    g.fillStyle(0xf0531f).fillCircle(32, 36, 11).fillTriangle(22, 32, 32, 14, 42, 32);
    g.fillStyle(0xfff0a8).fillCircle(32, 38, 5);
  },
  'item-speed': (g) => {
    badge(0x63d471)(g);
    g.fillStyle(0xffffff).fillTriangle(36, 15, 20, 34, 33, 34).fillTriangle(29, 48, 44, 28, 31, 28);
  },
  'exit-closed': exit(false),
  'exit-open': exit(true),
};

export function createTextures(scene: Phaser.Scene) {
  for (const [key, paint] of Object.entries(PAINTS)) {
    const g = scene.make.graphics({}, false);
    paint(g);
    g.generateTexture(key, CELL, CELL);
    g.destroy();
  }
}
