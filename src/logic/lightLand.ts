// Pushing back the dark (docs/beta.md, B1), a prototype: which hexes are lit land, and how much easier a
// fight right past the edge of your light plays. Off unless the dev switch turns it on (`dev/devLight.ts`);
// with it off the map plays as before. Pure and tested.

import { LIGHT } from '../config/world';
import { type Hex, hexDistance, hexKey, hexNeighbors, ORIGIN, parseHexKey } from './hex';

export interface LightSettings {
  villageRadius: number;
  fireRadius: number;
  bridge: number;
  pocketMax: number;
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
  pocketCache = null;
}

export function lightSettings(): LightSettings {
  return settings;
}

/**
 * Whether a hex is lit land: within `villageRadius` of the village or `fireRadius` of a lit watchfire, or in a
 * gap between two of these lights: when at most `bridge` dark hexes lie between them, the hexes on the
 * straight way from one to the other are lit. Lights that already touch gain nothing. Always false while
 * the mode is off.
 */
export function inLitLand(litWatchfires: readonly string[], key: string): boolean {
  if (!on) return false;
  const hex = parseHexKey(key);
  const lights = [
    { at: ORIGIN, radius: settings.villageRadius },
    ...litWatchfires.map((fire) => ({ at: parseHexKey(fire), radius: settings.fireRadius })),
  ];
  // The lights close enough to matter, with the hex's distance to each.
  const near: { at: Hex; radius: number; d: number }[] = [];
  for (const light of lights) {
    const d = hexDistance(hex, light.at);
    if (d <= light.radius) return true;
    if (d <= light.radius + settings.bridge) near.push({ ...light, d });
  }
  for (let i = 0; i < near.length; i++) {
    for (let j = i + 1; j < near.length; j++) {
      const a = near[i];
      const b = near[j];
      const apart = hexDistance(a.at, b.at);
      const gap = apart - a.radius - b.radius - 1;
      // On the straight way between them, across a real gap that is short enough.
      if (gap > 0 && gap <= settings.bridge && a.d + b.d === apart) return true;
    }
  }
  return false;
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
 * hex). Easier right past the edge, the real ring from the end of `edgeDiscount` on. Never easier than
 * `depth` (so setting out from the village plays rings 1, 2, 3 as before) and never harder than `ring`.
 */
export function edgeRing(ring: number, depth: number, discount = settings.edgeDiscount): number {
  const off = depth >= 1 ? (discount[depth - 1] ?? 0) : 0;
  return Math.min(ring, Math.max(1, depth, ring - off));
}

/**
 * Whether a dark hex lies in a pocket cut off from the outer dark: the dark around it, found step by step
 * through hexes that are not lit, holds at most `max` hexes and is walled in by light on every side.
 */
export function inDarkPocket(
  litWatchfires: readonly string[],
  key: string,
  max = settings.pocketMax,
): boolean {
  if (!on || max <= 0 || inLitLand(litWatchfires, key)) return false;
  const seen = new Set([key]);
  const queue = [key];
  while (queue.length > 0) {
    const at = queue.shift()!;
    for (const n of hexNeighbors(parseHexKey(at))) {
      const k = hexKey(n);
      if (seen.has(k) || inLitLand(litWatchfires, k)) continue;
      seen.add(k);
      if (seen.size > max) return false;
      queue.push(k);
    }
  }
  return true;
}

let pocketCache: {
  fires: readonly string[];
  cleared: readonly string[];
  lit: Map<string, boolean>;
} | null = null;

/**
 * Lit land with the pockets you closed: lit by a light (`inLitLand`), or a hex of a dark pocket you have
 * cleared at least once (`cleared`). Remembered per list of fires and cleared hexes, as the map asks often.
 */
export function inYourLand(
  litWatchfires: readonly string[],
  cleared: readonly string[],
  key: string,
): boolean {
  if (!on) return false;
  if (inLitLand(litWatchfires, key)) return true;
  if (!pocketCache || pocketCache.fires !== litWatchfires || pocketCache.cleared !== cleared) {
    pocketCache = { fires: litWatchfires, cleared, lit: new Map() };
  }
  let lit = pocketCache.lit.get(key);
  if (lit === undefined) {
    lit = cleared.includes(key) && inDarkPocket(litWatchfires, key);
    pocketCache.lit.set(key, lit);
  }
  return lit;
}
