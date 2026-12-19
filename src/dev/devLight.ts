// Dev: the lit land prototype (docs/beta.md, B1, `logic/lightLand.ts`): turns it on and off and tries other
// values for the village's and a watchfire's light and the easier fights at the edge, without a rebuild. Kept per device under
// its own key, not in the save. Every call from a scene is marked `// DEV:`.

import { LIGHT } from '../config/world';
import { lightModeOn, lightSettings, setLightMode, tuneLight } from '../logic/lightLand';
import { isDevMode } from './devMode';

const KEY = 'nightwatch-dev-light';
/** Watchfire light radii the switch cycles through. */
export const FIRE_RADII = [1, 2, 3] as const;
/** How many rings easier the first dark hex plays; each later step one ring less. 0 = no easing. */
export const EDGE_EASINGS = [0, 1, 2, 3, 4] as const;
/** Gaps between two lights that close, in hexes. */
export const BRIDGES = [0, 1, 2, 3] as const;
/** Largest dark pocket that stays lit once cleared; 0 = off. */
export const POCKETS = [0, 12] as const;

/** Village light radii the light switch cycles through while on. */
export const VILLAGE_RADII = [0, 1] as const;

interface Stored {
  on: boolean;
  village: number;
  fireRadius: number;
  edge: number;
  bridge: number;
  pockets: number;
}

/** The easing list for a start value: 3 gives [3, 2, 1]. */
export function easingFor(start: number): number[] {
  const out: number[] = [];
  for (let n = start; n > 0; n--) out.push(n);
  return out;
}

/** The current first easing step (0 when there is none). */
export function edgeStart(): number {
  return lightSettings().edgeDiscount[0] ?? 0;
}

function apply(stored: Stored): void {
  setLightMode(stored.on);
  tuneLight({
    villageRadius: stored.village,
    fireRadius: stored.fireRadius,
    bridge: stored.bridge,
    pocketMax: stored.pockets,
    edgeDiscount: easingFor(stored.edge),
  });
}

function current(): Stored {
  return {
    on: lightModeOn(),
    village: lightSettings().villageRadius,
    fireRadius: lightSettings().fireRadius,
    edge: edgeStart(),
    bridge: lightSettings().bridge,
    pockets: lightSettings().pocketMax,
  };
}

function store(stored: Stored): void {
  apply(stored);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // Not saved; it still applies until the page is closed.
  }
}

/** Reads the saved choice and applies it. Call when the world map or a fight opens. */
export function loadLightDev(): void {
  if (!isDevMode()) return;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return;
    const d = JSON.parse(raw) as Partial<Stored>;
    apply({
      on: d.on === true,
      village: typeof d.village === 'number' ? d.village : LIGHT.villageRadius,
      fireRadius: typeof d.fireRadius === 'number' ? d.fireRadius : LIGHT.fireRadius,
      edge: typeof d.edge === 'number' ? d.edge : (LIGHT.edgeDiscount[0] ?? 0),
      bridge: typeof d.bridge === 'number' ? d.bridge : LIGHT.bridge,
      pockets: typeof d.pockets === 'number' ? d.pockets : LIGHT.pocketMax,
    });
  } catch {
    // No storage or a broken value: the config stays.
  }
}

/** Cycles off, on with the village lighting r0, on with r1, off again. */
export function toggleLightDev(): void {
  const now = current();
  if (!now.on) {
    store({ ...now, on: true, village: VILLAGE_RADII[0] });
    return;
  }
  const at = VILLAGE_RADII.indexOf(now.village as (typeof VILLAGE_RADII)[number]);
  if (at >= 0 && at < VILLAGE_RADII.length - 1) store({ ...now, village: VILLAGE_RADII[at + 1] });
  else store({ ...now, on: false });
}

export function cycleFireRadiusDev(): void {
  const now = current();
  const at = FIRE_RADII.indexOf(now.fireRadius as (typeof FIRE_RADII)[number]);
  store({ ...now, fireRadius: FIRE_RADII[(at + 1) % FIRE_RADII.length] });
}

export function cycleEdgeDev(): void {
  const now = current();
  const at = EDGE_EASINGS.indexOf(now.edge as (typeof EDGE_EASINGS)[number]);
  store({ ...now, edge: EDGE_EASINGS[(at + 1) % EDGE_EASINGS.length] });
}

export function cycleBridgeDev(): void {
  const now = current();
  const at = BRIDGES.indexOf(now.bridge as (typeof BRIDGES)[number]);
  store({ ...now, bridge: BRIDGES[(at + 1) % BRIDGES.length] });
}

export function cyclePocketsDev(): void {
  const now = current();
  store({ ...now, pockets: now.pockets > 0 ? 0 : LIGHT.pocketMax || POCKETS[1] });
}

/** Back to the `LIGHT` values, with the lit land on. */
export function resetLightDev(): void {
  store({
    on: true,
    village: LIGHT.villageRadius,
    fireRadius: LIGHT.fireRadius,
    edge: LIGHT.edgeDiscount[0] ?? 0,
    bridge: LIGHT.bridge,
    pockets: LIGHT.pocketMax,
  });
}

/** Whether every value is the `LIGHT` one and the lit land is on. */
export function lightDevIsDefault(): boolean {
  const now = current();
  return (
    now.on &&
    now.village === LIGHT.villageRadius &&
    now.fireRadius === LIGHT.fireRadius &&
    now.edge === (LIGHT.edgeDiscount[0] ?? 0) &&
    now.bridge === LIGHT.bridge &&
    now.pockets === LIGHT.pocketMax
  );
}
