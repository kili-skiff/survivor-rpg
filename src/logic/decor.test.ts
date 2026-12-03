import { describe, expect, it } from 'vitest';
import { DECOR, DECOR_CHUNK, DECOR_CLEAR_RADIUS, DECOR_MIN_GAP, DECOR_VARIANTS } from '../config/decor';
import type { BiomeId } from '../config/types';
import { chunkOf, decorForChunk } from './decor';
import { seedFromString } from './rng';
import atlasText from '../../public/assets/ground/decor.json?raw';

const BIOMES = Object.keys(DECOR) as BiomeId[];
const atlas = JSON.parse(atlasText) as {
  frames: Record<string, unknown>;
};

describe('ground details', () => {
  it('only uses frames that the atlas has, all variants of them', () => {
    for (const biome of BIOMES) {
      for (const item of DECOR[biome].items) {
        expect(item.name.startsWith(`${biome}-`)).toBe(true);
        for (let v = 0; v < DECOR_VARIANTS; v++) expect(atlas.frames[`${item.name}-${v}`]).toBeDefined();
      }
    }
  });

  it('gives the same details for the same chunk, and other ones for another hex or chunk', () => {
    const seed = seedFromString('1,2');
    expect(decorForChunk(seed, 'forest', 3, -2)).toEqual(decorForChunk(seed, 'forest', 3, -2));
    expect(decorForChunk(seed, 'forest', 3, -2)).not.toEqual(decorForChunk(seed, 'forest', 4, -2));
    expect(decorForChunk(seed, 'forest', 3, -2)).not.toEqual(
      decorForChunk(seedFromString('2,1'), 'forest', 3, -2),
    );
  });

  it('keeps every detail inside its chunk, away from the start and from each other', () => {
    for (const biome of BIOMES) {
      const seed = seedFromString(`spacing-${biome}`);
      for (let cx = -3; cx <= 3; cx++) {
        for (let cy = -3; cy <= 3; cy++) {
          const list = decorForChunk(seed, biome, cx, cy);
          for (const [i, p] of list.entries()) {
            expect(chunkOf(p.x)).toBe(cx);
            expect(chunkOf(p.y)).toBe(cy);
            expect(Math.hypot(p.x, p.y)).toBeGreaterThanOrEqual(DECOR_CLEAR_RADIUS);
            for (const q of list.slice(i + 1)) {
              expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(DECOR_MIN_GAP);
            }
          }
        }
      }
    }
  });

  it('places about the configured number per chunk, and every kind of the biome turns up', () => {
    for (const biome of BIOMES) {
      const seed = seedFromString(`density-${biome}`);
      let total = 0;
      const seen = new Set<string>();
      const chunks = 40 * 40;
      for (let cx = 0; cx < 40; cx++) {
        for (let cy = 0; cy < 40; cy++) {
          const list = decorForChunk(seed, biome, cx + 5, cy + 5);
          total += list.length;
          for (const p of list) seen.add(p.frame.replace(/-\d$/, ''));
        }
      }
      expect(total / chunks).toBeGreaterThan(DECOR[biome].perChunk * 0.8);
      expect(total / chunks).toBeLessThanOrEqual(DECOR[biome].perChunk + 0.1);
      expect(seen.size).toBe(DECOR[biome].items.length);
    }
  });

  it('works out the chunk of a position, also for negative ones', () => {
    expect(chunkOf(0)).toBe(0);
    expect(chunkOf(DECOR_CHUNK - 1)).toBe(0);
    expect(chunkOf(DECOR_CHUNK)).toBe(1);
    expect(chunkOf(-1)).toBe(-1);
  });
});
