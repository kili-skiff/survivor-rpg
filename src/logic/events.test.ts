import { describe, expect, it } from 'vitest';
import { EVENT_HEXES, EVENT_RULES, EVENTS } from '../config/events';
import { SEASON } from '../config/world';
import { ambushSize, eventCard, eventForHex, isEventHex, pickEvent } from './events';
import { goalCounter, goalProgress } from './goals';
import { hexKey, hexNeighbors } from './hex';
import { embersPerDrop } from './merchant';
import { allHexes, generateWorld, segmentForHex } from './worldgen';

const world = generateWorld('events-test', 1, 20);
const hexes = allHexes(world);

describe('event hexes', () => {
  it('cover about their share of the open land, never next to each other', () => {
    const open = hexes.filter((h) => h.poi === null && h.ring >= EVENT_HEXES.minRing);
    for (let expedition = 0; expedition < 4; expedition++) {
      const events = open.filter((h) => isEventHex(world, h, expedition, 'seed'));
      const share = events.length / open.length;
      expect(share).toBeGreaterThan(EVENT_HEXES.share * 0.6);
      expect(share).toBeLessThan(EVENT_HEXES.share * 1.2);
      const keys = new Set(events.map((h) => h.key));
      for (const h of events) for (const n of hexNeighbors(h.hex)) expect(keys.has(hexKey(n))).toBe(false);
    }
  });

  it('never sit on a place, near home, and move with every expedition', () => {
    const at = (expedition: number) =>
      new Set(hexes.filter((h) => isEventHex(world, h, expedition, 'seed')).map((h) => h.key));
    for (const key of at(0)) {
      const h = world.hexes.get(key)!;
      expect(h.poi).toBeNull();
      expect(h.ring).toBeGreaterThanOrEqual(EVENT_HEXES.minRing);
    }
    const a = at(0);
    const b = at(1);
    const same = [...a].filter((k) => b.has(k)).length;
    expect(same).toBeLessThan(a.size / 2);
    // The same expedition always gives the same hexes.
    expect(at(0)).toEqual(a);
  });

  it('pick only events that fit the ring', () => {
    for (let i = 0; i < 50; i++) {
      expect(EVENTS[pickEvent(2, i / 50)].minRing).toBeLessThanOrEqual(2);
    }
    const far = new Set(Array.from({ length: 50 }, (_, i) => pickEvent(10, i / 50)));
    expect(far.size).toBe(Object.keys(EVENTS).length);
  });

  it('turn the fight into an event: no reward, no herbs, a quiet goal', () => {
    const h = hexes.find((x) => eventForHex(world, x, 0, SEASON.seed) && x.herbs)!;
    const seg = segmentForHex(h, 0, false, world);
    expect(seg.goal.kind).toBe('event');
    expect(seg.reward).toBeNull();
    expect(seg.herbs).toBeNull();
    // Without the world a hex never holds an event.
    expect(segmentForHex(h, 0, false).goal.kind).not.toBe('event');
    expect(goalProgress(seg.goal, { time: 99, kills: 99 })).toBe(0);
    expect(goalProgress(seg.goal, { time: 0, kills: 0, eventDone: true })).toBe(1);
    expect(goalCounter(seg.goal, { time: 0, kills: 0, eventLeft: 4 }, 10).text).toBe('4 left');
  });
});

describe('event cards', () => {
  it('pay embers by the ring', () => {
    const card = eventCard({ id: 'lantern', trap: false }, 5);
    expect(card.options).toHaveLength(1);
    expect(card.options[0].outcome).toEqual({
      kind: 'embers',
      amount: embersPerDrop(5) * EVENT_RULES.lantern.emberDrops,
    });
  });

  it('open a chest in a hut, or spring its trap', () => {
    expect(eventCard({ id: 'hut', trap: false }, 3).options[0].outcome).toEqual({ kind: 'chest' });
    expect(eventCard({ id: 'hut', trap: true }, 3).options[0].outcome).toEqual({
      kind: 'ambush',
      enemies: ambushSize(3),
    });
    expect(ambushSize(100)).toBe(EVENT_RULES.hut.ambushMax);
    expect(ambushSize(4)).toBeGreaterThan(ambushSize(2));
  });

  it('let you sneak past the beast or wake it', () => {
    const kinds = eventCard({ id: 'sleeper', trap: false }, 4).options.map((o) => o.outcome.kind);
    expect(kinds).toEqual(['embers', 'wake']);
  });
});
