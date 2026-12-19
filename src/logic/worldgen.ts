import type { BiomeId, PoiId, SegmentDef } from '../config/types';
import { BIOMES, POIS, SEASON, WORLD } from '../config/world';
import {
  hexDistance,
  hexesAround,
  hexesInRadius,
  hexKey,
  hexRing,
  hexToPixel,
  ORIGIN,
  parseHexKey,
  pixelToHex,
  type Hex,
} from './hex';
import { eventForHex } from './events';
import { goalForHex } from './goals';
import { rewardForHex } from './rewards';
import { createRng, hash32, hashFloat, seedFromString } from './rng';

export interface WorldHex {
  hex: Hex;
  key: string;
  /** Distance from the village */
  ring: number;
  biome: BiomeId;
  poi: PoiId | null;
  /** Herbs grow here (only on some hexes) */
  herbs: boolean;
}

/** Looks up a hex of the world by its key; it is made the first time it is asked for. */
export interface HexLookup {
  get(key: string): WorldHex | undefined;
  /** Whether the hex is part of the world (not beyond its edge) */
  has(key: string): boolean;
}

export interface World {
  seed: number;
  /** How far the map goes (rings): `Infinity` for the season's map, which has no edge; smaller in tests */
  radius: number;
  hexes: HexLookup;
  /** Hex key of the old tower, in `WORLD.towerRing` */
  tower: string;
  /** Hex key of the first watchfire, two steps out on the way to the tower */
  roadFire: string | null;
}

const BIOME_IDS = Object.keys(BIOMES) as BiomeId[];
/** Salts keep different random decisions independent of each other. */
const SALT = {
  regions: 1,
  jitter: 3,
  herbs: 6,
  herbFallback: 7,
  tower: 8,
  siteX: 9,
  siteY: 10,
  sitePrio: 11,
  siteBiome: 12,
  fireQ: 13,
  fireR: 14,
  firePrio: 15,
  poiChance: 16,
  poiPrio: 17,
} as const;
/** Distance between neighbouring hex centres in the pointy-top layout with size 1 */
const HEX_WIDTH = Math.sqrt(3);

interface Site {
  /** Position in the warped plane (see `warp`) */
  x: number;
  y: number;
  biome: BiomeId;
}

/**
 * The world of a seed. Pure and deterministic: the same seed and generator version always produce the same
 * map on every device. Nothing is made up front: a hex is computed from the seed and its coordinates the
 * first time it is asked for, so the land has no edge (for now `radius` still bounds it). Only player
 * progress is saved, never the map.
 */
export function generateWorld(seedText: string, generatorVersion: number, radius: number = Infinity): World {
  const gen = new Generator(seedFromString(`${seedText}:v${generatorVersion}`), radius);
  return {
    seed: gen.seed,
    radius,
    hexes: { get: (key) => gen.hex(key), has: (key) => gen.hex(key) !== undefined },
    tower: hexKey(gen.tower),
    roadFire: gen.roadFire ? hexKey(gen.roadFire) : null,
  };
}

/**
 * Every hex of a world with an edge, ring by ring (for tests and dev tools). The season's map has none: ask
 * for the hexes you need there (`world.hexes.get`, `hexesNear`), or pass how far to go.
 */
export function allHexes(world: World, radius = world.radius): readonly WorldHex[] {
  if (!Number.isFinite(radius)) throw new Error('allHexes needs a radius on a map without an edge');
  const cached = allHexesCache.get(world);
  if (cached?.radius === radius) return cached.list;
  const list = hexesInRadius(Math.min(radius, world.radius)).map((h) => world.hexes.get(hexKey(h))!);
  allHexesCache.set(world, { radius, list });
  return list;
}
const allHexesCache = new WeakMap<World, { radius: number; list: WorldHex[] }>();

/** The hexes of the world within `distance` of `center`, nearest first (those beyond its edge left out). */
export function hexesNear(world: World, center: Hex, distance: number): WorldHex[] {
  return hexesAround(center, distance)
    .map((h) => world.hexes.get(hexKey(h)))
    .filter((h): h is WorldHex => h !== undefined);
}

