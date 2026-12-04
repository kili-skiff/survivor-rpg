import { MODIFIERS } from '../config/modifiers';
import { PASSIVES } from '../config/passives';
import { SKILLS } from '../config/skills';
import type { PassiveId, SkillId, WeaponId } from '../config/types';
import { WEAPONS } from '../config/weapons';
import type { Loadout } from './stats';

/** One thing of a build as an icon: what it is, how far it has grown and what it does. */
export interface BuildIcon {
  texture: string;
  name: string;
  level: number;
  /** What it does, for the tooltip */
  text: string;
}

export interface BuildSummary {
  weapons: BuildIcon[];
  /** Active skills (Shadow Dash, Frost Nova) */
  skills: BuildIcon[];
  items: BuildIcon[];
  /** Modifiers of the main weapon (level is always 1) */
  modifiers: BuildIcon[];
}

/** The weapons, items and modifiers of a loadout, ready to show as icons. */
export function summarizeBuild(loadout: Loadout): BuildSummary {
  return {
    weapons: (Object.keys(loadout.weapons) as WeaponId[]).map((id) => ({
      texture: WEAPONS[id].texture,
      name: WEAPONS[id].name,
      level: loadout.weapons[id] ?? 1,
      text: WEAPONS[id].description,
    })),
    skills: (Object.keys(loadout.skills ?? {}) as SkillId[])
      .filter((id) => (loadout.skills[id] ?? 0) > 0)
      .map((id) => ({
        texture: SKILLS[id].texture,
        name: SKILLS[id].name,
        level: loadout.skills[id],
        text: SKILLS[id].description,
      })),
    items: (Object.keys(loadout.passives) as PassiveId[]).map((id) => ({
      texture: PASSIVES[id].texture,
      name: PASSIVES[id].name,
      level: loadout.passives[id] ?? 1,
      text: PASSIVES[id].description,
    })),
    modifiers: (loadout.modifiers ?? []).map((id) => ({
      texture: MODIFIERS[id].texture,
      name: MODIFIERS[id].name,
      level: 1,
      text: MODIFIERS[id].description,
    })),
  };
}
