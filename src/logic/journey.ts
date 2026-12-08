// Moving around the world: fights, walking, teleporting, and what that does to the
// expedition and the village stash. Everything here works on the whole save and is pure.

import { BALANCE } from '../config/balance';
import type { DeedDef } from '../config/deeds';
import { WORLD } from '../config/world';
import {
  addLoot,
  extendPath,
  lootAfterDeath,
  startExpedition,
  type ExpeditionBuild,
  type Loot,
} from './expedition';
import { hexKey, ORIGIN, type Hex } from './hex';
import { lightModeOn } from './lightLand';
import { ringOfKey, sidewaysAfter } from './pathRule';
import type { SaveData } from './save';
import type { RunOutcome } from './segment';
import { earnDeeds } from './deeds';
import { hearthBonus } from './hearth';
import { completeFireQuest } from './quests';
import { computePlayerStats } from './stats';
import type { World } from './worldgen';
import {
  homeIsFree,
  applyFightResult,
  isLit,
  lightWatchfire,
  walkTo,
  type WorldProgress,
} from './worldProgress';

export interface FightReport {
  outcome: RunOutcome;
  /** Rested at a lit watchfire: fully healed (it is a waypoint too) */
  rested: boolean;
  /** Lit a watchfire: the land around it is revealed */
  litWatchfire: boolean;
  /** Deeds earned by this fight (e.g. a new ring reached) */
  deeds: DeedDef[];
  /** This fight reached the goal of the elder's watchfire quest: its reward waits at the elder */
  questReady: boolean;
  /** Loot kept after a death (half of it), or null when the expedition goes on */
  lootKept: Loot | null;
  lootLost: Loot | null;
}

/** Ends the expedition at home and moves its loot into the village stash. */
function endExpeditionAtHome(save: SaveData, world: WorldProgress): SaveData {
  const loot = world.expedition?.loot ?? {};
  // Only an expedition that was under way counts as finished.
  const expeditions = world.expeditions + (world.expedition ? 1 : 0);
  return { ...save, stash: addLoot(save.stash, loot), world: { ...world, expedition: null, expeditions } };
}

/** The build a fight starts with: the expedition's build, or null for a fresh character. */
export function currentBuild(save: SaveData): ExpeditionBuild | null {
  return save.world.expedition?.build ?? null;
}

/**
 * Applies the end of a fight in `target`.
 * - Cleared: you stand on the hex, your build and loot carry on. A watchfire lights up (if it was cold),
 *   heals you fully and is a waypoint from then on.
 * - Fallen (or given up): the expedition ends, you wake up in the village and lose the loot
 *   (all of it, or what BALANCE.lootKeptOnDeath does not keep).
 * - Fled (a Phoenix Feather burnt in the fight): one feather is used up, the expedition ends and all its loot,
 *   this fight's finds included, goes into the stash. The hex is not cleared.
 */
export function finishFight(
  save: SaveData,
  world: World,
  target: Hex,
  outcome: RunOutcome,
  build: ExpeditionBuild,
  gained: Loot,
  /** Embers caught in this fight (already banked; added to the expedition's tally) */
  embers = 0,
): { save: SaveData; report: FightReport } {
  const expedition = save.world.expedition ?? startExpedition(save.world.position);
  const loot = addLoot(expedition.loot, gained);

  if (outcome === 'fled') {
    const fled: SaveData = {
      ...save,
      feathers: Math.max(0, save.feathers - 1),
      world: { ...applyFightResult(save.world, target, 'fled'), expedition: { ...expedition, loot } },
    };
    return {
      save: endExpeditionAtHome(fled, fled.world),
      report: {
        outcome,
        rested: false,
        litWatchfire: false,
        deeds: [],
        questReady: false,
        lootKept: loot,
        lootLost: {},
      },
    };
  }

  if (outcome === 'fallen') {
    const kept = lootAfterDeath(loot, BALANCE.lootKeptOnDeath);
    const lost: Loot = {};
    for (const [id, n] of Object.entries(loot)) if (n - (kept[id] ?? 0) > 0) lost[id] = n - (kept[id] ?? 0);
    const fallen = applyFightResult(save.world, target, 'fallen');
    const progress = { ...fallen, expedition: null, expeditions: fallen.expeditions + 1 };
    return {
      save: { ...save, stash: addLoot(save.stash, kept), world: progress },
      report: {
        outcome,
        rested: false,
        litWatchfire: false,
        deeds: [],
        questReady: false,
        lootKept: kept,
        lootLost: lost,
      },
    };
  }

  const key = hexKey(target);
  const fireHere = world.hexes.get(key)?.poi === 'watchfire';
  let progress = applyFightResult(save.world, target, 'cleared');
  const litWatchfire = fireHere && !isLit(progress, key);
  if (litWatchfire) progress = lightWatchfire(progress, key, WORLD.watchfireRevealRadius);
  // A burning watchfire is a place to rest.
  const rested = fireHere && isLit(progress, key);
  // Reaching a new ring or lighting a watchfire can earn deeds; they are saved with this fight.
  const { save: earnedSave, earned } = earnDeeds({ ...save, world: progress }, world);
  // The first watchfire you light reaches the elder's quest goal; the reward is handed in at the elder.
  const quests = completeFireQuest(earnedSave.quests, litWatchfire);
  const questReady = quests !== earnedSave.quests;
  const next: SaveData = questReady ? { ...earnedSave, quests } : earnedSave;
  // Watchfires heal fully, including health from the Hearth.
  const maxHp = computePlayerStats(build.loadout, hearthBonus(next.hearth)).maxHp;
  const nextBuild = rested ? { ...build, hp: maxHp } : build;
  return {
    save: {
      ...next,
      world: {
        ...next.world,
        expedition: {
          ...expedition,
          build: nextBuild,
          loot,
          embers: expedition.embers + embers,
          areasCleared: expedition.areasCleared + 1,
          cleared: expedition.cleared.includes(key) ? expedition.cleared : [...expedition.cleared, key],
          path: extendPath(expedition.path, key),
          // Stepping one ring further out starts a new count; a sideways step uses one up.
          sidewaysSteps: sidewaysAfter(
            ringOfKey(save.world.position),
            ringOfKey(key),
            expedition.sidewaysSteps,
          ),
        },
      },
    },
    report: {
      outcome,
      rested,
      litWatchfire,
      deeds: earned,
      questReady,
      lootKept: null,
      lootLost: null,
    },
  };
}

