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

/**
 * Pushing back the dark (docs/beta.md, B1), a prototype behind a dev switch for now (`dev/devLight.ts`):
 * the village and every lit watchfire light the land around them; lit land has no fights, you walk through
 * it freely and set out from its edge. Fights right past the edge are easier and grow to the hex's real
 * ring with every step into the dark, never easier than the number of steps taken.
 */
export const LIGHT = {
  /**
   * Hexes within this distance of the village are lit. 0: only the village itself, so a new game starts
   * with fights in ring 1 as before and lit land comes from the first watchfire.
   */
  villageRadius: 0,
  /** Hexes within this distance of a lit watchfire are lit */
  fireRadius: 1,
  /**
   * Gaps between two lights close: when at most this many dark hexes lie between two lights (the village or
   * a watchfire), the hexes on the straight way from one to the other are lit, so the patches join. Lights
   * that already touch, and a lone fire, gain nothing from it.
   */
  bridge: 2,
  /**
   * Dark pockets inside your land: a dark hex cut off from the outer dark (its dark area holds at most this
   * many hexes, all walled in by light) stays lit for good once you have cleared it. 0 turns it off.
   */
  pocketMax: 12,
  /**
   * How many rings easier a fight plays, by the step into the dark on this expedition: the first dark hex
   * plays `edgeDiscount[0]` rings easier, the second `[1]`, and so on; past the list the real ring. Never
   * below ring 1.
   */
  edgeDiscount: [3, 2, 1] as readonly number[],
  /**
   * In the light, the goal and reward symbols show on the dark hexes next to you; with none next to you,
   * on this many at its edge, the nearest. The ring number shows on all of them.
   */
  edgeIconCount: 2,
};

export const WORLD = {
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
  /**
   * An unexplored watchfire glows through the dark only this many hexes beyond the land you have seen, fainter
   * the further out it is, so a few fires always beckon past what you know
   */
  watchfireGlowRange: 5,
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

/**
 * The deep dark: the land beyond the old tower's ring. The map has no edge, so it goes on for ever, ever harder
 * (the ring table goes on as a formula, `RINGS.beyond` in config/balance.ts) but richer the further you go.
 */
export const DEEP_DARK = {
  /** It starts in the ring after the tower's */
  fromRing: WORLD.towerRing + 1,
  /** Chance for each herb to be a rare one there (instead of `HERB_RULES.rareChance`) */
  rareHerbChance: 0.3,
  /** Extra embers per ember drop there */
  extraEmbers: 1,
  /** Its tiles are tinted with this on the map: darker and colder than the land before the tower */
  mapTint: 0x9890b4,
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
