import type { BiomeId } from './types';

// Seamless ground tiles for fights, one per biome (made by scripts/ground/build_ground.py).
// To give the ground other art later, replace the files and keep the names and the tile size.

/** Width and height of one ground tile in px (a power of two, so it repeats cleanly) */
export const GROUND_TILE = 256;

export interface GroundTexture {
  key: string;
  path: string;
}

export const GROUND_TEXTURES: Record<BiomeId, GroundTexture> = {
  meadow: { key: 'ground-meadow', path: 'assets/ground/meadow.png' },
  forest: { key: 'ground-forest', path: 'assets/ground/forest.png' },
  swamp: { key: 'ground-swamp', path: 'assets/ground/swamp.png' },
  graveyard: { key: 'ground-graveyard', path: 'assets/ground/graveyard.png' },
  hills: { key: 'ground-hills', path: 'assets/ground/hills.png' },
};

/** The inside of the abandoned hut (event hexes; made by scripts/ground/build_hut.py) */
export const HUT_TEXTURES = {
  /** Plank floor, seamless (128 px) */
  floor: { key: 'hut-floor', path: 'assets/ground/hut-floor.png' },
  /** The back wall's face, seamless left to right (64 px) */
  wall: { key: 'hut-wall', path: 'assets/ground/hut-wall.png' },
  /** Tops of the side and front walls, seamless (32 px) */
  beam: { key: 'hut-beam', path: 'assets/ground/hut-beam.png' },
} as const;
