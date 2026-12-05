import * as Phaser from 'phaser';
import { COLORS, css, FONT } from '../ui/theme';
import type { PanelFrame } from './CauldronPanel';
import type { RewardItem } from './RewardCard';

export interface DialogueButton {
  label: string;
  onClick(): void;
  primary?: boolean;
  /** Texture shown left of the label, e.g. the item you receive */
  icon?: string;
}

export interface DialoguePanelOptions {
  name: string;
  role: string;
  /** Badge colour of the speaker */
  color: number;
  text: string;
  buttons: DialogueButton[];
  /** Hide everything behind the card (the very first screen), instead of dimming it */
  opaque?: boolean;
  /** What you get, shown as icons under the text: gifts ("You receive") or a quest's reward ("Reward") */
  rewards?: { title: string; items: readonly RewardItem[] };
}

/**
 * A villager talking: name, text and up to two buttons. A panel on top of any scene, so the menu
 * village can later open it when you walk up to someone.
 */
export class DialoguePanel {
  private objects: Phaser.GameObjects.GameObject[] = [];
  /** The open tooltip of a reward chip */
  private tip: Phaser.GameObjects.GameObject[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly frame: PanelFrame,
    private readonly opts: DialoguePanelOptions,
  ) {
    this.build();
  }

  /** The panel's game objects, e.g. to hide them from another camera */
  getObjects(): readonly Phaser.GameObjects.GameObject[] {
    return this.objects;
  }

  destroy(): void {
    this.hideTip();
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }

  private build(): void {
    const { width: W, height: H, u, sa } = this.frame;
    const shade = this.track(
      this.scene.add.rectangle(0, 0, W, H, 0x0c0a12, this.opts.opaque ? 1 : 0.85).setOrigin(0, 0),
    );
    shade.setDepth(100).setInteractive();
    // A tap anywhere else closes an open tooltip.
    shade.on('pointerdown', () => this.hideTip());

    // Wider on a wide screen, so a long text needs fewer lines of the little height there is.
    const w = Math.min(W - sa.left - sa.right - 32 * u, (W > H * 1.3 ? 600 : 440) * u);
    const x = W / 2 - w / 2;
    const pad = 18 * u;
    const badge = 22 * u;

    // Measure the text first so the card fits it.
    const name = this.text(x + pad + badge * 2 + 12 * u, 0, this.opts.name, 17, { fontStyle: 'bold' });
    const role = this.text(name.x, 0, this.opts.role, 12, { color: '#a1a1aa' });
    const body = this.text(x + pad, 0, this.opts.text, 14, {
      color: '#e4e4e7',
      lineSpacing: 4 * u,
      wordWrap: { width: w - pad * 2 },
    });
    const buttonH = 46 * u;
    const rewardH = this.opts.rewards ? 16 * u + 6 * u + 40 * u + 18 * u : 0;
    const frameH = (bodyH: number) => pad + badge * 2 + 16 * u + bodyH + 20 * u + rewardH + buttonH + pad;
    // A text too long for the screen gets a smaller font, down to a size that still reads well.
    const room = H - sa.top - sa.bottom - 24 * u;
    for (let size = 13; size >= 11 && frameH(body.height) > room; size--) {
      body.setFontSize(Math.round(size * u)).setLineSpacing(3 * u);
    }
    const h = frameH(body.height);
    const y = Math.max(sa.top + 16 * u, H / 2 - h / 2);

    const g = this.track(this.scene.add.graphics().setDepth(101));
    g.fillStyle(COLORS.panel, 1).fillRoundedRect(x, y, w, h, 14 * u);
    g.lineStyle(2 * u, this.opts.color, 0.9).strokeRoundedRect(x, y, w, h, 14 * u);
    g.fillStyle(this.opts.color, 0.25).fillCircle(x + pad + badge, y + pad + badge, badge);
    g.lineStyle(2 * u, this.opts.color, 1).strokeCircle(x + pad + badge, y + pad + badge, badge);
    this.text(x + pad + badge, y + pad + badge, this.opts.name.split(' ').pop()![0], 20, {
      fontStyle: 'bold',
      color: css(this.opts.color),
    }).setOrigin(0.5);
    name.setY(y + pad + 4 * u);
    role.setY(y + pad + 26 * u);
    body.setY(y + pad + badge * 2 + 16 * u);
    if (this.opts.rewards) this.rewardRow(x, body.y + body.height + 18 * u, w, this.opts.rewards);

    const by = y + h - pad - buttonH / 2;
    const buttons = this.opts.buttons.slice(0, 2);
    const bw = buttons.length === 1 ? Math.min(220 * u, w - pad * 2) : (w - pad * 2 - 12 * u) / 2;
    buttons.forEach((b, i) => {
      const bx = buttons.length === 1 ? W / 2 : x + pad + bw / 2 + i * (bw + 12 * u);
      this.button(bx, by, bw, buttonH, b);
    });
  }

