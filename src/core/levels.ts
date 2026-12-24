import type { UpgradeKind } from './upgrades.ts';

export type EnemyKind = 'slime' | 'hunter' | 'ghost' | 'hedgehog' | 'mole' | 'thief';
export type BossKind = 'blob' | 'bat' | 'spook' | 'crab' | 'dragon' | 'alien';
export type ItemKind = UpgradeKind | 'skull' | 'key';
/** What ends a level: by default no enemies are left; the others are named after what the players must do. */
export type Goal = 'clear' | 'survive' | 'keys' | 'rescue';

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
  goal?: Goal;
  /** How long a 'survive' level lasts. */
  seconds?: number;
  /** Only what is near a hero, a bomb or a flame can be seen. */
  dark?: boolean;
  /** One side of the board is flooded from time to time. */
  tide?: boolean;
  /** Cells that every eruption covers with lava. */
  eruptions?: number;
  /** Everyone can kick bombs, and kicked ones fly over a crate or a pillar. */
  lowGravity?: boolean;
  /** Multiplies the speed of the enemies. */
  haste?: number;
  /** The players fight each other while the walls close in. */
  arena?: boolean;
}

export const FLOORS = {
  meadow: 0xa8dc8a, cave: 0xd9b98c, castle: 0xaab4e6, beach: 0xf6dfa0, volcano: 0xb98a84, space: 0x8f86c9,
};

/** Few crates, so that nobody can sit out a 'survive' level behind a closed wall of them. */
export const OPEN_DENSITY = 0.15;

