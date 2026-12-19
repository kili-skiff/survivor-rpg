// The spawn director: decides when and how enemies come, instead of a constant stream.
// A fight runs in cycles: build-up, an announced surge, a breather. Pure and tested, no Phaser.

import { DIRECTOR, type DirectorParams, type SurgeKind } from '../config/director';
import type { Rng } from './spawning';

/** Where a group of new enemies appears around the player */
export type SpawnPattern = 'scatter' | 'side' | 'ring' | 'wall' | 'flock';

/** "Place `count` enemies like this"; `angle` is the side they come from (0 = east, clockwise on screen) */
export interface SpawnOrder {
  count: number;
  pattern: SpawnPattern;
  angle: number;
}

/** Shown to the player when a surge is on its way */
export interface Announcement {
  kind: SurgeKind;
  angle: number;
  text: string;
}

export type DirectorPhase = 'build' | 'warning' | 'surge' | 'breather';

export interface DirectorInput {
  /** Fight time in seconds, including the difficulty offset */
  time: number;
  /** Enemies per second at full strength (the stream from logic/spawning.ts, already scaled by the ring) */
  rate: number;
  /** How many more enemies fit in before the enemy cap */
  room: number;
}

export interface DirectorStep {
  orders: SpawnOrder[];
  announce: Announcement | null;
}

const SECTORS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

/** The compass side of an angle (0 = east, clockwise on screen, so up is north). */
export function directionName(angle: number): string {
  const turn = Math.PI * 2;
  const a = ((angle % turn) + turn) % turn;
  return SECTORS[Math.round(a / (Math.PI / 4)) % 8];
}

export function announcementText(kind: SurgeKind, angle: number): string {
  if (kind === 'ring') return 'Something is closing in from all sides!';
  if (kind === 'bats') return `A swarm of bats from the ${directionName(angle)}!`;
  const side = directionName(angle);
  return kind === 'wall'
    ? `A wall of enemies approaches from the ${side}!`
    : `A wave is coming from the ${side}!`;
}

/** Enemies that arrive at once when a surge of this kind starts. */
export function burstCount(kind: SurgeKind, time: number, params: DirectorParams = DIRECTOR): number {
  const s = params.surges[kind];
  if (s.burstMax <= 0) return 0;
  return Math.min(s.burstMax, Math.round(s.burstBase + s.burstPerSec * time));
}

/** The spawn rate multiple of a phase; `progress` (0..1) only matters during the build-up. */
export function pressure(
  phase: DirectorPhase,
  kind: SurgeKind,
  progress: number,
  params: DirectorParams = DIRECTOR,
): number {
  switch (phase) {
    case 'build':
      return params.buildFrom + (params.buildTo - params.buildFrom) * Math.min(1, Math.max(0, progress));
    case 'warning':
      return params.warningMult;
    case 'surge':
      return params.surges[kind].surgeMult;
    case 'breather':
      return params.breatherMult;
  }
}

/**
 * Paces a fight. Call `update` every frame; it returns what to spawn and, now and then, something to
 * announce. The step it returns is reused and only valid until the next call.
 */
export class SpawnDirector {
  phase: DirectorPhase = 'build';
  /** The surge that is announced, running, or was the last one */
  kind: SurgeKind = 'swarm';
  /** The side a swarm or wall comes from */
  angle = 0;
  /** Surges started so far in this fight */
  surges = 0;
  /** The last surge of a survival fight: not yet, announced or running, or over (then nothing comes) */
  finaleState: 'none' | 'coming' | 'over' = 'none';
  private pendingAnnounce: Announcement | null = null;
  private duration: number;
  private left: number;
  private budget = 0;
  private readonly step: DirectorStep = { orders: [], announce: null };

  constructor(
    private readonly rng: Rng,
    private readonly params: DirectorParams = DIRECTOR,
  ) {
    this.duration = params.openingSec;
    this.left = params.openingSec;
  }

  /** Current spawn rate multiple, for dev readouts. */
  get pressure(): number {
    if (this.finaleState === 'over') return 0;
    return pressure(this.phase, this.kind, 1 - this.left / this.duration, this.params);
  }

  /** A breather of `sec` seconds right now (e.g. when the watchfire is found); the stream goes on after. */
  calm(sec: number): void {
    if (this.finaleState !== 'none') return;
    this.phase = 'breather';
    this.duration = sec;
    this.left = sec;
    this.budget = 0;
  }

