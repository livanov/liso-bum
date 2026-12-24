import type * as Phaser from 'phaser';
import type { BossKind } from '../core/levels.ts';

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

const skull = (g: Phaser.GameObjects.Graphics, x: number, y: number, size: number) => {
  g.fillStyle(0xffffff).fillCircle(x, y, size).fillRoundedRect(x - size * 0.6, y + size * 0.4, size * 1.2, size, 3);
  g.fillStyle(0x3a2230).fillCircle(x - size * 0.4, y, size * 0.28).fillCircle(x + size * 0.4, y, size * 0.28);
  g.fillRect(x - size * 0.3, y + size * 0.95, size * 0.14, size * 0.4).fillRect(x + size * 0.16, y + size * 0.95, size * 0.14, size * 0.4);
};

const curse = (symbol: Paint): Paint => (g) => {
  g.fillStyle(0x4b2a78).fillRoundedRect(2, 16, 60, 32, 16);
  skull(g, 18, 29, 9);
  symbol(g);
};

const pip = (color: number): Paint => (g) => {
  g.fillStyle(0x20243a).fillCircle(32, 32, 11);
  g.fillStyle(color).fillCircle(32, 32, 8);
};

const exit = (open: boolean): Paint => (g) => {
  g.fillStyle(0x5b3a21).fillRoundedRect(10, 4, 44, 58, { tl: 22, tr: 22, bl: 2, br: 2 });
  g.fillStyle(open ? 0xfff3a0 : 0x8b5a33).fillRoundedRect(16, 10, 32, 52, { tl: 16, tr: 16, bl: 0, br: 0 });
  if (open) g.fillStyle(0xffffff).fillRoundedRect(23, 20, 18, 42, { tl: 9, tr: 9, bl: 0, br: 0 });
  else g.fillStyle(0xf2c14e).fillCircle(41, 38, 3);
};

