// The deep dark: the land beyond the old tower (config/world.ts, DEEP_DARK). Pure and tested.

import { DEEP_DARK } from '../config/world';

/** Whether a ring lies in the deep dark beyond the old tower. */
export function isDeepDark(ring: number): boolean {
  return ring >= DEEP_DARK.fromRing;
}
