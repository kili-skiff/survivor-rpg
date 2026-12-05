import { describe, expect, it } from 'vitest';
import { RINGS } from '../config/balance';
import { GOALS } from '../config/goals';
import { HERB_RULES } from '../config/herbs';
import { DEEP_DARK, SEASON, WORLD } from '../config/world';
import { isDeepDark } from './deepDark';
import { ringModifiers } from './difficulty';
import { huntKills, searchTime } from './goals';
import { hexKey } from './hex';
import { rareHerbChance } from './herbs';
import { embersPerDrop } from './merchant';
import { nearestWatchfire } from './quests';
import { allHexes, generateWorld } from './worldgen';
import { createWorldProgress } from './worldProgress';

describe('the map without an edge', () => {
  const world = generateWorld(SEASON.seed, SEASON.generatorVersion);

  it('goes on for ever', () => {
    expect(world.radius).toBe(Infinity);
    const far = world.hexes.get(hexKey({ q: 400, r: -150 }));
    expect(far?.ring).toBe(400);
    // The whole map cannot be listed, only a part of it.
    expect(() => allHexes(world)).toThrow();
    expect(allHexes(world, 3)).toHaveLength(37);
  });

  it('still finds the nearest watchfire', () => {
    expect(nearestWatchfire(world, createWorldProgress(1, 1))).toBe(world.roadFire);
  });
});

describe('the deep dark', () => {
  it('starts beyond the tower', () => {
    expect(isDeepDark(WORLD.towerRing)).toBe(false);
    expect(isDeepDark(WORLD.towerRing + 1)).toBe(true);
    expect(DEEP_DARK.fromRing).toBe(WORLD.towerRing + 1);
  });

  it('grows more rare herbs and drops more embers', () => {
    expect(rareHerbChance(1)).toBe(0);
    expect(rareHerbChance(WORLD.towerRing)).toBe(HERB_RULES.rareChance);
    expect(rareHerbChance(DEEP_DARK.fromRing)).toBe(DEEP_DARK.rareHerbChance);
    const before = embersPerDrop(WORLD.towerRing);
    expect(embersPerDrop(DEEP_DARK.fromRing)).toBeGreaterThan(before);
  });
});

describe('difficulty beyond the ring table', () => {
  it('keeps growing, but the crowd stops growing at its cap', () => {
    const last = RINGS.table.length;
    let prev = ringModifiers(last);
    for (let ring = last + 1; ring <= 60; ring++) {
      const m = ringModifiers(ring);
      expect(m.hp).toBeGreaterThan(prev.hp);
      expect(m.damage).toBeGreaterThan(prev.damage);
      expect(m.spawnRate).toBeGreaterThanOrEqual(prev.spawnRate);
      expect(m.spawnRate).toBeLessThanOrEqual(RINGS.beyond.spawnRateMax);
      prev = m;
    }
    expect(ringModifiers(last + 1).hp).toBeCloseTo(RINGS.table[last - 1].hp + RINGS.beyond.hp);
  });

  it('caps hunts and the search for a fire far out', () => {
    expect(huntKills(100)).toBe(GOALS.hunt.killsMax);
    expect(huntKills(2)).toBeLessThan(GOALS.hunt.killsMax);
    expect(searchTime(100, 0.5)).toBeLessThanOrEqual(
      GOALS.light.searchMaxSec * (1 + GOALS.light.searchJitter),
    );
  });
});
