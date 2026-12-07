import { describe, expect, it } from 'vitest';
import { HUT_ROOM } from '../config/events';
import { ambushSpots, hutRoom, onFloor } from './hutRoom';

describe('hut room', () => {
  const room = hutRoom(1000, 500, 'right');

  it('puts the door in the front wall, the entry and the chest on the floor', () => {
    expect(room.floor.w).toBe(HUT_ROOM.width);
    expect(room.door.x).toBe(1000);
    expect(room.door.y).toBeGreaterThan(room.floor.y + room.floor.h);
    expect(onFloor(room, room.entry, 10)).toBe(true);
    expect(onFloor(room, room.chest, 10)).toBe(true);
    expect(onFloor(room, room.candle, 0)).toBe(true);
    expect(room.chest.x).toBeGreaterThan(1000);
    expect(hutRoom(1000, 500, 'left').chest.x).toBeLessThan(1000);
    // The chest is far from the door, at the back.
    expect(room.chest.y).toBeLessThan(room.entry.y - 150);
  });

  it('closes the floor in with four walls', () => {
    const f = room.floor;
    const touches = (x: number, y: number) =>
      room.walls.some((w) => x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h);
    expect(touches(f.x + f.w / 2, f.y - 1)).toBe(true);
    expect(touches(f.x - 1, f.y + f.h / 2)).toBe(true);
    expect(touches(f.x + f.w + 1, f.y + f.h / 2)).toBe(true);
    expect(touches(f.x + f.w / 2, f.y + f.h + 1)).toBe(true);
    expect(touches(f.x + f.w / 2, f.y + f.h / 2)).toBe(false);
  });

  it('spreads the ambushers along the walls, away from the player', () => {
    for (const start of [0, 0.3, 0.77]) {
      const spots = ambushSpots(room, 12, start, room.entry);
      expect(spots).toHaveLength(12);
      for (const p of spots) {
        expect(onFloor(room, p, HUT_ROOM.spawnInset - 1)).toBe(true);
        expect(Math.hypot(p.x - room.entry.x, p.y - room.entry.y)).toBeGreaterThanOrEqual(
          HUT_ROOM.spawnClear,
        );
      }
      // Not all in one place.
      const xs = spots.map((p) => p.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(HUT_ROOM.width / 2);
    }
    expect(ambushSpots(room, 0, 0, room.entry)).toEqual([]);
  });
});
