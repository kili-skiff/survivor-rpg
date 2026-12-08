// The inside of the hut (event "An Abandoned Hut"): where its walls, door, chest and ambushers go. Pure and tested.

import { HUT_ROOM } from '../config/events';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface HutRoom {
  /** The floor you can walk on */
  floor: Rect;
  /** The walls around it (back, left, right, front) */
  walls: Rect[];
  /** The door in the middle of the front wall, and where you stand after coming in */
  door: Point;
  entry: Point;
  /** The chest in a back corner, a candle next to it */
  chest: Point;
  candle: Point;
}

type RoomSize = Pick<typeof HUT_ROOM, 'width' | 'height' | 'wall' | 'backWall' | 'entryInset'>;

/** The room with its floor centred on (cx, cy); the chest stands in the back corner on side `side`. */
export function hutRoom(cx: number, cy: number, side: 'left' | 'right', size: RoomSize = HUT_ROOM): HutRoom {
  const { width: w, height: h, wall, backWall } = size;
  const floor = { x: cx - w / 2, y: cy - h / 2, w, h };
  const outerW = w + 2 * wall;
  const walls: Rect[] = [
    { x: floor.x - wall, y: floor.y - backWall, w: outerW, h: backWall },
    { x: floor.x - wall, y: floor.y, w: wall, h },
    { x: floor.x + w, y: floor.y, w: wall, h },
    { x: floor.x - wall, y: floor.y + h, w: outerW, h: wall },
  ];
  const sx = side === 'left' ? -1 : 1;
  const chest = { x: cx + sx * (w / 2 - 46), y: floor.y + 40 };
  return {
    floor,
    walls,
    door: { x: cx, y: floor.y + h + wall / 2 },
    entry: { x: cx, y: floor.y + h - size.entryInset },
    chest,
    candle: { x: chest.x - sx * 34, y: chest.y - 6 },
  };
}

/**
 * Where `count` ambushers rise: spread evenly along the walls, `inset` px in from them, starting at a random
 * point (`start`, 0..1) of the way round; none closer than `clear` px to `away` (where the player stands).
 */
export function ambushSpots(
  room: HutRoom,
  count: number,
  start: number,
  away: Point,
  inset: number = HUT_ROOM.spawnInset,
  clear: number = HUT_ROOM.spawnClear,
): Point[] {
  const f = room.floor;
  const left = f.x + inset;
  const right = f.x + f.w - inset;
  const top = f.y + inset;
  const bottom = f.y + f.h - inset;
  const w = right - left;
  const h = bottom - top;
  const round = 2 * (w + h);
  /** The point at distance d along the loop: top edge, right edge, bottom edge, left edge. */
  const along = (d: number): Point => {
    let t = ((d % round) + round) % round;
    if (t < w) return { x: left + t, y: top };
    t -= w;
    if (t < h) return { x: right, y: top + t };
    t -= h;
    if (t < w) return { x: right - t, y: bottom };
    t -= w;
    return { x: left, y: bottom - t };
  };
  // Only the part of the loop far enough from the player counts; spread the spots over it.
  const steps = 400;
  const free: Point[] = [];
  for (let i = 0; i < steps; i++) {
    const p = along(start * round + (i / steps) * round);
    if (Math.hypot(p.x - away.x, p.y - away.y) >= clear) free.push(p);
  }
  if (free.length === 0 || count <= 0) return [];
  const spots: Point[] = [];
  for (let i = 0; i < count; i++) spots.push(free[Math.floor(((i + 0.5) / count) * free.length)]);
  return spots;
}

/** Whether a point lies on the floor (with `margin` px to spare). */
export function onFloor(room: HutRoom, p: Point, margin = 0): boolean {
  const f = room.floor;
  return p.x >= f.x + margin && p.x <= f.x + f.w - margin && p.y >= f.y + margin && p.y <= f.y + f.h - margin;
}
