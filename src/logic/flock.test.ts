import { describe, expect, it } from 'vitest';
import { FLOCK } from '../config/balance';
import {
  angleDiff,
  flockGone,
  formationSlot,
  memberVelocity,
  newFlock,
  slotPosition,
  stepFlock,
  streamFlockSize,
  type FlockParams,
} from './flock';

const fixed = (v: number) => () => v;
const steady: FlockParams = {
  ...FLOCK,
  turnJitter: 0,
  aimOffset: 0,
  crossShare: 0,
  minPasses: 99,
  maxPasses: 99,
};

describe('angleDiff', () => {
  it('takes the shortest way round', () => {
    expect(angleDiff(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDiff(0.1, -0.1)).toBeCloseTo(-0.2);
    expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
  });
});

describe('a flock', () => {
  it('starts flying toward the player', () => {
    const f = newFlock(-500, 0, 0, 0, fixed(0.5), steady);
    expect(f.heading).toBeCloseTo(0);
  });

  it('flies through the player and comes back for another pass', () => {
    const f = newFlock(-500, 0, 0, 0, fixed(0.5), steady);
    const dt = 1 / 60;
    let passes = 0;
    let wasClose = false;
    let farthestAfterPass = 0;
    for (let t = 0; t < 20; t += dt) {
      stepFlock(f, dt, 0, 0, fixed(0.5), steady);
      const d = Math.hypot(f.x, f.y);
      const close = d < 30;
      if (close && !wasClose) passes++;
      wasClose = close;
      if (passes > 0) farthestAfterPass = Math.max(farthestAfterPass, d);
    }
    expect(passes).toBeGreaterThanOrEqual(3);
    // It loops back instead of flying away for good, and stays near the screen.
    expect(farthestAfterPass).toBeLessThan(450);
  });

  it('flies straight on while it is close', () => {
    const f = newFlock(0, 0, 100, 0, fixed(0.5), steady); // flying east
    // The player is off to the side but within commit distance: no turn.
    stepFlock(f, 0.1, 50, 80, fixed(0.5), steady);
    expect(f.heading).toBeCloseTo(0);
    // Far away it turns toward the player.
    stepFlock(f, 0.1, 0, 1000, fixed(0.5), steady);
    expect(f.heading).toBeGreaterThan(0);
  });

  it('never turns faster than its turn rate', () => {
    const f = newFlock(0, 0, 1000, 0, fixed(0.5), steady);
    stepFlock(f, 0.1, -1000, 1, fixed(0.5), steady);
    expect(Math.abs(f.heading)).toBeLessThanOrEqual(steady.turnRate * 0.1 + 1e-9);
  });

  it('moves at its speed', () => {
    const f = newFlock(0, 0, 1000, 0, fixed(0.5), steady);
    stepFlock(f, 0.5, 1000, 0, fixed(0.5), steady);
    expect(f.x).toBeCloseTo(steady.speed * 0.5);
  });
});

describe('leaving', () => {
  it('a hunting flock leaves after its passes', () => {
    const params = { ...steady, minPasses: 2, maxPasses: 2 };
    const f = newFlock(-500, 0, 0, 0, fixed(0.5), params);
    let passes = 0;
    let wasClose = false;
    let gone = false;
    for (let t = 0; t < 30 && !gone; t += 1 / 60) {
      stepFlock(f, 1 / 60, 0, 0, fixed(0.5), params);
      const close = Math.hypot(f.x, f.y) < 30;
      if (close && !wasClose) passes++;
      wasClose = close;
      gone = flockGone(f, 0, 0, params);
    }
    expect(gone).toBe(true);
    expect(passes).toBe(2);
  });

  it('a crossing flock passes once, well beside the player, and is gone', () => {
    const params = { ...steady, crossShare: 1 };
    const f = newFlock(-500, 0, 0, 0, fixed(0.2), params);
    expect(f.crosser).toBe(true);
    let closest = Infinity;
    let gone = false;
    for (let t = 0; t < 20 && !gone; t += 1 / 60) {
      stepFlock(f, 1 / 60, 0, 0, fixed(0.2), params);
      closest = Math.min(closest, Math.hypot(f.x, f.y));
      gone = flockGone(f, 0, 0, params);
    }
    expect(gone).toBe(true);
    expect(closest).toBeGreaterThan(params.commitDist * 0.5);
  });

  it('only a leaving flock can be gone', () => {
    const f = newFlock(-5000, 0, 0, 0, fixed(0.5), steady);
    expect(flockGone(f, 0, 0, steady)).toBe(false);
  });
});

describe('formation', () => {
  it('keeps every place within the oval around the leader', () => {
    let seed = 1;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 200; i++) {
      const s = formationSlot(rng);
      expect(Math.abs(s.side)).toBeLessThanOrEqual(FLOCK.width / 2 + 1e-9);
      expect(Math.abs(s.along)).toBeLessThanOrEqual(FLOCK.length);
    }
  });

  it('turns with the flock', () => {
    const f = newFlock(0, 0, 0, 100, fixed(0.5), steady); // flying south
    const at = slotPosition(f, { along: 10, side: 0 });
    expect(at.x).toBeCloseTo(0);
    expect(at.y).toBeCloseTo(10);
  });

  it('a bat in its place flies with the flock', () => {
    const f = newFlock(0, 0, 100, 0, fixed(0.5), steady);
    const slot = { along: -20, side: 5 };
    const at = slotPosition(f, slot);
    const v = memberVelocity(f, slot, at.x, at.y, 1, steady);
    expect(v.vx).toBeCloseTo(steady.speed);
    expect(v.vy).toBeCloseTo(0);
  });

  it('a bat out of place catches up, but not too fast, and slows like any enemy', () => {
    const f = newFlock(0, 0, 100, 0, fixed(0.5), steady);
    const v = memberVelocity(f, { along: 0, side: 0 }, -400, 0, 1, steady);
    expect(Math.hypot(v.vx, v.vy)).toBeCloseTo(steady.speed * steady.maxCatchUp);
    const slowed = memberVelocity(f, { along: 0, side: 0 }, -400, 0, 0.5, steady);
    expect(Math.hypot(slowed.vx, slowed.vy)).toBeCloseTo(steady.speed * steady.maxCatchUp * 0.5);
  });
});

describe('streamFlockSize', () => {
  it('is between the smallest and the largest stream flock', () => {
    expect(streamFlockSize(fixed(0))).toBe(FLOCK.streamMin);
    expect(streamFlockSize(fixed(0.999))).toBe(FLOCK.streamMax);
  });
});
