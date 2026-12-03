import * as Phaser from 'phaser';
import { DECOR_ATLAS, DECOR_MAX_ACTIVE } from '../config/decor';
import type { BiomeId } from '../config/types';
import { chunkOf, decorForChunk } from '../logic/decor';
import { seedFromString } from '../logic/rng';

/** Above the ground tiles and the patches, below everything that moves */
const DEPTH = -9;
/** How far outside the view details are already shown (px) */
const MARGIN = 32;

/**
 * Plants, stones and bones scattered over the fight ground. Only the chunks around the view have images;
 * those are pooled (a group with a maximum), and a chunk gets its details back unchanged when you return to it.
 */
export class GroundDecor {
  private readonly pool: Phaser.GameObjects.Group;
  private readonly chunks = new Map<string, Phaser.GameObjects.Image[]>();
  private readonly seed: number;
  /** The range of chunks that was shown last, so nothing is recomputed while you stay in it */
  private range = '';

  constructor(
    scene: Phaser.Scene,
    private readonly biome: BiomeId,
    seedKey: string,
  ) {
    this.seed = seedFromString(seedKey);
    this.pool = scene.add.group({
      classType: Phaser.GameObjects.Image,
      maxSize: DECOR_MAX_ACTIVE,
      runChildUpdate: false,
    });
  }

  /** Call every frame with the centre of the view and its size (world px). */
  update(centerX: number, centerY: number, viewW: number, viewH: number): void {
    // A small margin (the biggest detail is about 40 px wide), so details are in place as they scroll into view.
    const x0 = chunkOf(centerX - viewW / 2 - MARGIN);
    const x1 = chunkOf(centerX + viewW / 2 + MARGIN);
    const y0 = chunkOf(centerY - viewH / 2 - MARGIN);
    const y1 = chunkOf(centerY + viewH / 2 + MARGIN);
    const range = `${x0},${y0},${x1},${y1}`;
    if (range === this.range) return;
    this.range = range;

    for (const [key, images] of this.chunks) {
      const [cx, cy] = key.split(',').map(Number);
      if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) continue;
      for (const image of images) this.pool.killAndHide(image);
      this.chunks.delete(key);
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx},${cy}`;
        if (!this.chunks.has(key)) this.chunks.set(key, this.fill(cx, cy));
      }
    }
  }

  private fill(cx: number, cy: number): Phaser.GameObjects.Image[] {
    const images: Phaser.GameObjects.Image[] = [];
    for (const p of decorForChunk(this.seed, this.biome, cx, cy)) {
      const image = this.pool.get(p.x, p.y, DECOR_ATLAS.key, p.frame) as Phaser.GameObjects.Image | null;
      if (!image) break; // the pool is full: leave the rest of this chunk bare
      image.setTexture(DECOR_ATLAS.key, p.frame).setPosition(p.x, p.y).setFlipX(p.flipX);
      image.setDepth(DEPTH).setActive(true).setVisible(true);
      images.push(image);
    }
    return images;
  }

  /** Number of details shown now (for the dev readout and tests in the browser). */
  get shown(): number {
    let n = 0;
    for (const images of this.chunks.values()) n += images.length;
    return n;
  }

  destroy(): void {
    this.chunks.clear();
    this.pool.destroy(true);
  }
}
