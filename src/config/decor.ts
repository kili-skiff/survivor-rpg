import type { BiomeId } from './types';

// Details scattered over the fight ground: plants, stones, bones (sprites made by scripts/ground/build_decor.py,
// placed by logic/decor.ts, drawn by systems/GroundDecor.ts). To give the ground other art later, replace the
// atlas files and keep the frame names "<biome>-<detail>-<variant>".

export const DECOR_ATLAS = {
  key: 'decor',
  image: 'assets/ground/decor.png',
  data: 'assets/ground/decor.json',
} as const;

/** Large soft patches over the ground tiles, so the repeat of the tile is not seen (build_decor.py). */
export const GROUND_PATCHES = {
  key: 'ground-patches',
  path: 'assets/ground/patches.png',
  /** Size of the texture in px; it is shown at `scale` times that */
  size: 512,
  scale: 2,
  alpha: 1,
} as const;

/** The ground is cut into squares of this size (px); each one gets its own details from the hex's seed */
export const DECOR_CHUNK = 192;
/** Variants drawn for each detail in the atlas (frames "<name>-0", "<name>-1" ...) */
export const DECOR_VARIANTS = 3;
/** Nothing is placed closer than this to the spot where a fight starts, or to another detail (px) */
export const DECOR_CLEAR_RADIUS = 44;
export const DECOR_MIN_GAP = 30;
/** Most details alive at once (the pool of images; the view needs about 100-250) */
export const DECOR_MAX_ACTIVE = 700;

export interface DecorItem {
  /** Detail name, e.g. "forest-stump"; the atlas has "forest-stump-0" .. "-2" */
  name: string;
  /** How often it is picked compared to the others of its biome */
  weight: number;
}

export interface BiomeDecor {
  /** Details per chunk on average (the real count is this rounded up or down at random) */
  perChunk: number;
  items: readonly DecorItem[];
}

/** Small and common things have high weights; big landmarks (rocks, stumps, graves) are rare. */
export const DECOR: Record<BiomeId, BiomeDecor> = {
  meadow: {
    perChunk: 5,
    items: [
      { name: 'meadow-grass', weight: 5 },
      { name: 'meadow-flowers', weight: 3 },
      { name: 'meadow-flowers-dusk', weight: 2 },
      { name: 'meadow-stones', weight: 3 },
      { name: 'meadow-rock', weight: 1 },
    ],
  },
  forest: {
    perChunk: 6,
    items: [
      { name: 'forest-fern', weight: 4 },
      { name: 'forest-leaves', weight: 4 },
      { name: 'forest-mushrooms', weight: 2 },
      { name: 'forest-root', weight: 2 },
      { name: 'forest-branch', weight: 2 },
      { name: 'forest-stump', weight: 1 },
      { name: 'forest-mossrock', weight: 1 },
    ],
  },
  swamp: {
    perChunk: 5,
    items: [
      { name: 'swamp-reeds', weight: 3 },
      { name: 'swamp-puddle', weight: 3 },
      { name: 'swamp-pond', weight: 1 },
      { name: 'swamp-mushrooms', weight: 2 },
      { name: 'swamp-deadbranch', weight: 2 },
      { name: 'swamp-stones', weight: 1.5 },
    ],
  },
  graveyard: {
    perChunk: 4.5,
    items: [
      { name: 'graveyard-bones', weight: 2 },
      { name: 'graveyard-skull', weight: 1 },
      { name: 'graveyard-grave', weight: 1.2 },
      { name: 'graveyard-cross', weight: 1.2 },
      { name: 'graveyard-deadgrass', weight: 4 },
      { name: 'graveyard-stones', weight: 3 },
    ],
  },
  hills: {
    perChunk: 5,
    items: [
      { name: 'hills-rock', weight: 1 },
      { name: 'hills-stones', weight: 4 },
      { name: 'hills-shrub', weight: 2 },
      { name: 'hills-gravel', weight: 3 },
      { name: 'hills-crack', weight: 3 },
      { name: 'hills-drygrass', weight: 4 },
    ],
  },
};
