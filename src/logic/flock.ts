// Bat flocks: a tight group that sweeps through the player and turns for another pass, instead of chasing.
// Each flock is led by an invisible point that flies at a steady speed and can only turn so fast, so it
// overshoots the player, loops around and comes back. Every bat holds its own place around that point.
// Pure and tested, no Phaser. Values in FLOCK (config/balance.ts).

import { FLOCK } from '../config/balance';
import type { Rng } from './swarm';

export type FlockParams = { readonly [K in keyof typeof FLOCK]: number };

/** The invisible leader of one flock */
export interface Flock {
  x: number;
  y: number;
  /** The direction it flies (radians, 0 = east, clockwise on screen) */
  heading: number;
  /** How fast it turns (radians per second), its own */
  turnRate: number;
  /** Aims this far beside the player (px, signed), its own; renewed for every pass */
  aimOffset: number;
  /** Within commit distance on the last update: flying straight through */
  committed: boolean;
  /** Passes left before it leaves */
  passesLeft: number;
  /** Only crosses: aims well beside the player and keeps that line for its one pass */
  crosser: boolean;
  /** Its passes are done: it flies straight on, out of sight, and is then gone (see `flockGone`) */
  leaving: boolean;
  /** Closest it came to the player in this pass (px), Infinity until it is within the pass distance */
  closest: number;
}

/** Where a bat holds its place in a flock: along the way it flies (back is negative) and to its side (px) */
export interface FormationSlot {
  along: number;
  side: number;
}

/** The angle from (x, y) toward (tx, ty) */
function angleTo(x: number, y: number, tx: number, ty: number): number {
  return Math.atan2(ty - y, tx - x);
}

/** The shortest signed turn from angle a to angle b, in −π..π */
export function angleDiff(a: number, b: number): number {
  const turn = Math.PI * 2;
  let d = (b - a) % turn;
  if (d > Math.PI) d -= turn;
  if (d < -Math.PI) d += turn;
  return d;
}

/**
 * A new flock at (x, y), flying toward (tx, ty). Most hunt: they make a few passes through the player. Some
 * only cross: one pass well beside the player, and then they are gone.
 */
export function newFlock(
  x: number,
  y: number,
  tx: number,
  ty: number,
  rng: Rng,
  p: FlockParams = FLOCK,
): Flock {
  const crosser = rng() < p.crossShare;
  const side = rng() < 0.5 ? -1 : 1;
  return {
    x,
    y,
    heading: angleTo(x, y, tx, ty),
    turnRate: p.turnRate * (1 - p.turnJitter + rng() * 2 * p.turnJitter),
    aimOffset: crosser ? side * p.crossOffset * (1 + rng()) : (rng() * 2 - 1) * p.aimOffset,
    committed: false,
    passesLeft: crosser ? 1 : p.minPasses + Math.floor(rng() * (p.maxPasses - p.minPasses + 1)),
    crosser,
    leaving: false,
    closest: Infinity,
  };
}

/** A leaving flock that is far enough away to be gone (its bats can be taken away unseen). */
export function flockGone(f: Flock, px: number, py: number, p: FlockParams = FLOCK): boolean {
  return f.leaving && Math.hypot(px - f.x, py - f.y) > p.leaveDist;
}

/**
 * Moves a flock for `dt` seconds toward the player at (px, py). Far away it turns toward the player as fast as
 * it can; close by it flies straight on, so it passes through and has to loop around for the next pass. After
 * its last pass it no longer turns: it flies off.
 */
export function stepFlock(
  f: Flock,
  dt: number,
  px: number,
  py: number,
  rng: Rng,
  p: FlockParams = FLOCK,
): void {
  const dist = Math.hypot(px - f.x, py - f.y);
  // A pass is over once it came within the pass distance and is out of it again. A crossing flock never
  // needs to come that close: its pass is over once the player is behind it.
  if (dist < p.passDist) f.closest = Math.min(f.closest, dist);
  const behind = Math.cos(f.heading) * (px - f.x) + Math.sin(f.heading) * (py - f.y) < 0;
  if ((f.closest < p.passDist && dist >= p.passDist) || (f.crosser && behind)) {
    f.closest = Infinity;
    f.passesLeft -= 1;
    if (f.passesLeft <= 0) f.leaving = true;
  }
  const committed = dist < p.commitDist;
  if (f.committed && !committed && !f.crosser) f.aimOffset = (rng() * 2 - 1) * p.aimOffset; // a new pass, a new line
  f.committed = committed;
  if (!committed && !f.leaving) {
    // Aim a little beside the player, square to the line toward them.
    const toward = angleTo(f.x, f.y, px, py);
    const ax = px - Math.sin(toward) * f.aimOffset;
    const ay = py + Math.cos(toward) * f.aimOffset;
    const want = angleTo(f.x, f.y, ax, ay);
    const maxTurn = f.turnRate * dt;
    f.heading += Math.max(-maxTurn, Math.min(maxTurn, angleDiff(f.heading, want)));
  }
  f.x += Math.cos(f.heading) * p.speed * dt;
  f.y += Math.sin(f.heading) * p.speed * dt;
}

/** A place in the formation: spread over an oval around the leader, a little more behind it than ahead. */
export function formationSlot(rng: Rng, p: FlockParams = FLOCK): FormationSlot {
  const r = Math.sqrt(rng());
  const t = rng() * Math.PI * 2;
  return { along: (Math.cos(t) * r * p.length) / 2 - p.length * 0.15, side: (Math.sin(t) * r * p.width) / 2 };
}

/** Where a bat's place in the formation is right now. */
export function slotPosition(f: Flock, slot: FormationSlot): { x: number; y: number } {
  const c = Math.cos(f.heading);
  const s = Math.sin(f.heading);
  return { x: f.x + c * slot.along - s * slot.side, y: f.y + s * slot.along + c * slot.side };
}

/**
 * The velocity of a bat at (x, y): the flock's own, plus a pull back to its place, never faster than
 * `maxCatchUp` times the flock's speed. `slow` (0..1) slows it like any enemy (e.g. Frost Nova).
 */
export function memberVelocity(
  f: Flock,
  slot: FormationSlot,
  x: number,
  y: number,
  slow = 1,
  p: FlockParams = FLOCK,
): { vx: number; vy: number } {
  const at = slotPosition(f, slot);
  let vx = Math.cos(f.heading) * p.speed + (at.x - x) * p.catchUp;
  let vy = Math.sin(f.heading) * p.speed + (at.y - y) * p.catchUp;
  const max = p.speed * p.maxCatchUp;
  const len = Math.hypot(vx, vy);
  if (len > max) {
    vx = (vx / len) * max;
    vy = (vy / len) * max;
  }
  return { vx: vx * slow, vy: vy * slow };
}

/** How many bats join one from the normal stream (a small flock): `streamMin`..`streamMax` in all. */
export function streamFlockSize(rng: Rng, p: FlockParams = FLOCK): number {
  return p.streamMin + Math.floor(rng() * (p.streamMax - p.streamMin + 1));
}
