import { describe, expect, it } from 'vitest';
import {
  Freeze,
  GemChain,
  SoundGate,
  isBigCrit,
  jitteredRate,
  killBitCount,
  killRate,
  soundVolume,
} from './impact';

describe('SoundGate', () => {
  const limits = { minGapMs: 50, maxVoices: 2 };

  it('skips a sound that starts again too soon', () => {
    const gate = new SoundGate();
    expect(gate.tryStart('hit', 0, limits, 0)).toBe(true);
    expect(gate.tryStart('hit', 30, limits, 1)).toBe(false);
    expect(gate.tryStart('hit', 60, limits, 1)).toBe(true);
  });

  it('keeps sounds apart from each other', () => {
    const gate = new SoundGate();
    expect(gate.tryStart('a', 0, limits, 0)).toBe(true);
    expect(gate.tryStart('b', 0, limits, 0)).toBe(true);
  });

  it('never plays more copies than allowed', () => {
    const gate = new SoundGate();
    expect(gate.tryStart('hit', 0, limits, 2)).toBe(false);
  });

  it('a skipped start does not delay the next one', () => {
    const gate = new SoundGate();
    gate.tryStart('hit', 0, limits, 0);
    gate.tryStart('hit', 40, limits, 0);
    expect(gate.tryStart('hit', 55, limits, 0)).toBe(true);
  });
});

describe('pitch and volume', () => {
  it('varies the rate within the jitter', () => {
    expect(jitteredRate(0.1, () => 0)).toBeCloseTo(0.9);
    expect(jitteredRate(0.1, () => 1)).toBeCloseTo(1.1);
    expect(jitteredRate(0, () => 0.3)).toBe(1);
  });

  it('scales a sound by the setting and stays in 0..1', () => {
    expect(soundVolume(0.5, 0.5)).toBe(0.25);
    expect(soundVolume(0.5, 0)).toBe(0);
    expect(soundVolume(2, 1)).toBe(1);
  });

  it('bigger enemies die deeper', () => {
    expect(killRate(12)).toBeCloseTo(1);
    expect(killRate(22)).toBeLessThan(1);
    expect(killRate(9)).toBeGreaterThan(1);
  });
});

describe('GemChain', () => {
  const params = { windowMs: 500, step: 2, maxSteps: 3 };

  it('rises while gems come quickly and stops at the top', () => {
    const chain = new GemChain(params);
    expect(chain.next(0)).toBe(1);
    expect(chain.next(100)).toBe(2);
    expect(chain.next(200)).toBe(4);
    expect(chain.next(300)).toBe(8);
    expect(chain.next(400)).toBe(8);
  });

  it('starts over after a pause', () => {
    const chain = new GemChain(params);
    chain.next(0);
    chain.next(100);
    expect(chain.next(1000)).toBe(1);
  });
});

describe('Freeze', () => {
  const params = { maxFreezeMs: 90, freezeCooldownMs: 250 };

  it('freezes for the asked time', () => {
    const f = new Freeze(params);
    expect(f.request(50, 0)).toBe(true);
    expect(f.frozen(40)).toBe(true);
    expect(f.frozen(50)).toBe(false);
  });

  it('lengthens a running freeze only up to the limit', () => {
    const f = new Freeze(params);
    f.request(60, 0);
    expect(f.request(70, 40)).toBe(true);
    expect(f.frozen(89)).toBe(true);
    expect(f.frozen(90)).toBe(false);
  });

  it('leaves a gap before the next freeze', () => {
    const f = new Freeze(params);
    f.request(50, 0);
    expect(f.request(50, 200)).toBe(false);
    expect(f.request(50, 300)).toBe(true);
  });

  it('ignores a freeze of no length', () => {
    expect(new Freeze(params).request(0, 0)).toBe(false);
  });
});

describe('big crits and kill bits', () => {
  it('a crit counts as big when it takes half the health', () => {
    expect(isBigCrit(true, 50, 100, 0.5)).toBe(true);
    expect(isBigCrit(true, 49, 100, 0.5)).toBe(false);
    expect(isBigCrit(false, 100, 100, 0.5)).toBe(false);
  });

  it('bigger enemies and elites burst into more bits', () => {
    const p = { killBits: 6, killBitsPerRadius: 0.25, eliteKillBits: 24 };
    expect(killBitCount(8, false, p)).toBe(8);
    expect(killBitCount(22, false, p)).toBeGreaterThan(killBitCount(8, false, p));
    expect(killBitCount(8, true, p)).toBe(24);
  });
});
