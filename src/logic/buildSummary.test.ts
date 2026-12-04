import { describe, expect, it } from 'vitest';
import { summarizeBuild } from './buildSummary';
import { createStartLoadout } from './stats';

describe('summarizeBuild', () => {
  it('lists the start weapon and nothing else for a fresh loadout', () => {
    const s = summarizeBuild(createStartLoadout('bolt'));
    expect(s.weapons.map((w) => w.name)).toEqual(['Arcane Bolt']);
    expect(s.weapons[0].level).toBe(1);
    expect(s.weapons[0].text.length).toBeGreaterThan(0);
    expect(s.skills.map((k) => k.name)).toEqual(['Shadow Dash', 'Frost Nova']);
    expect(s.items).toEqual([]);
    expect(s.modifiers).toEqual([]);
  });

  it('lists items with their level and modifiers with a description', () => {
    const loadout = {
      ...createStartLoadout('bolt'),
      passives: { vitality: 3 },
      modifiers: ['ricochet' as const],
    };
    const s = summarizeBuild(loadout);
    expect(s.items).toHaveLength(1);
    expect(s.items[0].level).toBe(3);
    expect(s.modifiers[0].text.length).toBeGreaterThan(0);
  });
});
