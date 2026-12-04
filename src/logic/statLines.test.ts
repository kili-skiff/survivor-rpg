import { describe, expect, it } from 'vitest';
import { BASE_PLAYER_STATS } from '../config/passives';
import { statLines } from './statLines';

describe('statLines', () => {
  it('lists the core stats at base values and nothing else', () => {
    const lines = statLines(BASE_PLAYER_STATS);
    expect(lines.map((l) => l.label)).toEqual([
      'Max health',
      'Move speed',
      'Damage',
      'Attack speed',
      'Area',
      'Armor',
    ]);
  });

  it('shows attack speed as the inverse of the cooldown multiplier', () => {
    const lines = statLines({ ...BASE_PLAYER_STATS, haste: 0.5 });
    expect(lines.find((l) => l.label === 'Attack speed')?.value).toBe('200%');
  });

  it('adds stats once they differ from the base', () => {
    const lines = statLines({ ...BASE_PLAYER_STATS, crit: 0.25, dodge: 0.1 });
    expect(lines.find((l) => l.label === 'Crit chance')?.value).toBe('25%');
    expect(lines.find((l) => l.label === 'Dodge')?.value).toBe('10%');
    expect(lines.some((l) => l.label === 'Thorns')).toBe(false);
  });
});