/** The hex at roughly `ring` steps from the village in direction `angle` (radians). */
function hexAtPolar(ring: number, angle: number): Hex {
  const d = ring * HEX_WIDTH;
  return pixelToHex(Math.cos(angle) * d, Math.sin(angle) * d, 1);
}

/**
 * Bends the plane so that regions grow further out: a point at distance r moves in to r / sqrt(1 + r / K).
 * Only square roots, so every device gets the same result.
 */
function warp(x: number, y: number): { x: number; y: number } {
  const r = Math.sqrt(x * x + y * y);
  const f = 1 / Math.sqrt(1 + r / (WORLD.regionGrowthRings * HEX_WIDTH));
  return { x: x * f, y: y * f };
}

/** Makes the world's hexes on demand and remembers them. */
class Generator {
  readonly tower: Hex;
  readonly roadFire: Hex | null;
  private readonly cell = WORLD.regionCell * HEX_WIDTH;
  private readonly inner: Site[];
  private readonly innerReach: number;
  private readonly forcedHerbs = new Set<string>();
  private readonly hexCache = new Map<string, WorldHex>();
  private readonly siteCache = new Map<string, Site | null>();
  private readonly biomeCache = new Map<string, BiomeId>();
  private readonly fireCache = new Map<string, Hex | null>();
  private readonly poiCache = new Map<string, PoiId | null>();

  constructor(
    readonly seed: number,
    private readonly radius: number,
  ) {
    // Inner regions: one per biome, like slices around the village, so every herb grows close to home.
    const rng = createRng(hash32(seed, SALT.regions));
    const order = shuffled(BIOME_IDS, rng);
    const turn = rng() * Math.PI * 2;
    this.inner = order.map((biome, i) => {
      const p = hexToPixel(hexAtPolar(WORLD.innerRegionRing, turn + (i / order.length) * Math.PI * 2), 1);
      return { ...warp(p.x, p.y), biome };
    });
    // Grid regions only start outside the inner ones.
    const edge = (WORLD.innerRegionRing + 1.5) * HEX_WIDTH;
    this.innerReach = warp(edge, 0).x;

    this.tower = this.placeTower();
    this.roadFire = this.placeRoadFire();
    this.ensureHerbsNearHome();
  }

  hex(key: string): WorldHex | undefined {
    const cached = this.hexCache.get(key);
    if (cached) return cached;
    const hex = parseHexKey(key);
    if (Number.isNaN(hex.q) || Number.isNaN(hex.r)) return undefined;
    const ring = hexDistance(hex, ORIGIN);
    if (ring > this.radius) return undefined;
    const poi = this.poiAt(hex);
    const herbs =
      poi !== 'tower' &&
      ring >= WORLD.herbMinRing &&
      (this.forcedHerbs.has(key) || hashFloat(this.seed, SALT.herbs, hex.q, hex.r) < WORLD.herbHexShare);
    const h: WorldHex = { hex, key, ring, biome: this.biomeAt(hex), poi, herbs };
    this.hexCache.set(key, h);
    return h;
  }

  // ---------------------------------------------------------------- biomes

  /** A hex takes the biome of the nearest region centre (with a little jitter, so borders are not straight). */
  private biomeAt(hex: Hex): BiomeId {
    const p = hexToPixel(hex, 1);
    const w = warp(p.x, p.y);
    const ci = Math.floor(w.x / this.cell);
    const cj = Math.floor(w.y / this.cell);
    const jitter = hashFloat(this.seed, SALT.jitter, hex.q, hex.r) * WORLD.regionJitter * HEX_WIDTH;
    let best: Site | null = null;
    let bestScore = Infinity;
    const consider = (site: Site) => {
      const score = Math.sqrt((site.x - w.x) ** 2 + (site.y - w.y) ** 2) + jitter;
      if (score < bestScore) {
        bestScore = score;
        best = site;
      }
    };
    for (const site of this.inner) consider(site);
    for (let di = -2; di <= 2; di++) {
      for (let dj = -2; dj <= 2; dj++) {
        const site = this.site(ci + di, cj + dj);
        if (site) consider(site);
      }
    }
    return (best as Site | null)?.biome ?? this.inner[0].biome;
  }

