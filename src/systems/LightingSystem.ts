import * as Phaser from 'phaser';
import { ELITE, LIGHT } from '../config/balance';
import { hash32 } from '../logic/rng';

export interface LightSource {
  x: number;
  y: number;
  radius: number;
  /** Tint of the glow; warm firelight by default */
  color?: number;
  /** Glow strength (additive, 0..1); LIGHT.glowStrength by default */
  strength?: number;
  /** A softer glow with no visible edge (torches, events) */
  soft?: boolean;
}

interface Target {
  readonly x: number;
  readonly y: number;
}

/** Something that can lurk in the dark, e.g. an enemy */
interface Lurker extends Target {
  readonly active: boolean;
  /** Elites show bigger, golden eyes */
  readonly elite?: boolean;
  /** Height of the eyes above the position (px) */
  readonly eyesY: number;
}

/** Something small that glimmers in the dark, e.g. an XP gem */
interface Glimmer extends Target {
  readonly texture: { readonly key: string };
  readonly scale: number;
}

/** Pool sizes: torches near the player, and glows for torches and herbs */
const MAX_TORCHES = 24;
const MAX_GLOWS = 40;
const MAX_EYES = 120;
const MAX_GLIMMERS = 80;
const TORCH_SALT = 91;
const WARM = 0xffb060;
const DARKNESS_KEY = 'darkness';
/** Resolution of the darkness texture; it is soft, so it can be small */
const DARKNESS_TEXTURE = 256;

/**
 * Night in a fight, kept cheap for phones: one big darkness image with a soft hole follows the
 * player (the lantern), and other lights (torches, bloomed herbs) are warm glows added on top.
 * Torches stand on a fixed grid in the world, so they stay where they are while you walk.
 * Purely visual for now.
 */
export class LightingSystem {
  private readonly darkness: Phaser.GameObjects.Image;
  private readonly darknessTexture: Phaser.Textures.CanvasTexture;
  /** Display size of the darkness image: just enough to cover the view (big quads are slow) */
  private darknessSize = 0;
  private readonly torches: Phaser.GameObjects.Image[] = [];
  private readonly glows: Phaser.GameObjects.Image[] = [];
  private readonly eyes: Phaser.GameObjects.Image[] = [];
  private readonly glimmers: Phaser.GameObjects.Image[] = [];
  private readonly seed: number;
  private viewW = 1;
  private viewH = 1;
  private enabled = true;
  /** Current light radius of the player (LIGHT.radius times the light stat) */
  private radius: number = LIGHT.radius;
  /** Set by the best lantern: the whole screen is lit */
  private lightsAll = false;
  /** While the watchman falls: the light shrinks to this share (1 = as usual) and a black layer closes in */
  private fadeLight = 1;
  private fading = false;
  private drawnRadius: number = LIGHT.radius;
  private readonly blackout: Phaser.GameObjects.Rectangle;

  constructor(
    scene: Phaser.Scene,
    private readonly player: Target,
    /** Extra lights each frame, e.g. bloomed herbs */
    private readonly extraLights: () => LightSource[],
    /** Enemies: in the dark only their eyes show */
    private readonly lurkers: () => readonly Lurker[],
    /** XP gems: they glimmer faintly in the dark */
    private readonly gems: () => readonly Glimmer[],
    seed: number,
  ) {
    this.seed = seed >>> 0;
    this.darknessTexture = (
      scene.textures.exists(DARKNESS_KEY)
        ? (scene.textures.get(DARKNESS_KEY) as Phaser.Textures.CanvasTexture)
        : scene.textures.createCanvas(DARKNESS_KEY, DARKNESS_TEXTURE, DARKNESS_TEXTURE)
    )!;
    this.darkness = scene.add.image(0, 0, DARKNESS_KEY).setDepth(8).setTint(LIGHT.color);
    this.blackout = scene.add.rectangle(0, 0, 10, 10, 0x000000).setDepth(8.3).setVisible(false);
    for (let i = 0; i < MAX_TORCHES; i++) {
      this.torches.push(scene.add.image(0, 0, 'torch').setOrigin(0.5, 0.9).setDepth(1.5).setVisible(false));
    }
    for (let i = 0; i < MAX_EYES; i++) {
      this.eyes.push(
        scene.add.image(0, 0, 'eyes').setDepth(8.2).setScale(1.4).setTint(LIGHT.eyesColor).setVisible(false),
      );
    }
    for (let i = 0; i < MAX_GLIMMERS; i++) {
      this.glimmers.push(
        scene.add.image(0, 0, 'gem').setDepth(8.15).setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
      );
    }
    for (let i = 0; i < MAX_GLOWS; i++) {
      this.glows.push(
        scene.add.image(0, 0, 'light').setDepth(8.1).setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
      );
    }
  }

