import { describe, expect, it } from 'vitest';
import { EMBER_KEY, PHOENIX_FEATHER } from '../config/merchant';
import { FIRE_QUEST } from '../config/quests';
import { SEASON } from '../config/world';
import { hexKey, hexNeighbors, parseHexKey } from './hex';
import {
  acceptFireGifts,
  acceptFireQuest,
  acceptTowerQuest,
  claimFireReward,
  completeFireQuest,
  nearestWatchfire,
  freshQuests,
  parseQuests,
  questGoals,
  questMarked,
  questRevealed,
  questsAfterMove,
  questsOnArrival,
  toggleTracking,
} from './quests';
import { emptySave, migrate } from './save';
import { allHexes, generateWorld } from './worldgen';
import { travelKind, walkTo } from './worldProgress';

const world = generateWorld('quest-test', SEASON.generatorVersion, 8);
const progress = emptySave().world;

describe('tower quest', () => {
  it('is offered after the first return home and accepted at the elder', () => {
    const q = questsOnArrival(freshQuests());
    expect(q.tower).toBe('offered');
    expect(questsOnArrival({ ...q, tower: 'done' }).tower).toBe('done');
    expect(acceptTowerQuest(freshQuests()).tower).toBe('none');
    expect(acceptTowerQuest(q).tower).toBe('active');
  });

  it('reveals and marks the tower', () => {
    const active = acceptTowerQuest(questsOnArrival(freshQuests()));
    expect(questRevealed(freshQuests(), world, progress)).toEqual([]);
    expect(questRevealed(active, world, progress)).toEqual([world.tower]);
    expect(questMarked(active, world, progress)).toEqual([world.tower]);
  });

  it('can switch the map marks off and on', () => {
    const active = acceptTowerQuest(questsOnArrival(freshQuests()));
    const off = toggleTracking(active);
    expect(off.tracked).toBe(false);
    expect(questMarked(off, world, progress)).toEqual([]);
    expect(questGoals(off, world, progress)).toEqual([world.tower]);
    // Revealed hexes stay visible either way.
    expect(questRevealed(off, world, progress)).toEqual([world.tower]);
    expect(toggleTracking(off).tracked).toBe(true);
  });

  it('is done when standing next to the tower, whose gate stays sealed', () => {
    const active = acceptTowerQuest(questsOnArrival(freshQuests()));
    const tower = parseHexKey(world.tower);
    const next = hexNeighbors(tower).find((n) => world.hexes.has(hexKey(n)))!;
    const there = walkTo(progress, next);
    expect(travelKind(world, there, tower)).toBe('blocked');
    expect(questsAfterMove(active, world, progress).tower).toBe('active');
    const done = questsAfterMove(active, world, there);
    expect(done.tower).toBe('done');
    expect(questMarked(done, world, there)).toEqual([]);
    expect(questRevealed(done, world, progress)).toContain(world.tower);
  });

  it('is saved and survives broken data', () => {
    expect(parseQuests(null)).toEqual(freshQuests());
    expect(parseQuests({ tower: 'weird' })).toEqual(freshQuests());
    const save = {
      ...emptySave(),
      quests: { fire: 'done' as const, tower: 'active' as const, tracked: false },
    };
    expect(migrate(JSON.parse(JSON.stringify(save))).quests).toEqual(save.quests);
    expect(migrate({ version: 6 }).quests).toEqual(freshQuests());
  });
});

describe('watchfire quest', () => {
  const lit = (key: string) => ({ ...progress, litWatchfires: [key] });

  it('is offered on a fresh start and accepted with the lantern', () => {
    expect(freshQuests().fire).toBe('offered');
    expect(acceptFireQuest(freshQuests()).fire).toBe('active');
    expect(acceptFireQuest({ ...freshQuests(), fire: 'done' }).fire).toBe('done');
  });

  it('points at the watchfire closest to the village', () => {
    const key = nearestWatchfire(world, progress)!;
    const fires = [...allHexes(world)].filter((h) => h.poi === 'watchfire');
    expect(fires.length).toBeGreaterThan(0);
    const ring = Math.min(...fires.map((h) => h.ring));
    expect(world.hexes.get(key)!.ring).toBe(ring);
    // Once lit, the next closest one is meant.
    expect(nearestWatchfire(world, lit(key))).not.toBe(key);
  });

  it('shows the goal on the map only while the quest is active', () => {
    const key = nearestWatchfire(world, progress)!;
    const active = acceptFireQuest(freshQuests());
    expect(questMarked(freshQuests(), world, progress)).toEqual([]);
    expect(questMarked(active, world, progress)).toEqual([key]);
    expect(questRevealed(active, world, progress)).toEqual([key]);
    expect(questMarked({ ...active, fire: 'done' }, world, progress)).toEqual([]);
  });

  it('is ready to hand in once the first watchfire is lit', () => {
    const active = acceptFireQuest(freshQuests());
    expect(completeFireQuest(active, false)).toBe(active);
    const ready = completeFireQuest(active, true);
    expect(ready.fire).toBe('ready');
    expect(completeFireQuest(ready, true)).toBe(ready);
    expect(completeFireQuest(freshQuests(), true).fire).toBe('offered');
    // Ready: no goal on the map any more.
    expect(questMarked(ready, world, progress)).toEqual([]);
  });

  it('pays its embers once, when handed in at the elder', () => {
    const ready = { ...emptySave(), quests: { ...freshQuests(), fire: 'ready' as const } };
    const claimed = claimFireReward(ready)!;
    expect(claimed.quests.fire).toBe('done');
    expect(claimed.stash[EMBER_KEY]).toBe(FIRE_QUEST.rewardEmbers);
    expect(claimFireReward(claimed)).toBeNull();
    expect(claimFireReward(emptySave())).toBeNull();
  });

  it('gives a Phoenix Feather with the lantern, once and never past what you can carry', () => {
    const first = acceptFireGifts(emptySave());
    expect(first.quests.fire).toBe('active');
    expect(first.feathers).toBe(FIRE_QUEST.giftFeathers);
    expect(acceptFireGifts(first)).toBe(first);
    const full = acceptFireGifts({ ...emptySave(), feathers: PHOENIX_FEATHER.max });
    expect(full.feathers).toBe(PHOENIX_FEATHER.max);
  });

  it('keeps a ready quest in the save', () => {
    expect(parseQuests({ fire: 'ready', tower: 'none' }).fire).toBe('ready');
  });

  it('is skipped by saves that are already further along', () => {
    expect(parseQuests({ tower: 'active' }).fire).toBe('done');
    expect(parseQuests({ tower: 'none' }).fire).toBe('offered');
    expect(parseQuests({ fire: 'active', tower: 'none' }).fire).toBe('active');
  });
});
