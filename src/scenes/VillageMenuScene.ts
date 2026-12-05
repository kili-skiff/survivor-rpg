import * as Phaser from 'phaser';
import { REBIRTH } from '../config/rebirth';
import { beltSize } from '../logic/hearth';
import { HERBS } from '../config/herbs';
import { POTION_IDS, POTIONS } from '../config/potions';
import { VILLAGERS, type VillagerId } from '../config/quests';
import type { HerbDef, PotionId } from '../config/types';
import { VILLAGE_ASSETS } from '../config/village';
import { grantTestLoot } from '../dev/devLogic'; // DEV:
import { beltCount, packPotion, unpackPotion } from '../logic/potions';
import { questsOnArrival } from '../logic/quests';
import { emptySave, loadSave, safeStorage, writeSave, type SaveData } from '../logic/save';
import { WEAPONS } from '../config/weapons';
import { DEEDS } from '../config/deeds';
import { embersOf, embersText } from '../logic/merchant';
import {
  describeArrival,
  hasNews,
  newsLine,
  newsMark,
  newsOf,
  openVillagePanel,
  type VillagePanel,
  type VillagePanelId,
} from '../panels/villagePanels';
import { RewardCard, type RewardCardContent } from '../panels/RewardCard';
import { devButtonStyle, isDevMode } from '../dev/devMode'; // DEV:
import { copyExpeditionStats, copyToast } from '../dev/expeditionStatsStore'; // DEV:
import { SHOW_RESET_BUTTON } from '../config/build';
import { safeArea, viewportSize, type SafeArea } from '../ui/display';
import { COLORS, css, FONT } from '../ui/theme';
import type { VillageSceneData } from './VillageScene';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const HERB_LIST: HerbDef[] = Object.values(HERBS);

/** Heights of the fixed blocks in portrait (before UI scaling) */
const POTIONS_BLOCK_H = 162;
const STATIONS_BLOCK_H = 186;

type PanelId = VillagePanelId;

/**
 * The village as a menu screen: the stash of everything brought home, the potion belt for the next
 * expedition, and buttons for the village panels. Opened from the house in the walkable village, and the
 * whole village where its art is missing (e.g. in the single-file build).
 */
export class VillageMenuScene extends Phaser.Scene {
  private save!: SaveData;
  private data0: VillageSceneData = {};
  private u = 1;
  private sa: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
  private objects: Phaser.GameObjects.GameObject[] = [];
  private openPanel: PanelId | null = null;
  private panel: VillagePanel | null = null;
  /** A reward handed over (e.g. a quest handed in), shown on top of the panels */
  private rewardCard: RewardCard | null = null;

  constructor() {
    super('VillageMenu');
  }

  init(data: VillageSceneData): void {
    this.data0 = data ?? {};
    // Phaser hands the data of the last start to a start without data. Why you came is only true once.
    this.sys.settings.data = {};
  }

