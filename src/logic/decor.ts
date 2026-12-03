// Where the ground details of a fight stand (docs/vision.md, Look and feel). The ground is endless, so it is cut
// into chunks: each chunk's details come from a seed, the chunk's coordinates and the biome, never from
// Math.random. The same hex looks the same every time you enter it, and walking away and back brings the same
// things back to the same places.

import {
  DECOR,
  DECOR_CHUNK,
  DECOR_CLEAR_RADIUS,
  DECOR_MIN_GAP,
  DECOR_VARIANTS,
  type BiomeDecor,
} from '../config/decor';
import type { BiomeId } from '../config/types';
import { hashFloat } from './rng';

export interface DecorPlacement {
  /** Atlas frame, e.g. "forest-stump-1" */
  frame: string;
  /** World position of the sprite's centre */
  x: number;
  y: number;
  flipX: boolean;
}

/** Picks an item by weight from a value in [0, 1). */
function pick(table: BiomeDecor, roll: number): string {
  const total = table.items.reduce((sum, item) => sum + item.weight, 0);
  let at = roll * total;
  for (const item of table.items) {
    at -= item.weight;
    if (at < 0) return item.name;
  }
  return table.items[table.items.length - 1].name;
}

/** The chunk a world position lies in. */
export function chunkOf(v: number): number {
  return Math.floor(v / DECOR_CHUNK);
}

/**
 * The details of one chunk: a few positions picked by `seed`, none too close to each other or to the fight's
 * start (0, 0). Pure: the same arguments always give the same list.
 */
export function decorForChunk(
  seed: number,
  biome: BiomeId,
  cx: number,
  cy: number,
  table: BiomeDecor = DECOR[biome],
): DecorPlacement[] {
  const base = Math.floor(table.perChunk);
  const count = base + (hashFloat(seed, cx, cy, 1) < table.perChunk - base ? 1 : 0);
  const placed: DecorPlacement[] = [];
  for (let i = 0; i < count; i++) {
    // A few tries to find a free spot; a crowded chunk simply gets one detail less.
    for (let attempt = 0; attempt < 6; attempt++) {
      const k = 10 + i * 8 + attempt;
      const x = (cx + hashFloat(seed, cx, cy, k)) * DECOR_CHUNK;
      const y = (cy + hashFloat(seed, cx, cy, k + 1)) * DECOR_CHUNK;
      if (Math.hypot(x, y) < DECOR_CLEAR_RADIUS) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < DECOR_MIN_GAP)) continue;
      const name = pick(table, hashFloat(seed, cx, cy, k + 2));
      const variant = Math.floor(hashFloat(seed, cx, cy, k + 3) * DECOR_VARIANTS);
      placed.push({ frame: `${name}-${variant}`, x, y, flipX: hashFloat(seed, cx, cy, k + 4) < 0.5 });
      break;
    }
  }
  return placed;
}
