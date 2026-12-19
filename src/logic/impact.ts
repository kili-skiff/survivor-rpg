// The timing behind how hits and kills feel: which sounds may start now, at what pitch, and short freezes.
// Pure logic, used by systems/SoundSystem.ts and systems/ImpactFx.ts.

/** What decides whether a sound may start (see SoundDef in config/sounds.ts) */
export interface SoundLimits {
  minGapMs: number;
  maxVoices: number;
}

/** Remembers when each sound last started, so the same sound never floods the mix. */
export class SoundGate {
  private readonly lastStart = new Map<string, number>();

  /** True when `id` may start now; `playing` is how many copies of it are still sounding. */
  tryStart(id: string, now: number, limits: SoundLimits, playing: number): boolean {
    if (playing >= limits.maxVoices) return false;
    const last = this.lastStart.get(id);
    if (last !== undefined && now - last < limits.minGapMs) return false;
    this.lastStart.set(id, now);
    return true;
  }

  reset(): void {
    this.lastStart.clear();
  }
}

/** A playback rate around 1 that varies by up to ± `jitter`; `rng` gives 0..1. */
export function jitteredRate(jitter: number, rng: () => number): number {
  return 1 + (rng() * 2 - 1) * jitter;
}

/** The final volume of a sound: its own loudness times the player's setting, 0..1. */
export function soundVolume(own: number, setting: number): number {
  return Math.max(0, Math.min(1, own * setting));
}

/** Gems picked up in quick succession rise in pitch step by step, up to `maxSteps`. */
export class GemChain {
  private steps = 0;
  private last = -Infinity;

  constructor(private readonly params: { windowMs: number; step: number; maxSteps: number }) {}

  /** The playback rate of a gem picked up at `now`. */
  next(now: number): number {
    this.steps = now - this.last <= this.params.windowMs ? Math.min(this.steps + 1, this.params.maxSteps) : 0;
    this.last = now;
    return Math.pow(this.params.step, this.steps);
  }
}

/** Short freezes of the fight (hitstop) that never stack beyond a limit and leave a gap between them. */
export class Freeze {
  private until = -Infinity;
  private started = -Infinity;

  constructor(private readonly params: { maxFreezeMs: number; freezeCooldownMs: number }) {}

  /** Asks for a freeze of `ms` from `now`; returns true if it was granted or lengthened. */
  request(ms: number, now: number): boolean {
    if (ms <= 0) return false;
    if (now < this.until) {
      // Already frozen: lengthen up to the limit, counted from when this freeze started.
      const capped = Math.min(now + ms, this.started + this.params.maxFreezeMs);
      if (capped <= this.until) return false;
      this.until = capped;
      return true;
    }
    if (now - this.until < this.params.freezeCooldownMs) return false;
    this.started = now;
    this.until = now + Math.min(ms, this.params.maxFreezeMs);
    return true;
  }

  frozen(now: number): boolean {
    return now < this.until;
  }

  reset(): void {
    this.until = -Infinity;
    this.started = -Infinity;
  }
}

/** True when a critical hit is big enough for a freeze: it takes at least `share` of the enemy's health. */
export function isBigCrit(crit: boolean, damage: number, maxHp: number, share: number): boolean {
  return crit && maxHp > 0 && damage >= maxHp * share;
}

/** How many bits fly out of a dying enemy: more for bigger ones, many for elites. */
export function killBitCount(
  radius: number,
  elite: boolean,
  p: { killBits: number; killBitsPerRadius: number; eliteKillBits: number },
): number {
  if (elite) return p.eliteKillBits;
  return Math.round(p.killBits + radius * p.killBitsPerRadius);
}

/** Bigger enemies die with a deeper sound: a playback rate from the enemy's radius (12 px ≈ 1). */
export function killRate(radius: number): number {
  return Math.max(0.7, Math.min(1.25, Math.pow(12 / Math.max(1, radius), 0.35)));
}
