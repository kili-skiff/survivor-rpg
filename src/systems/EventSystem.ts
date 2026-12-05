import * as Phaser from 'phaser';
import { EVENT_HEXES, EVENTS, type EventId } from '../config/events';
import { advanceLighting } from '../logic/goals';
import type { EdgeIndicator } from './HerbSystem';
import type { LightSource } from './LightingSystem';

/** Colour of an event: its glow, arrow and the ring to stand in */
export const EVENT_COLOR = 0xc084fc;
/** Glow around the thing, so it can be seen in the dark (px) */
const GLOW = 110;

interface Target {
  x: number;
  y: number;
}

/**
 * The thing waiting on an event hex ("?", config/events.ts): it stands a little way off in the dark with a faint
 * glow and an arrow at the screen edge. Standing next to it for a moment (`EVENT_HEXES.interactSec`) is
 * reaching it; the scene then shows its card. What happens after is up to the scene.
 */
export class EventSystem {
  readonly x: number;
  readonly y: number;
  private readonly image: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Graphics;
  private progressValue = 0;
  private reachedValue = false;

  constructor(
    scene: Phaser.Scene,
    private readonly target: Target,
    readonly event: EventId,
    angle: number,
  ) {
    this.x = target.x + Math.cos(angle) * EVENT_HEXES.placeDistance;
    this.y = target.y + Math.sin(angle) * EVENT_HEXES.placeDistance;
    this.image = scene.add.image(this.x, this.y, EVENTS[event].prop).setOrigin(0.5, 0.85).setDepth(1.5);
    this.ring = scene.add.graphics().setDepth(6);
  }

  /** Whether the player has stood next to it long enough; true from then on. */
  get reached(): boolean {
    return this.reachedValue;
  }

  update(dt: number): void {
    if (this.reachedValue) return;
    const inRange = Math.hypot(this.target.x - this.x, this.target.y - this.y) <= EVENT_HEXES.interactRadius;
    this.progressValue = advanceLighting(this.progressValue, inRange, dt, {
      litSec: EVENT_HEXES.interactSec,
      drainSec: EVENT_HEXES.interactSec,
    });
    if (this.progressValue >= 1) {
      this.reachedValue = true;
      this.ring.clear();
      return;
    }
    this.drawRing();
  }

  /** The thing is gone (the beast woke up, the lantern was taken). */
  vanish(): void {
    const image = this.image;
    image.scene.tweens.add({
      targets: image,
      alpha: 0,
      duration: 400,
      onComplete: () => image.setVisible(false),
    });
  }

  /** Its faint glow, until it is reached. */
  light(): LightSource | null {
    if (this.reachedValue || !this.image.visible) return null;
    return { x: this.x, y: this.y - 12, radius: GLOW, color: EVENT_COLOR, strength: 0.6 };
  }

  /** Arrow at the screen edge while it is off screen and not yet reached. */
  indicator(viewW: number, viewH: number): EdgeIndicator | null {
    if (this.reachedValue) return null;
    const dx = this.x - this.target.x;
    const dy = this.y - this.target.y;
    const outX = Math.max(0, Math.abs(dx) - (viewW / 2 - 20));
    const outY = Math.max(0, Math.abs(dy) - (viewH / 2 - 20));
    const distance = Math.hypot(outX, outY);
    return distance > 0 ? { angle: Math.atan2(dy, dx), distance, color: EVENT_COLOR } : null;
  }

  private drawRing(): void {
    const g = this.ring;
    g.clear();
    const r = EVENT_HEXES.interactRadius;
    g.lineStyle(2, EVENT_COLOR, 0.45).strokeCircle(this.x, this.y, r);
    if (this.progressValue <= 0) return;
    g.lineStyle(7, 0x000000, 0.5).strokeCircle(this.x, this.y, r);
    g.lineStyle(5, EVENT_COLOR, 1);
    g.beginPath();
    g.arc(this.x, this.y, r, -Math.PI / 2, -Math.PI / 2 + this.progressValue * Math.PI * 2, false);
    g.strokePath();
  }
}