  /** Announces the last surge of a survival fight; once it is over, nothing new comes. Only once. */
  finale(): void {
    if (this.finaleState !== 'none') return;
    this.finaleState = 'coming';
    this.kind = 'swarm';
    this.angle = this.rng() * Math.PI * 2;
    this.phase = 'warning';
    const warning = this.params.surges.swarm.warningSec;
    this.duration = warning;
    this.left = warning;
    this.pendingAnnounce = { kind: 'swarm', angle: this.angle, text: this.params.finaleText };
  }

  update(dt: number, input: DirectorInput): DirectorStep {
    const step = this.step;
    step.orders.length = 0;
    step.announce = this.pendingAnnounce;
    this.pendingAnnounce = null;
    let room = Math.max(0, input.room);

    this.left -= dt;
    while (this.left <= 0) room -= this.advance(input.time, room);

    // The stream: a budget of enemies that fills at the current pressure and is spent in whole ones.
    const p = this.params;
    this.budget = Math.min(p.maxBank, this.budget + input.rate * this.pressure * dt);
    const count = Math.min(Math.floor(this.budget), room, p.maxPerFrame);
    if (count > 0) {
      this.budget -= count;
      const swarm = this.phase === 'surge' && this.kind === 'swarm';
      step.orders.push({ count, pattern: swarm ? 'side' : 'scatter', angle: this.angle });
    }
    return step;
  }

  /** Moves on to the next phase. Returns how many enemies it ordered at once. */
  private advance(time: number, room: number): number {
    const p = this.params;
    const step = this.step;
    let ordered = 0;
    switch (this.phase) {
      case 'build': {
        this.kind = this.pickKind(time);
        this.angle = this.rng() * Math.PI * 2;
        this.phase = 'warning';
        this.setDuration(p.surges[this.kind].warningSec);
        step.announce = { kind: this.kind, angle: this.angle, text: announcementText(this.kind, this.angle) };
        break;
      }
      case 'warning': {
        this.phase = 'surge';
        this.surges += 1;
        this.setDuration(p.surges[this.kind].surgeSec);
        const count = Math.min(room, burstCount(this.kind, time, p));
        if (count > 0) {
          const pattern = this.kind === 'ring' ? 'ring' : this.kind === 'bats' ? 'flock' : 'wall';
          step.orders.push({ count, pattern, angle: this.angle });
          ordered = count;
        }
        break;
      }
      case 'surge':
        this.phase = 'breather';
        if (this.finaleState === 'coming') {
          // After the last surge the fight winds down: nothing new until the end.
          this.finaleState = 'over';
          this.duration = Infinity;
          this.left = Infinity;
          break;
        }
        this.setDuration(p.breatherSec);
        break;
      case 'breather':
        this.phase = 'build';
        this.setDuration(p.buildMinSec + this.rng() * (p.buildMaxSec - p.buildMinSec));
        break;
    }
    return ordered;
  }

  /** Starts the next phase; the time the last one overran carries over. */
  private setDuration(sec: number): void {
    this.duration = sec;
    this.left += sec;
  }

  /** The first surge is always a swarm; later ones are picked by weight among those unlocked. */
  private pickKind(time: number): SurgeKind {
    if (this.surges === 0) return 'swarm';
    const kinds = Object.keys(this.params.surges) as SurgeKind[];
    const open = kinds.filter((k) => this.params.surges[k].from <= time);
    const total = open.reduce((sum, k) => sum + this.params.surges[k].weight, 0);
    let roll = this.rng() * total;
    for (const k of open) {
      roll -= this.params.surges[k].weight;
      if (roll < 0) return k;
    }
    return open[open.length - 1] ?? 'swarm';
  }
}

/**
 * Calls `place` with the spot of every enemy of an order, around the centre (cx, cy) at distance
 * `dist` (just outside the view).
 */
/**
 * The direction (radians) the player is heading, from their velocity, or null while standing.
 */
export function headingOf(vx: number, vy: number, params: DirectorParams = DIRECTOR): number | null {
  return Math.hypot(vx, vy) >= params.minHeadingSpeed ? Math.atan2(vy, vx) : null;
}

/**
 * Where around the player a scattered enemy appears: while the player moves, a share of them comes from
 * ahead (`aheadShare` within `aheadSpread`); the others, and all while standing, from any side.
 */
export function scatterAngle(rng: Rng, heading: number | null, params: DirectorParams = DIRECTOR): number {
  if (heading !== null && rng() < params.aheadShare) return heading + (rng() - 0.5) * params.aheadSpread;
  return rng() * Math.PI * 2;
}