  /** The region centre of a grid cell, or null when it would fall among the inner regions. */
  private site(i: number, j: number): Site | null {
    const key = `${i},${j}`;
    if (this.siteCache.has(key)) return this.siteCache.get(key)!;
    const x = (i + 0.15 + 0.7 * hashFloat(this.seed, SALT.siteX, i, j)) * this.cell;
    const y = (j + 0.15 + 0.7 * hashFloat(this.seed, SALT.siteY, i, j)) * this.cell;
    const site =
      Math.sqrt(x * x + y * y) < this.innerReach ? null : { x, y, biome: this.siteBiome(i, j, x, y) };
    this.siteCache.set(key, site);
    return site;
  }

  /**
   * A region's biome differs from every neighbouring region that comes first (by a random priority, the inner
   * regions first of all), so walking outwards you pass from one biome into another.
   */
  private siteBiome(i: number, j: number, x: number, y: number): BiomeId {
    const key = `${i},${j}`;
    const cached = this.biomeCache.get(key);
    if (cached) return cached;
    const prio = hash32(this.seed, SALT.sitePrio, i, j);
    const taken = new Set<BiomeId>();
    for (const s of this.inner) {
      if (Math.sqrt((s.x - x) ** 2 + (s.y - y) ** 2) < this.cell * 2.2) taken.add(s.biome);
    }
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (di === 0 && dj === 0) continue;
        const ni = i + di;
        const nj = j + dj;
        const np = hash32(this.seed, SALT.sitePrio, ni, nj);
        // Only neighbours that come first decide; ties go by position, so there is never a loop.
        if (np < prio || (np === prio && (ni < i || (ni === i && nj < j)))) continue;
        const n = this.site(ni, nj);
        if (n) taken.add(n.biome);
      }
    }
    const start = hash32(this.seed, SALT.siteBiome, i, j) % BIOME_IDS.length;
    let biome = BIOME_IDS[start];
    for (let k = 0; k < BIOME_IDS.length; k++) {
      const b = BIOME_IDS[(start + k) % BIOME_IDS.length];
      if (!taken.has(b)) {
        biome = b;
        break;
      }
    }
    this.biomeCache.set(key, biome);
    return biome;
  }

  /** Every biome has at least one herb hex in the first rings, so each common herb can be found early. */
  private ensureHerbsNearHome(): void {
    const near = hexesInRadius(WORLD.innerRegionRing)
      .filter((h) => hexDistance(h, ORIGIN) >= WORLD.herbMinRing && !this.isAnchor(h))
      .map((h) => ({ hex: h, biome: this.biomeAt(h) }));
    for (const biome of BIOME_IDS) {
      const own = near.filter((h) => h.biome === biome);
      if (own.length === 0) continue;
      if (own.some((h) => hashFloat(this.seed, SALT.herbs, h.hex.q, h.hex.r) < WORLD.herbHexShare)) continue;
      const pick = own[hash32(this.seed, SALT.herbFallback, BIOME_IDS.indexOf(biome)) % own.length];
      this.forcedHerbs.add(hexKey(pick.hex));
    }
  }

  // ---------------------------------------------------------------- points of interest

  /** The old tower: in its ring, in a direction from the seed. */
  private placeTower(): Hex {
    const angle = hashFloat(this.seed, SALT.tower) * Math.PI * 2;
    const target = hexToPixel(hexAtPolar(WORLD.towerRing, angle), 1);
    return closest(hexRing(WORLD.towerRing), (h) => {
      const p = hexToPixel(h, 1);
      return (p.x - target.x) ** 2 + (p.y - target.y) ** 2;
    });
  }

  /** The road fire: of the hexes two steps out, the one closest to the tower. */
  private placeRoadFire(): Hex | null {
    const ring = hexRing(2);
    if (ring.length === 0) return null;
    return closest(
      ring,
      (h) => hexDistance(h, this.tower) * 1000 + (hash32(this.seed, SALT.firePrio, h.q, h.r) % 1000),
    );
  }

  /** The village, the tower and the road fire: placed first, everything else keeps away from them. */
  private isAnchor(h: Hex): boolean {
    return (
      hexDistance(h, ORIGIN) === 0 ||
      (h.q === this.tower.q && h.r === this.tower.r) ||
      (this.roadFire !== null && h.q === this.roadFire.q && h.r === this.roadFire.r)
    );
  }

  /** Far enough from the village, the tower and the road fire for a point of interest of kind `id`. */
  private clearOfAnchors(h: Hex, id: PoiId): boolean {
    const gap = WORLD.poiMinGap;
    if (hexDistance(h, ORIGIN) < gap || hexDistance(h, this.tower) < gap) return false;
    if (!this.roadFire) return true;
    const d = hexDistance(h, this.roadFire);
    return d >= gap && (id !== 'watchfire' || d >= POIS.watchfire.minSpacing);
  }

  private poiAt(hex: Hex): PoiId | null {
    const key = hexKey(hex);
    if (this.poiCache.has(key)) return this.poiCache.get(key)!;
    let poi: PoiId | null = null;
    if (hexDistance(hex, ORIGIN) === 0) poi = 'village';
    else if (hex.q === this.tower.q && hex.r === this.tower.r) poi = 'tower';
    else if (this.roadFire && hex.q === this.roadFire.q && hex.r === this.roadFire.r) poi = 'watchfire';
    else if (this.isFire(hex)) poi = 'watchfire';
    else if (this.isRare(hex, 'dungeon')) poi = 'dungeon';
    else if (this.isRare(hex, 'merchant')) poi = 'merchant';
    this.poiCache.set(key, poi);
    return poi;
  }

  /** The one hex of a block that may hold a watchfire, or null when it may not (too close to home or the anchors). */
  private fireCandidate(bi: number, bj: number): Hex | null {
    const key = `${bi},${bj}`;
    if (this.fireCache.has(key)) return this.fireCache.get(key)!;
    const b = WORLD.watchfireBlock;
    const hex = {
      q: bi * b + Math.floor(hashFloat(this.seed, SALT.fireQ, bi, bj) * b),
      r: bj * b + Math.floor(hashFloat(this.seed, SALT.fireR, bi, bj) * b),
    };
    const ok = hexDistance(hex, ORIGIN) >= WORLD.watchfireMinRing && this.clearOfAnchors(hex, 'watchfire');
    const candidate = ok ? hex : null;
    this.fireCache.set(key, candidate);
    return candidate;
  }

  /** A watchfire stands on its block's candidate, unless a fire of a neighbouring block that comes first is too close. */
  private isFire(hex: Hex): boolean {
    const b = WORLD.watchfireBlock;
    const bi = Math.floor(hex.q / b);
    const bj = Math.floor(hex.r / b);
    const own = this.fireCandidate(bi, bj);
    if (!own || own.q !== hex.q || own.r !== hex.r) return false;
    const prio = hash32(this.seed, SALT.firePrio, bi, bj);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (di === 0 && dj === 0) continue;
        const other = this.fireCandidate(bi + di, bj + dj);
        if (!other || hexDistance(other, hex) >= POIS.watchfire.minSpacing) continue;
        const op = hash32(this.seed, SALT.firePrio, bi + di, bj + dj);
        if (op > prio || (op === prio && (bi + di < bi || (bi + di === bi && bj + dj < bj)))) return false;
      }
    }
    return true;
  }

  /** Whether a hex could hold a rare place of kind `id`, before looking at others of its kind. */
  private rareCandidate(hex: Hex, id: 'dungeon' | 'merchant'): boolean {
    const def = POIS[id];
    const salt = id === 'dungeon' ? 1 : 2;
    if (hexDistance(hex, ORIGIN) < def.minRing) return false;
    if (hashFloat(this.seed, SALT.poiChance + salt * 100, hex.q, hex.r) >= def.chance) return false;
    if (this.isAnchor(hex) || !this.clearOfAnchors(hex, id)) return false;
    // Never next to a watchfire, nor (for merchants) to a dungeon.
    for (const n of hexesAround(hex, WORLD.poiMinGap - 1)) {
      if (this.isFire(n) && !(n.q === hex.q && n.r === hex.r)) return false;
      if (n.q === hex.q && n.r === hex.r) {
        if (this.isFire(n)) return false;
        continue;
      }
      if (id === 'merchant' && this.isRare(n, 'dungeon')) return false;
    }
    return true;
  }

  /** Dungeons and merchants: rare, and spread out from their own kind (the one that comes first stays). */
  private isRare(hex: Hex, id: 'dungeon' | 'merchant'): boolean {
    if (!this.rareCandidate(hex, id)) return false;
    const salt = id === 'dungeon' ? 1 : 2;
    const prio = hash32(this.seed, SALT.poiPrio + salt * 100, hex.q, hex.r);
    for (const n of hexesAround(hex, POIS[id].minSpacing - 1)) {
      if (n.q === hex.q && n.r === hex.r) continue;
      if (!this.rareCandidate(n, id)) continue;
      const np = hash32(this.seed, SALT.poiPrio + salt * 100, n.q, n.r);
      if (np > prio || (np === prio && (n.q < hex.q || (n.q === hex.q && n.r < hex.r)))) return false;
    }
    return true;
  }
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The item with the lowest score (the first one on a tie). */
function closest<T>(items: readonly T[], score: (item: T) => number): T {
  let best = items[0];
  let bestScore = score(best);
  for (const item of items.slice(1)) {
    const s = score(item);
    if (s < bestScore) {
      best = item;
      bestScore = s;
    }
  }
  return best;
}

