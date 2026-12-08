import { normalizePath, parseExpedition, type Expedition } from './expedition';
import { areNeighbors, hexDistance, hexKey, hexNeighbors, ORIGIN, parseHexKey, type Hex } from './hex';
import type { RunOutcome } from './segment';
import { inYourLand } from './lightLand';
import { classifyStep, ringOfKey, sidewaysLimit, stepAllowed } from './pathRule';
import type { World } from './worldgen';

/**
 * The player's progress on the world map. This is what gets saved; the map itself is
 * regenerated from the season seed.
 */
export interface WorldProgress {
  seasonId: number;
  generatorVersion: number;
  /** Hex key where the player currently stands */
  position: string;
  /** Hex keys the player can see (visited or next to a visited hex) */
  discovered: string[];
  /** Hex keys the player has cleared at least once */
  cleared: string[];
  /** The expedition in progress, or null while at home */
  expedition: Expedition | null;
  /** Watchfires the player has lit */
  litWatchfires: string[];
  /** Expeditions finished so far (home or fallen); fight goals are rolled anew for each one */
  expeditions: number;
}

export function createWorldProgress(seasonId: number, generatorVersion: number): WorldProgress {
  const progress: WorldProgress = {
    seasonId,
    generatorVersion,
    position: hexKey(ORIGIN),
    discovered: [hexKey(ORIGIN)],
    cleared: [hexKey(ORIGIN)],
    expedition: null,
    expeditions: 0,
    litWatchfires: [],
  };
  return reveal(progress, ORIGIN);
}

/** Adds a hex and its neighbours to the discovered list. */
function reveal(progress: WorldProgress, hex: Hex): WorldProgress {
  const discovered = new Set(progress.discovered);
  discovered.add(hexKey(hex));
  for (const n of hexNeighbors(hex)) discovered.add(hexKey(n));
  return { ...progress, discovered: [...discovered] };
}

export function isDiscovered(progress: WorldProgress, key: string): boolean {
  return progress.discovered.includes(key);
}

/** Cleared on the current expedition: empty until you return home. */
export function isUsedUp(progress: WorldProgress, key: string): boolean {
  return progress.expedition?.cleared.includes(key) ?? false;
}

export function isCleared(progress: WorldProgress, key: string): boolean {
  return progress.cleared.includes(key);
}

export type TravelKind = 'fight' | 'walk' | 'teleport' | 'blocked';

export function isAtHome(progress: WorldProgress): boolean {
  return progress.position === hexKey(ORIGIN);
}

/** Lit land (prototype, `logic/lightLand.ts`): no fights, walked through freely. False while it is off. */
export function isLitLand(progress: WorldProgress, key: string): boolean {
  return inYourLand(progress.litWatchfires, progress.cleared, key);
}

/**
 * What happens when the player taps a hex:
 * - the village next to you is walked into without a fight (going home),
 * - every other neighbour is a fight, but the dark closes behind you (logic/pathRule.ts): only hexes one
 *   ring further out can be entered, plus a few sideways steps per ring; hexes cleared on this expedition
 *   are used up and shut,
 * - from the village you can teleport to any lit watchfire, and from a lit watchfire back home.
 */
export function travelKind(
  world: World,
  progress: WorldProgress,
  target: Hex,
  sideways = sidewaysLimit(),
): TravelKind {
  const key = hexKey(target);
  const info = world.hexes.get(key);
  // The tower's gate is sealed for now: it can be seen and reached, but not entered.
  if (!info || key === progress.position || info.poi === 'tower') return 'blocked';
  const from = parseHexKey(progress.position);
  const inLight = isLitLand(progress, progress.position);
  if (areNeighbors(from, target)) {
    if (info.poi === 'village') return 'walk';
    // Lit land is walked through; from it any dark neighbour can be entered: you set out from its edge.
    if (isLitLand(progress, key)) return 'walk';
    if (inLight) return 'fight';
    if (isUsedUp(progress, key)) return 'blocked';
    const step = classifyStep(
      ringOfKey(progress.position),
      info.ring,
      progress.expedition?.sidewaysSteps ?? 0,
      sideways,
    );
    return stepAllowed(step) ? 'fight' : 'blocked';
  }
  if ((isAtHome(progress) || inLight) && isLit(progress, key)) return 'teleport';
  if (info.poi === 'village' && (isLit(progress, progress.position) || inLight)) return 'teleport';
  // From anywhere in the light: jump to any lit hex, or straight into a dark hex at the light's edge.
  if (inLight && isLitLand(progress, key)) return 'walk';
  if (inLight && launchHexFor(progress, target) !== null) return 'fight';
  return 'blocked';
}

/**
 * Setting out from the light into a dark hex that is not next to you (prototype): the lit hex next to it you
 * set out from, nearest to where you stand. Null when the hex is lit itself or has no lit neighbour.
 */
