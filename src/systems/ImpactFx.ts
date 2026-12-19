import * as Phaser from 'phaser';
import { IMPACT } from '../config/balance';
import { GEM_CHAIN, HIT_SOUNDS } from '../config/sounds';
import type { Enemy } from '../entities/Enemy';
import { Freeze, GemChain, isBigCrit, killBitCount, killRate } from '../logic/impact';
import type { SoundSystem } from './SoundSystem';

/** Texture of one bit of gore flying out of a dying enemy (made in BootScene) */
export const KILL_BIT_TEXTURE = 'kill-bit';

/**
 * How hits and kills feel: their sounds, dark gore and a puff of ash where an enemy dies, a short freeze
 * (hitstop) for the big moments and a little camera shake. Systems report what happened; the numbers are
 * in `IMPACT` (config/balance.ts) and the sounds in config/sounds.ts.
 */
export class ImpactFx {
  private readonly bits: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly puffs: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly flash: Phaser.GameObjects.Image;
  private readonly freeze = new Freeze(IMPACT);
  private readonly gems = new GemChain(GEM_CHAIN);
  private lastBurstShakeAt = -Infinity;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly sound: SoundSystem,
  ) {
    this.bits = scene.add
      .particles(0, 0, KILL_BIT_TEXTURE, {
        emitting: false,
        speed: { min: IMPACT.killBitSpeed * 0.3, max: IMPACT.killBitSpeed },
        angle: { min: 0, max: 360 },
        lifespan: { min: IMPACT.killBitLifeMs * 0.6, max: IMPACT.killBitLifeMs },
        scale: { start: IMPACT.killBitScale, end: 0.5 },
        alpha: { start: 0.95, end: 0 },
        // The bits slow down quickly, as if they hit the ground.
        accelerationY: 40,
        maxVelocityX: IMPACT.killBitSpeed,
        maxVelocityY: IMPACT.killBitSpeed,
        maxParticles: 300,
      })
      .setDepth(2.6);
    this.puffs = scene.add
      .particles(0, 0, 'light', {
        emitting: false,
        speed: { min: 4, max: 14 },
        angle: { min: 250, max: 290 },
        lifespan: IMPACT.killPuffMs,
        scale: { start: IMPACT.killPuffScale * 0.5, end: IMPACT.killPuffScale },
        alpha: { start: IMPACT.killPuffAlpha, end: 0 },
        tint: IMPACT.killPuffColor,
        maxParticles: 60,
      })
      .setDepth(2.7);
    this.flash = scene.add
      .image(0, 0, 'light')
      .setDepth(8.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
  }

  /** A weapon hit an enemy: its sound, a crit's ring and maybe a freeze. */
  onHit(e: Enemy, source: string | undefined, damage: number, crit: boolean): void {
    const sound = source ? HIT_SOUNDS[source] : undefined;
    if (sound) this.sound.play(sound);
    if (!crit) return;
    this.sound.play('crit');
    if (isBigCrit(crit, damage, e.maxHp, IMPACT.bigCritShare)) this.requestFreeze(IMPACT.bigCritFreezeMs);
  }

  /** A burst around a hit enemy (an exploding bolt). */
  onBurst(): void {
    this.sound.play('hit-burst');
    const now = this.scene.time.now;
    if (now - this.lastBurstShakeAt < IMPACT.burstShakeGapMs) return;
    this.lastBurstShakeAt = now;
    this.scene.cameras.main.shake(IMPACT.burstShakeMs, IMPACT.burstShake, false);
  }

  /** An enemy died: gore and ash, its sound; an elite also freezes the fight, shakes and glows. */
  onKill(e: Enemy): void {
    const elite = e.elite;
    this.bits.particleTint = e.def.bitColor;
    this.bits.explode(killBitCount(e.def.radius, elite, IMPACT), e.x, e.y);
    this.puffs.explode(elite ? 3 : 1, e.x, e.y);
    if (!elite) {
      this.sound.play('kill', killRate(e.def.radius));
      return;
    }
    this.sound.play('kill-elite');
    this.requestFreeze(IMPACT.eliteKillFreezeMs);
    this.scene.cameras.main.shake(IMPACT.eliteKillShakeMs, IMPACT.eliteKillShake, true);
    this.scene.tweens.killTweensOf(this.flash);
    this.flash
      .setPosition(e.x, e.y)
      .setTint(IMPACT.eliteFlashColor)
      .setScale(0.3)
      .setAlpha(0.55)
      .setVisible(true);
    this.scene.tweens.add({
      targets: this.flash,
      scale: 0.9,
      alpha: 0,
      duration: IMPACT.eliteFlashMs,
      ease: 'Quad.easeOut',
      onComplete: () => this.flash.setVisible(false),
    });
  }

  /** The player was hit. */
  onPlayerHurt(): void {
    this.sound.play('player-hurt');
    this.requestFreeze(IMPACT.hurtFreezeMs);
  }

  /** An experience gem was picked up; quick ones rise in pitch. */
  onGem(): void {
    this.sound.play('gem', this.gems.next(this.scene.time.now));
  }

  /** True while the fight stands still for a moment. Uses the real clock, which runs on during a freeze. */
  frozen(): boolean {
    return this.freeze.frozen(this.scene.time.now);
  }

  private requestFreeze(ms: number): void {
    this.freeze.request(ms, this.scene.time.now);
  }
}
