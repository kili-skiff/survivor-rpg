import * as Phaser from 'phaser';
import { IMPACT } from '../config/balance';
import { FONT } from '../ui/theme';

const POOL_SIZE = 40;
const LIFE = 0.6;
/** Minimum time between two non-forced numbers, so heavy hits don't flood the screen */
const THROTTLE_MS = 25;
/** Size of plain hit numbers, so crits and what happens to the player stand out */
const PLAIN_SCALE = 0.85;

interface FloatingText {
  text: Phaser.GameObjects.Text;
  life: number;
  /** Resting size */
  scale: number;
  /** Pops larger for a moment when it appears (critical hits) */
  pop: boolean;
}

/** Floating damage and heal numbers from a fixed pool of text objects. */
export class DamageNumbers {
  private readonly texts: FloatingText[] = [];
  private next = 0;
  private lastShownAt = -Infinity;

  constructor(
    scene: Phaser.Scene,
    private readonly now: () => number,
  ) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const text = scene.add
        .text(0, 0, '', {
          fontFamily: FONT,
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#000000',
          strokeThickness: 3,
          resolution: 2,
        })
        .setOrigin(0.5)
        .setDepth(10)
        .setVisible(false);
      this.texts.push({ text, life: 0, scale: 1, pop: false });
    }
  }

  /**
   * `force` bypasses the throttle, e.g. for damage the player takes, and shows the number at full size;
   * `crit` shows a big number that pops (it is never throttled either). Plain hits are a little smaller.
   */
  show(x: number, y: number, value: string, color = '#ffffff', force = false, crit = false): void {
    const now = this.now();
    if (!force && !crit && now - this.lastShownAt < THROTTLE_MS) return;
    this.lastShownAt = now;
    const ft = this.texts[this.next];
    this.next = (this.next + 1) % this.texts.length;
    ft.life = LIFE;
    ft.scale = crit ? IMPACT.critNumberScale : force ? 1 : PLAIN_SCALE;
    ft.pop = crit;
    ft.text
      .setScale(ft.scale)
      .setDepth(crit ? 10.1 : 10)
      .setText(value)
      .setColor(color)
      .setPosition(x + (Math.random() - 0.5) * 10, y)
      .setAlpha(1)
      .setVisible(true);
  }

  update(dt: number): void {
    for (const ft of this.texts) {
      if (ft.life <= 0) continue;
      ft.life -= dt;
      ft.text.y -= 34 * dt;
      if (ft.pop) {
        const sinceMs = (LIFE - ft.life) * 1000;
        ft.text.setScale(ft.scale * (1 + 0.6 * Math.max(0, 1 - sinceMs / IMPACT.critPopMs)));
      }
      ft.text.setAlpha(Math.max(0, ft.life / LIFE));
      if (ft.life <= 0) ft.text.setVisible(false);
    }
  }
}
