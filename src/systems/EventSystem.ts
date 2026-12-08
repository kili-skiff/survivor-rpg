import * as Phaser from 'phaser';
import { ELITE } from '../config/balance';
import { ENEMIES } from '../config/enemies';
import { EVENT_HEXES, EVENT_RULES, EVENTS, HUT_ROOM, type EventId } from '../config/events';
import { VILLAGE_ASSETS } from '../config/village';
import { CHARACTER_SPRITES, SHEET } from '../config/sprites';
import type { EdgeIndicator } from './HerbSystem';
import type { LightSource } from './LightingSystem';

/** Colour of events in the HUD: the edge arrow, hints and the card's title */
export const EVENT_COLOR = 0xc084fc;
/** The sleeping beast's pose: slumped down, a frame of its fall (die row of the sheet) */
const SLEEP_FRAME = 4;
/** How long the beast takes to get up when woken (ms) */
const WAKE_MS = 600;
/** The lantern from the village props: three frames of a flickering flame */
const LANTERN_FRAMES = ['lantern-0', 'lantern-1', 'lantern-2'];
const LANTERN_ANIM = 'event-lantern-flicker';
const LANTERN_SCALE = 1;

interface Target {
  x: number;
  y: number;
}

/**
 * The thing waiting on an event hex ("?", config/events.ts): it stands a little way off in the dark, lit by its
 * own light (if it has one), with an arrow at the screen edge. Coming within its `reach` is reaching it; the
 * scene then shows its card. What happens after is up to the scene.
 *
 * The sleeping beast is the very enemy it turns into when woken: its sprite slumped down, breathing slowly.
 */
export class EventSystem {
  readonly x: number;
  readonly y: number;
  private readonly image: Phaser.GameObjects.Sprite;
  private readonly scene: Phaser.Scene;
  private reachedValue = false;
  private gone = false;
  private breath: Phaser.Tweens.Tween | null = null;
  private snore: Phaser.Time.TimerEvent | null = null;
  /** The beast's sheet, when it has one (otherwise the placeholder texture is used) */
  private readonly beastSheet: string | null = null;

  constructor(
    scene: Phaser.Scene,
    private readonly target: Target,
    readonly event: EventId,
    angle: number,
  ) {
    // The angle points from the player to where it waits.
    this.scene = scene;
    this.x = target.x + Math.cos(angle) * EVENT_HEXES.placeDistance;
    this.y = target.y + Math.sin(angle) * EVENT_HEXES.placeDistance;
    const beast = ENEMIES[EVENT_RULES.sleeper.beast];
    const sheet = beast.sprite ? CHARACTER_SPRITES[beast.sprite] : undefined;
    if (event === 'sleeper' && sheet && scene.textures.exists(sheet.key)) {
      // Drawn like the enemy it becomes (same scale as that elite), so waking it is clearly the same creature.
      this.beastSheet = sheet.key;
      this.image = scene.add
        .sprite(this.x, this.y, sheet.key, SHEET.rows.die * SHEET.columns + SLEEP_FRAME)
        .setScale(sheet.scale * ELITE.scale)
        .setTint(0xc8c8d0)
        .setDepth(1.5);
      this.sleep();
    } else if (event === 'hut' && hasFrame(scene, HUT_ROOM.frame)) {
      // The little stone house of the village, darker; its door is at the middle of its foot.
      this.image = scene.add
        .sprite(this.x, this.y, VILLAGE_ASSETS.props.key, HUT_ROOM.frame)
        .setOrigin(0.5, 1)
        .setScale(HUT_ROOM.scale)
        .setTint(HUT_ROOM.tint)
        .setDepth(1.5);
    } else if (event === 'lantern' && LANTERN_FRAMES.every((f) => hasFrame(scene, f))) {
      if (!scene.anims.exists(LANTERN_ANIM)) {
        scene.anims.create({
          key: LANTERN_ANIM,
          frames: LANTERN_FRAMES.map((frame) => ({ key: VILLAGE_ASSETS.props.key, frame })),
          frameRate: 5,
          repeat: -1,
        });
      }
      this.shadow = scene.add.ellipse(this.x, this.y, 18, 6, 0x000000, 0.35).setDepth(1.4);
      this.image = scene.add
        .sprite(this.x, this.y, VILLAGE_ASSETS.props.key, LANTERN_FRAMES[0])
        .setOrigin(0.5, 0.95)
        .setScale(LANTERN_SCALE)
        .setDepth(1.5)
        .play(LANTERN_ANIM);
    } else {
      this.image = scene.add.sprite(this.x, this.y, EVENTS[event].prop).setOrigin(0.5, 0.85).setDepth(1.5);
    }
    if (event === 'hut') this.blockHouse(scene);
  }

