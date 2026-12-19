import { describe, expect, it } from 'vitest';
import type { KeyValueStorage } from './save';
import {
  defaultSettings,
  healthBarsLabel,
  loadSettings,
  nextHealthBars,
  nextSfxVolume,
  otherSide,
  parseSettings,
  sfxVolumeLabel,
  writeSettings,
} from './settings';

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

describe('settings', () => {
  it('defaults to skills on the right', () => {
    expect(defaultSettings().skillSide).toBe('right');
    expect(loadSettings(undefined)).toEqual(defaultSettings());
    expect(loadSettings(memoryStorage())).toEqual(defaultSettings());
  });

  it('falls back to defaults for broken or unknown values', () => {
    expect(parseSettings(null)).toEqual(defaultSettings());
    expect(parseSettings('left')).toEqual(defaultSettings());
    expect(parseSettings({ skillSide: 'top' })).toEqual(defaultSettings());
    const storage = memoryStorage();
    storage.setItem('survivor-rpg.settings', '{not json');
    expect(loadSettings(storage)).toEqual(defaultSettings());
  });

  it('round-trips through storage', () => {
    const storage = memoryStorage();
    writeSettings(storage, {
      skillSide: 'left',
      lighting: false,
      healthBar: false,
      enemyBars: true,
      villageTipSeen: false,
      sfxVolume: 0.25,
    });
    expect(loadSettings(storage)).toEqual({
      skillSide: 'left',
      lighting: false,
      healthBar: false,
      enemyBars: true,
      villageTipSeen: false,
      sfxVolume: 0.25,
    });
  });

  it('cycles the health bars: you, all, off', () => {
    let s = defaultSettings();
    expect(healthBarsLabel(s)).toBe('you');
    s = nextHealthBars(s);
    expect(healthBarsLabel(s)).toBe('all');
    s = nextHealthBars(s);
    expect(healthBarsLabel(s)).toBe('off');
    s = nextHealthBars(s);
    expect(healthBarsLabel(s)).toBe('you');
    expect(nextHealthBars({ ...s, healthBar: false, enemyBars: true }).enemyBars).toBe(false);
  });

  it('cycles the sound volume down to off and back to full', () => {
    let s = defaultSettings();
    expect(sfxVolumeLabel(s)).toBe('100%');
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      s = nextSfxVolume(s);
      seen.push(sfxVolumeLabel(s));
    }
    expect(seen).toEqual(['75%', '50%', '25%', 'off', '100%']);
  });

  it('falls back to full sound for a volume it does not know', () => {
    expect(parseSettings({ sfxVolume: 0.3 }).sfxVolume).toBe(1);
    expect(parseSettings({ sfxVolume: 0 }).sfxVolume).toBe(0);
  });

  it('does not touch the save data', () => {
    const storage = memoryStorage();
    writeSettings(storage, {
      skillSide: 'left',
      lighting: true,
      healthBar: true,
      enemyBars: false,
      villageTipSeen: false,
      sfxVolume: 1,
    });
    expect(storage.data.has('survivor-rpg.save')).toBe(false);
  });

  it('keeps the lighting switch and defaults it to on', () => {
    expect(defaultSettings().lighting).toBe(true);
    expect(parseSettings({ skillSide: 'left' }).lighting).toBe(true);
    expect(parseSettings({ lighting: false }).lighting).toBe(false);
    expect(parseSettings({ lighting: 'no' }).lighting).toBe(true);
  });

  it('keeps the health bar switch and defaults it to on', () => {
    expect(defaultSettings().healthBar).toBe(true);
    expect(parseSettings({ skillSide: 'left' }).healthBar).toBe(true);
    expect(parseSettings({ healthBar: false }).healthBar).toBe(false);
    expect(parseSettings({ healthBar: 'no' }).healthBar).toBe(true);
  });

  it('flips sides', () => {
    expect(otherSide('left')).toBe('right');
    expect(otherSide('right')).toBe('left');
  });

  it('remembers that the village hint was seen', () => {
    expect(defaultSettings().villageTipSeen).toBe(false);
    expect(parseSettings({ villageTipSeen: true }).villageTipSeen).toBe(true);
    expect(parseSettings({ villageTipSeen: 'yes' }).villageTipSeen).toBe(false);
  });
});
