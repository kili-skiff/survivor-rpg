import type { BiomeDef, BiomeId, PoiDef, PoiId } from './types';

/**
 * The map everyone plays: generated from this seed and generator version.
 * Seasons with a new shared map each come later (see docs/vision.md). Until then, bump
 * `generatorVersion` whenever world generation changes: map progress resets, the stash stays.
 */
export const SEASON = {
  id: 2,
  seed: 'nightwatch-season-2',
  generatorVersion: 8,
} as const;

/**
 * The dark closes behind you (docs/vision.md, Expeditions): from where you stand a step goes only to a hex
 * one ring further out, so the choice of path has weight. Home is the village, a lit watchfire, a Phoenix
 * Feather or a fall.
 */
export const PATH = {
  /**
   * Sideways steps (to a hex in the same ring) you may take in each ring. 0 is pure outward. The count
   * starts again whenever you step one ring further out. To try other values play with the dev switch.
   */
  sidewaysStepsPerRing: 0,
} as const;

export const WORLD = {
  /**
   * How far the map goes for now (rings around the village). The generator has no edge: every hex is made from
   * the seed and its coordinates when it is needed; this bound goes once the map is drawn and balanced
   * without one.
   */
  radius: 8,
  /** Share of hexes where herbs grow; the others are empty, so finding herbs stays rewarding */
  herbHexShare: 0.3,
  /** The first rings around the village are quiet: no herbs grow closer than this */
  herbMinRing: 2,
  /** Points of interest never stand next to each other: minimum distance between any two */
  poiMinGap: 2,
  /** Watchfires: the plane is cut into blocks of this many by this many hexes, with at most one fire each
   * (about one per 25 hexes; a fire too close to another is left out) */
  watchfireBlock: 5,
  /** No watchfire closer to the village than this (but the first one, on the road to the tower) */
  watchfireMinRing: 3,
  /** Lighting a watchfire reveals every hex within this distance */
  watchfireRevealRadius: 3,
  /** The old tower stands in this ring, in a direction from the seed; the land goes on behind it */
  towerRing: 8,
  /**
   * Inner biome regions: one per biome, spread evenly around the village with their centre in
   * this ring, so every biome (and its herb) can be reached early.
   */
  innerRegionRing: 3,
  /**
   * Biome regions further out: one per cell of a grid this wide (in hex widths, at the village), each with a
   * centre somewhere inside it; neighbouring regions always get different biomes.
   */
  regionCell: 4,
  /**
   * Regions grow further out: at this distance (in rings) a region is about √2 times as wide as at the
   * village, at three times the distance twice as wide. The land gets wider and stranger out there.
   */
  regionGrowthRings: 8,
  /** How ragged region borders are (in hex widths) */
  regionJitter: 0.5,
  /** Segment duration in ring 1 (seconds). Short, so travelling near home is quick. */
  baseDurationSec: 45,
  /** Extra seconds per ring further out */
  durationPerRingSec: 15,
  maxDurationSec: 150,
  /** The countdown turns into a warning colour for the last N seconds */
  warningSec: 10,
  /** How many seconds "later" the enemy mix starts per ring (harder enemies appear sooner) */
  difficultyOffsetPerRingSec: 15,
} as const;

export const BIOMES: Record<BiomeId, BiomeDef> = {
  meadow: { id: 'meadow', name: 'Moonlit Meadow', color: 0x4b5d3a, groundTint: 0x2b3a22 },
  forest: { id: 'forest', name: 'Darkwood', color: 0x2e4a34, groundTint: 0x1d2e22 },
  swamp: { id: 'swamp', name: 'Mire', color: 0x3b4a43, groundTint: 0x1f2e2a },
  graveyard: { id: 'graveyard', name: 'Old Graveyard', color: 0x4a4458, groundTint: 0x29223a },
  hills: { id: 'hills', name: 'Barren Hills', color: 0x5a4d3e, groundTint: 0x33291f },
};

export const POIS: Record<PoiId, PoiDef> = {
  village: { id: 'village', name: 'Village', glyph: 'V', minRing: 0, chance: 0, minSpacing: 0 },
  merchant: { id: 'merchant', name: 'Merchant', glyph: 'M', minRing: 2, chance: 0.025, minSpacing: 5 },
  dungeon: { id: 'dungeon', name: 'Dungeon', glyph: 'D', minRing: 3, chance: 0.03, minSpacing: 4 },
  // Exactly one, in `WORLD.towerRing`: the goal of the tower quest. Its gate is sealed for now.
  tower: { id: 'tower', name: 'Old Tower', glyph: 'T', minRing: 0, chance: 0, minSpacing: 0 },
  // One on the road to the tower, then about one per `WORLD.watchfireBlock`² hexes; their glow shows through the fog. Lit, they reveal the land
  // around them, heal you and are waypoints: travel there from the village and home from there.
  watchfire: { id: 'watchfire', name: 'Watchfire', glyph: 'W', minRing: 2, chance: 0, minSpacing: 3 },
};
