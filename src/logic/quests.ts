// Quests given by villagers: light the first watchfire, then find the old tower far out on the map.
// The tower itself is sealed; the quest is about the way there. A quest with a reward is handed in at the
// villager who gave it: reaching its goal makes it `ready`, and the reward comes when you talk to them.

import { EMBER_KEY, PHOENIX_FEATHER } from '../config/merchant';
import { FIRE_QUEST } from '../config/quests';
import { addLoot } from './expedition';
import { areNeighbors, hexKey, hexRing, parseHexKey } from './hex';
import type { SaveData } from './save';
import type { World } from './worldgen';
import type { WorldProgress } from './worldProgress';

/**
 * none: not offered yet · offered: the elder has something to say · active: on the way ·
 * ready: the goal is reached, the reward waits at the villager · done: finished (reward taken)
 */
export type QuestStage = 'none' | 'offered' | 'active' | 'ready' | 'done';

export interface QuestProgress {
  /** The first quest: the elder gives you the lantern and sends you to light a watchfire */
  fire: QuestStage;
  tower: QuestStage;
  /** Quest goals are marked on the map (the player can switch this off) */
  tracked: boolean;
}

export function freshQuests(): QuestProgress {
  return { fire: 'offered', tower: 'none', tracked: true };
}

/** Taking the lantern: the watchfire quest starts. */
export function acceptFireQuest(q: QuestProgress): QuestProgress {
  return q.fire === 'offered' ? { ...q, fire: 'active' } : q;
}

/**
 * The very first start: the elder hands over the lantern and a Phoenix Feather (`FIRE_QUEST.giftFeathers`,
 * never past what you can carry) and the watchfire quest starts. Only once.
 */
export function acceptFireGifts(save: SaveData): SaveData {
  if (save.quests.fire !== 'offered') return save;
  return {
    ...save,
    quests: acceptFireQuest(save.quests),
    feathers: Math.min(PHOENIX_FEATHER.max, save.feathers + FIRE_QUEST.giftFeathers),
  };
}

/** The unlit watchfire closest to the village: the first one the elder points out. */
export function nearestWatchfire(world: World, progress: WorldProgress): string | null {
  // Ring by ring outwards; the first ring with an unlit fire decides (by key, so it is always the same one).
  // Watchfires stand about every five hexes, so one turns up long before this.
  for (let ring = 1; ring <= Math.min(world.radius, 64); ring++) {
    const fires = hexRing(ring)
      .map((h) => world.hexes.get(hexKey(h)))
      .filter((h) => h !== undefined && h.poi === 'watchfire' && !progress.litWatchfires.includes(h.key))
      .map((h) => h!.key)
      .sort();
    if (fires.length > 0) return fires[0];
  }
  return null;
}

/** Lighting any watchfire reaches the quest's goal: its reward now waits at the elder. */
export function completeFireQuest(q: QuestProgress, litWatchfire: boolean): QuestProgress {
  return litWatchfire && q.fire === 'active' ? { ...q, fire: 'ready' } : q;
}

/** Handing the watchfire quest in at the elder: its embers go into the stash. Null when there is nothing to take. */
export function claimFireReward(save: SaveData): SaveData | null {
  if (save.quests.fire !== 'ready') return null;
  return {
    ...save,
    quests: { ...save.quests, fire: 'done' },
    stash: addLoot(save.stash, { [EMBER_KEY]: FIRE_QUEST.rewardEmbers }),
  };
}

/** Coming home for the first time: the elder offers the tower quest. */
export function questsOnArrival(q: QuestProgress): QuestProgress {
  return q.tower === 'none' ? { ...q, tower: 'offered' } : q;
}

export function acceptTowerQuest(q: QuestProgress): QuestProgress {
  return q.tower === 'offered' ? { ...q, tower: 'active' } : q;
}

/** Standing next to the tower completes the quest. */
export function questsAfterMove(q: QuestProgress, world: World, progress: WorldProgress): QuestProgress {
  if (q.tower !== 'active') return q;
  const pos = parseHexKey(progress.position);
  const tower = parseHexKey(world.tower);
  return areNeighbors(pos, tower) ? { ...q, tower: 'done' } : q;
}

/** Hexes the quests reveal on the map (shown even in the fog). */
export function questRevealed(q: QuestProgress, world: World, progress: WorldProgress): string[] {
  const keys: string[] = [];
  const fire = q.fire === 'active' ? nearestWatchfire(world, progress) : null;
  if (fire) keys.push(fire);
  if (q.tower === 'active' || q.tower === 'done') keys.push(world.tower);
  return keys;
}

/** Hexes that are quest goals: the nearest cold watchfire while that quest runs, the tower until reached. */
export function questGoals(q: QuestProgress, world: World, progress: WorldProgress): string[] {
  const keys: string[] = [];
  const fire = q.fire === 'active' ? nearestWatchfire(world, progress) : null;
  if (fire) keys.push(fire);
  if (q.tower === 'active') keys.push(world.tower);
  return keys;
}

/** Goals marked on the map: none while tracking is switched off. */
export function questMarked(q: QuestProgress, world: World, progress: WorldProgress): string[] {
  return q.tracked ? questGoals(q, world, progress) : [];
}

export function toggleTracking(q: QuestProgress): QuestProgress {
  return { ...q, tracked: !q.tracked };
}

const STAGES: readonly QuestStage[] = ['none', 'offered', 'active', 'ready', 'done'];

export function parseQuests(raw: unknown): QuestProgress {
  const base = freshQuests();
  if (!raw || typeof raw !== 'object') return base;
  const d = raw as Record<string, unknown>;
  const tower = STAGES.includes(d.tower as QuestStage) ? (d.tower as QuestStage) : base.tower;
  return {
    // Saves from before this quest existed skip it when the player is already further along.
    fire: STAGES.includes(d.fire as QuestStage)
      ? (d.fire as QuestStage)
      : tower === 'none'
        ? base.fire
        : 'done',
    tower,
    tracked: d.tracked !== false,
  };
}