const hero = (fur: number, shirt: number): Paint => (g) => {
  g.fillStyle(0x000000, 0.2).fillEllipse(32, 59, 36, 8);
  g.fillStyle(fur).fillTriangle(10, 26, 14, 2, 32, 16).fillTriangle(54, 26, 50, 2, 32, 16);
  g.fillStyle(0x3a2230).fillTriangle(15, 18, 17, 8, 25, 15).fillTriangle(49, 18, 47, 8, 39, 15);
  g.fillStyle(shirt).fillRoundedRect(19, 42, 26, 17, 8);
  g.fillStyle(fur).fillCircle(32, 29, 21);
  g.fillStyle(0xfff4e6).fillEllipse(32, 39, 26, 16);
  eyes(g, 28, 9, 6);
  g.fillStyle(0x3a2230).fillCircle(32, 38, 3.5);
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
  hero0: hero(0xf07f2e, 0x2f7fd6),
  hero1: hero(0x4fa3e8, 0xe0503a),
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
  'item-shield': (g) => {
    badge(0x8fd3ff)(g);
    g.fillStyle(0x2f6fc0).fillRoundedRect(20, 18, 24, 16, 3).fillTriangle(20, 33, 44, 33, 32, 48);
    g.fillStyle(0xffffff).fillRect(30, 21, 4, 20).fillRect(24, 27, 16, 4);
  },
  'item-kick': (g) => {
    badge(0xffb1c8)(g);
    g.fillStyle(0xb23a2e).fillRoundedRect(23, 16, 13, 26, 3).fillRoundedRect(23, 31, 24, 13, 6);
    g.fillStyle(0x5a1a18).fillRect(22, 43, 25, 4);
    g.fillStyle(0xffd34d).fillRect(23, 20, 13, 4);
  },
  'item-remote': (g) => {
    badge(0xc9b6ff)(g);
    g.lineStyle(3, 0x25253a).lineBetween(36, 24, 43, 14);
    g.fillStyle(0x25253a).fillRoundedRect(22, 22, 20, 27, 5);
    g.fillStyle(0xff4d4d).fillCircle(32, 31, 6);
    g.fillStyle(0xffffff).fillCircle(28, 43, 2).fillCircle(36, 43, 2);
  },
  'item-life': (g) => {
    badge(0xffd3dc)(g);
    g.fillStyle(0xe8364f).fillCircle(26, 28, 8).fillCircle(38, 28, 8).fillTriangle(19, 32, 45, 32, 32, 46);
    g.fillStyle(0xffffff, 0.7).fillCircle(24, 26, 2.5);
  },
  'item-skull': (g) => {
    g.fillStyle(0x000000, 0.2).fillRoundedRect(9, 12, 46, 46, 12);
    g.fillStyle(0x4b2a78).fillRoundedRect(9, 8, 46, 46, 12);
    skull(g, 32, 28, 13);
  },
  'bomb-remote': (g) => {
    g.fillStyle(0x000000, 0.2).fillEllipse(32, 56, 40, 10);
    g.lineStyle(4, 0xb8c4e6).lineBetween(40, 20, 48, 6);
    g.fillStyle(0x5bb0ff).fillCircle(49, 6, 5);
    g.fillStyle(0x25253a).fillCircle(32, 36, 21);
    g.fillStyle(0x2f7fd6).fillCircle(32, 37, 9);
    g.fillStyle(0xbfe3ff).fillCircle(29, 34, 3);
  },
  ice: (g) => {
    g.fillStyle(0xaee6fb).fillRect(0, 0, 64, 64);
    g.fillStyle(0xc9f1ff).fillRoundedRect(3, 3, 58, 58, 8);
    g.lineStyle(4, 0xffffff).lineBetween(12, 30, 30, 12).lineBetween(16, 40, 24, 32).lineBetween(38, 52, 52, 38);
  },
  teleport: (g) => {
    g.fillStyle(0xffffff, 0.35).fillCircle(32, 32, 29);
    g.lineStyle(6, 0xffffff);
    for (const turn of [0, 2.1, 4.2]) g.beginPath().arc(32, 32, 24, turn, turn + 1.5).strokePath();
    g.lineStyle(5, 0xffffff);
    for (const turn of [1, 3.1, 5.2]) g.beginPath().arc(32, 32, 14, turn, turn + 1.4).strokePath();
    g.fillStyle(0xffffff).fillCircle(32, 32, 5);
  },
  tunnel: (g) => {
    g.fillStyle(0x3b4258).fillRect(0, 0, 64, 64);
    g.fillStyle(0x6d7896).fillRoundedRect(0, 2, 64, 60, 8);
    g.fillStyle(0xffd34d).fillRect(0, 13, 64, 5).fillRect(0, 46, 64, 5);
    g.fillStyle(0x171a2b).fillRect(0, 18, 64, 28);
    g.fillStyle(0x6a6a8c).fillCircle(32, 32, 7);
  },
  warning: (g) => {
    g.fillStyle(0xff2d3d, 0.45).fillRoundedRect(2, 2, 60, 60, 10);
    g.lineStyle(5, 0xff2d3d).strokeRoundedRect(4, 4, 56, 56, 10);
    g.fillStyle(0xffffff).fillRoundedRect(28, 15, 8, 22, 4).fillCircle(32, 46, 5);
  },
  landing: (g) => {
    g.fillStyle(0x7d5cff, 0.45).fillCircle(32, 32, 29);
    g.lineStyle(5, 0x7d5cff).strokeCircle(32, 32, 27);
    g.fillStyle(0xffffff).fillRoundedRect(28, 15, 8, 22, 4).fillCircle(32, 46, 5);
  },
  'hazard-blob': (g) => {
    g.fillStyle(0x7b3fc4).fillRoundedRect(0, 0, 64, 64, 18);
    g.fillStyle(0xa871ea).fillCircle(20, 22, 11).fillCircle(43, 40, 14);
    g.fillStyle(0xe2ccff).fillCircle(17, 19, 4).fillCircle(39, 35, 5);
  },
  'hazard-spook': (g) => {
    g.fillStyle(0x3f6be0).fillRoundedRect(0, 0, 64, 64, 18);
    g.fillStyle(0x86b6ff).fillTriangle(8, 56, 32, 4, 56, 56);
    g.fillStyle(0xf3f6ff).fillTriangle(20, 56, 32, 24, 44, 56);
  },
  bubble: (g) => {
    g.fillStyle(0x8fd3ff, 0.28).fillCircle(32, 32, 30);
    g.lineStyle(4, 0x5bb0ff, 0.95).strokeCircle(32, 32, 29);
    g.fillStyle(0xffffff, 0.8).fillEllipse(20, 17, 11, 7);
  },
  'curse-reverse': curse((g) => {
    g.fillStyle(0xffd34d).fillTriangle(31, 26, 40, 19, 40, 33).fillRect(39, 24, 15, 4);
    g.fillTriangle(56, 38, 47, 31, 47, 45).fillRect(33, 36, 15, 4);
  }),
  'curse-drop': curse((g) => {
    g.fillStyle(0xffd34d).fillCircle(44, 34, 10);
    g.lineStyle(4, 0xffd34d).lineBetween(49, 27, 54, 20);
  }),
  'curse-frenzy': curse((g) => {
    g.fillStyle(0xffd34d).fillTriangle(48, 18, 34, 34, 45, 34).fillTriangle(41, 47, 55, 29, 43, 30);
  }),
  dizzy: (g) => {
    g.fillStyle(0xffd34d).fillCircle(10, 32, 6).fillCircle(32, 24, 6).fillCircle(54, 32, 6);
    g.fillStyle(0xffffff).fillCircle(10, 31, 3).fillCircle(32, 23, 3).fillCircle(54, 31, 3);
  },
  'pip-full': pip(0xff4d5e),
  'pip-revived': pip(0x5fd97a),
  'pip-empty': pip(0x5b6078),
  'exit-closed': exit(false),
  'exit-open': exit(true),
};

