import { describe, expect, it } from 'vitest';
import { startExpedition } from './expedition';
import { hexKey, hexNeighbors, ORIGIN, parseHexKey } from './hex';
import { brightHexes, distantGlow } from './mapLight';
import { createWorldProgress, lightWatchfire, walkTo } from './worldProgress';
import { allHexes, generateWorld } from './worldgen';

const world = generateWorld('light-test', 1, 8);
const SEASON_ID = 1;
const home = () => createWorldProgress(SEASON_ID, 1);
const ring = (key: string) => [key, ...hexNeighbors(parseHexKey(key)).map(hexKey)];

describe('brightHexes', () => {
  it('lights the village and its ring at home, nothing else', () => {
    const bright = brightHexes(world, home());
    expect([...bright].sort()).toEqual(ring(hexKey(ORIGIN)).sort());
  });

  it('follows the player: the ring around the new position is bright, far hexes are not', () => {
    const start = walkTo(home(), hexNeighbors(ORIGIN)[0]);
    const here = start.position;
    const bright = brightHexes(world, start);
    for (const key of ring(here)) expect(bright.has(key)).toBe(true);
    const far = [...allHexes(world)].find((h) => h.ring >= 4)!;
    expect(bright.has(far.key)).toBe(false);
  });

  it('lights the ring around a lit watchfire, but not around an unlit one', () => {
    const fire = [...allHexes(world)].find((h) => h.poi === 'watchfire')!;
    expect(brightHexes(world, home()).has(fire.key)).toBe(false);
    const bright = brightHexes(world, lightWatchfire(home(), fire.key, 2));
    for (const key of ring(fire.key)) expect(bright.has(key)).toBe(true);
  });

  it('keeps hexes cleared on this expedition bright, wherever they are', () => {
    const far = [...allHexes(world)].find((h) => h.ring >= 4)!;
    const progress = { ...home(), expedition: { ...startExpedition(hexKey(ORIGIN)), cleared: [far.key] } };
    expect(brightHexes(world, progress).has(far.key)).toBe(true);
  });

  it('lights a lit watchfire so a teleport target does not vanish into the dark', () => {
    const fire = [...allHexes(world)].find((h) => h.poi === 'watchfire' && h.ring >= 4)!;
    expect(brightHexes(world, home()).has(fire.key)).toBe(false);
    const bright = brightHexes(world, lightWatchfire(home(), fire.key, 1));
    expect(bright.has(fire.key)).toBe(true);
  });
});

describe('the glow of a far watchfire', () => {
  const fire = { q: 6, r: 0 };
  const seenUpTo = (q: number) => (key: string) => parseHexKey(key).r === 0 && parseHexKey(key).q <= q;

  it('is full next to the land you have seen and fades further out', () => {
    expect(distantGlow(fire, seenUpTo(5), 5)).toBe(1);
    const mid = distantGlow(fire, seenUpTo(3), 5);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(distantGlow(fire, seenUpTo(1), 5)).toBeGreaterThan(0);
    expect(distantGlow(fire, seenUpTo(1), 5)).toBeLessThan(mid);
  });

  it('is dark beyond its range', () => {
    expect(distantGlow(fire, seenUpTo(0), 5)).toBe(0);
    expect(distantGlow(fire, () => false, 5)).toBe(0);
  });
});
