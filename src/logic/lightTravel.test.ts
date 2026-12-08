import { afterEach, describe, expect, it } from 'vitest';
import { finishFight, teleport, walkInLight } from './journey';
import { hexDistance, hexesAround, hexKey, hexNeighbors, ORIGIN, parseHexKey, type Hex } from './hex';
import { setLightMode, tuneLight } from './lightLand';
import { brightHexes } from './mapLight';
import { emptySave, type SaveData } from './save';
import { createStartLoadout } from './stats';
import { homeIsFree, isDeadEnd, isLitLand, launchHexFor, travelKind, walkTo } from './worldProgress';
import { allHexes, generateWorld } from './worldgen';

const world = generateWorld('light-test', 1, 8);
const build = { level: 3, xp: 0, hp: 40, loadout: createStartLoadout('bolt') };

afterEach(() => {
  setLightMode(false);
  tuneLight({});
});

function lightOn(): void {
  setLightMode(true);
  tuneLight({ villageRadius: 1, fireRadius: 2 });
}

/** A save standing on `hex`, with the given watchfires lit. */
function standingOn(hex: Hex, fires: string[] = []): SaveData {
  const save = emptySave();
  return { ...save, world: { ...walkTo(save.world, hex), litWatchfires: fires } };
}

const fire = allHexes(world, 8).find((h) => h.poi === 'watchfire' && h.ring >= 4)!;

describe('lit land', () => {
  it('walks through lit land without a fight', () => {
    lightOn();
    const save = emptySave();
    for (const n of hexNeighbors(ORIGIN)) expect(travelKind(world, save.world, n)).toBe('walk');
  });

  it('sets out into any dark neighbour from the edge of the light, also further in', () => {
    lightOn();
    const edge = { q: 1, r: 0 };
    const save = standingOn(edge);
    const dark = hexNeighbors(edge).filter((n) => !isLitLand(save.world, hexKey(n)));
    expect(dark.length).toBeGreaterThan(0);
    for (const n of dark) expect(travelKind(world, save.world, n)).toBe('fight');
  });

  it('lights the land around a lit watchfire and makes going home free there', () => {
    lightOn();
    const near = hexNeighbors(fire.hex)[0];
    const save = standingOn(near, [fire.key]);
    expect(isLitLand(save.world, hexKey(near))).toBe(true);
    expect(homeIsFree(save.world)).toBe(true);
    expect(isDeadEnd(world, save.world)).toBe(false);
    expect(brightHexes(world, save.world).has(hexKey(near))).toBe(true);
  });

  it('teleports between lit land and the watchfires', () => {
    lightOn();
    const save = standingOn({ q: 1, r: 0 }, [fire.key]);
    expect(travelKind(world, save.world, fire.hex)).toBe('teleport');
  });

  it('starts the expedition with the first fight past the edge, not at the fire', () => {
    lightOn();
    const atFire = teleport(standingOn(ORIGIN, [fire.key]), fire.hex);
    expect(atFire.world.expedition).toBeNull();
    const dark = hexesAround(fire.hex, 3).find((h) => hexDistance(h, fire.hex) === 3)!;
    const edge = hexNeighbors(dark).find((n) => hexDistance(n, fire.hex) === 2)!;
    const start = standingOn(edge, [fire.key]);
    const { save } = finishFight(start, world, dark, 'cleared', build, {});
    expect(save.world.expedition?.startedFrom).toBe(hexKey(edge));
    expect(parseHexKey(save.world.position)).toEqual(dark);
  });

  it('ends the expedition when walking back into the light, keeping its loot', () => {
    lightOn();
    const edge = { q: 1, r: 0 };
    const dark = hexNeighbors(edge).find((n) => hexDistance(n, ORIGIN) === 2)!;
    const { save } = finishFight(standingOn(edge), world, dark, 'cleared', build, { moonbloom: 2 });
    expect(travelKind(world, save.world, edge)).toBe('walk');
    const back = walkInLight(save, edge);
    expect(back.world.expedition).toBeNull();
    expect(back.stash.moonbloom).toBe(2);
    expect(back.world.position).toBe(hexKey(edge));
  });

  it('jumps to any lit hex and straight into any dark hex at the edge from anywhere in the light', () => {
    lightOn();
    const save = standingOn(ORIGIN, [fire.key]);
    const farLit = hexNeighbors(fire.hex)[0];
    expect(travelKind(world, save.world, farLit)).toBe('walk');
    const edgeDark = hexesAround(fire.hex, 3).find(
      (h) => hexDistance(h, fire.hex) === 3 && !isLitLand(save.world, hexKey(h)),
    )!;
    expect(travelKind(world, save.world, edgeDark)).toBe('fight');
    const launch = launchHexFor(save.world, edgeDark)!;
    expect(isLitLand(save.world, hexKey(launch))).toBe(true);
    expect(hexDistance(launch, edgeDark)).toBe(1);
  });

  it('does not jump into the dark from the dark', () => {
    lightOn();
    const edge = { q: 1, r: 0 };
    const dark = hexNeighbors(edge).find((n) => hexDistance(n, ORIGIN) === 2)!;
    const { save } = finishFight(standingOn(edge), world, dark, 'cleared', build, {});
    const far = hexesAround(ORIGIN, 2).find((h) => hexDistance(h, dark) > 1 && hexDistance(h, ORIGIN) === 2)!;
    expect(travelKind(world, save.world, far)).toBe('blocked');
  });

  it('changes nothing while the mode is off', () => {
    const save = emptySave();
    for (const n of hexNeighbors(ORIGIN)) expect(travelKind(world, save.world, n)).toBe('fight');
  });
});
