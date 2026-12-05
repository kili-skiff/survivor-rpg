import * as Phaser from 'phaser';
import { COLORS, css, FONT } from '../ui/theme';
import type { PanelFrame } from './CauldronPanel';

/** One thing you receive: its icon and what it is, e.g. "30 embers" */
export interface RewardItem {
  icon: string;
  label: string;
  /** A number in the label that counts up on the reward card (e.g. the embers) */
  amount?: number;
  /** What it is good for, shown as a tooltip in the dialogue */
  text?: string;
}

export interface RewardCardContent {
  /** Small line on top, e.g. "Quest complete" */
  heading: string;
  /** What was done, e.g. the quest's name */
  title: string;
  items: readonly RewardItem[];
}

export interface RewardCardOptions extends RewardCardContent {
  onClose(): void;
}

/** How long the card pops in, and how long amounts count up (ms) */
const POP_MS = 380;
const COUNT_MS = 900;
/** A tap closes it, but not at once, so the tap that claimed it does not */
const CLOSE_AFTER_MS = 500;

/**
 * A reward handed over: the card pops up with a warm glow and a burst of sparks, amounts count up, a tap
 * closes it. On top of any scene, above the village panels.
 */
export class RewardCard {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private tweens: Phaser.Tweens.Tween[] = [];
  private readonly openedAt: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly frame: PanelFrame,
    private readonly opts: RewardCardOptions,
  ) {
    this.openedAt = scene.time.now;
    this.build();
  }

  /** The card's game objects, e.g. to hide them from another camera */
  getObjects(): readonly Phaser.GameObjects.GameObject[] {
    return this.objects;
  }

  destroy(): void {
    for (const t of this.tweens) t.remove();
    this.tweens = [];
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }

  private build(): void {
    const { width: W, height: H, u } = this.frame;
    const shade = this.track(this.scene.add.rectangle(0, 0, W, H, 0x0c0a12, 0).setOrigin(0, 0));
    shade.setDepth(140).setInteractive();
    shade.on('pointerup', () => {
      if (this.scene.time.now - this.openedAt >= CLOSE_AFTER_MS) this.opts.onClose();
    });
    this.tween({ targets: shade, fillAlpha: 0.8, duration: 250 });

    const w = Math.min(W - 32 * u, 320 * u);
    const pad = 20 * u;
    const itemH = 44 * u;
    const card = this.track(this.scene.add.container(W / 2, H / 2).setDepth(141));

    // Measure first so the card fits.
    const heading = this.text(0, 0, this.opts.heading.toUpperCase(), 13, {
      fontStyle: 'bold',
      color: css(COLORS.accent),
    }).setOrigin(0.5, 0);
    heading.setLetterSpacing(3 * u);
    const title = this.text(0, 0, this.opts.title, 22, {
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: w - pad * 2 },
    }).setOrigin(0.5, 0);
    const items = this.opts.items;
    const h =
      pad + heading.height + 6 * u + title.height + 18 * u + items.length * (itemH + 8 * u) + 26 * u + pad;
    const top = -h / 2;

    // A warm glow behind the card that slowly breathes.
    const glow = this.scene.add
      .image(0, 0, 'light')
      .setTint(0xffb050)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(w * 1.9, w * 1.9)
      .setAlpha(0.55);
    this.tween({ targets: glow, alpha: 0.3, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const g = this.scene.add.graphics();
    g.fillStyle(COLORS.panel, 1).fillRoundedRect(-w / 2, top, w, h, 16 * u);
    g.lineStyle(2.5 * u, COLORS.accent, 1).strokeRoundedRect(-w / 2, top, w, h, 16 * u);
    card.add([glow, g, heading, title]);
    heading.setY(top + pad);
    title.setY(heading.y + heading.height + 6 * u);

    let y = title.y + title.height + 18 * u;
    for (const item of items) {
      const row = this.scene.add.graphics();
      row.fillStyle(0x000000, 0.25).fillRoundedRect(-w / 2 + pad, y, w - pad * 2, itemH, 10 * u);
      const icon = this.scene.add.image(0, y + itemH / 2, item.icon);
      icon.setScale((itemH - 10 * u) / Math.max(icon.width, icon.height));
      const label = this.text(0, y + itemH / 2, item.label, 18, { fontStyle: 'bold' }).setOrigin(0, 0.5);
      // Icon and label centred together in the row.
      const gap = 10 * u;
      const total = icon.displayWidth + gap + label.width;
      icon.setX(-total / 2 + icon.displayWidth / 2);
      label.setX(icon.x + icon.displayWidth / 2 + gap);
      card.add([row, icon, label]);
      if (item.amount !== undefined) this.countUp(label, item);
      y += itemH + 8 * u;
    }

    const hint = this.text(0, top + h - pad, 'Tap to continue', 12, { color: '#a1a1aa' }).setOrigin(0.5, 1);
    hint.setAlpha(0);
    card.add(hint);
    this.tween({ targets: hint, alpha: 1, delay: CLOSE_AFTER_MS + 200, duration: 300 });

    // Pop in, with a burst of sparks.
    card.setScale(0.6).setAlpha(0);
    this.tween({ targets: card, scale: 1, alpha: 1, duration: POP_MS, ease: 'Back.easeOut' });
    const sparks = this.track(
      this.scene.add
        .particles(W / 2, H / 2 + top + pad, 'light', {
          emitting: false,
          speed: { min: 120 * u, max: 320 * u },
          angle: { min: 200, max: 340 },
          gravityY: 260 * u,
          lifespan: { min: 600, max: 1100 },
          scale: { start: 0.12 * u, end: 0 },
          alpha: { start: 1, end: 0 },
          tint: [0xfff0b0, 0xffc060, 0xff8a30],
          blendMode: Phaser.BlendModes.ADD,
        })
        .setDepth(142),
    );
    this.scene.time.delayedCall(POP_MS * 0.5, () => sparks.active && sparks.explode(40));
  }

  /** The amount in the label counts up from 0 once the card has popped in. */
  private countUp(label: Phaser.GameObjects.Text, item: RewardItem): void {
    const amount = item.amount ?? 0;
    const shown = (n: number) => item.label.replace(String(amount), String(Math.round(n)));
    label.setText(shown(0));
    const state = { n: 0 };
    this.tween({
      targets: state,
      n: amount,
      delay: POP_MS,
      duration: COUNT_MS,
      ease: 'Cubic.easeOut',
      onUpdate: () => label.active && label.setText(shown(state.n)),
    });
  }

  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): void {
    this.tweens.push(this.scene.tweens.add(config));
  }

  private track<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.objects.push(o);
    return o;
  }

  /** Text inside the card (the card container owns it, so it is not tracked on its own). */
  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    opts: Phaser.Types.GameObjects.Text.TextStyle = {},
  ): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, value, {
      fontFamily: FONT,
      fontSize: `${Math.round(size * this.frame.u)}px`,
      color: '#ffffff',
      ...opts,
    });
  }
}