/**
 * The fight you get when entering a hex. Further rings last longer and start harder. `expedition` is the
 * number of finished expeditions: the hex's goal stays the same for one expedition and changes with the next.
 * `fireLit`: the hex's watchfire already burns.
 */
export function segmentForHex(
  h: WorldHex,
  expedition = 0,
  fireLit = false,
  /** The world the hex belongs to: only with it can a hex hold an event (that looks at its neighbours) */
  world?: World,
  /**
   * The ring the fight plays as (lit land prototype, `playsAsRing`): sets the length, the start difficulty,
   * the size of the goal and the herbs. Which goal, reward and event the hex holds stay the hex's own.
   */
  playsAs = h.ring,
): SegmentDef {
  const biome = BIOMES[h.biome];
  const event = world ? eventForHex(world, h, expedition, SEASON.seed) : null;
  const plays = playsAs === h.ring ? h : { ...h, ring: playsAs };
  const steps = Math.max(0, plays.ring - 1);
  const durationSec = Math.min(
    WORLD.maxDurationSec,
    WORLD.baseDurationSec + steps * WORLD.durationPerRingSec,
  );
  return {
    id: `hex:${h.key}`,
    name: h.poi && h.poi !== 'village' ? `${biome.name} · ${POIS[h.poi].name}` : biome.name,
    // An event hex is quiet: no goal to fight for and no reward beyond what waits there.
    goal: event
      ? { kind: 'event', event: event.id, trap: event.trap }
      : goalForHex(plays, durationSec, expedition, SEASON.seed, fireLit),
    reward: event ? null : rewardForHex(h, expedition, SEASON.seed),
    durationSec,
    warningSec: WORLD.warningSec,
    difficultyOffsetSec: steps * WORLD.difficultyOffsetPerRingSec,
    groundTint: biome.groundTint,
    biome: h.biome,
    herbs: h.herbs && !event ? { biome: h.biome, ring: plays.ring } : null,
  };
}

let seasonWorldCache: World | null = null;

/** The world of the current season, generated once and then reused. */
export function seasonWorld(): World {
  seasonWorldCache ??= generateWorld(SEASON.seed, SEASON.generatorVersion);
  return seasonWorldCache;
}
