import * as Phaser from 'phaser';
import { MAP_FOG, type FogLayer } from '../config/mapFog';
import { WORLD } from '../config/world';
import { fogDensity } from '../logic/fogNoise';
import { COLORS } from './theme';

/** Fog sits above the tiles and herbs but below the selection, quest marks, fires and the player. */
const FOG_DEPTH = 0.4;
/** Firelight sits on top of the fog: it lights the land, but the wisps stay visible through it. */
const GLOW_DEPTH = 0.45;
/** Covers the fog over unexplored hexes: above the fog sheets, below the firelight. */
const COVER_DEPTH = 0.43;
const LIGHT_TEXTURE = 'light';

interface Sheet {
  def: FogLayer;
  sprite: Phaser.GameObjects.TileSprite;
  /** Offset so the sheets do not breathe in step */
  phase: number;
  /** Scrolled distance in texture pixels */
  x: number;
  y: number;
}

interface Glow {
  image: Phaser.GameObjects.Image;
  phase: number;
}

/** The part of the map on screen, in map coordinates */
export interface FogView {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Night fog over the world map: soft sheets of cloud drifting slowly in different directions. The sheets
 * only cover the screen and follow the camera, while the clouds stay put on the land below, so the map can
 * go on without an edge.
 * Explored tiles stay readable through it, unexplored hexes stay black, and a lit watchfire adds
 * warm light around it without clearing the fog away. Purely visual.
 */
export class MapFog {
  private readonly sheets: Sheet[] = [];
  private readonly glows = new Map<string, Glow>();
  private readonly cover: Phaser.GameObjects.Graphics;
  /** The land outside the map: the fog stays as faint as over unexplored hexes */
  private readonly outside: Phaser.GameObjects.Graphics;
  private hexSize = 1;
  private readonly hasLight: boolean;

  /**
   * `village` is the village's hex key. `track` is called with every object the fog makes later on (the
   * firelight of watchfires coming into view), e.g. to hide it from the HUD camera.
   */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly village: string,
    private readonly track: (object: Phaser.GameObjects.GameObject) => void,
  ) {
    MAP_FOG.layers.forEach((def, i) => {
      this.ensureTexture(scene, def);
      const sprite = scene.add
        .tileSprite(0, 0, 1, 1, def.key)
        .setDepth(FOG_DEPTH + i * 0.001)
        .setTint(def.color);
      this.sheets.push({ def, sprite, phase: i * 2.1, x: i * 97, y: i * 53 });
    });
    this.cover = scene.add.graphics().setDepth(COVER_DEPTH);
    this.outside = scene.add.graphics().setDepth(COVER_DEPTH);
    this.hasLight = scene.textures.exists(LIGHT_TEXTURE);
  }

  /** The objects the fog has from the start (the HUD camera must ignore them; later ones go to `track`). */
  objects(): Phaser.GameObjects.GameObject[] {
    return [...this.sheets.map((s) => s.sprite), this.cover, this.outside];
  }

  /** How far the firelight of a watchfire reaches, in hexes (the fog keeps fires this close in view). */
  static glowReachHexes(): number {
    return Math.max(
      WORLD.watchfireRevealRadius * 1.5 + MAP_FOG.fireGlow.extraHexes,
      MAP_FOG.villageGlow.radiusHexes,
    );
  }

  /** Sizes the fog to the hex size; `radius` is how far the map goes for now (rings). */
  layout(hexSize: number, radius: number): void {
    this.hexSize = hexSize;
    for (const { def, sprite } of this.sheets) {
      const scale = (def.tileHexes * hexSize) / MAP_FOG.textureSize;
      sprite.setTileScale(scale, scale);
    }
    this.drawOutside(hexSize, radius);
    for (const [key, glow] of this.glows) this.placeGlow(key, glow, glow.image.x, glow.image.y);
  }

  /**
   * The watchfires (and the village) near the screen, by hex key with their position on the map. Their
   * firelight is made when they come close and dropped when they are far off screen.
   */
  setFires(fires: ReadonlyMap<string, { x: number; y: number }>): void {
    for (const [key, glow] of this.glows) {
      if (fires.has(key)) continue;
      glow.image.destroy();
      this.glows.delete(key);
    }
    if (!this.hasLight) return;
    for (const [key, p] of fires) {
      let glow = this.glows.get(key);
      if (!glow) {
        const image = this.scene.add
          .image(0, 0, LIGHT_TEXTURE)
          .setDepth(GLOW_DEPTH)
          .setTint(MAP_FOG.fireGlow.color)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setVisible(false);
        this.track(image);
        // The flicker's phase comes from the key, so a fire flickers the same whenever it comes back.
        let phase = 0;
        for (let i = 0; i < key.length; i++) phase = (phase * 31 + key.charCodeAt(i)) % 1000;
        glow = { image, phase: phase / 100 };
        this.glows.set(key, glow);
      }
      this.placeGlow(key, glow, p.x, p.y);
    }
  }

  private placeGlow(key: string, glow: Glow, x: number, y: number): void {
    const fireRadius = WORLD.watchfireRevealRadius * 1.5 + MAP_FOG.fireGlow.extraHexes;
    const radius = key === this.village ? MAP_FOG.villageGlow.radiusHexes : fireRadius;
    glow.image.setPosition(x, y).setDisplaySize(radius * 2 * this.hexSize, radius * 2 * this.hexSize);
  }