export function launchHexFor(progress: WorldProgress, target: Hex): Hex | null {
  if (isLitLand(progress, hexKey(target))) return null;
  const at = parseHexKey(progress.position);
  let best: Hex | null = null;
  for (const n of hexNeighbors(target)) {
    if (!isLitLand(progress, hexKey(n))) continue;
    if (!best || hexDistance(n, at) < hexDistance(best, at)) best = n;
  }
  return best;
}

/**
 * Why a neighbouring hex cannot be entered: it lies behind you, all sideways steps of this ring are used,
 * or it is used up. Null when the hex is not a neighbour or can be entered.
 */
export function blockedBecause(
  world: World,
  progress: WorldProgress,
  target: Hex,
  sideways = sidewaysLimit(),
): 'behind' | 'spent' | 'used' | null {
  const info = world.hexes.get(hexKey(target));
  if (!info || info.poi === 'village' || !areNeighbors(parseHexKey(progress.position), target)) return null;
  if (travelKind(world, progress, target, sideways) !== 'blocked' || info.poi === 'tower') return null;
  if (isUsedUp(progress, hexKey(target))) return 'used';
  return classifyStep(
    ringOfKey(progress.position),
    info.ring,
    progress.expedition?.sidewaysSteps ?? 0,
    sideways,
  ) === 'spent'
    ? 'spent'
    : 'behind';
}

/**
 * No step to take from here: every neighbour is behind you, shut or sealed (the map's edge, the tower's
 * gate). Going home is then free, so nobody gets stuck.
 */
export function isDeadEnd(world: World, progress: WorldProgress, sideways = sidewaysLimit()): boolean {
  if (isAtHome(progress) || isLitLand(progress, progress.position)) return false;
  return !hexNeighbors(parseHexKey(progress.position)).some(
    (n) => travelKind(world, progress, n, sideways) === 'fight',
  );
}

/** Lights a watchfire: it stays lit, and every hex within `radius` is revealed. */
export function lightWatchfire(progress: WorldProgress, key: string, radius: number): WorldProgress {
  if (progress.litWatchfires.includes(key)) return progress;
  const center = parseHexKey(key);
  const discovered = new Set(progress.discovered);
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) {
      discovered.add(hexKey({ q: center.q + q, r: center.r + r }));
    }
  }
  return { ...progress, discovered: [...discovered], litWatchfires: [...progress.litWatchfires, key] };
}

export function isLit(progress: WorldProgress, key: string): boolean {
  return progress.litWatchfires.includes(key);
}

export function walkTo(progress: WorldProgress, target: Hex): WorldProgress {
  return reveal({ ...progress, position: hexKey(target) }, target);
}

/** Applies the result of a fight in `target`: cleared moves you there, falling sends you home. */
export function applyFightResult(progress: WorldProgress, target: Hex, outcome: RunOutcome): WorldProgress {
  // Fallen or fled: back in the village, and the hex stays as it was.
  if (outcome !== 'cleared') return { ...progress, position: hexKey(ORIGIN) };
  const key = hexKey(target);
  const cleared = progress.cleared.includes(key) ? progress.cleared : [...progress.cleared, key];
  return reveal({ ...progress, position: key, cleared }, target);
}

/**
 * Going home without a Phoenix Feather: from the village's neighbours and from a lit watchfire. Anywhere
 * else it takes a feather.
 */
export function homeIsFree(progress: WorldProgress): boolean {
  const pos = parseHexKey(progress.position);
  return (
    isAtHome(progress) ||
    areNeighbors(pos, ORIGIN) ||
    isLit(progress, progress.position) ||
    isLitLand(progress, progress.position)
  );
}

/** Validates loaded data; returns null when it is unusable. */
export function parseWorldProgress(raw: unknown): WorldProgress | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<WorldProgress>;
  const isKeyList = (v: unknown): v is string[] => Array.isArray(v) && v.every((k) => typeof k === 'string');
  if (
    typeof d.seasonId !== 'number' ||
    typeof d.generatorVersion !== 'number' ||
    typeof d.position !== 'string' ||
    !isKeyList(d.discovered) ||
    !isKeyList(d.cleared)
  ) {
    return null;
  }
  const expedition = parseExpedition(d.expedition);
  return {
    seasonId: d.seasonId,
    generatorVersion: d.generatorVersion,
    position: d.position,
    discovered: d.discovered,
    cleared: d.cleared,
    // Added later: default when missing.
    expedition: expedition
      ? { ...expedition, path: normalizePath(expedition.path, expedition.startedFrom, d.position) }
      : null,
    litWatchfires: isKeyList(d.litWatchfires) ? d.litWatchfires : [],
    expeditions:
      typeof d.expeditions === 'number' && Number.isFinite(d.expeditions)
        ? Math.max(0, Math.floor(d.expeditions))
        : 0,
  };
}
