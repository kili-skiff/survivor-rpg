import { afterEach, describe, expect, it } from 'vitest';
import { edgeRing, inDarkPocket, inLitLand, inYourLand, setLightMode, tuneLight } from './lightLand';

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

describe('bridges between lights', () => {
  it('closes a gap of two hexes between two fires', () => {
    setLightMode(true);
    tuneLight({ villageRadius: 0, fireRadius: 2, bridge: 2 });
    // Fires 7 apart, each lit 2 around: 13,0 and 14,0 are the gap of two.
    const fires = ['10,0', '17,0'];
    expect(inLitLand(fires, '13,0')).toBe(true);
    expect(inLitLand(fires, '14,0')).toBe(true);
  });

  it('does not grow a lone fire', () => {
    setLightMode(true);
    tuneLight({ villageRadius: 0, fireRadius: 2, bridge: 2 });
    expect(inLitLand(['10,0'], '13,0')).toBe(false);
  });

  it('lights only the straight way across the gap', () => {
    setLightMode(true);
    tuneLight({ villageRadius: 0, fireRadius: 2, bridge: 2 });
    // Beside the gap, not on the way from one fire to the other.
    expect(inLitLand(['10,0', '17,0'], '13,-1')).toBe(false);
  });

  it('adds nothing to lights that already touch', () => {
    setLightMode(true);
    tuneLight({ villageRadius: 0, fireRadius: 1, bridge: 2 });
    // A fire two hexes from the village: its light touches the village, so ring 1 stays dark beside it.
    expect(inLitLand(['2,0'], '1,0')).toBe(true);
    expect(inLitLand(['2,0'], '0,1')).toBe(false);
    expect(inLitLand(['2,0'], '-1,0')).toBe(false);
  });

  it('leaves gaps open without a bridge', () => {
    setLightMode(true);
    tuneLight({ villageRadius: 0, fireRadius: 2, bridge: 0 });
    expect(inLitLand(['10,0', '17,0'], '13,0')).toBe(false);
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

  it('is never easier than the steps taken, so the rings from the village play as before', () => {
    const discount = [3, 2, 1];
    expect(edgeRing(1, 1, discount)).toBe(1);
    expect(edgeRing(2, 2, discount)).toBe(2);
    expect(edgeRing(3, 3, discount)).toBe(3);
  });

  it('is never harder than the real ring', () => {
    expect(edgeRing(2, 4, [3, 2, 1])).toBe(2);
  });
});

describe('dark pockets', () => {
  // Fires around a single dark hex at 10,0 (fire radius 0: each fire lights only its own hex).
  const ring = ['11,0', '9,0', '10,1', '10,-1', '11,-1', '9,1'];
  const tight = { villageRadius: 0, fireRadius: 0, bridge: 0 };

  it('finds a dark hex walled in by light', () => {
    setLightMode(true);
    tuneLight({ ...tight, pocketMax: 12 });
    expect(inDarkPocket(ring, '10,0')).toBe(true);
    expect(inDarkPocket(ring, '20,0')).toBe(false);
  });

  it('lights a pocket only once it has been cleared', () => {
    setLightMode(true);
    tuneLight({ ...tight, pocketMax: 12 });
    expect(inYourLand(ring, [], '10,0')).toBe(false);
    expect(inYourLand(ring, ['10,0'], '10,0')).toBe(true);
  });

  it('keeps cleared hexes in the open dark dark', () => {
    setLightMode(true);
    tuneLight({ ...tight, pocketMax: 12 });
    expect(inYourLand(ring.slice(1), ['10,0'], '10,0')).toBe(false);
  });

  it('can be turned off', () => {
    setLightMode(true);
    tuneLight({ ...tight, pocketMax: 0 });
    expect(inYourLand(ring, ['10,0'], '10,0')).toBe(false);
  });
});
