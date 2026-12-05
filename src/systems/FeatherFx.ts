import * as Phaser from 'phaser';

/** Flames that rise around him per second while the feather burns, at its end */
const FLAMES_PER_SEC = 46;
/** Sparks thrown up when the feather has burnt and takes him home */
const SPARKS_IN_BURST = 36;

/**
 * A Phoenix Feather burning in the middle of a fight: flames rise around the watchman, more and more as it
 * burns, a ring fills up around his feet, and at the end a burst of sparks. It only draws; GameScene decides
 * when it starts, how far it is and when it is broken off.
 */
export class FeatherFx {
  private readonly flames: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly ring: Phaser.GameObjects.Graphics;
  private readonly glow: Phaser.GameObjects.Image;
  private carry = 0;

  constructor(scene: Phaser.Scene) {
    this.flames = scene.add
      .particles(0, 0, 'light', {
        emitting: false,
        speedY: { min: -170, max: -90 },
        speedX: { min: -18, max: 18 },
        lifespan: { min: 420, max: 820 },
        scale: { start: 0.2, end: 0 },
        alpha: { start: 0.35, end: 0 },
        tint: [0xffe3a0, 0xffb050, 0xff7a30],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(3.4);
    this.sparks = scene.add
      .particles(0, 0, 'light', {
        emitting: false,
        speed: { min: 80, max: 220 },
        angle: { min: 200, max: 340 },
        gravityY: 40,
        lifespan: { min: 500, max: 1100 },
        scale: { start: 0.1, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [0xfff0b0, 0xffc060, 0xff8a30],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(3.45);
    this.ring = scene.add.graphics().setDepth(2.9);
    this.glow = scene.add
      .image(0, 0, 'light')
      .setTint(0xffa860)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3.35)
      .setAlpha(0);
  }

  /** One frame while the feather burns: `progress` 0..1, at the watchman's feet (`x`, `y`). */
  update(x: number, y: number, progress: number, dtSec: number): void {
    const p = Phaser.Math.Clamp(progress, 0, 1);
    this.carry += (0.3 + 0.7 * p) * FLAMES_PER_SEC * dtSec;
    const n = Math.floor(this.carry);
    this.carry -= n;
    for (let i = 0; i < n; i++) {
      // Flames rise from a circle around him, not from his middle, so he stays visible inside them.
      const a = Math.random() * Math.PI * 2;
      const r = 14 + Math.random() * 8;
      this.flames.emitParticleAt(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.5, 1);
    }
    const g = this.ring.clear();
    const rx = 24;
    const ry = 10;
    // A glowing disc on the ground under him, and a dim track the ring fills along.
    g.fillStyle(0xff8a30, 0.12 + 0.2 * p).fillEllipse(x, y, rx * 2, ry * 2);
    g.lineStyle(5, 0x000000, 0.45).strokeEllipse(x, y, rx * 2, ry * 2);
    g.lineStyle(2, 0xffb050, 0.35).strokeEllipse(x, y, rx * 2, ry * 2);
    // The ring fills clockwise from the top as the feather burns.
    g.lineStyle(3, 0xffd27a, 1);
    g.beginPath();
    const steps = 40;
    for (let i = 0; i <= Math.round(steps * p); i++) {
      const a = -Math.PI / 2 + (i / steps) * Math.PI * 2;
      const px = x + Math.cos(a) * rx;
      const py = y + Math.sin(a) * ry;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.strokePath();
    const size = 50 + 90 * p;
    this.glow
      .setPosition(x, y - 18)
      .setDisplaySize(size, size)
      .setAlpha(0.06 + 0.16 * p);
  }

  /** Broken off or done: the ring and glow go, flames already in the air fade out by themselves. */
  stop(): void {
    this.ring.clear();
    this.glow.setAlpha(0);
    this.carry = 0;
  }

  /** The feather has burnt: a burst of sparks where he stands. */
  burst(x: number, y: number): void {
    this.stop();
    this.sparks.emitParticleAt(x, y - 12, SPARKS_IN_BURST);
    this.flames.emitParticleAt(x, y - 4, 24);
  }

  destroy(): void {
    this.flames.destroy();
    this.sparks.destroy();
    this.ring.destroy();
    this.glow.destroy();
  }
}