  /** The house stands in the way: only its door, at the foot, can be reached. */
  private blockHouse(scene: Phaser.Scene): void {
    const w = this.image.displayWidth;
    const h = this.image.displayHeight * 0.85;
    const zone = scene.add.zone(this.x, this.y - h / 2 - 8, w, h);
    scene.physics.add.existing(zone, true);
    this.house = zone;
  }

  /** The house's body, for the scene to collide the player with (the hut only). */
  house: Phaser.GameObjects.Zone | null = null;

  /** Whether the player has come close enough; true from then on. */
  get reached(): boolean {
    return this.reachedValue;
  }

  update(): void {
    if (this.reachedValue || this.gone) return;
    const d = Math.hypot(this.target.x - this.x, this.target.y - this.y);
    if (d <= EVENTS[this.event].reach) this.reachedValue = true;
  }

  /** The thing is gone (the lantern was taken). */
  vanish(): void {
    this.gone = true;
    this.stopSleeping();
    const image = this.image;
    const shadow = this.shadow;
    this.scene.tweens.add({
      targets: shadow ? [image, shadow] : image,
      alpha: 0,
      duration: 400,
      onComplete: () => {
        image.setVisible(false);
        shadow?.setVisible(false);
      },
    });
  }

  /** The shadow under the lantern, which goes with it */
  private shadow: Phaser.GameObjects.Ellipse | null = null;

  /** The beast gets up (its fall played backwards); `onAwake` runs when it stands, and the sprite is removed. */
  wake(onAwake: () => void): void {
    this.gone = true;
    this.stopSleeping();
    const image = this.image;
    const done = () => {
      image.setVisible(false);
      onAwake();
    };
    if (!this.beastSheet) {
      done();
      return;
    }
    image.clearTint().setScale(image.scaleX);
    const first = SHEET.rows.die * SHEET.columns;
    this.scene.tweens.addCounter({
      from: SLEEP_FRAME,
      to: 0,
      duration: WAKE_MS,
      onUpdate: (tween) => image.setFrame(first + Math.round(tween.getValue() ?? 0)),
      onComplete: done,
    });
    // A shake as it rises.
    this.scene.tweens.add({ targets: image, x: this.x + 3, duration: 50, yoyo: true, repeat: 5 });
  }

  /** Its own light (a flickering lantern, a lit window), while it is there. */
  light(): LightSource | null {
    const glow = EVENTS[this.event].glow;
    if (!glow || this.gone) return null;
    const flicker = this.event === 'lantern' ? 0.9 + 0.1 * Math.sin(this.scene.time.now / 90) : 1;
    return {
      x: this.x + glow.dx,
      y: this.y - glow.up,
      radius: glow.radius * flicker,
      color: glow.color,
      strength: glow.strength * flicker,
      soft: true,
    };
  }

  /** Arrow at the screen edge while it is off screen and not yet reached. */
  indicator(viewW: number, viewH: number): EdgeIndicator | null {
    if (this.reachedValue || this.gone) return null;
    const dx = this.x - this.target.x;
    const dy = this.y - this.target.y;
    const outX = Math.max(0, Math.abs(dx) - (viewW / 2 - 20));
    const outY = Math.max(0, Math.abs(dy) - (viewH / 2 - 20));
    const distance = Math.hypot(outX, outY);
    return distance > 0 ? { angle: Math.atan2(dy, dx), distance, color: EVENT_COLOR } : null;
  }

  /** Slow breathing and a "z" now and then. */
  private sleep(): void {
    const image = this.image;
    this.breath = this.scene.tweens.add({
      targets: image,
      scaleY: image.scaleY * 1.05,
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.snore = this.scene.time.addEvent({
      delay: 1800,
      loop: true,
      callback: () => {
        const z = this.scene.add
          .text(this.x + 14, this.y - 30, 'z', {
            fontFamily: 'sans-serif',
            fontSize: '16px',
            fontStyle: 'bold',
            color: '#cbd5e1',
          })
          .setOrigin(0.5)
          .setDepth(1.6)
          .setAlpha(0);
        this.scene.tweens.add({
          targets: z,
          x: z.x + 12,
          y: z.y - 28,
          alpha: { from: 0.9, to: 0 },
          scale: { from: 0.7, to: 1.3 },
          duration: 1600,
          onComplete: () => z.destroy(),
        });
      },
    });
  }

  private stopSleeping(): void {
    this.breath?.stop();
    this.breath = null;
    this.snore?.remove();
    this.snore = null;
  }
}

/** Whether the village props atlas holds this frame (it is missing e.g. in the single-file build). */
function hasFrame(scene: Phaser.Scene, frame: string): boolean {
  const key = VILLAGE_ASSETS.props.key;
  return scene.textures.exists(key) && scene.textures.get(key).has(frame);
}
