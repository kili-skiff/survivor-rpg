import { afterEach, describe, expect, it } from 'vitest';
import { edgeRing, inLitLand, setLightMode, tuneLight } from './lightLand';

afterEach(() => {
  setLightMode(false);
  tuneLight({});
});

describe('inLitLand', () => {
  it('is never lit while the mode is off', () => {
    expect(inLitLand([], '0,0')).toBe(false);
  });

  it('lights the village and the land around it', () => {
    setLightMode(true);
    tuneLight({ villageRadius: 1 });
    expect(inLitLand([], '0,0')).toBe(true);
    expect(inLitLand([], '1,0')).toBe(true);
    expect(inLitLand([], '2,0')).toBe(false);
  });

  it('lights the land around a lit watchfire', () => {
    setLightMode(true);
    tuneLight({ fireRadius: 2 });
    expect(inLitLand(['5,0'], '5,0')).toBe(true);
    expect(inLitLand(['5,0'], '7,0')).toBe(true);
    expect(inLitLand(['5,0'], '8,0')).toBe(false);
  });
});

describe('edgeRing', () => {
  it('is easier right past the edge and the real ring further in', () => {
    const discount = [3, 2, 1];
    expect(edgeRing(6, 1, discount)).toBe(3);
    expect(edgeRing(6, 2, discount)).toBe(4);
    expect(edgeRing(6, 3, discount)).toBe(5);
    expect(edgeRing(6, 4, discount)).toBe(6);
  });

  it('never goes below ring 1', () => {
    expect(edgeRing(2, 1, [3])).toBe(1);
  });
});
