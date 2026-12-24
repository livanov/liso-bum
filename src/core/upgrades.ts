import { seededRandom, shuffle } from './grid.ts';

export type UpgradeKind = 'bomb' | 'range' | 'speed' | 'life' | 'shield' | 'kick' | 'remote';

export interface Loadout {
  bombs: number; range: number; speed: number; lives: number;
  shield: boolean; kick: boolean; remote: boolean;
}

export const STARTING_LOADOUT: Loadout = {
  bombs: 1, range: 2, speed: 3.2, lives: 3, shield: false, kick: false, remote: false,
};

const LIMITS = { bombs: 6, range: 6, speed: 5, lives: 5 };
const OFFER_SIZE = 3;
// A skill is offered only once the level that introduces it is behind the player.
const OFFERED_AFTER_LEVEL: Record<UpgradeKind, number> = {
  bomb: 1, range: 1, speed: 1, life: 1, shield: 1, kick: 2, remote: 5,
};

export function isMaxed(l: Loadout, kind: UpgradeKind): boolean {
  switch (kind) {
    case 'bomb': return l.bombs >= LIMITS.bombs;
    case 'range': return l.range >= LIMITS.range;
    case 'speed': return l.speed >= LIMITS.speed;
    case 'life': return l.lives >= LIMITS.lives;
    default: return l[kind];
  }
}

export function applyUpgrade(l: Loadout, kind: UpgradeKind) {
  if (isMaxed(l, kind)) return;
  switch (kind) {
    case 'bomb': l.bombs++; break;
    case 'range': l.range++; break;
    case 'speed': l.speed = Math.min(LIMITS.speed, l.speed + 0.5); break;
    case 'life': l.lives++; break;
    default: l[kind] = true;
  }
}

/** `finishedLevel` counts from 1. Fewer than three come back when little is left to improve. */
export function offerUpgrades(l: Loadout, finishedLevel: number, seed: number, playerId = 0): UpgradeKind[] {
  const kinds = Object.keys(OFFERED_AFTER_LEVEL) as UpgradeKind[];
  const available = kinds.filter((k) => finishedLevel >= OFFERED_AFTER_LEVEL[k] && !isMaxed(l, k));
  return shuffle(available, seededRandom(seed + 7919 * (playerId + 1))).slice(0, OFFER_SIZE);
}
