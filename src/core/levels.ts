import type { UpgradeKind } from './upgrades.ts';

export type EnemyKind = 'slime' | 'hunter' | 'ghost';
export type BossKind = 'blob' | 'bat' | 'spook';
export type ItemKind = UpgradeKind | 'skull';

export interface Level {
  name: string;
  hint: string;
  floorTint: number;
  crateDensity: number;
  enemies: EnemyKind[];
  items: ItemKind[];
  /** One of these, picked at random, is hidden too, so that two runs differ. */
  surprise?: UpgradeKind[];
  icePatches?: number;
  teleportPairs?: number;
  tunnels?: number;
  boss?: BossKind;
}

const MEADOW = 0xa8dc8a;
const CAVE = 0xd9b98c;
const CASTLE = 0xaab4e6;

export const LEVELS: Level[] = [
  {
    name: 'Поляната',
    hint: 'Гръмни кутийките, победи слузчетата и намери изхода.',
    floorTint: MEADOW,
    crateDensity: 0.4,
    enemies: ['slime', 'slime', 'slime'],
    items: ['range', 'bomb', 'speed', 'life'],
  },
  {
    name: 'Поляната',
    hint: 'Намери ботуша! С него риташ бомбите: просто върви срещу тях.',
    floorTint: MEADOW,
    crateDensity: 0.42,
    enemies: ['slime', 'slime', 'slime', 'slime'],
    items: ['kick', 'shield', 'range', 'life'],
    surprise: ['bomb', 'speed'],
  },
  {
    name: 'Крал Пльок',
    hint: 'Когато полето светне в червено, бягай! После му остави бомба.',
    floorTint: MEADOW,
    crateDensity: 0.25,
    enemies: [],
    items: ['bomb', 'range', 'life'],
    surprise: ['shield', 'speed'],
    boss: 'blob',
  },
  {
    name: 'Пещерата',
    hint: 'Прилепът те гони, щом те надуши. А черепът прави пакости за 10 секунди!',
    floorTint: CAVE,
    crateDensity: 0.45,
    enemies: ['slime', 'slime', 'slime', 'hunter'],
    items: ['skull', 'skull', 'bomb', 'life'],
    surprise: ['range', 'speed', 'shield'],
  },
  {
    name: 'Пещерата',
    hint: 'По леда се пързаляш! Намери дистанционното и гърми, когато ти решиш.',
    floorTint: CAVE,
    crateDensity: 0.42,
    enemies: ['slime', 'slime', 'hunter', 'hunter'],
    items: ['remote', 'range', 'skull', 'life'],
    surprise: ['bomb', 'speed', 'shield', 'kick'],
    icePatches: 4,
  },
  {
    name: 'Баба Прилепа',
    hint: 'Тя се засилва по светналата пътека. После ѝ се вие свят: това е твоят момент!',
    floorTint: CAVE,
    crateDensity: 0.25,
    enemies: ['slime', 'hunter'],
    items: ['bomb', 'shield', 'life'],
    surprise: ['range', 'speed', 'kick'],
    boss: 'bat',
  },
  {
    name: 'Замъкът',
    hint: 'Духовете минават през кутийките. Стъпи на въртележка и ще изскочиш от другата!',
    floorTint: CASTLE,
    crateDensity: 0.45,
    enemies: ['slime', 'hunter', 'hunter', 'ghost', 'ghost'],
    items: ['range', 'speed', 'skull', 'life'],
    surprise: ['shield', 'kick', 'remote'],
    teleportPairs: 2,
  },
  {
    name: 'Замъкът',
    hint: 'През тайните проходи минават само бомби. Ритни една и виж къде ще излезе!',
    floorTint: CASTLE,
    crateDensity: 0.42,
    enemies: ['hunter', 'hunter', 'hunter', 'ghost', 'ghost', 'ghost'],
    items: ['kick', 'bomb', 'skull', 'life'],
    surprise: ['shield', 'remote', 'range'],
    icePatches: 2,
    teleportPairs: 1,
    tunnels: 7,
  },
  {
    name: 'Граф Бууу',
    hint: 'Той изчезва и се появява другаде. Гледай светналите полета!',
    floorTint: CASTLE,
    crateDensity: 0.25,
    enemies: ['hunter', 'ghost'],
    items: ['bomb', 'range', 'shield', 'life'],
    surprise: ['speed', 'kick', 'remote'],
    teleportPairs: 1,
    boss: 'spook',
  },
];