  create(): void {
    this.save = loadSave(safeStorage());
    // Coming home (also after falling) is when the elder first has something to say.
    if (this.data0.arrival) {
      const quests = questsOnArrival(this.save.quests);
      if (quests !== this.save.quests) {
        this.save = { ...this.save, quests };
        writeSave(safeStorage(), this.save);
      }
    }
    this.objects = [];
    this.openPanel = null;
    this.panel = null;
    this.cameras.main.setBackgroundColor(0x17131f);
    // Waking up in the Nest: out of the dark (the walkable village plays the whole rebirth).
    if (this.data0.arrival?.reason === 'fallen' || this.data0.arrival?.reason === 'feather')
      this.cameras.main.fadeIn(REBIRTH.fadeInMs, 0, 0, 0);
    this.build();
    this.scale.on('resize', this.build, this);
    this.scale.on('resize', this.closeReward, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.build, this);
      this.scale.off('resize', this.closeReward, this);
      this.closeReward();
      this.panel?.destroy();
      this.panel = null;
    });
    this.input.keyboard?.on('keydown-ENTER', () => this.openPanel === null && this.setOut());
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.openPanel !== null) this.showPanel(null);
      else if (this.canWalk()) this.goOutside();
    });
  }

  // ---------------------------------------------------------------- state changes

  /** A reward card on top of everything; a tap closes it. */
  private showReward(card: RewardCardContent): void {
    this.closeReward();
    const { width: W, height: H } = this.scale;
    this.rewardCard = new RewardCard(
      this,
      { width: W, height: H, u: this.u, sa: this.sa },
      {
        ...card,
        onClose: () => this.closeReward(),
      },
    );
  }

  private closeReward(): void {
    this.rewardCard?.destroy();
    this.rewardCard = null;
  }

  /** Saves a changed save and redraws everything. */
  private commit(save: SaveData): void {
    this.save = save;
    writeSave(safeStorage(), save);
    this.build();
  }

  private showPanel(id: PanelId | null): void {
    this.openPanel = id;
    this.build();
  }

  private pack(id: PotionId): void {
    const r = packPotion(this.save.stash, this.save.belt, id, beltSize(this.save.hearth));
    if (r) this.commit({ ...this.save, ...r });
  }

  private unpack(id: PotionId): void {
    const r = unpackPotion(this.save.stash, this.save.belt, id);
    if (r) this.commit({ ...this.save, ...r });
  }

  // ---------------------------------------------------------------- layout

  private build(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
    const { width: W, height: H } = this.scale;
    this.cameras.main.setSize(W, H);
    const cssSize = viewportSize();
    const rs = W / cssSize.width;
    this.u = rs * Phaser.Math.Clamp(Math.min(cssSize.width, cssSize.height) / 400, 0.85, 1.25);
    const sa = safeArea();
    this.sa = { top: sa.top * rs, right: sa.right * rs, bottom: sa.bottom * rs, left: sa.left * rs };
    const u = this.u;
    const wide = W > H * 1.3;
    const left = this.sa.left + 16 * u;
    const right = W - this.sa.right - 16 * u;
    // In the walkable village a ✕ sits in the top right corner; only the test buttons make room for it.
    const devRight = this.canWalk() ? right - 44 * u : right;

    // Warm light in the middle of the dark: the village is the safe place.
    const glow = this.track(this.add.graphics());
    for (let i = 0; i < 12; i++) {
      glow
        .fillStyle(0xf59e0b, 0.012 + i * 0.004)
        .fillCircle(W / 2, H * 0.35, Math.max(W, H) * (0.7 - i * 0.05));
    }

    let y = this.sa.top + 18 * u;
    if (this.canWalk()) this.closeX(right - 20 * u, y + 14 * u);
    this.text(left, y, 'VILLAGE', 26, { fontStyle: 'bold', color: css(COLORS.accent) });
    // DEV: test buttons; in landscape side by side, in portrait stacked.
    if (isDevMode()) {
      const herbsBtn = this.devButton(devRight, y + 4 * u);
      // The test arena: left of the herbs button (in landscape left of "reset save" too).
      let arenaRight = herbsBtn.x - herbsBtn.width - 10 * u;
      if (SHOW_RESET_BUTTON || isDevMode()) {
        if (wide) {
          const reset = this.resetButton(arenaRight, y + 4 * u);
          arenaRight = reset.x - reset.width - 10 * u;
        } else this.resetButton(devRight, y + 40 * u);
      }
      this.arenaButton(arenaRight, y + 4 * u);
      this.statsButton(wide ? arenaRight - 120 * u : devRight, y + (wide ? 4 : 76) * u); // DEV: expedition stats
    } else if (SHOW_RESET_BUTTON) {
      this.resetButton(devRight, y + 4 * u);
    }
    y += 34 * u;
    const sub = this.text(left, y, `${plural(this.save.segmentsCleared, 'area')} cleared · `, 12, {
      color: '#a1a1aa',
    });
    this.text(left + sub.width, y, embersText(embersOf(this.save.stash)), 12, {
      color: '#fdba74',
      fontStyle: 'bold',
    });
    y += 28 * u;

    const arrival = this.data0.arrival;
    if (arrival) {
      const line = newsLine(this.save, 'elder');
      const t = this.text(left, y, describeArrival(arrival) + (line ? ` ${line}` : ''), 14, {
        color: arrival.reason === 'fallen' ? '#fde68a' : '#bbf7d0',
        wordWrap: { width: right - left },
      });
      y += t.height + 16 * u;
    }

    const buttonH = 52 * u;
    const bottom = H - this.sa.bottom - 16 * u - buttonH - 14 * u;
    const gap = 16 * u;
    if (wide) {
      const colW = (right - left - gap * 2) / 3;
      const c1 = left + colW + gap;
      const c2 = c1 + colW + gap;
      this.drawStash(left, y, left + colW, bottom);
      this.drawPotions(c1, y, c1 + colW);
      this.drawStations(c2, y, c2 + colW, bottom);
    } else {
      // The herb grid takes the room that is left; potions and stations have fixed heights.
      const fixed = POTIONS_BLOCK_H * u + STATIONS_BLOCK_H * u + gap * 2;
      const stashBottom = this.drawStash(left, y, right, bottom - fixed);
      const potionsBottom = this.drawPotions(left, stashBottom + gap, right);
      this.drawStations(left, potionsBottom + gap, right, bottom);
    }
    const by = H - this.sa.bottom - 16 * u - buttonH / 2;
    // In the walkable village the ✕ in the corner is the way out; without it the menu is the whole village.
    if (!this.canWalk()) this.button(W / 2, by, 'Set out', () => this.setOut());

    this.panel?.destroy();
    this.panel = null;
    if (this.openPanel) {
      this.panel = openVillagePanel(this, { width: W, height: H, u, sa: this.sa }, this.openPanel, {
        save: this.save,
        commit: (save) => this.commit(save),
        setOut: () => this.setOut(),
        celebrate: (card) => this.showReward(card),
        close: () => this.showPanel(null),
      });
    }
  }

  /** The stash as a grid of herb cards. Returns the bottom edge. */
  private drawStash(x0: number, y0: number, x1: number, maxY: number): number {
    const u = this.u;
    this.text(x0, y0, 'Stash', 16, { fontStyle: 'bold' });
    const top = y0 + 28 * u;
    const cols = 2;
    const gap = 10 * u;
    const cardW = (x1 - x0 - gap * (cols - 1)) / cols;
    const rows = Math.ceil(HERB_LIST.length / cols);
    const cardH = Phaser.Math.Clamp((maxY - top - gap * (rows - 1)) / rows, 36 * u, 58 * u);
    const g = this.track(this.add.graphics());
    HERB_LIST.forEach((herb, i) => {
      const cx = x0 + (i % cols) * (cardW + gap);
      const cy = top + Math.floor(i / cols) * (cardH + gap);
      const count = this.save.stash[herb.id] ?? 0;
      const owned = count > 0;
      g.fillStyle(COLORS.panel, owned ? 0.95 : 0.6).fillRoundedRect(cx, cy, cardW, cardH, 10 * u);
      g.lineStyle(1.5 * u, herb.rare ? COLORS.accent : COLORS.panelEdge, owned ? 1 : 0.5).strokeRoundedRect(
        cx,
        cy,
        cardW,
        cardH,
        10 * u,
      );
      const iconSize = Math.min(cardH - 14 * u, 34 * u);
      this.track(
        this.add
          .image(cx + 10 * u + iconSize / 2, cy + cardH / 2, 'herb')
          .setTint(herb.color)
          .setDisplaySize(iconSize * 0.9, iconSize)
          .setAlpha(owned ? 1 : 0.35),
      );
      const tx = cx + 18 * u + iconSize;
      // Narrow cards (three columns in landscape) put the count below the name.
      const stacked = cardW < 165 * u;
      const nameY = stacked ? cy + cardH / 2 - 9 * u : cy + cardH / 2;
      this.text(tx, nameY, herb.name, 13, {
        fontStyle: 'bold',
        color: owned ? '#ffffff' : '#71717a',
      }).setOrigin(0, 0.5);
      const countColor = owned ? (herb.rare ? css(COLORS.accent) : '#bbf7d0') : '#52525b';
      if (stacked) {
        this.text(tx, cy + cardH / 2 + 9 * u, `×${count}`, 13, {
          fontStyle: 'bold',
          color: countColor,
        }).setOrigin(0, 0.5);
      } else {
        this.text(cx + cardW - 10 * u, cy + cardH / 2, `×${count}`, 15, {
          fontStyle: 'bold',
          color: countColor,
        }).setOrigin(1, 0.5);
      }
    });
    return top + rows * cardH + (rows - 1) * gap;
  }

  /**
   * Brewed potions (tap to pack one) and the belt for the next expedition (tap to unpack).
   * Returns the bottom edge.
   */
  private drawPotions(x0: number, y0: number, x1: number): number {
    const u = this.u;
    const n = POTION_IDS.length;
    const gap = 8 * u;
    const g = this.track(this.add.graphics());

    this.text(x0, y0, 'Potions', 16, { fontStyle: 'bold' });
    this.text(x1, y0 + 3 * u, 'Tap to pack', 11, { color: '#a1a1aa' }).setOrigin(1, 0);
    let y = y0 + 26 * u;
    const cardW = (x1 - x0 - gap * (n - 1)) / n;
    const cardH = 52 * u;
    const beltFull = beltCount(this.save.belt) >= beltSize(this.save.hearth);
    POTION_IDS.forEach((id, i) => {
      const def = POTIONS[id];
      const cx = x0 + i * (cardW + gap);
      const count = this.save.stash[id] ?? 0;
      const active = count > 0 && !beltFull;
      g.fillStyle(COLORS.panel, count > 0 ? 0.95 : 0.6).fillRoundedRect(cx, y, cardW, cardH, 10 * u);
      g.lineStyle(1.5 * u, count > 0 ? def.color : COLORS.panelEdge, count > 0 ? 1 : 0.5).strokeRoundedRect(
        cx,
        y,
        cardW,
        cardH,
        10 * u,
      );
      this.flask(cx + 18 * u, y + cardH / 2, 26 * u, def.color, count > 0 ? 1 : 0.3);
      this.text(cx + 34 * u, y + cardH / 2 - 9 * u, def.short, 12, {
        fontStyle: 'bold',
        color: count > 0 ? '#ffffff' : '#71717a',
      }).setOrigin(0, 0.5);
      this.text(cx + 34 * u, y + cardH / 2 + 9 * u, `×${count}`, 13, {
        fontStyle: 'bold',
        color: count > 0 ? css(def.color) : '#52525b',
      }).setOrigin(0, 0.5);
      if (active) this.tapZone(cx, y, cardW, cardH, () => this.pack(id));
    });
    y += cardH + 12 * u;

    const carried = beltCount(this.save.belt);
    this.text(x0, y, `Belt  ${carried}/${beltSize(this.save.hearth)}`, 16, { fontStyle: 'bold' });
    if (carried > 0) this.text(x1, y + 3 * u, 'Tap to unpack', 11, { color: '#a1a1aa' }).setOrigin(1, 0);
    y += 26 * u;
    const slots: PotionId[] = POTION_IDS.flatMap((id) => Array<PotionId>(this.save.belt[id] ?? 0).fill(id));
    const slotW = (x1 - x0 - gap * (beltSize(this.save.hearth) - 1)) / beltSize(this.save.hearth);
    const slotH = 46 * u;
    for (let i = 0; i < beltSize(this.save.hearth); i++) {
      const sx = x0 + i * (slotW + gap);
      const id = slots[i];
      if (id) {
        g.fillStyle(0x2a2238, 1).fillRoundedRect(sx, y, slotW, slotH, 10 * u);
        g.lineStyle(2 * u, POTIONS[id].color, 1).strokeRoundedRect(sx, y, slotW, slotH, 10 * u);
        this.flask(sx + slotW / 2, y + slotH / 2, 30 * u, POTIONS[id].color, 1);
        this.tapZone(sx, y, slotW, slotH, () => this.unpack(id));
      } else {
        g.lineStyle(1.5 * u, COLORS.panelEdge, 0.7).strokeRoundedRect(sx, y, slotW, slotH, 10 * u);
        this.text(sx + slotW / 2, y + slotH / 2, 'empty', 11, { color: '#52525b' }).setOrigin(0.5);
      }
    }
    return y + slotH;
  }

  /** The places in the village. Each one opens its own panel. */
  private drawStations(x0: number, y0: number, x1: number, maxY: number): void {
    const u = this.u;
    const gap = 10 * u;
    const villagersH = 46 * u;
    const h = Phaser.Math.Clamp((maxY - y0 - gap * 3 - villagersH) / 3, 40 * u, 64 * u);
    const g = this.track(this.add.graphics());

    // Cauldron and merchant side by side
    let y = y0;
    const half = (x1 - x0 - gap) / 2;
    const station = (sx: number, title: string, text: string, panel: PanelId) => {
      g.fillStyle(COLORS.panel, 0.95).fillRoundedRect(sx, y, half, h, 10 * u);
      g.lineStyle(1.5 * u, COLORS.accent, 0.9).strokeRoundedRect(sx, y, half, h, 10 * u);
      this.text(sx + 12 * u, y + 10 * u, title, 14, { fontStyle: 'bold' });
      this.text(sx + half - 12 * u, y + 10 * u, '›', 16, {
        fontStyle: 'bold',
        color: css(COLORS.accent),
      }).setOrigin(1, 0);
      if (h >= 56 * u) {
        this.text(sx + 12 * u, y + 30 * u, text, 11, {
          color: '#a1a1aa',
          wordWrap: { width: half - 24 * u },
        });
      }
      this.tapZone(sx, y, half, h, () => this.showPanel(panel));
    };
    station(x0, 'Cauldron', 'Brew potions.', 'cauldron');
    station(x0 + half + gap, 'Merchant', 'Lanterns, recipes, sell herbs.', 'merchant');

    // The Hearth (embers for good) and the armory (the main weapon for the next expedition)
    y += h + gap;
    const ranks = Object.values(this.save.hearth).reduce((sum, n) => sum + (n ?? 0), 0);
    station(
      x0,
      'Hearth',
      ranks > 0 ? `${ranks} ${ranks === 1 ? 'rank' : 'ranks'} bought.` : 'Embers for good.',
      'hearth',
    );
    station(x0 + half + gap, 'Armory', `Main weapon: ${WEAPONS[this.save.mainWeapon].name}.`, 'armory');

    // Deeds
    y += h + gap;
    const earned = DEEDS.filter((d) => this.save.deeds.includes(d.id)).length;
    station(x0, 'Deeds', `${earned} of ${DEEDS.length} earned.`, 'deeds');

    // Villagers: tap to talk; a "!" means they have something new to say.
    y += h + gap;
    const villagers: VillagerId[] = ['elder'];
    const vw = (x1 - x0 - gap) / 2;
    villagers.forEach((id, i) => {
      const v = VILLAGERS[id];
      const vx = x0 + i * (vw + gap);
      const news = hasNews(this.save, id);
      g.fillStyle(COLORS.panel, 0.95).fillRoundedRect(vx, y, vw, villagersH, 10 * u);
      g.lineStyle(1.5 * u, news ? v.color : COLORS.panelEdge, 1).strokeRoundedRect(
        vx,
        y,
        vw,
        villagersH,
        10 * u,
      );
      g.fillStyle(v.color, 0.3).fillCircle(vx + 22 * u, y + villagersH / 2, 12 * u);
      this.text(vx + 22 * u, y + villagersH / 2, v.name.split(' ').pop()![0], 13, {
        fontStyle: 'bold',
        color: css(v.color),
      }).setOrigin(0.5);
      this.text(vx + 42 * u, y + villagersH / 2, v.name.split(' ').pop()!, 13, {
        fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      if (news) {
        g.fillStyle(COLORS.accent, 1).fillCircle(vx + vw - 16 * u, y + villagersH / 2, 10 * u);
        this.text(vx + vw - 16 * u, y + villagersH / 2, newsMark(newsOf(this.save, id)), 14, {
          fontStyle: 'bold',
          color: '#1c1917',
        }).setOrigin(0.5);
      }
      this.tapZone(vx, y, vw, villagersH, () => this.showPanel(id));
    });
  }

  /** Resets the save (needs a second tap within 3 s); device settings stay. */
  private resetButton(x: number, y: number): Phaser.GameObjects.Text {
    const armed = this.registry.get('resetArmed') === true;
    const label = armed ? 'Tap again to reset' : 'Reset save';
    const t = this.text(x, y, label, 12, {
      color: armed ? '#fda4af' : '#a1a1aa',
      backgroundColor: armed ? '#3b1f2b' : '#2a2438',
      padding: { x: Math.round(10 * this.u), y: Math.round(7 * this.u) },
    }).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      if (!armed) {
        this.registry.set('resetArmed', true);
        this.time.delayedCall(3000, () => {
          this.registry.set('resetArmed', false);
          if (this.scene.isActive()) this.build();
        });
        this.build();
        return;
      }
      this.registry.set('resetArmed', false);
      this.registry.set('devReveal', false);
      this.registry.set('mapZoom', 1);
      writeSave(safeStorage(), emptySave());
      this.scene.restart({});
    });
    return t;
  }

  // DEV: starts the test arena (a fight outside the map that saves nothing).
  private arenaButton(x: number, y: number): void {
    const t = this.text(x, y, 'DEV  arena', 12, devButtonStyle(this.u)).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () =>
      this.scene.start('Game', { arena: true }),
    );
  }

  // DEV: copies the stats of the last expedition as text.
  private statsButton(x: number, y: number): void {
    const t = this.text(x, y, 'DEV  copy stats', 12, devButtonStyle(this.u)).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      void copyExpeditionStats().then((r) => t.setText(`DEV  ${copyToast(r)}`));
    });
  }

  // DEV: a small button that adds 5 of every herb and 50 embers to the stash.
  private devButton(x: number, y: number): Phaser.GameObjects.Text {
    const t = this.text(x, y, 'DEV  +herbs +embers', 12, devButtonStyle(this.u)).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () =>
      this.commit({ ...this.save, stash: grantTestLoot(this.save.stash, 5, 50) }),
    );
    return t;
  }

  private flask(x: number, y: number, h: number, color: number, alpha: number): void {
    this.track(
      this.add
        .image(x, y, 'potion')
        .setTint(color)
        .setDisplaySize(h * 0.87, h)
        .setAlpha(alpha),
    );
  }

  private tapZone(x: number, y: number, w: number, h: number, onTap: () => void): void {
    const zone = this.track(
      this.add.zone(x + w / 2, y + h / 2, w, h).setInteractive({ useHandCursor: true }),
    );
    zone.on('pointerup', onTap);
  }

  // ---------------------------------------------------------------- helpers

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
  ) {
    return this.track(
      this.add.text(x, y, value, {
        fontFamily: FONT,
        fontSize: `${Math.round(size * this.u)}px`,
        color: '#ffffff',
        ...opts,
      }),
    );
  }

  private button(
    x: number,
    y: number,
    label: string,
    onClick: () => void,
    width?: number,
    secondary = false,
  ): void {
    const u = this.u;
    const w = width ?? 240 * u;
    const h = 52 * u;
    const g = this.track(this.add.graphics());
    const draw = (hover: boolean) => {
      g.clear();
      if (secondary) {
        g.fillStyle(COLORS.panel, hover ? 1 : 0.92).fillRoundedRect(x - w / 2, y - h / 2, w, h, 12 * u);
        g.lineStyle(2 * u, COLORS.accent, 0.9).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 12 * u);
      } else {
        g.fillStyle(COLORS.accent, hover ? 1 : 0.92).fillRoundedRect(x - w / 2, y - h / 2, w, h, 12 * u);
      }
    };
    draw(false);
    this.text(x, y, label, 18, { fontStyle: 'bold', color: secondary ? '#ffffff' : '#1c1917' }).setOrigin(
      0.5,
    );
    const zone = this.track(this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true }));
    zone.on('pointerover', () => draw(true));
    zone.on('pointerout', () => draw(false));
    zone.on('pointerup', onClick);
  }

  /** Off to the map; before the elder's first talk the way leads to him instead. */
  private setOut(): void {
    if (this.save.quests.fire === 'offered') {
      this.showPanel('elder');
      return;
    }
    this.scene.start('WorldMap');
  }

  /** The walkable village is there (its art loaded). */
  private canWalk(): boolean {
    return this.cache.tilemap.exists(VILLAGE_ASSETS.map.key);
  }

  /** Back out of the house into the walkable village. */
  /** A ✕ like the one on the panels: back out into the village, where you came in. */
  private closeX(x: number, y: number): void {
    const u = this.u;
    this.track(
      this.add
        .text(x, y, '✕', {
          fontFamily: FONT,
          fontSize: `${Math.round(22 * u)}px`,
          fontStyle: 'bold',
          color: '#d4d4d8',
        })
        .setOrigin(0.5),
    );
    const zone = this.track(
      this.add
        .zone(x, y, 48 * u, 48 * u)
        .setDepth(10)
        .setInteractive({ useHandCursor: true }),
    );
    zone.on('pointerup', () => this.goOutside());
  }

  private goOutside(): void {
    this.scene.start('Village', { from: 'house' } satisfies VillageSceneData);
  }
}