const BOSS_SIZE = 112;

const crown = (g: Phaser.GameObjects.Graphics, y: number) => {
  g.fillStyle(0xf2b01e).fillTriangle(34, y, 30, y - 20, 48, y).fillTriangle(44, y, 56, y - 25, 68, y);
  g.fillTriangle(64, y, 82, y - 20, 78, y).fillRect(34, y - 5, 44, 10);
  g.fillStyle(0xff4d5e).fillCircle(56, y, 4);
};

const bossEyes = (g: Phaser.GameObjects.Graphics, y: number, gap: number, brow: number) => {
  for (const side of [-1, 1]) {
    const x = 56 + side * gap;
    g.fillStyle(0xffffff).fillCircle(x, y, 11);
    g.fillStyle(0x1c1c2b).fillCircle(x - side * 2, y + 2, 6);
    g.lineStyle(5, brow).lineBetween(x + side * 11, y - 15, x - side * 9, y - 8);
  }
};

const BOSS_PAINTS: Record<BossKind, Paint> = {
  blob: (g) => {
    g.fillStyle(0x000000, 0.2).fillEllipse(56, 102, 90, 16);
    g.fillStyle(0x5d2a9c).fillRoundedRect(9, 28, 94, 74, { tl: 46, tr: 46, bl: 16, br: 16 });
    g.fillStyle(0x7b3fc4).fillRoundedRect(14, 32, 84, 62, { tl: 42, tr: 42, bl: 14, br: 14 });
    g.fillStyle(0xa871ea).fillEllipse(34, 48, 20, 12);
    bossEyes(g, 62, 18, 0x3a1766);
    g.fillStyle(0x3a1766).fillRoundedRect(38, 79, 36, 9, 4);
    g.fillStyle(0xffffff).fillTriangle(43, 79, 51, 79, 47, 86).fillTriangle(61, 79, 69, 79, 65, 86);
    crown(g, 32);
  },
  bat: (g) => {
    g.fillStyle(0x000000, 0.2).fillEllipse(56, 104, 60, 12);
    for (const s of [-1, 1]) {
      g.fillStyle(0x7a1428).fillTriangle(56 + s * 20, 62, 56 + s * 56, 20, 56 + s * 50, 60);
      g.fillTriangle(56 + s * 20, 56, 56 + s * 52, 52, 56 + s * 42, 84);
      g.fillStyle(0xb92440).fillTriangle(56 + s * 30, 44, 56 + s * 24, 8, 56 + s * 4, 28);
    }
    g.fillStyle(0xb92440).fillCircle(56, 62, 34);
    g.fillStyle(0xe5647a).fillEllipse(56, 78, 38, 26);
    bossEyes(g, 56, 14, 0x5a0f1e);
    g.lineStyle(3, 0xf2c14e).strokeCircle(42, 56, 13).strokeCircle(70, 56, 13).lineBetween(55, 56, 57, 56);
    g.fillStyle(0xffffff).fillTriangle(44, 76, 53, 76, 48, 89).fillTriangle(59, 76, 68, 76, 64, 89);
  },
  spook: (g) => {
    g.fillStyle(0x3d4a94).fillRoundedRect(12, 40, 88, 56, 12);
    g.fillStyle(0xf3f6ff).fillRoundedRect(20, 20, 72, 72, { tl: 36, tr: 36, bl: 0, br: 0 });
    for (const x of [30, 47, 65, 82]) g.fillCircle(x, 92, 10);
    bossEyes(g, 52, 16, 0x2d3560);
    g.fillStyle(0x2d3560).fillEllipse(56, 76, 20, 14);
    g.fillStyle(0xff4d5e).fillTriangle(56, 90, 38, 82, 38, 100).fillTriangle(56, 90, 74, 82, 74, 100);
    crown(g, 24);
  },
};

export function createTextures(scene: Phaser.Scene) {
  for (const [key, paint] of Object.entries(BOSS_PAINTS)) {
    const g = scene.make.graphics({}, false);
    paint(g);
    g.generateTexture(`boss-${key}`, BOSS_SIZE, BOSS_SIZE);
    g.destroy();
  }
  for (const [key, paint] of Object.entries(PAINTS)) {
    const g = scene.make.graphics({}, false);
    paint(g);
    g.generateTexture(key, CELL, CELL);
    g.destroy();
  }
}
