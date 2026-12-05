import { hexKey, hexNeighbors, ORIGIN, parseHexKey } from './hex';
import { travelKind, type WorldProgress } from './worldProgress';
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
  // Teleports only ever go between the village and lit watchfires.
  for (const key of [hexKey(ORIGIN), ...progress.litWatchfires]) {
    if (travelKind(world, progress, parseHexKey(key)) === 'teleport') bright.add(key);
  }
  return bright;
}