/** Walking into a neighbouring hex without a fight. Only the village is reachable this way. */
export function walkHome(save: SaveData, target: Hex): SaveData {
  return endExpeditionAtHome(save, walkTo(save.world, target));
}

/**
 * Walking into lit land (prototype, `logic/lightLand.ts`): no fight. Coming in from the dark ends the
 * expedition like coming home: its loot goes into the stash, and you stand where you stepped.
 */
export function walkInLight(save: SaveData, target: Hex): SaveData {
  return endExpeditionAtHome(save, walkTo(save.world, target));
}

/** Walking back into a hex cleared on this expedition: no fight, the expedition goes on. */
export function walkThrough(save: SaveData, target: Hex): SaveData {
  const moved = walkTo(save.world, target);
  const expedition = moved.expedition;
  return {
    ...save,
    world: expedition
      ? { ...moved, expedition: { ...expedition, path: extendPath(expedition.path, hexKey(target)) } }
      : moved,
  };
}

/** How you can go home from where you stand: for free, with a Phoenix Feather, or not at all. */
export type HomeWay = 'free' | 'feather' | 'none';

export function homeWay(save: SaveData, deadEnd = false): HomeWay {
  // With no step left to take (`isDeadEnd`) going home is free, so nobody gets stuck.
  if (deadEnd || homeIsFree(save.world)) return 'free';
  return save.feathers > 0 ? 'feather' : 'none';
}

/** Whether a Phoenix Feather can be burnt in the middle of a fight: only on an expedition, with one in the bag. */
export function canFleeWithFeather(save: SaveData, onExpedition: boolean): boolean {
  return onExpedition && save.feathers > 0;
}

/**
 * A hit while the feather burns throws it back by `setbackMs`, never below the start: `since` is when it
 * began burning, `now` the fight clock; returns the new start.
 */
export function featherAfterHit(since: number, now: number, setbackMs: number): number {
  return Math.min(now, since + setbackMs);
}

/** Moving further than `FEATHER_FLIGHT.cancelMove` breaks the burning feather off. */
export function breaksFeather(moveX: number, moveY: number, threshold: number): boolean {
  return Math.hypot(moveX, moveY) > threshold;
}

/**
 * Going home after a won fight: free next to the village or at a lit watchfire, anywhere else it burns a
 * Phoenix Feather. Null when there is no way home from here.
 */
export function goHome(save: SaveData, deadEnd = false): SaveData | null {
  const way = homeWay(save, deadEnd);
  if (way === 'none') return null;
  return returnHome(way === 'feather' ? { ...save, feathers: save.feathers - 1 } : save);
}

/** Going home from wherever you are: the expedition ends and all its loot goes into the stash. */
export function returnHome(save: SaveData): SaveData {
  return endExpeditionAtHome(save, walkTo(save.world, ORIGIN));
}

/** Teleporting: from a lit watchfire back to the village (keeps the loot), or from the village to one. */
export function teleport(save: SaveData, target: Hex): SaveData {
  const moved = walkTo(save.world, target);
  if (hexKey(target) === hexKey(ORIGIN)) return endExpeditionAtHome(save, moved);
  // With lit land the expedition begins with the first fight past its edge, not at the fire.
  if (lightModeOn()) return endExpeditionAtHome(save, moved);
  // Setting out from a waypoint starts a fresh expedition there.
  return { ...save, world: { ...moved, expedition: startExpedition(hexKey(target)) } };
}