export const LEVELS: Level[] = [
  {
    name: 'Поляната',
    hint: 'Гръмни кутийките, победи слузчетата и намери изхода.',
    floorTint: FLOORS.meadow,
    crateDensity: 0.4,
    enemies: ['slime', 'slime', 'slime'],
    items: ['range', 'bomb', 'speed', 'life'],
  },
  {
    name: 'Поляната',
    hint: 'Намери ботуша! С него риташ бомбите: просто върви срещу тях.',
    floorTint: FLOORS.meadow,
    crateDensity: 0.42,
    enemies: ['slime', 'slime', 'slime', 'slime'],
    items: ['kick', 'shield', 'range', 'life'],
    surprise: ['bomb', 'speed'],
  },
  {
    name: 'Крал Пльок',
    hint: 'Когато полето светне в червено, бягай! После му остави бомба.',
    floorTint: FLOORS.meadow,
    crateDensity: 0.25,
    enemies: [],
    items: ['bomb', 'range', 'life'],
    surprise: ['shield', 'speed'],
    boss: 'blob',
  },
  {
    name: 'Пещерата',
    hint: 'Прилепът те гони, щом те надуши. А черепът прави пакости за 10 секунди!',
    floorTint: FLOORS.cave,
    crateDensity: 0.45,
    enemies: ['slime', 'slime', 'slime', 'hunter'],
    items: ['skull', 'skull', 'bomb', 'life'],
    surprise: ['range', 'speed', 'shield'],
  },
  {
    name: 'Пещерата',
    hint: 'По леда се пързаляш! Намери дистанционното и гърми, когато ти решиш.',
    floorTint: FLOORS.cave,
    crateDensity: 0.42,
    enemies: ['slime', 'slime', 'hunter', 'hunter'],
    items: ['remote', 'range', 'skull', 'life'],
    surprise: ['bomb', 'speed', 'shield', 'kick'],
    icePatches: 4,
  },
  {
    name: 'Баба Прилепа',
    hint: 'Тя се засилва по светналата пътека. После ѝ се вие свят: това е твоят момент!',
    floorTint: FLOORS.cave,
    crateDensity: 0.25,
    enemies: ['slime', 'hunter'],
    items: ['bomb', 'shield', 'life'],
    surprise: ['range', 'speed', 'kick'],
    boss: 'bat',
  },
  {
    name: 'Замъкът',
    hint: 'Духовете минават през кутийките. Стъпи на въртележка и ще изскочиш от другата!',
    floorTint: FLOORS.castle,
    crateDensity: 0.45,
    enemies: ['slime', 'hunter', 'hunter', 'ghost', 'ghost'],
    items: ['range', 'speed', 'skull', 'life'],
    surprise: ['shield', 'kick', 'remote'],
    teleportPairs: 2,
  },
  {
    name: 'Замъкът',
    hint: 'През тайните проходи минават само бомби. Ритни една и виж къде ще излезе!',
    floorTint: FLOORS.castle,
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
    floorTint: FLOORS.castle,
    crateDensity: 0.25,
    enemies: ['hunter', 'ghost'],
    items: ['bomb', 'range', 'shield', 'life'],
    surprise: ['speed', 'kick', 'remote'],
    teleportPairs: 1,
    boss: 'spook',
  },
  {
    name: 'Плажът',
    hint: 'Намери трите ключа! Когато дойде приливът, водата гаси бомбите и те бави.',
    floorTint: FLOORS.beach,
    crateDensity: 0.45,
    enemies: ['slime', 'hedgehog', 'hedgehog', 'hunter'],
    items: ['key', 'key', 'key', 'shield', 'life'],
    surprise: ['speed', 'range', 'bomb'],
    goal: 'keys',
    tide: true,
  },
  {
    name: 'Плажът',
    hint: 'Таралежът иска два удара, а след първия се ядосва! Пази се от водата.',
    floorTint: FLOORS.beach,
    crateDensity: 0.42,
    enemies: ['hedgehog', 'hedgehog', 'hedgehog', 'hunter', 'slime'],
    items: ['kick', 'bomb', 'skull', 'life'],
    surprise: ['shield', 'remote', 'speed'],
    tide: true,
  },
  {
    name: 'Адмирал Щипко',
    hint: 'Той пръска вода и се засилва. Сложи бомба на пътя му!',
    floorTint: FLOORS.beach,
    crateDensity: 0.25,
    enemies: ['hedgehog'],
    items: ['bomb', 'shield', 'life'],
    surprise: ['range', 'speed', 'kick'],
    boss: 'crab',
  },
  {
    name: 'Вулканът',
    hint: 'Едно лисиче се е изгубило! Стигни до него и го заведи до вратата.',
    floorTint: FLOORS.volcano,
    crateDensity: 0.45,
    enemies: ['mole', 'mole', 'hunter', 'slime'],
    items: ['shield', 'range', 'skull', 'life'],
    surprise: ['speed', 'bomb', 'kick'],
    goal: 'rescue',
    eruptions: 6,
  },
  {
    name: 'Вулканът',
    hint: 'Тъмно е! Къртиците изскачат от земята: гледай къде се надига пръстта.',
    floorTint: FLOORS.volcano,
    crateDensity: 0.4,
    enemies: ['mole', 'mole', 'mole', 'hunter', 'hedgehog'],
    items: ['remote', 'bomb', 'shield', 'life'],
    surprise: ['speed', 'range'],
    dark: true,
    eruptions: 4,
  },
  {
    name: 'Дракон Жарко',
    hint: 'Бълва огън в две посоки, после падат камъни. Не стой на права линия с него!',
    floorTint: FLOORS.volcano,
    crateDensity: 0.25,
    enemies: ['mole'],
    items: ['bomb', 'range', 'shield', 'life'],
    surprise: ['speed', 'kick', 'remote'],
    boss: 'dragon',
  },
  {
    name: 'Космосът',
    hint: 'Тук бомбите летят! Върви срещу бомба и тя ще прескочи кутийката. Издръж 60 секунди!',
    floorTint: FLOORS.space,
    crateDensity: OPEN_DENSITY,
    enemies: ['thief', 'hunter', 'ghost', 'slime'],
    items: ['shield', 'speed', 'bomb', 'life'],
    surprise: ['range', 'remote'],
    goal: 'survive',
    seconds: 60,
    lowGravity: true,
  },
  {
    name: 'Космосът',
    hint: 'Крадците ти взимат бомбите! След като хапнат, са сити за 5 секунди.',
    floorTint: FLOORS.space,
    crateDensity: 0.42,
    enemies: ['thief', 'thief', 'ghost', 'ghost', 'hunter', 'mole'],
    items: ['key', 'key', 'key', 'bomb', 'shield', 'life'],
    surprise: ['range', 'speed', 'remote'],
    goal: 'keys',
    teleportPairs: 1,
    lowGravity: true,
  },
  {
    name: 'Император Зиг',
    hint: 'Лъчът му реже целия ред и цялата колона. После изчезва!',
    floorTint: FLOORS.space,
    crateDensity: 0.25,
    enemies: ['thief', 'ghost'],
    items: ['bomb', 'range', 'shield', 'life'],
    surprise: ['speed', 'remote'],
    lowGravity: true,
    boss: 'alien',
  },
];

export const ARENA: Level = {
  name: 'Арената',
  hint: 'Победи другия! След 45 секунди стените започват да падат.',
  floorTint: FLOORS.castle,
  crateDensity: 0.6,
  enemies: [],
  items: ['bomb', 'bomb', 'bomb', 'range', 'range', 'range', 'speed', 'speed', 'kick', 'kick', 'shield', 'shield', 'remote', 'skull'],
  arena: true,
};
