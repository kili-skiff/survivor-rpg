// Event hexes ("?", see docs/vision.md, The world): quiet places in the dark you walk up to. Which hexes hold
// one and what waits there is rolled anew for every expedition (logic/events.ts). A new event is an entry
// here, its card in `eventCard` (logic/events.ts) and, for a new kind of outcome, its handling in the fight
// (systems/EventSystem.ts, GameScene).

import type { EnemyId } from './types';

export type EventId = 'lantern' | 'hut' | 'sleeper';

export interface EventDef {
  id: EventId;
  /** Shown as the card's title and in the fight's banner */
  name: string;
  /** Appears from this ring outwards */
  minRing: number;
  /** How often it is rolled (relative weight) */
  weight: number;
  /** Texture of the thing you walk up to (BootScene draws a placeholder for each) */
  prop: string;
  /** Come this close to it (px) to find out what it is */
  reach: number;
  /** Its own light, so it can be seen in the dark: radius (px), colour, strength, and where from its foot (px) */
  glow: { radius: number; color: number; strength: number; dx: number; up: number } | null;
}

export const EVENTS: Record<EventId, EventDef> = {
  lantern: {
    id: 'lantern',
    name: 'A Forgotten Lantern',
    minRing: 2,
    weight: 3,
    prop: 'event-lantern',
    reach: 55,
    // Still burning, warm and flickering
    glow: { radius: 50, color: 0xffb347, strength: 0.24, dx: 0, up: 15 },
  },
  hut: {
    id: 'hut',
    name: 'An Abandoned Hut',
    minRing: 2,
    weight: 3,
    prop: 'event-hut',
    reach: 70,
    // A faint light behind the window
    glow: { radius: 60, color: 0xfbbf24, strength: 0.24, dx: -31, up: 56 },
  },
  sleeper: {
    id: 'sleeper',
    name: 'A Sleeping Beast',
    minRing: 3,
    weight: 2,
    prop: 'event-sleeper',
    // Seen from a few steps away; no need to walk right up to it
    reach: 105,
    // No light: it lies in the dark, only the player's lantern shows it
    glow: null,
  },
};

export const EVENT_HEXES = {
  /** Share of hexes that hold an event on an expedition (two never stand side by side) */
  share: 0.12,
  /** No events closer to the village than this */
  minRing: 2,
  /** Symbol of an event hex on the map (BootScene) */
  icon: 'event-mark',
  /**
   * The thing shows up `appearSec` seconds into the fight, this far ahead of the player (px) in the direction
   * they walk (any direction when standing, give or take `aimJitter` radians), so any way leads to it.
   */
  appearSec: 3,
  placeDistance: 480,
  aimJitter: 0.4,
  /** Once all is done, the place stays quiet this long (s) before the fight ends as cleared */
  quietSec: 1.5,
} as const;

/**
 * The inside of the hut: a small room with walls, the chest in a back corner. It lies far off in the same fight
 * area (`offset` px to the side of the hut), so lights, enemies and the HUD simply go on. Sizes in px.
 */
export const HUT_ROOM = {
  /** Floor you can walk on */
  width: 400,
  height: 290,
  /** Thickness of the side and front walls; the back wall shows its face, so it is taller */
  wall: 24,
  backWall: 64,
  offset: 40000,
  /** Standing this close to the chest opens it (or springs the trap) */
  chestReach: 48,
  /** Where you stand after coming in: this far above the door */
  entryInset: 36,
  /** Ambushers rise along the walls this far in from them, never closer to the door than `spawnClear` */
  spawnInset: 26,
  spawnClear: 110,
  /** The fade when going in (ms, each way) */
  fadeMs: 260,
  /** The hut outside: village art (`house-a` of the village props), shrunk and darkened */
  frame: 'house-a',
  scale: 0.8,
  tint: 0xa8a4b4,
} as const;

/** The numbers of each event. Embers are counted in ember drops of the ring (`embersPerDrop`). */
export const EVENT_RULES = {
  lantern: { emberDrops: 8 },
  hut: {
    /** Chance that the hut is a trap: an ambush first, the chest after it */
    trapChance: 0.35,
    /** Enemies in the ambush inside the hut: base plus this many per ring, at most max; one of them an elite */
    ambushBase: 6,
    ambushPerRing: 1.5,
    ambushMax: 20,
  },
  sleeper: {
    /** Sneaking past it: a few embers it was lying on */
    sneakEmberDrops: 3,
    /** The beast that sleeps there; woken it fights as an elite of this kind */
    beast: 'brute' as EnemyId,
    /** Waking it: it fights with this many times an elite's health (a colossus elite is already very tough), and
     * leaves a chest and embers */
    hpMul: 0.6,
    wakeEmberDrops: 12,
  },
} as const;
