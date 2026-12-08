// Pushing back the dark (docs/beta.md, B1), a prototype: which hexes are lit land, and how much easier a
// fight right past the edge of your light plays. Off unless the dev switch turns it on (`dev/devLight.ts`);
// with it off the map plays as before. Pure and tested.

import { LIGHT } from '../config/world';
import { hexDistance, ORIGIN, parseHexKey } from './hex';

export interface LightSettings {
  villageRadius: number;
  fireRadius: number;
  bridge: number;
  edgeDiscount: readonly number[];
}

let on = false;
let settings: LightSettings = { ...LIGHT };

/** Turns the lit land on or off. Set from `src/dev/`. */
export function setLightMode(value: boolean): void {
  on = value;
}

export function lightModeOn(): boolean {
  return on;
}

/** Replaces some of the `LIGHT` values (dev tuning); missing ones keep the config value. */
export function tuneLight(values: Partial<LightSettings>): void {
  settings = { ...LIGHT, ...values };
}

export function lightSettings(): LightSettings {
  return settings;
}

/**
 * Whether a hex is lit land: within `villageRadius` of the village or `fireRadius` of a lit watchfire, or in a
 * gap between two of these lights (at most `bridge` hexes outside the light of each). Always false while the
 * mode is off.
 */
export function inLitLand(litWatchfires: readonly string[], key: string): boolean {
  if (!on) return false;
  const hex = parseHexKey(key);
  // How far outside each light the hex lies (0 or less: inside it).
  const outside = [
    hexDistance(hex, ORIGIN) - settings.villageRadius,
    ...litWatchfires.map((fire) => hexDistance(hex, parseHexKey(fire)) - settings.fireRadius),
  ];
  if (outside.some((d) => d <= 0)) return true;
  return outside.filter((d) => d <= settings.bridge).length >= 2;
}

/** How far around a light its land can reach, gaps included: for looking up the lit hexes near it. */
export function lightReach(): number {
  return Math.max(settings.villageRadius, settings.fireRadius) + settings.bridge;
}

/**
 * The ring a fight in a hex of ring `ring` plays as, with `clearedSoFar` hexes cleared on this expedition:
 * easier right past the edge of the light while the mode is on, the hex's ring otherwise.
 */
export function playsAsRing(ring: number, clearedSoFar: number): number {
  return on ? edgeRing(ring, clearedSoFar + 1) : ring;
}

/**
 * The ring a fight plays as: `depth` is the step into the dark on this expedition (1 for the first dark
 * hex). Easier right past the edge, the real ring from the end of `edgeDiscount` on, never below 1.
 */
export function edgeRing(ring: number, depth: number, discount = settings.edgeDiscount): number {
  const off = depth >= 1 ? (discount[depth - 1] ?? 0) : 0;
  return Math.max(1, ring - off);
}
