import { describe, expect, it } from 'vitest';
import { BIOMES, POIS, SEASON, WORLD } from '../config/world';
import {
  areNeighbors,
  hexDistance,
  hexesInRadius,
  hexesInRectFlat,
  hexKey,
  hexNeighbors,
  hexToPixel,
  hexToPixelFlat,
  ORIGIN,
  parseHexKey,
  pixelToHex,
  pixelToHexFlat,
} from './hex';
import { huntKills } from './goals';
import { createRng, hash32, seedFromString } from './rng';
import { emptySave, migrate } from './save';
import {
  applyFightResult,
  createWorldProgress,
  isDiscovered,
  isLit,
  lightWatchfire,
  travelKind,
  walkTo,
} from './worldProgress';
import { allHexes, generateWorld, hexesNear, segmentForHex } from './worldgen';

describe('rng', () => {
  it('is deterministic', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
    expect(hash32(1, 2, 3, 4)).toBe(hash32(1, 2, 3, 4));
    expect(seedFromString('abc')).toBe(seedFromString('abc'));
    expect(seedFromString('abc')).not.toBe(seedFromString('abd'));
  });

  it('stays within [0, 1)', () => {
    const r = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('hex', () => {
  it('measures distance and neighbours', () => {
    expect(hexDistance(ORIGIN, { q: 2, r: -1 })).toBe(2);
    expect(hexNeighbors(ORIGIN)).toHaveLength(6);
    for (const n of hexNeighbors(ORIGIN)) expect(areNeighbors(ORIGIN, n)).toBe(true);
    expect(parseHexKey(hexKey({ q: -3, r: 5 }))).toEqual({ q: -3, r: 5 });
  });

  it('converts between hexes and pixels', () => {
    for (const h of hexesInRadius(4)) {
      const p = hexToPixel(h, 30);
      expect(pixelToHex(p.x, p.y, 30)).toEqual(h);
      expect(pixelToHex(p.x + 8, p.y - 8, 30)).toEqual(h);
      const f = hexToPixelFlat(h, 30);
      expect(pixelToHexFlat(f.x, f.y, 30)).toEqual(h);
      expect(pixelToHexFlat(f.x - 8, f.y + 8, 30)).toEqual(h);
    }
  });

  it('finds every hex that touches a rectangle', () => {
    const size = 30;
    const rect = { left: -200, top: -120, right: 260, bottom: 170 };
    const keys = new Set(
      hexesInRectFlat(rect.left, rect.top, rect.right, rect.bottom, size, 0).map((h) => hexKey(h)),
    );
    // Every point inside lies on one of them.
    for (let x = rect.left; x <= rect.right; x += 7)
      for (let y = rect.top; y <= rect.bottom; y += 7)
        expect(keys).toContain(hexKey(pixelToHexFlat(x, y, size)));
    // And none lies far outside.
    for (const key of keys) {
      const p = hexToPixelFlat(parseHexKey(key), size);
      expect(p.x).toBeGreaterThan(rect.left - size * 3);
      expect(p.x).toBeLessThan(rect.right + size * 3);
      expect(p.y).toBeGreaterThan(rect.top - size * 3);
      expect(p.y).toBeLessThan(rect.bottom + size * 3);
    }
  });

  it('counts hexes in a radius', () => {
    // 1 + 6 + 12 + ... = 3r(r+1) + 1
    expect(hexesInRadius(2)).toHaveLength(19);
    expect(hexesInRadius(6)).toHaveLength(127);
  });
});

describe('world generation', () => {
  it('produces the same world for the same seed', () => {
    const a = generateWorld('seed-a', 1, 8);
    const b = generateWorld('seed-a', 1, 8);
    expect([...allHexes(a)]).toEqual([...allHexes(b)]);
  });

  it('changes with seed or generator version', () => {
    const a = JSON.stringify([...allHexes(generateWorld('seed-a', 1, 8))]);
    expect(JSON.stringify([...allHexes(generateWorld('seed-b', 1, 8))])).not.toBe(a);
    expect(JSON.stringify([...allHexes(generateWorld('seed-a', 2, 8))])).not.toBe(a);
  });

  it('has the village in the centre and respects POI rings', () => {
    for (let s = 0; s < 20; s++) {
      const world = generateWorld(`seed-${s}`, 1, 8);
      expect(world.hexes.get('0,0')?.poi).toBe('village');
      for (const h of allHexes(world)) {
        if (h.poi && h.poi !== 'village') expect(h.ring).toBeGreaterThanOrEqual(POIS[h.poi].minRing);
      }
      const earlyFire = [...allHexes(world)].some((h) => h.poi === 'watchfire' && h.ring <= 2);
      expect(earlyFire).toBe(true);
    }
  });

  it('grows every biome close to the village and again further out', () => {
    for (let s = 0; s < 30; s++) {
      const hexes = [...allHexes(generateWorld(`seed-${s}`, SEASON.generatorVersion, 8))];
      const near = new Set(
        hexes.filter((h) => h.ring >= 1 && h.ring <= WORLD.innerRegionRing).map((h) => h.biome),
      );
      const far = new Set(hexes.filter((h) => h.ring > WORLD.innerRegionRing + 1).map((h) => h.biome));
      for (const biome of Object.keys(BIOMES)) {
        expect(near, `seed-${s} near`).toContain(biome);
        expect(far, `seed-${s} far`).toContain(biome);
      }
    }
  });

  it('keeps the first ring around the village quiet: no herbs and no points of interest', () => {
    for (let s = 0; s < 30; s++) {
      const first = [...allHexes(generateWorld(`seed-${s}`, SEASON.generatorVersion, 8))].filter(
        (h) => h.ring > 0 && h.ring < WORLD.herbMinRing,
      );
      expect(first.length).toBeGreaterThan(0);
      for (const h of first) {
        expect(h.herbs, `seed-${s} ${h.key}`).toBe(false);
        expect(h.poi, `seed-${s} ${h.key}`).toBeNull();
      }
    }
  });

  it('grows herbs only on some hexes, but every herb near the village', () => {
    for (let s = 0; s < 30; s++) {
      const hexes = [...allHexes(generateWorld(`seed-${s}`, SEASON.generatorVersion, 8))];
      const share = hexes.filter((h) => h.herbs).length / hexes.length;
      expect(share).toBeGreaterThan(WORLD.herbHexShare - 0.12);
      expect(share).toBeLessThan(WORLD.herbHexShare + 0.12);
      expect(hexes.find((h) => h.ring === 0)?.herbs).toBe(false);
      const near = hexes.filter(
        (h) => h.herbs && h.ring >= WORLD.herbMinRing && h.ring <= WORLD.innerRegionRing,
      );
      for (const biome of Object.keys(BIOMES))
        expect(
          near.map((h) => h.biome),
          `seed-${s}`,
        ).toContain(biome);
    }
  });

  it('places one tower in its ring and a watchfire near the village towards it', () => {
    for (let s = 0; s < 30; s++) {
      const world = generateWorld(`seed-${s}`, SEASON.generatorVersion, 8);
      const towers = [...allHexes(world)].filter((h) => h.poi === 'tower');
      expect(towers.map((h) => h.key)).toEqual([world.tower]);
      expect(towers[0].ring).toBe(WORLD.towerRing);
      expect(towers[0].herbs).toBe(false);
      const road = world.hexes.get(world.roadFire!)!;
      expect(road.poi).toBe('watchfire');
      expect(road.ring).toBe(2);
      // It lies on the tower's side of the village: closer to the tower than the village is.
      expect(hexDistance(road.hex, towers[0].hex)).toBeLessThan(WORLD.towerRing);
    }
  });

  it('spreads watchfires over the land, about one per block, spaced apart', () => {
    const block = WORLD.watchfireBlock ** 2;
    for (let s = 0; s < 10; s++) {
      const world = generateWorld(`seed-${s}`, SEASON.generatorVersion, 30);
      const hexes = allHexes(world);
      const fires = hexes.filter((h) => h.poi === 'watchfire');
      const share = fires.length / hexes.length;
      expect(share, `seed-${s}`).toBeGreaterThan(0.5 / block);
      expect(share, `seed-${s}`).toBeLessThan(1.1 / block);
      for (const a of fires) {
        if (a.key !== world.roadFire) expect(a.ring).toBeGreaterThanOrEqual(WORLD.watchfireMinRing);
        for (const b of hexesNear(world, a.hex, POIS.watchfire.minSpacing - 1))
          if (b !== a) expect(b.poi, `seed-${s} ${a.key}`).not.toBe('watchfire');
      }
    }
  });

  it('makes a hex the same whether asked for alone or with the whole map, and goes on past the edge', () => {
    const far = { q: 23, r: -41 };
    const a = generateWorld('seed-a', 1, 60).hexes.get(hexKey(far));
    const big = generateWorld('seed-a', 1, 60);
    allHexes(big);
    expect(big.hexes.get(hexKey(far))).toEqual(a);
    expect(a?.ring).toBe(hexDistance(far, ORIGIN));
    // Nothing beyond the world's edge (for now).
    expect(generateWorld('seed-a', 1, 8).hexes.get(hexKey(far))).toBeUndefined();
  });

  it('gives neighbouring regions different biomes, and walks you through many on the way out', () => {
    for (let s = 0; s < 5; s++) {
      const world = generateWorld(`seed-${s}`, SEASON.generatorVersion, 40);
      // A straight walk outwards passes through several regions, each a different biome from the last.
      for (const angle of [0, 2, 4]) {
        const seen: string[] = [];
        for (let ring = 1; ring <= 34; ring++) {
          const d = ring * Math.sqrt(3);
          const h = world.hexes.get(hexKey(pixelToHex(Math.cos(angle) * d, Math.sin(angle) * d, 1)))!;
          if (seen[seen.length - 1] !== h.biome) seen.push(h.biome);
        }
        expect(seen.length, `seed-${s} angle ${angle}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('grows regions further out', () => {
    const world = generateWorld(SEASON.seed, SEASON.generatorVersion, 40);
    const borderShare = (min: number, max: number) => {
      const hexes = allHexes(world).filter((h) => h.ring >= min && h.ring <= max);
      const border = hexes.filter((h) =>
        hexNeighbors(h.hex).some((n) => {
          const o = world.hexes.get(hexKey(n));
          return o !== undefined && o.biome !== h.biome;
        }),
      );
      return border.length / hexes.length;
    };
    // Bigger regions have less border for their area.
    expect(borderShare(30, 40)).toBeLessThan(borderShare(4, 12));
  });

  it('lights a watchfire once and reveals the land around it', () => {
    const fire = [...allHexes(generateWorld(SEASON.seed, SEASON.generatorVersion, 8))].find(
      (h) => h.poi === 'watchfire',
    )!;
    const fresh = createWorldProgress(1, 1);
    const lit = lightWatchfire(fresh, fire.key, 2);
    expect(isLit(lit, fire.key)).toBe(true);
    for (const n of hexNeighbors(fire.hex)) expect(isDiscovered(lit, hexKey(n))).toBe(true);
    expect(isDiscovered(lit, hexKey({ q: fire.hex.q + 2, r: fire.hex.r }))).toBe(true);
    expect(isDiscovered(lit, hexKey({ q: fire.hex.q + 3, r: fire.hex.r }))).toBe(false);
    expect(lightWatchfire(lit, fire.key, 2)).toBe(lit);
  });

  it('spreads points of interest out', () => {
    for (let s = 0; s < 30; s++) {
      const pois = [...allHexes(generateWorld(`seed-${s}`, SEASON.generatorVersion, 8))].filter((h) => h.poi);
      for (const a of pois) {
        for (const b of pois) {
          if (a === b) continue;
          const d = hexDistance(a.hex, b.hex);
          expect(d).toBeGreaterThanOrEqual(WORLD.poiMinGap);
          if (a.poi === b.poi) expect(d).toBeGreaterThanOrEqual(POIS[a.poi!].minSpacing);
        }
      }
    }
  });

  it('gives fights without herbs no herb plan', () => {
    const world = generateWorld(SEASON.seed, SEASON.generatorVersion, 8);
    const empty = [...allHexes(world)].find((h) => h.ring > 0 && !h.herbs)!;
    const herbal = [...allHexes(world)].find((h) => h.herbs)!;
    expect(segmentForHex(empty).herbs).toBeNull();
    expect(segmentForHex(herbal).herbs).toEqual({ biome: herbal.biome, ring: herbal.ring });
  });

  it('forms biome regions of several connected hexes', () => {
    const world = generateWorld(SEASON.seed, SEASON.generatorVersion, 8);
    let lonely = 0;
    for (const h of allHexes(world)) {
      if (h.ring === 0) continue;
      const same = hexNeighbors(h.hex).some((n) => world.hexes.get(hexKey(n))?.biome === h.biome);
      if (!same) lonely += 1;
    }
    // Jittered borders may leave a stray hex now and then, but biomes are areas, not noise.
    expect(lonely).toBeLessThanOrEqual(3);
  });

  it('makes outer segments longer and harder', () => {
    const world = generateWorld(SEASON.seed, SEASON.generatorVersion, 8);
    const byRing = (ring: number) => [...allHexes(world)].find((h) => h.ring === ring)!;
    const near = segmentForHex(byRing(1));
    const far = segmentForHex(byRing(8));
    expect(far.durationSec).toBeGreaterThan(near.durationSec);
    expect(far.difficultyOffsetSec).toBeGreaterThan(near.difficultyOffsetSec);
    expect(far.durationSec).toBeLessThanOrEqual(WORLD.maxDurationSec);
  });

  it('plays a far hex as an easier ring: length, start difficulty, goal size and herbs', () => {
    const world = generateWorld(SEASON.seed, SEASON.generatorVersion, 8);
    const hexes = [...allHexes(world)];
    const far = hexes.find((h) => h.ring === 5 && h.herbs && !h.poi)!;
    const real2 = hexes.find((h) => h.ring === 2 && !h.poi)!;
    const eased = segmentForHex(far, 0, false, undefined, 2);
    const own = segmentForHex(real2, 0);
    expect(eased.durationSec).toBe(own.durationSec);
    expect(eased.difficultyOffsetSec).toBe(own.difficultyOffsetSec);
    expect(eased.herbs).toEqual({ biome: far.biome, ring: 2 });
    // Which goal the hex holds stays its own; only its size follows the ring it plays as.
    const plain = segmentForHex(far, 0);
    expect(eased.goal.kind).toBe(plain.goal.kind);
    if (eased.goal.kind === 'survive') expect(eased.goal.durationSec).toBe(own.durationSec);
    if (eased.goal.kind === 'hunt') expect(eased.goal.kills).toBe(huntKills(2));
    expect(eased.reward).toBe(plain.reward);
    // Without an easier ring nothing changes.
    expect(segmentForHex(far, 0, false, undefined, far.ring)).toEqual(plain);
  });
});

describe('world progress', () => {
  const world = generateWorld('test', 1, 8);
  const fresh = createWorldProgress(1, 1);
  const east = { q: 1, r: 0 };

  it('starts in the village with its neighbours revealed', () => {
    expect(fresh.position).toBe('0,0');
    for (const n of hexNeighbors(ORIGIN)) expect(isDiscovered(fresh, hexKey(n))).toBe(true);
    expect(isDiscovered(fresh, '3,0')).toBe(false);
  });

  it('only allows travelling to neighbours', () => {
    expect(travelKind(world, fresh, east)).toBe('fight');
    expect(travelKind(world, fresh, { q: 2, r: 0 })).toBe('blocked');
    expect(travelKind(world, fresh, { q: 99, r: 0 })).toBe('blocked');
  });

  it('moves on when cleared and returns home when fallen', () => {
    const cleared = applyFightResult(fresh, east, 'cleared');
    expect(cleared.position).toBe('1,0');
    expect(cleared.cleared).toContain('1,0');
    expect(isDiscovered(cleared, '2,0')).toBe(true);
    expect(travelKind(world, cleared, ORIGIN)).toBe('walk');
    expect(walkTo(cleared, ORIGIN).position).toBe('0,0');

    const fallen = applyFightResult(cleared, { q: 2, r: 0 }, 'fallen');
    expect(fallen.position).toBe('0,0');
    expect(fallen.cleared).not.toContain('2,0');
  });
});

describe('save version 3', () => {
  it('adds world progress to old saves', () => {
    const migrated = migrate({ version: 2, runs: 3, segmentsCleared: 2 });
    expect(migrated.world.position).toBe('0,0');
    expect(migrated.runs).toBe(3);
  });

  it('keeps world progress of the current season', () => {
    const save = emptySave();
    const moved = { ...save, world: applyFightResult(save.world, { q: 1, r: 0 }, 'cleared') };
    expect(migrate(JSON.parse(JSON.stringify(moved))).world.position).toBe('1,0');
  });

  it('resets world progress from another season', () => {
    const old = { ...emptySave(), world: { ...emptySave().world, seasonId: 0, position: '1,0' } };
    expect(migrate(old).world.position).toBe('0,0');
  });
});

describe('segments of hexes', () => {
  it('carry the biome of their hex, which picks the ground tile', () => {
    const w = generateWorld('segment-biome', 1, 8);
    for (const h of [...allHexes(w)].slice(0, 40)) expect(segmentForHex(h).biome).toBe(h.biome);
  });
});
