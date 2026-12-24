import type { Mode } from '../net/coop.ts';

const keyOf = (mode: Mode) => `liso-bum-record-${mode}`;

// Private browsing may forbid storage; the game goes on without records then.
export function recordOf(mode: Mode): number {
  try {
    return Number(localStorage.getItem(keyOf(mode))) || 0;
  } catch {
    return 0;
  }
}

/** Returns whether this beats an earlier record. */
export function reach(mode: Mode, level: number): boolean {
  const before = recordOf(mode);
  if (level <= before) return false;
  try {
    localStorage.setItem(keyOf(mode), String(level));
  } catch {
    return false;
  }
  return before > 0;
}
