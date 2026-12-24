import { pick, seededRandom, shuffle } from './grid.ts';
import { FLOORS, OPEN_DENSITY } from './levels.ts';
import type { BossKind, EnemyKind, Goal, ItemKind, Level } from './levels.ts';

const BOSS_EVERY = 5;
const BOSSES: BossKind[] = ['blob', 'bat', 'spook', 'crab', 'dragon', 'alien'];
const THEMES: Partial<Level>[] = [
  { floorTint: FLOORS.meadow },
  { floorTint: FLOORS.cave, icePatches: 4 },
  { floorTint: FLOORS.castle, teleportPairs: 1, tunnels: 5 },
  { floorTint: FLOORS.beach, tide: true },
  { floorTint: FLOORS.volcano, eruptions: 5 },
  { floorTint: FLOORS.space, lowGravity: true },
];
const ENEMIES: { kind: EnemyKind; from: number; cost: number }[] = [
  { kind: 'slime', from: 1, cost: 1 }, { kind: 'hunter', from: 2, cost: 2 }, { kind: 'hedgehog', from: 3, cost: 2 },
  { kind: 'ghost', from: 6, cost: 3 }, { kind: 'mole', from: 7, cost: 2 }, { kind: 'thief', from: 8, cost: 2 },
];
const MOST_ENEMIES = 8;
const GOALS: Goal[] = ['clear', 'clear', 'clear', 'keys', 'survive', 'rescue'];
const GOAL_HINTS: Record<Goal, string> = {
  clear: 'Победи всички и намери изхода.',
  keys: 'Намери трите ключа, за да отвориш вратата.',
  survive: 'Издръж, докато изтече времето!',
  rescue: 'Намери лисичето и го заведи до вратата.',
};
const HASTE_FROM = 8;
const HASTE_STEP = 0.025;
const MOST_HASTE = 1.5;

/** Built only from the floor and the seed, so that two devices build the same one. */
export function towerLevel(floor: number, seed: number): Level {
  const random = seededRandom(seed ^ 0x5bd1e995);
  const haste = Math.min(MOST_HASTE, 1 + Math.max(0, floor - HASTE_FROM) * HASTE_STEP);
  const boss = floor % BOSS_EVERY === 0 ? BOSSES[(floor / BOSS_EVERY - 1) % BOSSES.length] : undefined;
  const dark = !boss && floor > 3 && random() < 0.18;
  const goal = boss || floor === 1 ? 'clear' : pick(GOALS, random);

  const enemies: EnemyKind[] = [];
  let budget = boss ? Math.floor(floor / 10) : 3 + Math.floor(floor * 0.7);
  while (budget > 0 && enemies.length < MOST_ENEMIES) {
    const { kind, cost } = pick(ENEMIES.filter((e) => e.from <= floor && e.cost <= budget), random);
    enemies.push(kind);
    budget -= cost;
  }

  const items: ItemKind[] = shuffle<ItemKind>(['bomb', 'range', 'speed', 'shield', 'kick', 'remote'], random).slice(0, 2);
  if (floor % 2 === 1 || boss) items.push('life');
  if (floor > 3 && random() < 0.5) items.push('skull');
  if (goal === 'keys') items.push('key', 'key', 'key');
  return {
    name: `Етаж ${floor}`, hint: GOAL_HINTS[goal] + (dark ? ' Внимавай, тъмно е!' : ''), floorTint: 0,
    ...(boss ? THEMES[BOSSES.indexOf(boss)] : pick(THEMES, random)),
    crateDensity: boss ? 0.25 : goal === 'survive' ? OPEN_DENSITY : 0.38 + random() * 0.08,
    enemies, items, goal, seconds: 40, dark, haste, boss,
  };
}
