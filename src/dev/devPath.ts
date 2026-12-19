// Dev: tries other values of `PATH.sidewaysStepsPerRing` (the dark closes behind you) without a rebuild.
// The choice is kept per device under its own key, not in the save. Every call from a scene is marked `// DEV:`.

import { PATH } from '../config/world';
import { overrideSidewaysLimit, sidewaysLimit } from '../logic/pathRule';
import { isDevMode } from './devMode';

const KEY = 'nightwatch-dev-sideways';
/** The values the switch cycles through; 0 is pure outward. */
export const SIDEWAYS_CHOICES = [0, 1, 2, 3] as const;

/** Reads the saved choice and applies it. Call once when the world map opens. */
export function loadPathDev(): void {
  if (!isDevMode()) return;
  try {
    const raw = window.localStorage.getItem(KEY);
    const n = raw === null ? NaN : Number(raw);
    overrideSidewaysLimit(Number.isFinite(n) && n !== PATH.sidewaysStepsPerRing ? n : null);
  } catch {
    // No storage: the config value stays.
  }
}

/** The next choice after the current one; applied and saved. Returns the new value. */
export function cyclePathDev(): number {
  const at = SIDEWAYS_CHOICES.indexOf(sidewaysLimit() as (typeof SIDEWAYS_CHOICES)[number]);
  const next = SIDEWAYS_CHOICES[(at + 1) % SIDEWAYS_CHOICES.length];
  overrideSidewaysLimit(next === PATH.sidewaysStepsPerRing ? null : next);
  try {
    window.localStorage.setItem(KEY, String(next));
  } catch {
    // Not saved; it still applies until the page is closed.
  }
  return next;
}

/** Back to `PATH.sidewaysStepsPerRing`. */
export function resetPathDev(): void {
  overrideSidewaysLimit(null);
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // No storage: nothing was saved.
  }
}
