import * as Phaser from 'phaser';
import type { PlayerStats } from '../config/types';
import { summarizeBuild } from '../logic/buildSummary';
import { statLines } from '../logic/statLines';
import type { Loadout } from '../logic/stats';
import { ChipBoard } from '../ui/ChipBoard';
import { COLORS, css, FONT } from '../ui/theme';
import type { PanelFrame } from './CauldronPanel';

export interface BuildPanelOptions {
  loadout: Loadout;
  stats: PlayerStats;
  /** A small line under the title, e.g. what the build is */
  subtitle?: string;
  /** Draws its own dark shade (a scene without an overlay of its own needs one) */
  shade?: boolean;
  /** Called for every object the panel makes, e.g. to put it on a certain camera */
  adopt?: (o: Phaser.GameObjects.GameObject) => void;
  onClose(): void;
}

/**
 * What you carry and how strong it makes you: weapons, skills, items and modifiers as chips (tap or hover for
 * what each does), and the stats in two columns. A panel on top of any scene, used by the pause menu in a
 * fight and by the map.
 */
export class BuildPanel {
  private objects: Phaser.GameObjects.GameObject[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly frame: PanelFrame,
    private readonly opts: BuildPanelOptions,
  ) {
    this.build();
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }

  private track<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.objects.push(o);
    this.opts.adopt?.(o);
    return o;
  }

  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    opts: Phaser.Types.GameObjects.Text.TextStyle = {},
  ) {
    return this.track(
      this.scene.add
        .text(x, y, value, {
          fontFamily: FONT,
          fontSize: `${Math.round(size * this.frame.u)}px`,
          color: '#ffffff',
          align: 'center',
          ...opts,
        })
        .setOrigin(0.5)
        .setDepth(52),
    );
  }

  private build(): void {
    const { width: W, height: H, u, sa } = this.frame;
    const wide = W > H * 1.3;
    if (this.opts.shade) {
      this.track(
        this.scene.add.rectangle(0, 0, W, H, 0x0c0a12, 0.95).setOrigin(0, 0).setDepth(49).setInteractive(),
      );
    }
    const board = new ChipBoard(this.scene, u, (o) => this.track(o), { left: sa.left, right: sa.right });
    board.attachBackdrop();
    const left = sa.left + 16 * u;
    const right = W - sa.right - 16 * u;
    const top = sa.top + 12 * u;
    this.text(W / 2, top + 20 * u, 'Your build', wide ? 24 : 28, {
      fontStyle: 'bold',
      color: css(COLORS.accent),
    });
    let bodyTop = top + 56 * u;
    if (this.opts.subtitle) {
      this.text(W / 2, top + 44 * u, this.opts.subtitle, 12, { color: '#a1a1aa' });
      bodyTop += 14 * u;
    }
    // ✕ like on the village panels.
    this.text(right - 12 * u, top + 20 * u, '✕', 22, { fontStyle: 'bold', color: '#d4d4d8' });
    const close = this.track(
      this.scene.add
        .zone(right - 12 * u, top + 20 * u, 48 * u, 48 * u)
        .setDepth(55)
        .setInteractive({ useHandCursor: true }),
    );
    close.on('pointerup', () => this.opts.onClose());

    const build = summarizeBuild(this.opts.loadout);
    const stats = statLines(this.opts.stats);
    const half = (left + right) / 2;
    // Landscape: chips on the left, stats on the right; portrait: chips on top, stats below.
    const chipRegion = wide ? { left, right: half - 10 * u } : { left, right };
    let y = bodyTop;
    y = board.row(
      y,
      'WEAPONS',
      '#fcd34d',
      build.weapons.map((w) => board.iconSlot(w, 0xfcd34d)),
      chipRegion,
    );
    y = board.row(
      y,
      'SKILLS',
      '#7dd3fc',
      build.skills.map((k) => board.iconSlot(k, 0x7dd3fc)),
      chipRegion,
    );
    if (build.items.length > 0)
      y = board.row(
        y,
        'ITEMS',
        '#fda4af',
        build.items.map((i) => board.iconSlot(i, 0xfb7185)),
        chipRegion,
      );
    if (build.modifiers.length > 0)
      y = board.row(
        y,
        'MODIFIERS',
        '#c4b5fd',
        build.modifiers.map((m) => board.iconSlot(m, 0xc4b5fd, 'Modifier')),
        chipRegion,
      );
    if (build.items.length === 0 && build.modifiers.length === 0)
      this.text(chipRegion.left + (chipRegion.right - chipRegion.left) / 2, y + 6 * u, 'No items yet', 13, {
        color: '#a1a1aa',
      });

    // Stats in two columns: the label on the left, the value on the right.
    const area = wide ? { left: half + 10 * u, right } : { left, right };
    const sy = wide ? bodyTop : y + 10 * u;
    this.text((area.left + area.right) / 2, sy, 'STATS', 12, {
      fontStyle: 'bold',
      color: '#fcd9a8',
    }).setOrigin(0.5, 0);
    const colGap = 16 * u;
    const colW = (area.right - area.left - colGap) / 2;
    const per = Math.ceil(stats.length / 2);
    const lineH = Math.min(22 * u, (H - sy - 40 * u - sa.bottom) / per);
    stats.forEach((line, i) => {
      const col = Math.floor(i / per);
      const row = i % per;
      const x = area.left + col * (colW + colGap);
      const ly = sy + 22 * u + row * lineH;
      this.text(x, ly, line.label, 12, { color: '#d4d4d8', align: 'left' }).setOrigin(0, 0);
      this.text(x + colW, ly, line.value, 12, { fontStyle: 'bold', align: 'right' }).setOrigin(1, 0);
    });
  }
}
