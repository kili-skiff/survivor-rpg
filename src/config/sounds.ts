// Sound effects: which file plays for which event, how loud, and how often.
// The game only names events (e.g. 'kill'); to change a sound, put another file in public/assets/sfx/
// and point its entry here. The first set is made by scripts/sfx/build_sfx.py (partly from Kenney's CC0 recordings)
// and meant to be replaced.

export type SoundId =
  | 'hit-bolt'
  | 'hit-boomerang'
  | 'hit-blades'
  | 'hit-aura'
  | 'hit-chain'
  | 'hit-burst'
  | 'kill'
  | 'kill-elite'
  | 'crit'
  | 'player-hurt'
  | 'level-up'
  | 'gem'
  | 'embers'
  | 'heal'
  | 'chest'
  | 'dash'
  | 'nova';

export interface SoundDef {
  /** File name in public/assets/sfx/, without the extension; an .ogg and an .mp3 of it are loaded */
  file: string;
  /** Loudness before the player's volume (0..1) */
  volume: number;
  /** Playback rate varies by up to ± this share, so repeats don't sound like a machine gun (0.06 ≈ a semitone) */
  pitchJitter: number;
  /** At most one start of this sound per this many ms; starts in between are skipped */
  minGapMs: number;
  /** At most this many copies of this sound at once */
  maxVoices: number;
}

const sound = (
  file: string,
  volume: number,
  pitchJitter: number,
  minGapMs: number,
  maxVoices: number,
): SoundDef => ({
  file,
  volume,
  pitchJitter,
  minGapMs,
  maxVoices,
});

/** Folder of the sound files, relative to the page */
export const SFX_PATH = 'assets/sfx/';

export const SOUNDS: Record<SoundId, SoundDef> = {
  // Hits come many times per second: quiet, short and throttled.
  'hit-bolt': sound('hit-bolt', 0.22, 0.08, 45, 4),
  'hit-boomerang': sound('hit-boomerang', 0.3, 0.08, 55, 4),
  'hit-blades': sound('hit-blades', 0.2, 0.1, 60, 3),
  'hit-aura': sound('hit-aura', 0.16, 0.12, 90, 2),
  'hit-chain': sound('hit-chain', 0.24, 0.08, 70, 3),
  'hit-burst': sound('hit-burst', 0.26, 0.1, 80, 3),
  kill: sound('kill', 0.26, 0.1, 45, 4),
  'kill-elite': sound('kill-elite', 0.75, 0.03, 200, 2),
  crit: sound('crit', 0.32, 0.06, 90, 3),
  'player-hurt': sound('player-hurt', 0.6, 0.05, 150, 1),
  'level-up': sound('level-up', 0.55, 0, 300, 1),
  gem: sound('gem', 0.14, 0.06, 35, 3),
  embers: sound('embers', 0.4, 0.05, 80, 2),
  heal: sound('heal', 0.4, 0.03, 120, 1),
  chest: sound('chest', 0.6, 0, 300, 1),
  dash: sound('dash', 0.35, 0.08, 100, 1),
  nova: sound('nova', 0.55, 0.04, 200, 1),
};

/** Which hit sound a weapon or modifier effect makes (the `source` of a hit); other hits make none. */
export const HIT_SOUNDS: Record<string, SoundId> = {
  bolt: 'hit-bolt',
  boomerang: 'hit-boomerang',
  whirl: 'hit-boomerang',
  blades: 'hit-blades',
  aura: 'hit-aura',
  embertrail: 'hit-aura',
  chain: 'hit-chain',
  sparkchain: 'hit-chain',
};

/**
 * Picking up gems quickly can raise their pitch step by step, like a rising chime. Off for now
 * (`maxSteps: 0`): it sounded too playful for the dark mood.
 */
export const GEM_CHAIN = {
  /** A gem within this many ms of the last one continues the chain */
  windowMs: 500,
  /** Pitch step per gem, as a playback rate factor (1.0595 = a semitone) */
  step: 1.0595,
  /** Highest step; the chain stays there until it breaks */
  maxSteps: 0,
};

/** The sound volume setting steps through these values (0 = off). */
export const SFX_VOLUME_STEPS = [1, 0.75, 0.5, 0.25, 0];
