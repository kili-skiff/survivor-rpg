// Deeds: milestones of exploring the world. Each one is earned once, pays embers straight into the
// stash, and some unlock an upgrade at the Hearth (config/emberUpgrades.ts, `unlockedBy`). Kept when you
// fall and when the map is reset (like recipes).

export type DeedId =
  | 'ring2'
  | 'ring4'
  | 'ring6'
  | 'ring8'
  | 'deepDark'
  | 'ring16'
  | 'ring24'
  | 'firstWatchfire'
  | 'twoWatchfires'
  | 'fiveWatchfires'
  | 'allWatchfires'
  | 'twentyWatchfires'
  | 'tower';

/** What has to happen for a deed. Everything here can be read from the saved progress. */
export type DeedCondition =
  /** Stand on a hex in this ring (or further out) */
  | { kind: 'ring'; ring: number }
  /** Light this many watchfires */
  | { kind: 'watchfires'; count: number }
  /** Reach the old tower (the elder's quest) */
  | { kind: 'tower' };

export interface DeedDef {
  id: DeedId;
  name: string;
  /** What you did, shown in the village */
  description: string;
  condition: DeedCondition;
  /** Embers paid into the stash when it is earned */
  embers: number;
}

export const DEEDS: readonly DeedDef[] = [
  {
    id: 'ring2',
    name: 'Beyond the Fields',
    description: 'Reach ring 2.',
    condition: { kind: 'ring', ring: 2 },
    embers: 20,
  },
  {
    id: 'ring4',
    name: 'Into the Dark',
    description: 'Reach ring 4.',
    condition: { kind: 'ring', ring: 4 },
    embers: 40,
  },
  {
    id: 'ring6',
    name: 'Far Wanderer',
    description: 'Reach ring 6.',
    condition: { kind: 'ring', ring: 6 },
    embers: 60,
  },
  {
    id: 'ring8',
    name: "Tower's Shadow",
    description: 'Reach ring 8, where the tower stands.',
    condition: { kind: 'ring', ring: 8 },
    embers: 100,
  },
  {
    id: 'deepDark',
    name: 'Into the Deep Dark',
    description: 'Step into the deep dark (ring 9).',
    condition: { kind: 'ring', ring: 9 },
    embers: 120,
  },
  {
    id: 'ring16',
    name: 'Lost to the Night',
    description: 'Reach ring 16, deep in the dark.',
    condition: { kind: 'ring', ring: 16 },
    embers: 200,
  },
  {
    id: 'ring24',
    name: 'Lightless',
    description: 'Reach ring 24.',
    condition: { kind: 'ring', ring: 24 },
    embers: 300,
  },
  {
    id: 'firstWatchfire',
    name: 'First Flame',
    description: 'Light a watchfire.',
    condition: { kind: 'watchfires', count: 1 },
    embers: 25,
  },
  {
    id: 'twoWatchfires',
    name: 'Fireside',
    description: 'Light two watchfires.',
    condition: { kind: 'watchfires', count: 2 },
    embers: 20,
  },
  {
    id: 'fiveWatchfires',
    name: 'Keeper of Fires',
    description: 'Light five watchfires.',
    condition: { kind: 'watchfires', count: 5 },
    embers: 50,
  },
  {
    id: 'allWatchfires',
    name: 'Nightwatch',
    description: 'Light ten watchfires.',
    condition: { kind: 'watchfires', count: 10 },
    embers: 100,
  },
  {
    id: 'twentyWatchfires',
    name: 'Lightbringer',
    description: 'Light twenty watchfires.',
    condition: { kind: 'watchfires', count: 20 },
    embers: 150,
  },
  {
    id: 'tower',
    name: 'The Old Tower',
    description: 'Reach the old tower.',
    condition: { kind: 'tower' },
    embers: 150,
  },
];
