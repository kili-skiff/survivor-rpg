import * as Phaser from 'phaser';
import { COLORS, FONT } from '../ui/theme';
import type { PanelFrame } from './CauldronPanel';

export interface MenuButton {
  label: string;
  run: () => void;
  /** The one highlighted button (Resume) */
  primary?: boolean;
}

export interface MenuPanelOptions {
  title: string;
  buttons: MenuButton[];
  /** A small grey line under the buttons */
  hint?: string;
  /** Called for every object the panel makes, e.g. to put it on a certain camera */
  adopt?: (o: Phaser.GameObjects.GameObject) => void;
}

const BUTTON_STEP = 64;

/**
 * A pause-style menu: a title and a stack of buttons on a dark shade, in two columns when the screen is wide.
 * A panel on top of any scene; the map uses it where there is no fight overlay.
 */
export class MenuPanel {
  private objects: Phaser.GameObjects.GameObject[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly frame: PanelFrame,
    private readonly opts: MenuPanelOptions,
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

  private build(): void {
    const { width: W, height: H, u, sa } = this.frame;
    const wide = W > H * 1.3;
    const { title, buttons, hint } = this.opts;
    const shade = this.track(
      this.scene.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0, 0).setDepth(100).setInteractive(),
    );
    shade.on(
      'pointerup',
      (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) =>
        e.stopPropagation(),
    );
    const columns = wide ? 2 : 1;
    const perColumn = Math.ceil(buttons.length / columns);
    // The block runs from the title to the hint; it is centred on the screen.
    const blockH = 76 * u + (perColumn - 1) * BUTTON_STEP * u + (hint ? 50 * u : 25 * u);
    const top = Math.max(sa.top + 20 * u, (H - blockH) / 2);
    const firstY = top + 76 * u;
    this.track(
      this.scene.add
        .text(W / 2, top + 20 * u, title, {
          fontFamily: FONT,
          fontSize: `${Math.round((wide ? 30 : 34) * u)}px`,
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5)
        .setDepth(102),
    );
    buttons.forEach((b, i) => {
      const col = Math.floor(i / perColumn);
      const row = i % perColumn;
      const x = columns === 1 ? W / 2 : W / 2 + (col === 0 ? -115 : 115) * u;
      this.button(x, firstY + row * BUTTON_STEP * u, b);
    });
    if (hint) {
      this.track(
        this.scene.add
          .text(W / 2, firstY + (perColumn - 1) * BUTTON_STEP * u + 42 * u, hint, {
            fontFamily: FONT,
            fontSize: `${Math.round(12 * u)}px`,
            color: '#a1a1aa',
          })
          .setOrigin(0.5)
          .setDepth(102),
      );
    }
  }

  private button(x: number, y: number, b: MenuButton): void {
    const { u } = this.frame;
    const w = 210 * u;
    const h = 50 * u;
    const primary = b.primary === true;
    const g = this.track(this.scene.add.graphics().setDepth(101));
    const draw = (hover: boolean) => {
      g.clear();
      g.fillStyle(primary ? COLORS.accent : COLORS.panel, hover ? 1 : 0.92).fillRoundedRect(
        x - w / 2,
        y - h / 2,
        w,
        h,
        12 * u,
      );
      g.lineStyle(2 * u, primary ? 0xffffff : COLORS.panelEdge, primary ? 0.5 : 1).strokeRoundedRect(
        x - w / 2,
        y - h / 2,
        w,
        h,
        12 * u,
      );
    };
    draw(false);
    this.track(
      this.scene.add
        .text(x, y, b.label, {
          fontFamily: FONT,
          fontSize: `${Math.round(17 * u)}px`,
          fontStyle: 'bold',
          color: primary ? '#1c1917' : '#ffffff',
        })
        .setOrigin(0.5)
        .setDepth(102),
    );
    const zone = this.track(
      this.scene.add.zone(x, y, w, h).setDepth(103).setInteractive({ useHandCursor: true }),
    );
    zone.on('pointerover', () => draw(true));
    zone.on('pointerout', () => draw(false));
    zone.on('pointerup', b.run);
  }
}