/**
 * Where an enemy that fell behind is moved to: on a flank of a moving player (`recycleSideMin` to
 * `recycleSideMax` left or right of the heading, never straight ahead), anywhere around a standing one.
 */
export function recycleAngle(rng: Rng, heading: number | null, params: DirectorParams = DIRECTOR): number {
  if (heading === null) return rng() * Math.PI * 2;
  const side = rng() < 0.5 ? -1 : 1;
  return heading + side * (params.recycleSideMin + rng() * (params.recycleSideMax - params.recycleSideMin));
}

/**
 * Whether an enemy out of view at offset (dx, dy) from the player may be moved: only one behind a moving
 * player (enemies off screen ahead or to the side are coming anyway); any while the player stands.
 */
export function isBehind(dx: number, dy: number, heading: number | null): boolean {
  return heading === null || dx * Math.cos(heading) + dy * Math.sin(heading) < 0;
}

/** The budget of enemies that may be moved, refilled at `recyclePerSec` over `dt` seconds (capped). */
export function refillRecycleBudget(budget: number, dt: number, params: DirectorParams = DIRECTOR): number {
  return Math.min(params.recyclePerSec, budget + dt * params.recyclePerSec);
}

/**
 * Distance (px) from the centre of a view of `halfW` x `halfH` to its edge in the direction `angle`,
 * plus `margin`: just outside the visible area, so enemies appear right behind the edge of the screen.
 */
export function edgeDistance(angle: number, halfW: number, halfH: number, margin: number): number {
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  const toSide = c > 1e-6 ? halfW / c : Infinity;
  const toTop = s > 1e-6 ? halfH / s : Infinity;
  return Math.min(toSide, toTop) + margin;
}

/** Whether an offset (dx, dy) from the centre lies outside a view of `halfW` x `halfH` grown by `margin`. */
export function outsideView(dx: number, dy: number, halfW: number, halfH: number, margin: number): boolean {
  return Math.abs(dx) > halfW + margin || Math.abs(dy) > halfH + margin;
}

/** `heading`: where the player is heading (see `headingOf`), so scattered enemies can come from ahead. */
export function forEachSpawnPoint(
  order: SpawnOrder,
  cx: number,
  cy: number,
  dist: number,
  rng: Rng,
  place: (x: number, y: number) => void,
  params: DirectorParams = DIRECTOR,
  heading: number | null = null,
  /** Distance for a given angle for scattered and side enemies (e.g. `edgeDistance`); `dist` without it */
  edge?: (angle: number) => number,
): void {
  const at = (a: number) => (edge ? edge(a) : dist);
  const { count, pattern, angle } = order;
  const turn = Math.PI * 2;
  switch (pattern) {
    case 'scatter':
      for (let i = 0; i < count; i++) {
        const a = scatterAngle(rng, heading, params);
        const d = at(a);
        place(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      }
      break;
    case 'side':
      // A stream from one side: spread over an arc, a little uneven in depth.
      for (let i = 0; i < count; i++) {
        const a = angle + (rng() - 0.5) * params.sideSpread;
        const d = at(a) + rng() * 60;
        place(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      }
      break;
    case 'ring':
      // All around the player, evenly spaced.
      for (let i = 0; i < count; i++) {
        const a = angle + (i / count) * turn + (rng() - 0.5) * 0.06;
        const d = dist + rng() * 30;
        place(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      }
      break;
    case 'flock': {
      // A tight group just outside one side (the enemy system turns it into a bat flock, logic/flock.ts).
      const d = at(angle) + 30;
      for (let i = 0; i < count; i++) {
        const r = Math.sqrt(rng()) * 40;
        const t = rng() * turn;
        place(cx + Math.cos(angle) * d + Math.cos(t) * r, cy + Math.sin(angle) * d + Math.sin(t) * r);
      }
      break;
    }
    case 'wall': {
      // A line across one side, perpendicular to the way it comes; more rows behind it when it is long.
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const perRow = Math.max(1, params.wallMax);
      for (let i = 0; i < count; i++) {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, count - row * perRow);
        const offset = ((i % perRow) - (inRow - 1) / 2) * params.wallSpacing;
        const d = dist + row * params.wallSpacing + rng() * 14;
        place(cx + dx * d - dy * offset, cy + dy * d + dx * offset);
      }
      break;
    }
  }
}
