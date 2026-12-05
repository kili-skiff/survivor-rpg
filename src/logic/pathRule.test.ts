import { afterEach, describe, expect, it } from 'vitest';
import { finishFight, goHome, homeWay } from './journey';
import { startExpedition, parseExpedition } from './expedition';
import { hexKey, hexNeighbors, ORIGIN, type Hex } from './hex';
import { brightHexes } from './mapLight';
import {
  classifyStep,
  overrideSidewaysLimit,
  ringOfKey,
  sidewaysAfter,
  sidewaysLimit,
  stepAllowed,
} from './pathRule';
import { emptySave, migrate, SAVE_VERSION, type SaveData } from './save';
import { createStartLoadout } from './stats';
import { blockedBecause, isDeadEnd, lightWatchfire, travelKind, walkTo } from './worldProgress';
import { allHexes, generateWorld } from './worldgen';

const world = generateWorld('path-rule-test', 1, 8);
const build = { level: 3, xp: 0, hp: 40, loadout: createStartLoadout('bolt') };

afterEach(() => overrideSidewaysLimit(null));

/** The neighbours of `hex`, sorted into one ring further out, the same ring and one ring further in. */
function around(hex: Hex) {
  const ring = ringOfKey(hexKey(hex));
  const all = hexNeighbors(hex).filter((n) => world.hexes.has(hexKey(n)));
  return {
    out: all.filter((n) => ringOfKey(hexKey(n)) > ring),
    side: all.filter((n) => ringOfKey(hexKey(n)) === ring),
    behind: all.filter((n) => ringOfKey(hexKey(n)) < ring),
  };
}

/** Wins the fight in `hex` from where the player stands and returns the new save. */
function win(save: SaveData, hex: Hex): SaveData {
  return finishFight(save, world, hex, 'cleared', build, {}).save;
}

describe('the step rule', () => {
  it('allows outward, shuts the way back and spends sideways steps', () => {
    expect(classifyStep(2, 3, 0, 0)).toBe('outward');
    expect(classifyStep(2, 1, 0, 3)).toBe('behind');
    expect(classifyStep(2, 2, 0, 0)).toBe('spent');
    expect(classifyStep(2, 2, 1, 2)).toBe('sideways');
    expect(classifyStep(2, 2, 2, 2)).toBe('spent');
    expect(stepAllowed('outward') && stepAllowed('sideways')).toBe(true);
    expect(stepAllowed('behind') || stepAllowed('spent')).toBe(false);
  });

  it('counts sideways steps per ring and starts again one ring further out', () => {
    expect(sidewaysAfter(2, 2, 0)).toBe(1);
    expect(sidewaysAfter(2, 2, 1)).toBe(2);
    expect(sidewaysAfter(2, 3, 2)).toBe(0);
  });

  it('starts pure outward and can be overridden for tests', () => {
    expect(sidewaysLimit()).toBe(0);
    overrideSidewaysLimit(2);
    expect(sidewaysLimit()).toBe(2);
  });
});

