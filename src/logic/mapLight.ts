import { hexesAround, hexKey, hexNeighbors, hexDistance, ORIGIN, parseHexKey, type Hex } from './hex';
import { lightModeOn, lightSettings } from './lightLand';
import { isLitLand, travelKind, type WorldProgress } from './worldProgress';
import type { World } from './worldgen';

/**
 * Hexes the world map shows at full brightness; every other hex is dimmed, so your next steps stand out:
 * - the hex you stand on and the hexes you can step to from it (the dark closes behind you, so the way back
 *   stays dim), the village and every lit watchfire, the latter two with the ring of hexes around them,
 * - hexes cleared on this expedition (used up and shut, they stay lit as the way you came),
 * - hexes you can teleport to (a camp from the village, the village from a camp).
 */
export function brightHexes(world: World, progress: WorldProgress): Set<string> {
  const bright = new Set<string>();
  const addWithRing = (key: string) => {
    bright.add(key);
    for (const n of hexNeighbors(parseHexKey(key))) bright.add(hexKey(n));
  };
  bright.add(progress.position);
  for (const n of hexNeighbors(parseHexKey(progress.position))) {
    if (travelKind(world, progress, n) !== 'blocked') bright.add(hexKey(n));
  }
  addWithRing(hexKey(ORIGIN));
  for (const key of progress.litWatchfires) addWithRing(key);
  for (const key of progress.expedition?.cleared ?? []) bright.add(key);
  // Lit land (prototype): the land around the village and the lit watchfires, at full brightness.
  if (lightModeOn()) {
    const reach = Math.max(lightSettings().villageRadius, lightSettings().fireRadius);
    for (const center of [hexKey(ORIGIN), ...progress.litWatchfires]) {
      for (const h of hexesAround(parseHexKey(center), reach)) {
        if (isLitLand(progress, hexKey(h))) bright.add(hexKey(h));
      }
    }
  }
  // Teleports only ever go between the village and lit watchfires.
  for (const key of [hexKey(ORIGIN), ...progress.litWatchfires]) {
    if (travelKind(world, progress, parseHexKey(key)) === 'teleport') bright.add(key);
  }
  return bright;
}

/**
 * How strongly an unexplored watchfire glows through the dark on the map, 0 to 1: full right next to the land
 * you have seen (`seen`), fainter further out, nothing beyond `range` hexes from it. So a few fires always
 * beckon just past what you know, and the endless dark beyond stays dark.
 */
export function distantGlow(fire: Hex, seen: (key: string) => boolean, range: number): number {
  for (const h of hexesAround(fire, range)) {
    if (!seen(hexKey(h))) continue;
    // hexesAround goes nearest first, so the first seen hex is the closest one.
    const d = Math.max(1, hexDistance(h, fire));
    return Math.max(0, 1 - (d - 1) / range);
  }
  return 0;
}