  /** A title and the items you get as chips side by side, centred in the card. */
  private rewardRow(
    x: number,
    y: number,
    w: number,
    rewards: NonNullable<DialoguePanelOptions['rewards']>,
  ): void {
    const { u } = this.frame;
    this.text(x + w / 2, y, rewards.title.toUpperCase(), 11, {
      fontStyle: 'bold',
      color: css(COLORS.accent),
    })
      .setOrigin(0.5, 0)
      .setLetterSpacing(2 * u);
    const chipH = 40 * u;
    const cy = y + 22 * u + chipH / 2;
    const gap = 10 * u;
    const chips = rewards.items.map((item) => {
      const icon = this.track(this.scene.add.image(0, cy, item.icon).setDepth(102));
      icon.setScale((chipH - 12 * u) / Math.max(icon.width, icon.height));
      const label = this.text(0, cy, item.label, 14, { fontStyle: 'bold' }).setOrigin(0, 0.5);
      const cw = 10 * u + icon.displayWidth + 8 * u + label.width + 12 * u;
      return { icon, label, cw, text: item.text };
    });
    const total = chips.reduce((s, c) => s + c.cw, 0) + gap * (chips.length - 1);
    const g = this.track(this.scene.add.graphics().setDepth(101));
    let cx = x + w / 2 - total / 2;
    for (const c of chips) {
      g.fillStyle(0x000000, 0.28).fillRoundedRect(cx, cy - chipH / 2, c.cw, chipH, 10 * u);
      g.lineStyle(1.5 * u, COLORS.accent, 0.55).strokeRoundedRect(cx, cy - chipH / 2, c.cw, chipH, 10 * u);
      c.icon.setX(cx + 10 * u + c.icon.displayWidth / 2);
      c.label.setX(cx + 10 * u + c.icon.displayWidth + 8 * u);
      const text = c.text;
      if (text) {
        // Hover (mouse) or tap (touch) shows what it is good for.
        const zone = this.track(
          this.scene.add
            .zone(cx + c.cw / 2, cy, c.cw, chipH)
            .setDepth(103)
            .setInteractive({ useHandCursor: true }),
        );
        const anchor = { x: cx + c.cw / 2, y: cy - chipH / 2 };
        zone.on(
          'pointerover',
          (p: Phaser.Input.Pointer) => p.wasTouch || this.showTip(anchor.x, anchor.y, text),
        );
        zone.on('pointerout', (p: Phaser.Input.Pointer) => p.wasTouch || this.hideTip());
        zone.on('pointerdown', () => this.showTip(anchor.x, anchor.y, text));
      }
      cx += c.cw + gap;
    }
  }

  /** A small box above a reward chip, telling what it is good for. */
  private showTip(x: number, bottom: number, value: string): void {
    this.hideTip();
    const { width: W, u, sa } = this.frame;
    const pad = 10 * u;
    const maxW = Math.min(260 * u, W - sa.left - sa.right - 24 * u);
    const t = this.scene.add
      .text(0, 0, value, {
        fontFamily: FONT,
        fontSize: `${Math.round(12 * u)}px`,
        color: '#e4e4e7',
        lineSpacing: 2 * u,
        wordWrap: { width: maxW - pad * 2 },
      })
      .setDepth(106);
    const w = t.width + pad * 2;
    const h = t.height + pad * 2;
    const left = Phaser.Math.Clamp(x - w / 2, sa.left + 12 * u, W - sa.right - 12 * u - w);
    const top = bottom - 6 * u - h;
    t.setPosition(left + pad, top + pad);
    const g = this.scene.add.graphics().setDepth(105);
    g.fillStyle(0x0f0c17, 0.97).fillRoundedRect(left, top, w, h, 8 * u);
    g.lineStyle(1.5 * u, COLORS.accent, 0.8).strokeRoundedRect(left, top, w, h, 8 * u);
    this.tip = [g, t];
  }

  private hideTip(): void {
    for (const o of this.tip) o.destroy();
    this.tip = [];
  }

  private button(x: number, y: number, w: number, h: number, b: DialogueButton): void {
    const { u } = this.frame;
    const primary = b.primary ?? false;
    const g = this.track(this.scene.add.graphics().setDepth(102));
    const draw = (hover: boolean) => {
      g.clear();
      g.fillStyle(primary ? COLORS.accent : 0x2e2642, hover ? 1 : 0.92).fillRoundedRect(
        x - w / 2,
        y - h / 2,
        w,
        h,
        10 * u,
      );
      if (!primary)
        g.lineStyle(1.5 * u, COLORS.panelEdge, 1).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 10 * u);
    };
    draw(false);
    const label = this.text(x, y, b.label, 15, {
      fontStyle: 'bold',
      color: primary ? '#1c1917' : '#ffffff',
    }).setOrigin(0.5);
    if (b.icon) {
      // The item you get sits left of the label; both are centred together.
      const icon = this.track(
        this.scene.add
          .image(0, y, b.icon)
          .setDepth(102)
          .setScale(2 * u),
      );
      const gap = 8 * u;
      const total = icon.displayWidth + gap + label.width;
      icon.setPosition(x - total / 2 + icon.displayWidth / 2, y + 1 * u);
      label.setX(x + total / 2 - label.width / 2);
    }
    const zone = this.track(
      this.scene.add.zone(x, y, w, h).setDepth(103).setInteractive({ useHandCursor: true }),
    );
    zone.on('pointerover', () => draw(true));
    zone.on('pointerout', () => draw(false));
    zone.on('pointerup', () => b.onClick());
  }

  private track<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.objects.push(o);
    return o;
  }

  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    opts: Phaser.Types.GameObjects.Text.TextStyle = {},
  ): Phaser.GameObjects.Text {
    return this.track(
      this.scene.add
        .text(x, y, value, {
          fontFamily: FONT,
          fontSize: `${Math.round(size * this.frame.u)}px`,
          color: '#ffffff',
          ...opts,
        })
        .setDepth(102),
    );
  }
}
