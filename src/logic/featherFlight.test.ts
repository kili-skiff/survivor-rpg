import { describe, expect, it } from 'vitest';
import { FEATHER_FLIGHT } from '../config/balance';
import type { ExpeditionBuild } from './expedition';
import { breaksFeather, canFleeWithFeather, featherAfterHit, finishFight } from './journey';
import { emptySave, type SaveData } from './save';
import { createStartLoadout } from './stats';
import { generateWorld } from './worldgen';
import { hexKey, ORIGIN } from './hex';

const world = generateWorld('feather-test', 1, 8);
const build: ExpeditionBuild = { level: 3, xp: 0, hp: 40, loadout: createStartLoadout('bolt') };

/** A save out on an expedition: one hex cleared, a herb carried, two feathers in the bag. */
function outThere(): SaveData {
  const first = finishFight(emptySave(), world, { q: 1, r: 0 }, 'cleared', build, { herb: 2 }).save;
  return { ...first, feathers: 2 };
}

describe('a Phoenix Feather in the middle of a fight', () => {
  it('can only be burnt on an expedition with a feather in the bag', () => {
    expect(canFleeWithFeather({ ...emptySave(), feathers: 1 }, true)).toBe(true);
    expect(canFleeWithFeather({ ...emptySave(), feathers: 0 }, true)).toBe(false);
    expect(canFleeWithFeather({ ...emptySave(), feathers: 2 }, false)).toBe(false);
  });

  it('uses one feather, ends the expedition at home and keeps all loot, this fight included', () => {
    const before = outThere();
    const { save, report } = finishFight(before, world, { q: 2, r: 0 }, 'fled', build, { herb: 1, root: 1 });
    expect(save.feathers).toBe(1);
    expect(save.world.expedition).toBeNull();
    expect(save.world.position).toBe(hexKey(ORIGIN));
    expect(save.stash.herb).toBe((before.stash.herb ?? 0) + 3);
    expect(save.stash.root).toBe((before.stash.root ?? 0) + 1);
    expect(report.outcome).toBe('fled');
    expect(report.lootLost).toEqual({});
    expect(save.world.expeditions).toBe(before.world.expeditions + 1);
  });

  it('does not clear the hex it was burnt in', () => {
    const { save } = finishFight(outThere(), world, { q: 2, r: 0 }, 'fled', build, {});
    expect(save.world.cleared).not.toContain(hexKey({ q: 2, r: 0 }));
    expect(save.world.cleared).toContain(hexKey({ q: 1, r: 0 }));
  });

  it('breaks off when you move, not for a slight touch of the stick', () => {
    const t = FEATHER_FLIGHT.cancelMove;
    expect(breaksFeather(0, 0, t)).toBe(false);
    expect(breaksFeather(0.1, 0.1, t)).toBe(false);
    expect(breaksFeather(1, 0, t)).toBe(true);
  });

  it('a hit throws the burn back by the setback, never below the start', () => {
    // Burning since 1000, now at 2500: 1.5 s done, a hit leaves 1 s.
    expect(featherAfterHit(1000, 2500, 500)).toBe(1500);
    // Only 0.2 s done: back to the start, not before it.
    expect(featherAfterHit(1000, 1200, 500)).toBe(1200);
  });
});
