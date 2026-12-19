import * as Phaser from 'phaser';
import { CHARGE_MAX_DELAY_MS, ELITE, SWARM } from '../config/balance';
import { CHARACTER_SPRITES, SHEET, walkAnim, type CharacterSprite, type Facing } from '../config/sprites';
import type { EnemyDef } from '../config/types';
import { steeringFor } from '../logic/behaviors';
import { newChargeState } from '../logic/charge';
import { facingFor } from '../logic/facing';
import { rhythmFactor, speedFactor, type SwarmAgent } from '../logic/swarm';

/** Pooled enemy: reused instead of created anew. */
export class Enemy extends Phaser.Physics.Arcade.Sprite implements SwarmAgent {
  def!: EnemyDef;
  hp = 0;
  maxHp = 0;
  /** Per-enemy speed variation so hordes don't stack perfectly */
  speedJitter = 1;
  // How it moves in the horde (see logic/swarm.ts)
  /** Body radius in the world (px), elites are bigger */
  radius = 0;
  /** Speed this frame (px/s), after slowing */
  moveSpeed = 0;
  /** Offsets its sideways drift from the others (0..2π) */
  phase = 0;
  // From its behaviour (config/enemies.ts, logic/behaviors.ts)
  arc = 0;
  lead = 0;
  wobble = 0;
  wobbleHz = 0;
  aimX = 0;
  aimY = 0;
  nextAimAt = 0;
  /** Velocity chosen by the swarm this frame (px/s) */
  steerX = 0;
  steerY = 0;
  /** Push from hits (px/s): added to the steering and slowing down by itself (logic/hitEffects.ts) */
  readonly push = { x: 0, y: 0 };
  /** Flies over the others (see EnemyDef.flies) */
  flies = false;
  /** Where it is in its pounce; only used by chargers */
  charge = newChargeState();
  /** Its normal scale (sprite scale, elites bigger); chargers squash and stretch around it */
  baseScale = 1;
  /** Where and when it last landed from a leap (game time ms), for the dust ring */
  landAt = -1e9;
  landX = 0;
  landY = 0;
  slowUntil = 0;
  slowFactor = 1;
  /** The bat flock it flies in (index in the enemy system's flocks), or −1 when it moves on its own */
  flockId = -1;
  /** Its place in that flock's formation (logic/flock.ts) */
  readonly flockSlot = { along: 0, side: 0 };
  /** DEV: a test-arena dummy: stands still, never hurts, is never moved ahead */
  devPinned = false;
  flashUntil = 0;
  lastBladeHit = 0;
  lastDashHit = 0;
  /** 0 = normal, 1 = hit flash, 2 = slowed */
  tintState = 0;
  /** Damage per touch, after ring and elite modifiers */
  damage = 0;
  /** Elite: big, tough, golden shimmer, always drops gold */
  elite = false;
  /** Counts up on every spawn, so a pooled enemy that died and came back is not mistaken for the old one */
  generation = 0;
  /** Game time (ms) it was spawned or moved ahead of the player; set by the enemy system */
  placedAt = 0;
  /** The animated sheet, or null when the placeholder texture is shown */
  look: CharacterSprite | null = null;
  /** Where the walk animation faces; null until the first move */
  facing: Facing | null = null;
  /** Height of the eyes above the enemy's position (px), for glowing eyes in the dark */
  eyesY = 4;

  spawn(
    def: EnemyDef,
    x: number,
    y: number,
    hpMultiplier: number,
    damageMultiplier = 1,
    elite = false,
  ): void {
    this.generation += 1;
    this.def = def;
    this.elite = elite;
    this.damage = def.damage * damageMultiplier;
    const sheet = def.sprite ? CHARACTER_SPRITES[def.sprite] : undefined;
    this.look = sheet && this.scene.textures.exists(sheet.key) ? sheet : null;
    const base = this.look?.scale ?? 1;
    const scale = base * (elite ? ELITE.scale : 1);
    this.anims.stop();
    this.facing = null;
    if (this.look) this.setTexture(this.look.key, SHEET.rows.down * SHEET.columns);
    else this.setTexture(def.texture);
    this.setScale(scale);
    this.baseScale = scale;
    this.landAt = -1e9;
    this.enableBody(true, x, y, true, true);
    this.hp = def.hp * hpMultiplier;
    this.maxHp = this.hp;
    this.speedJitter = speedFactor(SWARM, Math.random);
    this.radius = def.radius * (elite ? ELITE.scale : 1);
    this.phase = Math.random() * Math.PI * 2;
    this.aimX = x;
    this.aimY = y;
    this.nextAimAt = 0;
    this.steerX = 0;
    this.steerY = 0;
    this.push.x = 0;
    this.push.y = 0;
    const steering = steeringFor(def.behavior, Math.random);
    this.arc = steering.arc;
    this.lead = steering.lead;
    this.wobble = steering.wobble;
    // Its own pace, so a horde does not sway in one beat.
    this.wobbleHz = steering.wobbleHz * rhythmFactor(SWARM, Math.random);
    this.flies = def.flies ?? false;
    this.charge = newChargeState(Math.random() * CHARGE_MAX_DELAY_MS);
    this.slowUntil = 0;
    this.slowFactor = 1;
    this.flockId = -1;
    this.devPinned = false; // DEV:
    this.flashUntil = 0;
    this.lastBladeHit = 0;
    this.lastDashHit = 0;
    this.tintState = -1;
    this.setDepth(2);
    const size = this.width;
    if (this.look) {
      // Hitbox around the body, not the whole frame; its radius in the world stays `def.radius`.
      const r = def.radius / base;
      this.body!.setCircle(r, size / 2 - r, size / 2 + this.look.bodyY - r);
      this.eyesY = this.look.eyesY * scale;
    } else {
      this.body!.setCircle(def.radius, size / 2 - def.radius, size / 2 - def.radius);
      this.eyesY = elite ? 8 : 4;
    }
  }

  /** In the air during a leap: cannot be hit and does not hurt by touching */
  get airborne(): boolean {
    return this.charge.phase === 'leap';
  }

  /** Walks in the direction of (dx, dy); the animation slows down with the enemy. */
  walk(dx: number, dy: number, timeScale: number): void {
    if (!this.look) {
      this.setFlipX(dx < 0);
      return;
    }
    const facing = facingFor(dx, dy);
    if (facing !== this.facing) {
      const first = this.facing === null;
      this.facing = facing;
      this.play(walkAnim(this.look.key, facing), true);
      // Start somewhere in the cycle, so a horde does not step in sync.
      if (first) this.anims.setProgress(Math.random());
    }
    // A faster enemy also steps faster, so the horde does not walk in one rhythm.
    this.anims.timeScale = timeScale * this.speedJitter;
  }

  despawn(): void {
    this.anims.stop();
    this.disableBody(true, true);
  }
}