describe('travelKind with the dark closing behind you', () => {
  it('lets you fight in every hex around the village at the start', () => {
    for (const n of hexNeighbors(ORIGIN)) expect(travelKind(world, emptySave().world, n)).toBe('fight');
  });

  it('allows only hexes one ring further out, with no sideways steps', () => {
    const first = hexNeighbors(ORIGIN)[0];
    const save = win(emptySave(), first);
    const { out, side, behind } = around(first);
    expect(out.length).toBeGreaterThan(0);
    for (const n of out) expect(travelKind(world, save.world, n)).toBe('fight');
    for (const n of side) expect(travelKind(world, save.world, n)).toBe('blocked');
    for (const n of behind) {
      // Behind you is the village (home) or shut.
      expect(travelKind(world, save.world, n)).toBe(hexKey(n) === hexKey(ORIGIN) ? 'walk' : 'blocked');
    }
    expect(blockedBecause(world, save.world, side[0])).toBe('spent');
  });

  it('explains why a hex behind you is shut, and a used-up hex too', () => {
    const first = hexNeighbors(ORIGIN)[0];
    const second = around(first).out[0];
    const save = win(win(emptySave(), first), second);
    expect(travelKind(world, save.world, first)).toBe('blocked');
    expect(blockedBecause(world, save.world, first)).toBe('used');
  });

  it('allows the configured number of sideways steps in a ring, then shuts the ring', () => {
    overrideSidewaysLimit(1);
    const first = hexNeighbors(ORIGIN)[0];
    let save = win(emptySave(), first);
    const side = around(first).side;
    expect(travelKind(world, save.world, side[0])).toBe('fight');
    save = win(save, side[0]);
    expect(save.world.expedition?.sidewaysSteps).toBe(1);
    // The new hex has only one sideways step left in this ring, and none is left.
    for (const n of around(side[0]).side) {
      if (hexKey(n) !== hexKey(first)) expect(travelKind(world, save.world, n)).toBe('blocked');
    }
    // A step further out opens a fresh count.
    const out = around(side[0]).out[0];
    save = win(save, out);
    expect(save.world.expedition?.sidewaysSteps).toBe(0);
  });

  it('keeps the way home from a lit watchfire and the teleports', () => {
    const fireHex = world.hexes.get(world.roadFire!)!;
    const lit = lightWatchfire(walkTo(emptySave().world, fireHex.hex), fireHex.key, 1);
    expect(travelKind(world, { ...lit, position: '0,0' }, fireHex.hex)).toBe('teleport');
    expect(travelKind(world, lit, hexNeighbors(fireHex.hex)[0])).not.toBe('teleport');
  });

  it('applies to every hex alike, watchfire hexes included', () => {
    const fireHex = world.hexes.get(world.roadFire!)!;
    const inner = hexNeighbors(fireHex.hex).find((n) => ringOfKey(hexKey(n)) < fireHex.ring)!;
    const save = {
      ...emptySave(),
      world: { ...walkTo(emptySave().world, inner), expedition: startExpedition(hexKey(inner)) },
    };
    // From a hex one ring in, the fire's hex is one ring further out.
    expect(travelKind(world, save.world, fireHex.hex)).toBe('fight');
    const from = { ...save, world: walkTo(save.world, fireHex.hex) };
    expect(blockedBecause(world, from.world, inner)).toBe('behind');
  });
});

describe('a dead end', () => {
  it('has no step left and makes the way home free, without a Phoenix Feather', () => {
    const rim = [...allHexes(world)].find(
      (h) => h.ring === Math.max(...[...allHexes(world)].map((x) => x.ring)),
    )!;
    const progress = { ...walkTo(emptySave().world, rim.hex), expedition: startExpedition(rim.key) };
    expect(isDeadEnd(world, progress)).toBe(true);
    const save = { ...emptySave(), world: progress, feathers: 0 };
    expect(homeWay(save)).toBe('none');
    expect(homeWay(save, true)).toBe('free');
    expect(goHome(save, true)?.world.position).toBe(hexKey(ORIGIN));
    expect(goHome(save)).toBeNull();
  });

  it('is not a dead end where there is a way out, or at home', () => {
    const first = hexNeighbors(ORIGIN)[0];
    const progress = { ...walkTo(emptySave().world, first), expedition: startExpedition(hexKey(first)) };
    expect(isDeadEnd(world, progress)).toBe(false);
    expect(isDeadEnd(world, emptySave().world)).toBe(false);
  });
});

describe('the map light', () => {
  it('lights the way ahead and not the way back', () => {
    // Not onto a watchfire: lit, it would light the ring around it.
    const first = hexNeighbors(ORIGIN)[0];
    const second = around(first).out.find((h) => world.hexes.get(hexKey(h))?.poi !== 'watchfire')!;
    const save = win(win(emptySave(), first), second);
    const bright = brightHexes(world, save.world);
    for (const n of around(second).out) expect(bright.has(hexKey(n))).toBe(true);
    for (const n of around(second).side) expect(bright.has(hexKey(n))).toBe(false);
  });
});

describe('saves', () => {
  it('takes the sideways count of an expedition, and defaults to 0 in older saves', () => {
    expect(parseExpedition({ ...startExpedition('1,0'), sidewaysSteps: 2 })?.sidewaysSteps).toBe(2);
    const old: Record<string, unknown> = { ...startExpedition('1,0') };
    delete old.sidewaysSteps;
    expect(parseExpedition(old)?.sidewaysSteps).toBe(0);
    const save = migrate({ ...emptySave(), version: 19 });
    expect(save.version).toBe(SAVE_VERSION);
  });
});
