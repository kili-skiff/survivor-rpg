// Device settings: how the player likes to hold and control the game.
// Kept apart from SaveData, because they belong to the device and not to game progress.

import { SFX_VOLUME_STEPS } from '../config/sounds';
import type { KeyValueStorage } from './save';

const SETTINGS_KEY = 'survivor-rpg.settings';

export type Side = 'left' | 'right';

export interface Settings {
  /** Screen side of the skill buttons on touch screens. */
  skillSide: Side;
  /** Night lighting in fights (darkness and lights); can be switched off on slow devices. */
  lighting: boolean;
  /** Small health bar under the player in fights. */
  healthBar: boolean;
  /** Health bars over hurt enemies and elites in fights. */
  enemyBars: boolean;
  /** The hint on the menu of places in the village was seen (the menu opened once). */
  villageTipSeen: boolean;
  /** Volume of the sound effects, one of SFX_VOLUME_STEPS (0 = off). */
  sfxVolume: number;
}

export function defaultSettings(): Settings {
  return {
    skillSide: 'right',
    lighting: true,
    healthBar: true,
    enemyBars: false,
    villageTipSeen: false,
    sfxVolume: SFX_VOLUME_STEPS[0],
  };
}

/** Reads settings leniently: unknown or broken values fall back to the defaults. */
export function parseSettings(raw: unknown): Settings {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Partial<Record<keyof Settings, unknown>>;
  return {
    skillSide: data.skillSide === 'left' || data.skillSide === 'right' ? data.skillSide : base.skillSide,
    lighting: typeof data.lighting === 'boolean' ? data.lighting : base.lighting,
    healthBar: typeof data.healthBar === 'boolean' ? data.healthBar : base.healthBar,
    enemyBars: typeof data.enemyBars === 'boolean' ? data.enemyBars : base.enemyBars,
    villageTipSeen: data.villageTipSeen === true,
    sfxVolume: SFX_VOLUME_STEPS.includes(data.sfxVolume as number)
      ? (data.sfxVolume as number)
      : base.sfxVolume,
  };
}

export function loadSettings(storage: KeyValueStorage | undefined): Settings {
  try {
    const text = storage?.getItem(SETTINGS_KEY);
    return text ? parseSettings(JSON.parse(text)) : defaultSettings();
  } catch {
    return defaultSettings();
  }
}

export function writeSettings(storage: KeyValueStorage | undefined, settings: Settings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable (e.g. private mode): the setting only lasts for this session.
  }
}

/** Which health bars show, as one setting: the player's ("you"), also the enemies' ("all"), or none. */
export function healthBarsLabel(s: Settings): string {
  if (s.enemyBars) return s.healthBar ? 'all' : 'enemies';
  return s.healthBar ? 'you' : 'off';
}

/** The next step of the health bars setting: you, all, off, and around again. */
export function nextHealthBars(s: Settings): Settings {
  if (s.healthBar && !s.enemyBars) return { ...s, enemyBars: true };
  if (s.healthBar && s.enemyBars) return { ...s, healthBar: false, enemyBars: false };
  return { ...s, healthBar: true, enemyBars: false };
}

export function otherSide(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

/** The next sound volume step: 100%, 75%, 50%, 25%, off, and around again. */
export function nextSfxVolume(s: Settings): Settings {
  const i = SFX_VOLUME_STEPS.indexOf(s.sfxVolume);
  return { ...s, sfxVolume: SFX_VOLUME_STEPS[(i + 1) % SFX_VOLUME_STEPS.length] };
}

/** The sound volume as shown on its button, e.g. "75%" or "off". */
export function sfxVolumeLabel(s: Settings): string {
  return s.sfxVolume > 0 ? `${Math.round(s.sfxVolume * 100)}%` : 'off';
}
