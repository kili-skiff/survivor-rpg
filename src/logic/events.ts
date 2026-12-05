// Event hexes: which hexes hold one on an expedition, which event, and what its card offers. Pure and tested.

import { EVENT_HEXES, EVENT_RULES, EVENTS, type EventId } from '../config/events';
import { hexKey, hexNeighbors } from './hex';
import { embersPerDrop } from './merchant';
import { createRng, hash32, hashFloat, seedFromString } from './rng';
import type { EnemyId } from '../config/types';
import type { World, WorldHex } from './worldgen';

/** The event waiting in a hex on this expedition. */
export interface EventRoll {
  id: EventId;
  /** The hut is a trap (only the hut) */
  trap: boolean;
}

/** What choosing an option on the event's card does. */
export type EventOutcome =
  /** Embers into the stash */
  | { kind: 'embers'; amount: number }
  /** A treasure chest opens */
  | { kind: 'chest' }
  /** Enemies close in (one an elite); once all are beaten, the chest */
  | { kind: 'ambush'; enemies: number }
  /** The beast wakes as a strong elite; beaten, it leaves a chest and `embers` */
  | { kind: 'wake'; beast: EnemyId; hpMul: number; embers: number };

export interface EventCardOption {
  label: string;
  outcome: EventOutcome;
}

/** The card shown when you reach the thing: what you find and what you can do. */
export interface EventCard {
  title: string;
  text: string;
  options: EventCardOption[];
}

/** A salt per decision, so they do not depend on each other. */
const SALT = { place: 0xe7e1, prio: 0xe7e2, roll: 0xe7e3 } as const;

function seedOf(seasonSeed: string, expedition: number): number {
  return hash32(seedFromString(seasonSeed), expedition, SALT.place);
}

/** Whether a hex could hold an event, before looking at its neighbours. */
function candidate(h: WorldHex | undefined, seed: number): h is WorldHex {
  if (!h || h.poi !== null || h.ring < EVENT_HEXES.minRing) return false;
  return hashFloat(seed, SALT.place, h.hex.q, h.hex.r) < EVENT_HEXES.share;
}

/**
 * Whether a hex holds an event on the expedition with number `expedition`: a share of the hexes without a place
 * of their own, never two side by side (of two neighbours the one with the higher priority keeps it). Rolled
 * anew for every expedition, like goals and rewards.
 */
export function isEventHex(world: World, h: WorldHex, expedition: number, seasonSeed: string): boolean {
  const seed = seedOf(seasonSeed, expedition);
  if (!candidate(h, seed)) return false;
  const prio = hash32(seed, SALT.prio, h.hex.q, h.hex.r);
  for (const n of hexNeighbors(h.hex)) {
    const other = world.hexes.get(hexKey(n));
    if (!candidate(other, seed)) continue;
    const p = hash32(seed, SALT.prio, n.q, n.r);
    if (p > prio || (p === prio && hexKey(n) < h.key)) return false;
  }
  return true;
}

/** Picks an event that fits the ring by the weights in `EVENTS`; `roll` is in [0, 1). */
export function pickEvent(ring: number, roll: number): EventId {
  const fits = (Object.values(EVENTS) as (typeof EVENTS)[EventId][]).filter((e) => ring >= e.minRing);
  const total = fits.reduce((sum, e) => sum + e.weight, 0);
  let left = roll * total;
  for (const e of fits) {
    left -= e.weight;
    if (left < 0) return e.id;
  }
  return fits[fits.length - 1].id;
}

/** The event in a hex on this expedition, or null when it holds none. */
export function eventForHex(
  world: World,
  h: WorldHex,
  expedition: number,
  seasonSeed: string,
): EventRoll | null {
  if (!isEventHex(world, h, expedition, seasonSeed)) return null;
  const rng = createRng(hash32(seedOf(seasonSeed, expedition), SALT.roll, h.hex.q, h.hex.r));
  const id = pickEvent(h.ring, rng());
  return { id, trap: id === 'hut' && rng() < EVENT_RULES.hut.trapChance };
}

/** Enemies in the hut's ambush in this ring. */
export function ambushSize(ring: number): number {
  const r = EVENT_RULES.hut;
  return Math.min(r.ambushMax, r.ambushBase + r.ambushPerRing * Math.max(0, ring - 1));
}

/** The card of an event in a ring: what you find and the choices it gives. */
export function eventCard(event: EventRoll, ring: number): EventCard {
  const drop = embersPerDrop(ring);
  const title = EVENTS[event.id].name;
  switch (event.id) {
    case 'lantern': {
      const amount = drop * EVENT_RULES.lantern.emberDrops;
      return {
        title,
        text: 'A lantern lies in the grass, long gone cold. Inside, a handful of embers still glows.',
        options: [{ label: `Take the embers (+${amount})`, outcome: { kind: 'embers', amount } }],
      };
    }
    case 'hut':
      return event.trap
        ? {
            title,
            text: 'A chest stands in the corner of the empty hut. As you step in, the door slams shut behind you. Eyes open in the dark.',
            options: [
              { label: 'Fight your way out', outcome: { kind: 'ambush', enemies: ambushSize(ring) } },
            ],
          }
        : {
            title,
            text: 'An empty hut, its door hanging open. In the corner stands a chest, its lock rusted through.',
            options: [{ label: 'Open the chest', outcome: { kind: 'chest' } }],
          };
    case 'sleeper': {
      const r = EVENT_RULES.sleeper;
      const sneak = drop * r.sneakEmberDrops;
      const wake = drop * r.wakeEmberDrops;
      return {
        title,
        text: 'A great beast sleeps here, curled around a pile of embers. Its breath is slow and deep.',
        options: [
          { label: `Sneak past (+${sneak})`, outcome: { kind: 'embers', amount: sneak } },
          {
            label: `Wake it: fight for a chest (+${wake})`,
            outcome: { kind: 'wake', beast: r.beast, hpMul: r.hpMul, embers: wake },
          },
        ],
      };
    }
  }
}
