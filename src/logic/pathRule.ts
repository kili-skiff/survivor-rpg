// The dark closes behind you: which steps an expedition may take on the world map (docs/vision.md,
// Expeditions). Pure rules on rings; the map code asks `travelKind` (logic/worldProgress.ts).

import { PATH } from '../config/world';
import { hexDistance, ORIGIN, parseHexKey } from './hex';

/**
 * - `outward`: one ring further out, always allowed,
 * - `sideways`: the same ring, allowed while the ring's sideways steps are not used up,
 * - `behind`: a ring further in, never allowed,
 * - `spent`: sideways, but all sideways steps of this ring are used.
 */
export type PathStep = 'outward' | 'sideways' | 'behind' | 'spent';

let limitOverride: number | null = null;

/** Dev only: replaces `PATH.sidewaysStepsPerRing` (null = back to the config value). Set from `src/dev/`. */
export function overrideSidewaysLimit(limit: number | null): void {
  limitOverride = limit === null ? null : Math.max(0, Math.floor(limit));
}

/** Sideways steps allowed per ring right now. */
export function sidewaysLimit(): number {
  return limitOverride ?? PATH.sidewaysStepsPerRing;
}

/** Ring of a hex key: its distance from the village. */
export function ringOfKey(key: string): number {
  return hexDistance(parseHexKey(key), ORIGIN);
}

/** What a step from ring `from` to ring `to` is, when `used` sideways steps are taken in this ring already. */
export function classifyStep(from: number, to: number, used: number, limit = sidewaysLimit()): PathStep {
  if (to > from) return 'outward';
  if (to < from) return 'behind';
  return used < limit ? 'sideways' : 'spent';
}

export function stepAllowed(step: PathStep): boolean {
  return step === 'outward' || step === 'sideways';
}

/** Sideways steps taken in the ring after a step from ring `from` to ring `to`: a new ring starts at 0. */
export function sidewaysAfter(from: number, to: number, used: number): number {
  return to > from ? 0 : used + (to === from ? 1 : 0);
}
