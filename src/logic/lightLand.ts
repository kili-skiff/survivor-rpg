// Pushing back the dark (docs/beta.md, B1), a prototype: which hexes are lit land, and how much easier a
// fight right past the edge of your light plays. Off unless the dev switch turns it on (`dev/devLight.ts`);
// with it off the map plays as before. Pure and tested.

import { LIGHT } from '../config/world';
import { hexDistance, ORIGIN, parseHexKey } from './hex';

export interface LightSettings {
  villageRadius: number;
  fireRadius: number;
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
 * Whether a hex is lit land: within `villageRadius` of the village or `fireRadius` of a lit watchfire. Always
 * false while the mode is off.
 */
export function inLitLand(litWatchfires: readonly string[], key: string): boolean {
  if (!on) return false;
  const hex = parseHexKey(key);
  if (hexDistance(hex, ORIGIN) <= settings.villageRadius) return true;
  return litWatchfires.some((fire) => hexDistance(hex, parseHexKey(fire)) <= settings.fireRadius);
}

/**
 * The ring a fight plays as: `depth` is the step into the dark on this expedition (1 for the first dark
 * hex). Easier right past the edge, the real ring from the end of `edgeDiscount` on, never below 1.
 */
export function edgeRing(ring: number, depth: number, discount = settings.edgeDiscount): number {
  const off = depth >= 1 ? (discount[depth - 1] ?? 0) : 0;
  return Math.max(1, ring - off);
}
