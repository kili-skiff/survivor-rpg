import * as Phaser from 'phaser';
import type { BuildIcon } from '../logic/buildSummary';
import { COLORS, FONT } from './theme';

export interface ChipTip {
  heading: string;
  lines: string[];
  columns?: number;
}

export interface ChipOpts {
  texture?: string;
  label?: string;
  level?: number;
  color: number;
  tip?: ChipTip;
}

/** A chip to lay out: its width and how to draw it at a spot. */
export interface ChipSlot {
  w: number;
  draw: (x: number, y: number, h: number) => void;
}

/**
 * Small rounded chips with an icon and/or a label, laid out in centred rows. Hover (mouse) or a tap (touch)
 * on a chip opens a box with its details; a tap anywhere else, on the box or on the chip again closes it.
 * Used on the fall screen and in the pause menu. Everything it makes goes through `track`, so the scene's
 * overlay cleans it up.
 */
export class ChipBoard {
  private tipObjects: Phaser.GameObjects.GameObject[] = [];
  /** The chip whose tip is open, so a second tap on it closes it */
  private owner: unknown = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly u: number,
    private readonly track: <T extends Phaser.GameObjects.GameObject>(o: T) => T,
    private readonly margin: { left: number; right: number },
  ) {}

  /** A tap anywhere else (even on the black) closes an open tip; chips and the tip sit above it. */
  attachBackdrop(): void {
    const { width, height } = this.scene.scale;
    const backdrop = this.track(
      this.scene.add
        .zone(width / 2, height / 2, width, height)
        .setDepth(50)
        .setInteractive(),
    );
    backdrop.on('pointerdown', () => this.hideTip());
  }

  hideTip(): void {
    for (const o of this.tipObjects) o.destroy();
    this.tipObjects = [];
    this.owner = null;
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
          fontSize: `${Math.round(size * this.u)}px`,
          color: '#ffffff',
          align: 'center',
          ...opts,
        })
        .setOrigin(0.5)
        .setDepth(52),
    );
  }

  /** Shows `lines` (one or two columns) as a box in the middle of the screen; `heading` is the bold first line. */
  showTip(heading: string, lines: string[], columns = 1): void {
    this.hideTip();
    const { width: W, height: H } = this.scene.scale;
    const u = this.u;
    const pad = 12 * u;
    const colW = Math.min(columns === 1 ? 270 * u : 150 * u, (W - 40 * u) / columns);
    const gap = 4 * u;
    const head = this.text(0, 0, heading, 14, {
      fontStyle: 'bold',
      color: '#fcd9a8',
      wordWrap: { width: colW * columns },
    }).setOrigin(0.5, 0);
    const per = Math.ceil(lines.length / columns);
    // Lay the lines out first (they may wrap), so the box can be sized to them.
    const items = lines.map((line, i) => {
      const t = this.text(0, 0, line, 12, {
        color: '#e5e7eb',
        align: 'left',
        wordWrap: { width: colW - 6 * u },
      })
        .setOrigin(0, 0)
        .setDepth(61);
      return { t, col: Math.floor(i / per) };
    });
    const colH = new Array<number>(columns).fill(0);
    for (const it of items) colH[it.col] += it.t.height + gap;
    const bodyH = Math.max(...colH);
    const boxW = colW * columns + pad * 2;
    const boxH = head.height + 8 * u + bodyH + pad * 2 - gap;
    const x = W / 2 - boxW / 2;
    const y = H / 2 - boxH / 2;
    const g = this.track(this.scene.add.graphics().setDepth(60));
    g.fillStyle(0x0c0a14, 0.97).fillRoundedRect(x, y, boxW, boxH, 12 * u);
    g.lineStyle(2 * u, COLORS.panelEdge, 1).strokeRoundedRect(x, y, boxW, boxH, 12 * u);
    // A tap on the box closes it too.
    const close = this.track(
      this.scene.add
        .zone(W / 2, H / 2, boxW, boxH)
        .setDepth(62)
        .setInteractive(),
    );
    close.on('pointerdown', () => this.hideTip());
    head.setPosition(W / 2, y + pad).setDepth(61);
    this.tipObjects.push(g, head, close);
    const cursor = new Array<number>(columns).fill(y + pad + head.height + 8 * u);
    for (const it of items) {
      it.t.setPosition(x + pad + it.col * colW, cursor[it.col]);
      cursor[it.col] += it.t.height + gap;
      this.tipObjects.push(it.t);
    }
  }

  /** One chip: a rounded box with an icon and/or a short label, and its tip. */
  chip(x: number, y: number, w: number, h: number, opts: ChipOpts): void {
    const u = this.u;
    const g = this.track(this.scene.add.graphics().setDepth(51));
    g.fillStyle(opts.color, 0.14).fillRoundedRect(x, y, w, h, 10 * u);
    g.lineStyle(2 * u, opts.color, 0.9).strokeRoundedRect(x, y, w, h, 10 * u);
    let tx = x + w / 2;
    if (opts.texture) {
      const size = h - 12 * u;
      const ix = opts.label ? x + 8 * u : x + w / 2 - size / 2;
      this.track(
        this.scene.add
          .image(ix, y + h / 2 - size / 2, opts.texture)
          .setOrigin(0, 0)
          .setDisplaySize(size, size)
          .setDepth(52),
      );
      if (opts.level !== undefined) {
        this.text(ix + size, y + h / 2 + size / 2, String(opts.level), 10, {
          fontStyle: 'bold',
          stroke: '#000',
          strokeThickness: 3,
        })
          .setOrigin(1, 1)
          .setDepth(53);
      }
      tx = x + 8 * u + size + (w - 16 * u - size) / 2;
    }
    if (opts.label) this.text(tx, y + h / 2, opts.label, 14, { fontStyle: 'bold' });
    const tip = opts.tip;
    if (!tip) return;
    const zone = this.track(
      this.scene.add
        .zone(x + w / 2, y + h / 2, w, h)
        .setDepth(54)
        .setInteractive({ useHandCursor: true }),
    );
    const show = () => {
      this.showTip(tip.heading, tip.lines, tip.columns);
      this.owner = zone;
    };
    zone.on('pointerover', (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch) show();
    });
    zone.on('pointerout', (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch && this.owner === zone) this.hideTip();
    });
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!p.wasTouch) return;
      if (this.owner === zone) this.hideTip();
      else show();
    });
  }

  /** A chip with a short label (width given) */
  labelSlot(label: string, w: number, color: number, tip?: ChipTip): ChipSlot {
    return { w: w * this.u, draw: (x, y, h) => this.chip(x, y, w * this.u, h, { label, color, tip }) };
  }

  /** A square chip for a weapon, item or modifier; its tip is the name, the level and what it does. */
  iconSlot(icon: BuildIcon, color: number, kind?: string): ChipSlot {
    const w = 54 * this.u;
    const lines = kind ? [kind, icon.text] : [`Level ${icon.level}`, icon.text];
    return {
      w,
      draw: (x, y, h) =>
        this.chip(x, y, w, h, {
          texture: icon.texture,
          level: kind ? undefined : icon.level,
          color,
          tip: { heading: icon.name, lines },
        }),
    };
  }

  /** Lays chips out in centred rows below a small title. Returns the next y. */
  row(
    y: number,
    title: string,
    titleColor: string,
    chips: ChipSlot[],
    region?: { left: number; right: number },
  ): number {
    const { width: W } = this.scene.scale;
    const u = this.u;
    const left = region?.left ?? this.margin.left;
    const right = region?.right ?? W - this.margin.right;
    const cx = (left + right) / 2;
    if (title) {
      const head = this.text(cx, y, title, 12, { fontStyle: 'bold', color: titleColor }).setOrigin(0.5, 0);
      y += head.height + 8 * u;
    }
    const h = 40 * u;
    const gap = 8 * u;
    const maxW = right - left - (region ? 0 : 40 * u);
    let line: ChipSlot[] = [];
    const flush = () => {
      if (line.length === 0) return;
      const total = line.reduce((a, c) => a + c.w, 0) + gap * (line.length - 1);
      let x = cx - total / 2;
      for (const c of line) {
        c.draw(x, y, h);
        x += c.w + gap;
      }
      y += h + gap;
      line = [];
    };
    for (const chip of chips) {
      const used = line.reduce((a, c) => a + c.w, 0) + gap * line.length;
      if (used + chip.w > maxW) flush();
      line.push(chip);
    }
    flush();
    return y + 6 * u;
  }
}
