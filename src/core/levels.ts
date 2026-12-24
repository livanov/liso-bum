export type EnemyKind = 'slime' | 'hunter' | 'ghost';
export type ItemKind = 'bomb' | 'range' | 'speed';

export interface Level {
  name: string;
  hint: string;
  floorTint: number;
  crateDensity: number;
  enemies: EnemyKind[];
  items: ItemKind[];
}

export const LEVELS: Level[] = [
  {
    name: 'Поляната',
    hint: 'Гръмни кутийките, победи слузчетата и намери изхода.',
    floorTint: 0xa8dc8a,
    crateDensity: 0.4,
    enemies: ['slime', 'slime', 'slime'],
    items: ['range', 'bomb', 'speed'],
  },
  {
    name: 'Пещерата',
    hint: 'Внимавай: червените прилепи те гонят, щом те надушат!',
    floorTint: 0xd9b98c,
    crateDensity: 0.45,
    enemies: ['slime', 'slime', 'hunter', 'hunter'],
    items: ['range', 'bomb', 'speed'],
  },
  {
    name: 'Замъкът',
    hint: 'Духовете минават през кутийките. Никъде не е безопасно!',
    floorTint: 0xaab4e6,
    crateDensity: 0.5,
    enemies: ['slime', 'hunter', 'hunter', 'ghost', 'ghost'],
    items: ['range', 'bomb', 'bomb', 'speed'],
  },
];