  /** Switches darkness and glows on or off (torches stay as decoration). */
  setEnabled(on: boolean): void {
    this.enabled = on;
    this.darkness.setVisible(on && !this.lightsAll);
    if (!on) for (const g of [...this.glows, ...this.eyes, ...this.glimmers]) g.setVisible(false);
  }

  /** The best lantern lights up the whole screen: no darkness and no eyes, only the warm glows. */
  setLightsAll(on: boolean): void {
    this.lightsAll = on;
    this.darkness.setVisible(this.enabled && !on);
    if (on) for (const e of [...this.eyes, ...this.glimmers]) e.setVisible(false);
  }

  /** The player's light stat changed (e.g. Lantern Oil): grows or shrinks the light circle. */
  setRadiusScale(scale: number): void {
    const radius = LIGHT.radius * scale;
    if (Math.abs(radius - this.radius) < 0.5) return;
    this.radius = radius;
    this.redraw();
  }

  /**
   * The watchman falls: the light circle shrinks to `light` of its size (even with the best lantern, it
   * starts from the whole screen) and a black layer fades in. Redrawn in steps, which is cheap enough.
   */
  setFade(light: number, black: number): void {
    this.fading = true;
    this.fadeLight = Math.min(1, light);
    this.darkness.setVisible(this.enabled);
    this.blackout.setVisible(black > 0).setAlpha(black);
    this.redraw();
  }

  /** The light circle in px now, including the fade of a fall. */
  private lightRadius(): number {
    const full = this.lightsAll ? Math.max(this.radius, Math.hypot(this.viewW, this.viewH) / 2) : this.radius;
    return Math.max(6, full * this.fadeLight);
  }

  private redraw(force = false): void {
    if (this.darknessSize <= 0) return;
    const r = this.lightRadius();
    if (!force && Math.abs(r - this.drawnRadius) < 2) return;
    this.drawnRadius = r;
    this.drawDarkness(r / (this.darknessSize / 2));
  }

  /** The visible world area changed (screen size or zoom). */
  resize(viewW: number, viewH: number): void {
    this.viewW = viewW;
    this.viewH = viewH;
    // Cover the view from the player in the middle, with room for the flicker.
    const size = Math.ceil((Math.max(viewW, viewH) * 1.15) / 50) * 50;
    if (size !== this.darknessSize) {
      this.darknessSize = size;
      this.redraw(true);
    }
  }

