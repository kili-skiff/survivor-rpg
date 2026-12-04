import { BASE_PLAYER_STATS } from '../config/passives';
import type { PlayerStats } from '../config/types';

export interface StatLine {
  label: string;
  value: string;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const signedPct = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;
const num = (v: number) => String(Math.round(v * 10) / 10);

interface StatRow {
  key: keyof PlayerStats;
  label: string;
  format: (stats: PlayerStats) => string;
  /** Always listed, even at its base value */
  core?: boolean;
}

/** Every stat in the order a player reads them: the core ones first. */
const ROWS: StatRow[] = [
  { key: 'maxHp', label: 'Max health', format: (s) => num(s.maxHp), core: true },
  { key: 'moveSpeed', label: 'Move speed', format: (s) => num(s.moveSpeed), core: true },
  { key: 'might', label: 'Damage', format: (s) => pct(s.might), core: true },
  { key: 'haste', label: 'Attack speed', format: (s) => pct(1 / s.haste), core: true },
  { key: 'area', label: 'Area', format: (s) => pct(s.area), core: true },
  { key: 'armor', label: 'Armor', format: (s) => num(s.armor), core: true },
  { key: 'regen', label: 'Regeneration', format: (s) => `${num(s.regen)}/s` },
  { key: 'magnet', label: 'Pickup range', format: (s) => num(s.magnet) },
  { key: 'light', label: 'Light', format: (s) => pct(s.light) },
  { key: 'multishot', label: 'Extra projectiles', format: (s) => `+${num(s.multishot)}` },
  { key: 'pierce', label: 'Extra pierce', format: (s) => `+${num(s.pierce)}` },
  { key: 'crit', label: 'Crit chance', format: (s) => pct(s.crit) },
  { key: 'critMul', label: 'Crit damage', format: (s) => pct(s.critMul) },
  { key: 'force', label: 'Knockback', format: (s) => `+${num(s.force)}` },
  { key: 'blast', label: 'Blast radius', format: (s) => num(s.blast) },
  { key: 'rend', label: 'Rend', format: (s) => signedPct(s.rend) },
  { key: 'execute', label: 'Execute', format: (s) => `below ${pct(s.execute)}` },
  { key: 'eliteMul', label: 'Damage to elites', format: (s) => pct(s.eliteMul) },
  { key: 'skillHaste', label: 'Skill speed', format: (s) => pct(1 / s.skillHaste) },
  { key: 'momentum', label: 'Momentum', format: (s) => signedPct(s.momentum) },
  { key: 'desperation', label: 'Desperation', format: (s) => signedPct(s.desperation) },
  { key: 'thorns', label: 'Thorns', format: (s) => num(s.thorns) },
  { key: 'dodge', label: 'Dodge', format: (s) => pct(s.dodge) },
  { key: 'bloodthirst', label: 'Health per kill', format: (s) => num(s.bloodthirst) },
  { key: 'xpGain', label: 'XP gain', format: (s) => pct(s.xpGain) },
  { key: 'emberGain', label: 'Ember gain', format: (s) => pct(s.emberGain) },
  { key: 'fortune', label: 'Fortune', format: (s) => signedPct(s.fortune) },
  { key: 'curse', label: 'Enemy health', format: (s) => signedPct(s.curse) },
];

/** The stats as label and value. Core stats always show; the others only once they differ from the base. */
export function statLines(stats: PlayerStats): StatLine[] {
  return ROWS.filter((r) => r.core || stats[r.key] !== BASE_PLAYER_STATS[r.key]).map((r) => ({
    label: r.label,
    value: r.format(stats),
  }));
}