  /**
   * Keeps the fog faint outside the map. The map is a big hexagon around the village;
   * the outside is the ring between it and a much larger copy, covered like the unexplored hexes.
   */
  private drawOutside(hexSize: number, radius: number): void {
    const g = this.outside;
    g.clear();
    // The season's map has no edge; only smaller test maps have an outside.
    if (!Number.isFinite(radius)) return;
    g.fillStyle(COLORS.bg, MAP_FOG.unexploredCover);
    // Corner hexes sit 'sqrt(3) * radius' from the village; the straight edges are 1.5 * radius away.
    const apothem = 1.5 * radius * hexSize + MAP_FOG.edgeHexes * hexSize;
    const reach = apothem / Math.cos(Math.PI / 6);
    const corner = (k: number, scale: number) => {
      const a = Math.PI / 6 + (Math.PI / 3) * k;
      return { x: Math.cos(a) * reach * scale, y: Math.sin(a) * reach * scale };
    };
    for (let k = 0; k < 6; k++) {
      const quad = [corner(k, 1), corner(k + 1, 1), corner(k + 1, 4), corner(k, 4)];
      g.beginPath();
      quad.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
      g.closePath();
      g.fillPath();
    }
  }

  /**
   * Hides most of the fog over unexplored hexes, so they stay as black as the map made them.
   * `hexes` are the centres of the unexplored hexes, `fill` is their colour, `size` the hex radius.
   */
  drawCover(hexes: readonly { x: number; y: number }[], fill: number, size: number): void {
    const g = this.cover;
    g.clear();
    g.fillStyle(fill, MAP_FOG.unexploredCover);
    for (const { x, y } of hexes) {
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        if (i === 0) g.moveTo(x + size * Math.cos(a), y + size * Math.sin(a));
        else g.lineTo(x + size * Math.cos(a), y + size * Math.sin(a));
      }
      g.closePath();
      g.fillPath();
    }
  }

  /**
   * Moves the fog on. `view` is the part of the map on screen, `lit` tells which watchfires burn (the
   * village always glows); `showFog` switches the clouds off (dev reveal), the firelight stays.
   */
  update(
    deltaSec: number,
    time: number,
    view: FogView,
    lit: (key: string) => boolean,
    showFog: boolean,
  ): void {
    const size = MAP_FOG.textureSize;
    // The sheets cover the screen and a little more, so drifting clouds never show an edge.
    const margin = 2 * this.hexSize;
    const left = view.left - margin;
    const top = view.top - margin;
    const w = view.right - view.left + margin * 2;
    const h = view.bottom - view.top + margin * 2;
    const wrap = (v: number) => ((v % size) + size) % size;
    for (const s of this.sheets) {
      const scale = s.sprite.tileScaleX || 1;
      // Drift in hexes per second, converted to texture pixels.
      s.x = (s.x + ((s.def.driftX * this.hexSize) / scale) * deltaSec) % size;
      s.y = (s.y + ((s.def.driftY * this.hexSize) / scale) * deltaSec) % size;
      const breath = 1 + s.def.breath * Math.sin((time * Math.PI * 2) / s.def.breathSec + s.phase);
      s.sprite
        .setPosition(left + w / 2, top + h / 2)
        .setSize(w, h)
        // The pattern moves with the sheet's position, so the clouds stay put on the land as the camera moves.
        .setTilePosition(wrap(s.x + left / scale), wrap(s.y + top / scale))
        .setAlpha(Math.min(1, s.def.alpha * breath))
        .setVisible(showFog);
    }
    this.cover.setVisible(showFog);
    this.outside.setVisible(showFog);
    const { strength, flicker } = MAP_FOG.fireGlow;
    for (const [key, glow] of this.glows) {
      const isVillage = key === this.village;
      const on = isVillage || lit(key);
      glow.image.setVisible(on);
      if (!on) continue;
      const wobble = Math.sin(time * 7 + glow.phase) * 0.5 + Math.sin(time * 13 + glow.phase * 2) * 0.5;
      glow.image.setAlpha((isVillage ? MAP_FOG.villageGlow.strength : strength) * (1 + wobble * flicker));
    }
  }

  /** Builds a seamless, soft cloud texture once; scene restarts reuse it. */
  private ensureTexture(scene: Phaser.Scene, def: FogLayer): void {
    if (scene.textures.exists(def.key)) return;
    const n = MAP_FOG.textureSize;
    const texture = scene.textures.createCanvas(def.key, n, n);
    if (!texture) return;
    const ctx = texture.getContext();
    const pixels = ctx.createImageData(n, n);
    const density = fogDensity(n, def.seed, def);
    for (let i = 0; i < density.length; i++) {
      // White with the density as opacity; the layer's colour comes from the tint.
      pixels.data[i * 4] = 255;
      pixels.data[i * 4 + 1] = 255;
      pixels.data[i * 4 + 2] = 255;
      pixels.data[i * 4 + 3] = density[i];
    }
    ctx.putImageData(pixels, 0, 0);
    texture.refresh();
  }
}
