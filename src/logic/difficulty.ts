// How hard a fight is, by the ring of its hex. Pure and tested.

import { ELITE, RINGS } from '../config/balance';

export interface RingModifiers {
  /** Multiplies enemy health */
  hp: number;
  /** Multiplies enemy damage */
  damage: number;
  /** Multiplies how often waves come (higher = denser) */
  spawnRate: number;
}

/** The ring's row of RINGS.table; beyond the last ring it goes on by `RINGS.beyond` per ring. */
export function ringModifiers(ring: number): RingModifiers {
  const table = RINGS.table;
  const i = Math.max(0, Math.floor(ring) - 1);
  if (i < table.length) return { ...table[i] };
  const last = table[table.length - 1];
  const extra = i - (table.length - 1);
  const step = RINGS.beyond;
  return {
    hp: last.hp + step.hp * extra,
    damage: last.damage + step.damage * extra,
    spawnRate: Math.min(step.spawnRateMax, last.spawnRate + step.spawnRate * extra),
  };
}

/** Chance that a spawned enemy is an elite. */
export function eliteChance(ring: number): number {
  if (ring < ELITE.minRing) return 0;
  return Math.min(ELITE.maxChance, ELITE.chancePerRing * ring);
}