  /** Darkness with a soft hole in the middle; `hole` is the light radius as a share of the half size. */
  private drawDarkness(hole: number): void {
    const n = DARKNESS_TEXTURE;
    const ctx = this.darknessTexture.getContext();
    ctx.clearRect(0, 0, n, n);
    const grad = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    const a = LIGHT.darkness;
    const stop = (at: number, alpha: number) =>
      grad.addColorStop(Math.min(1, at), `rgba(255,255,255,${alpha})`);
    stop(0, 0);
    stop(hole * 0.6, 0);
    stop(hole * 0.88, a * 0.55);
    stop(hole * 1.08, a * 0.92);
    stop(hole * 1.22, a);
    if (hole * 1.22 < 1) stop(1, a);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, n, n);
    // The corners stay fully dark (the gradient only reaches the inscribed circle).
    this.darknessTexture.refresh();
  }

  update(time: number): void {
    const flicker = (phase: number, amount: number) =>
      1 + (Math.sin(time * 0.009 + phase) * 0.6 + Math.sin(time * 0.023 + phase * 2) * 0.4) * amount;
    const { x, y } = this.player;

    const size = this.darknessSize * flicker(0, LIGHT.flicker);
    this.darkness.setPosition(x, y).setDisplaySize(size, size);
    if (this.fading) {
      this.blackout.setPosition(x, y).setSize(this.viewW + 160, this.viewH + 160);
    }

    const lights: LightSource[] = [];
    for (const t of this.placeTorches(x - this.viewW / 2, y - this.viewH / 2)) {
      lights.push({
        x: t.x,
        y: t.y - 14,
        radius: LIGHT.torchRadius * flicker(t.x * 0.01, 0.05),
        color: LIGHT.torchColor,
        strength: LIGHT.torchGlow,
        soft: true,
      });
    }
    lights.push(...this.extraLights());
    if (!this.enabled) return;
    let used = 0;
    for (const l of lights) {
      if (used >= MAX_GLOWS) break;
      this.glows[used]
        .setTexture(l.soft ? 'light-soft' : 'light')
        .setPosition(l.x, l.y)
        .setDisplaySize(l.radius * 2, l.radius * 2)
        .setTint(l.color ?? WARM)
        .setAlpha(l.strength ?? LIGHT.glowStrength)
        .setVisible(true);
      used += 1;
    }
    for (let i = used; i < MAX_GLOWS; i++) this.glows[i].setVisible(false);
    if (!this.lightsAll || this.fading) {
      this.placeEyes(x, y, time);
      this.placeGlimmers(x, y, time);
    }
  }

  /** XP gems beyond the light glimmer faintly, like the eyes but much softer. */
  private placeGlimmers(px: number, py: number, time: number): void {
    const inner = this.lightRadius() * 0.7;
    const outer = this.lightRadius() * 1.15;
    const halfW = this.viewW / 2 + 20;
    const halfH = this.viewH / 2 + 20;
    let used = 0;
    for (const g of this.gems()) {
      if (used >= MAX_GLIMMERS) break;
      const dx = g.x - px;
      const dy = g.y - py;
      if (Math.abs(dx) > halfW || Math.abs(dy) > halfH) continue;
      const d = Math.hypot(dx, dy);
      if (d < inner) continue;
      const depth = Math.min(1, (d - inner) / (outer - inner));
      const shimmer = 0.7 + Math.sin(time * 0.005 + g.x * 0.07 + g.y * 0.03) * 0.3;
      this.glimmers[used]
        .setTexture(g.texture.key)
        .setPosition(g.x, g.y)
        .setScale(g.scale)
        .setAlpha(depth * shimmer * LIGHT.gemGlimmer)
        .setVisible(true);
      used += 1;
    }
    for (let i = used; i < MAX_GLIMMERS; i++) this.glimmers[i].setVisible(false);
  }

  /** Enemies beyond the light show glowing eyes above the darkness, brighter the deeper in the dark. */
  private placeEyes(px: number, py: number, time: number): void {
    const inner = this.lightRadius() * 0.8;
    const outer = this.lightRadius() * 1.15;
    const halfW = this.viewW / 2 + 40;
    const halfH = this.viewH / 2 + 40;
    let used = 0;
    for (const e of this.lurkers()) {
      if (used >= MAX_EYES) break;
      if (!e.active) continue;
      const dx = e.x - px;
      const dy = e.y - py;
      if (Math.abs(dx) > halfW || Math.abs(dy) > halfH) continue;
      const d = Math.hypot(dx, dy);
      if (d < inner) continue;
      const depth = Math.min(1, (d - inner) / (outer - inner));
      // A slow, slightly uneven shimmer, so the eyes feel alive.
      const shimmer = 0.75 + Math.sin(time * 0.004 + e.x * 0.05) * 0.25;
      this.eyes[used]
        .setPosition(e.x, e.y - e.eyesY)
        .setScale(e.elite ? 2.2 : 1.4)
        .setTint(e.elite ? ELITE.eyesColor : LIGHT.eyesColor)
        .setAlpha(depth * shimmer)
        .setVisible(true);
      used += 1;
    }
    for (let i = used; i < MAX_EYES; i++) this.eyes[i].setVisible(false);
  }

  /** Shows the torches of the grid cells in view, reusing a small pool of images. */
  /** Torches on the ground; off where the fight goes indoors (the hut) */
  torchesOn = true;

  private placeTorches(left: number, top: number): { x: number; y: number }[] {
    const cell = LIGHT.torchCell;
    const placed: { x: number; y: number }[] = [];
    if (!this.torchesOn) {
      for (const t of this.torches) t.setVisible(false);
      return placed;
    }
    const x0 = Math.floor((left - cell) / cell);
    const y0 = Math.floor((top - cell) / cell);
    const x1 = Math.floor((left + this.viewW + cell) / cell);
    const y1 = Math.floor((top + this.viewH + cell) / cell);
    let used = 0;
    for (let cy = y0; cy <= y1 && used < MAX_TORCHES; cy++) {
      for (let cx = x0; cx <= x1 && used < MAX_TORCHES; cx++) {
        const h = hash32(this.seed, TORCH_SALT, cx, cy);
        if ((h % 1000) / 1000 >= LIGHT.torchChance) continue;
        const tx = cx * cell + (((h >>> 10) % 1000) / 1000) * cell * 0.8 + cell * 0.1;
        const ty = cy * cell + (((h >>> 20) % 1000) / 1000) * cell * 0.8 + cell * 0.1;
        this.torches[used].setPosition(tx, ty).setVisible(true);
        placed.push({ x: tx, y: ty });
        used += 1;
      }
    }
    for (let i = used; i < MAX_TORCHES; i++) this.torches[i].setVisible(false);
    return placed;
  }
}
