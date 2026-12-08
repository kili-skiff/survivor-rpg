import * as Phaser from 'phaser';
import { LANTERN } from '../config/balance';
import { FOOTSTEPS } from '../config/footsteps';
import { LANTERN_LOOKS, lanternLook, type LanternLook } from '../config/merchant';
import { MAP_FOG } from '../config/mapFog';
import { BIOMES, DEEP_DARK, LIGHT, PATH, POIS, SEASON, WORLD } from '../config/world';
import { EVENT_HEXES } from '../config/events';
import { isEventHex } from '../logic/events';
import { isDeepDark } from '../logic/deepDark';
import { CHARACTER_SPRITES, SHEET } from '../config/sprites';
import { TOWER_QUEST } from '../config/quests';
import { herbForecast } from '../logic/herbs';
import { questGoals, questMarked, questRevealed, questsAfterMove, toggleTracking } from '../logic/quests';
import { BIOME_TILES, POI_TILES, TILESET } from '../config/tiles';
import {
  areNeighbors,
  hexEquals,
  hexDistance,
  hexesAround,
  hexesInRectFlat,
  hexKey,
  hexNeighbors,
  hexToPixelFlat,
  ORIGIN,
  parseHexKey,
  pixelToHexFlat,
  type Hex,
} from '../logic/hex';
import { footstepsOf, type Footstep } from '../logic/footsteps';
import { brightHexes, distantGlow, litLandAndEdge } from '../logic/mapLight';
import { hash32 } from '../logic/rng';
import { loadSave, safeStorage, writeSave, type SaveData } from '../logic/save';
import { lootCount, lootGained } from '../logic/expedition';
import { goHome, homeWay, teleport, walkHome, walkInLight, walkThrough } from '../logic/journey';
import { lightModeOn, lightReach, lightSettings, playsAsRing } from '../logic/lightLand';
import { toRoman } from '../logic/roman';
import { describeEarned, earnDeeds } from '../logic/deeds';
import { hearthBonus } from '../logic/hearth';
import { computePlayerStats, createStartLoadout } from '../logic/stats';
import {
  healthBarsLabel,
  loadSettings,
  nextHealthBars,
  otherSide,
  writeSettings,
  type Settings,
} from '../logic/settings';
import { BuildPanel } from '../panels/BuildPanel';
import { MenuPanel } from '../panels/MenuPanel';
import {
  blockedBecause,
  isAtHome,
  isLitLand,
  launchHexFor,
  isCleared,
  isDeadEnd,
  isLit,
  isUsedUp,
  travelKind,
  type TravelKind,
  type WorldProgress,
} from '../logic/worldProgress';
import { GOALS } from '../config/goals';
import { goalLabel } from '../logic/goals';
import { REWARDS } from '../config/rewards';
import { rewardLabel } from '../logic/rewards';
import { allHexes, seasonWorld, segmentForHex, type World, type WorldHex } from '../logic/worldgen';
import { DEV_FIRES_RADIUS, jumpTo, toggleAllWatchfires } from '../dev/devLogic'; // DEV:
import { cyclePathDev, loadPathDev, resetPathDev } from '../dev/devPath'; // DEV:
import {
  cycleBridgeDev,
  cycleEdgeDev,
  cycleFireRadiusDev,
  cyclePocketsDev,
  edgeStart,
  lightDevIsDefault,
  loadLightDev,
  resetLightDev,
  toggleLightDev,
} from '../dev/devLight'; // DEV:
import { sidewaysLimit } from '../logic/pathRule';
import { devButtonStyle, isDevMode } from '../dev/devMode'; // DEV:
import { safeArea, viewportSize, type SafeArea } from '../ui/display';
import { MapFog } from '../ui/mapFog';
import { COLORS, css, FONT } from '../ui/theme';
import { expeditionHome } from '../dev/expeditionStatsStore'; // DEV:
import type { GameSceneData } from './GameScene';
import type { VillageSceneData } from './VillageScene';

/** Lit land (prototype) on the map: warm, like the light of the fires. */
const LIT_LAND_TINT = 0xffdca8;
/** With lit land on, the dark hexes you can see are cold and dim, so the edge of your light stands out. */
const DARK_LAND_TINT = 0x7880b0;
const FOG_FILL = 0x17141f;
const FOG_EDGE = 0x2b2638;
const VILLAGE_FILL = 0x8a6a2a;
/** Pointer movement (in CSS px) after which a touch counts as dragging the map */
const DRAG_THRESHOLD = 8;
/** How long "Return to village" must be held, so a stray tap never ends the expedition (ms) */
const HOLD_TO_CONFIRM_MS = 1000;
/** Map zoom limits (1 = default size) */
/** Tiles are layered back to front (trees overlap the hexes behind them), all within this band of depths */
const TILE_DEPTH = 0.1;
const TILE_DEPTH_SPREAD = 0.09;
/** The camera roams this many rings beyond the furthest hex you have seen (the map has no edge) */
const CAMERA_SPARE_RINGS = 4;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
/** Ring and pin colour for quest goals on the map */
const QUEST_COLOR = 0xc084fc;

/** Two fingers on the map: zoom by their distance, pan by their midpoint. */
interface PinchState {
  startDistance: number;
  startZoom: number;
  /** World point that stays under the fingers' midpoint */
  worldX: number;
  worldY: number;
}

interface DragState {
  id: number;
  startX: number;
  startY: number;
  scrollX: number;
  scrollY: number;
  moved: boolean;
}

/**
 * The season's hex world. Shows explored land, lets the player pan around and
 * pick a neighbouring hex to fight in (or walk back into the village).
 */
/** "Ring 5", or "Ring 12 · Deep dark" beyond the tower */
const ringLabel = (ring: number) => (isDeepDark(ring) ? `Ring ${ring} · Deep dark` : `Ring ${ring}`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What the map draws for one hex near the screen; made when it comes into view, dropped when it leaves. */
interface HexView {
  hex: WorldHex;
  /** Its tile (null when the tile art could not be loaded) */
  tile: Phaser.GameObjects.Image | null;
  /** The glyph of a point of interest without its own tile */
  label: Phaser.GameObjects.Text | null;
  /** A small herb that shows which herb grows there */
  herb: Phaser.GameObjects.Image | null;
  /** The goal of the fight waiting there (config/goals.ts), top left in the hex */
  goal: Phaser.GameObjects.Image | null;
  /** What clearing it brings (config/rewards.ts), top right in the hex */
  reward: Phaser.GameObjects.Image | null;
  /** The "?" of an event hex (only hexes that can hold one; shown when it does on this expedition) */
  mark: Phaser.GameObjects.Image | null;
}

export class WorldMapScene extends Phaser.Scene {
  private world!: World;
  private save!: SaveData;
  private selected: Hex | null = null;
  /** Fog and fallback hexes, below the tiles */
  private map!: Phaser.GameObjects.Graphics;
  /** The way walked on this expedition, above the fog and below the selection */
  private footprints!: Phaser.GameObjects.Graphics;
  /** What the footprints were last drawn from: the path, the discovered hexes and the reveal switch */
  private footprintsFor: {
    path: readonly string[] | null;
    discovered: readonly string[];
    reveal: boolean;
  } | null = null;
  private footsteps: Footstep[] = [];
  /** Selection and quest marks, above the tiles */
  private outlines!: Phaser.GameObjects.Graphics;
  /** Watchfires: a glow through the fog, a burning fire once lit */
  private fires!: Phaser.GameObjects.Graphics;
  /** Arrows at the screen edge pointing to quest goals that are off screen */
  private questArrows!: Phaser.GameObjects.Graphics;
  /** Whether the tile art is loaded; without it hexes are drawn as coloured shapes */
  private hasTiles = false;
  private tileScale = 1;
  /**
   * The hexes on screen and a little around it, by hex key. Only these are drawn, so the map can go on
   * without an edge; they are made and dropped as the camera moves.
   */
  private views = new Map<string, HexView>();
  /** Lit land (prototype): how hard the hexes you can enter are, as the ring they play as; one per neighbour */
  private dangerLabels: Phaser.GameObjects.Text[] = [];
  private enterable: { progress: WorldProgress; stamp: string; keys: string[] } | null = null;
  /** Which hexes hold an event, by hex key, for the expedition they were worked out for */
  private eventHexes = new Map<string, boolean>();
  private eventsFor = -1;
  /** How strongly unexplored watchfires glow, by hex key, for the seen hexes they were worked out for */
  private glows = new Map<string, number>();
  private glowsFor: object | null = null;
  /** How far (rings from the village) the camera may roam, worked out for this progress */
  private reachRings = 0;
  private reachFor: WorldProgress | null = null;
  /** The screen area (rounded to hexes) the views were last made for */
  private viewFor = '';
  /** What the unexplored hexes were last drawn for (see drawMap) */
  private mapDrawnFor: { view: string; seen: object } | null = null;
  /** The hexes you can see, for the progress they were worked out for (see seenNow) */
  private seen: {
    world: WorldProgress;
    quests: SaveData['quests'];
    value: { all: boolean; keys: ReadonlySet<string> };
  } | null = null;
  /** Night fog drifting over the map; the village and lit watchfires glow through it */
  private fog!: MapFog;
  private marker!: Phaser.GameObjects.Image;
  /** The lantern in the watchman's hand and its chain; null when its texture is missing */
  private mapLantern: Phaser.GameObjects.Image | null = null;
  private lanternChain!: Phaser.GameObjects.Graphics;
  private lanternLook!: LanternLook;
  private hud: Phaser.GameObjects.GameObject[] = [];
  /** The running fill of a hold-to-confirm button, if one is being held */
  private holdTween: Phaser.Tweens.Tween | null = null;
  private drag: DragState | null = null;
  /** Touch points on the map by pointer id, for two-finger zoom */
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: PinchState | null = null;
  /** Draws the header, panel and edge arrows, which must not zoom with the map */
  private hudCam!: Phaser.Cameras.Scene2D.Camera;
  /** The pause menu, or the build page it opens (on top of the map); closed otherwise */
  private menuView: 'closed' | 'menu' | 'build' = 'closed';
  private menuPanel: { destroy(): void } | null = null;
  private u = 1;
  private rs = 1;
  private sa: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
  private hexSize = 30;
  private headerH = 0;
  private panelH = 0;
  private time0 = 0;
  /** Hexes shown at full brightness for this progress (`logic/mapLight.ts`); the rest is dimmed */
  private bright = new Set<string>();
  private brightFor: WorldProgress | null = null;
  /** Light level of each hex, 1 = bright, 0 = dimmed; eased so hexes fade when the player moves */
  private light = new Map<string, number>();
  /** The elder handing over the lantern at the very first start */
  /** Short notice about newly earned deeds, fading out by itself */
  private deedToast: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('WorldMap');
  }

  create(): void {
    loadPathDev(); // DEV: the sideways-steps switch
    loadLightDev(); // DEV: the lit land prototype
    this.world = seasonWorld();
    this.save = loadSave(safeStorage());
    this.selected = null;
    this.hasTiles = this.textures.exists(TILESET.key);
    this.views = new Map();
    this.viewFor = '';
    this.reachFor = null;
    this.glows = new Map();
    this.glowsFor = null;
    this.eventHexes = new Map();
    this.eventsFor = -1;
    this.mapDrawnFor = null;
    this.seen = null;
    this.hud = [];
    this.menuPanel = null;
    this.menuView = 'closed';
    this.drag = null;
    this.touches = new Map();
    this.pinch = null;
    this.deedToast = null;
    this.bright = new Set();
    this.brightFor = null;
    this.light = new Map();

    this.cameras.main.setBackgroundColor(COLORS.bg);
    this.map = this.add.graphics().setDepth(-1);
    // Above the fog and its glow (0.4 to 0.45) so the prints stay clear, below selection and marks (0.5).
    this.footprints = this.add.graphics().setDepth(0.46);
    this.footprintsFor = null;
    this.footsteps = [];
    this.outlines = this.add.graphics().setDepth(0.5);
    this.dangerLabels = [];
    this.enterable = null;
    this.fires = this.add.graphics().setDepth(0.6);
    this.hudCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.questArrows = this.add.graphics().setDepth(9).setScrollFactor(0);
    this.cameras.main.ignore(this.questArrows);
    this.fog = new MapFog(this, hexKey(ORIGIN), (o) => this.hudCam.ignore(o));
    // The watchman stands on the map, or the placeholder when the sprite sheet is missing.
    const playerSheet = CHARACTER_SPRITES.player;
    this.marker = this.textures.exists(playerSheet.key)
      ? this.add.image(0, 0, playerSheet.key, SHEET.rows.down * SHEET.columns).setOrigin(0.5, 0.78)
      : this.add.image(0, 0, 'player');
    this.marker.setDepth(3);
    // The lantern in his hand: the one bought in the village, the same sprite as in a fight.
    this.lanternLook = lanternLook(this.save.lanternLevel);
    const lanternKey = `lantern-${Math.max(0, Math.min(this.save.lanternLevel, LANTERN_LOOKS.length - 1))}`;
    this.mapLantern = this.textures.exists(lanternKey)
      ? this.add.image(0, 0, lanternKey).setOrigin(0.5, 0.1).setDepth(3.1)
      : null;
    this.lanternChain = this.add.graphics().setDepth(3.05);
    // Everything so far belongs to the map; the HUD camera only draws the HUD.
    this.hudCam.ignore([
      this.map,
      this.footprints,
      this.outlines,
      this.fires,
      this.marker,
      this.lanternChain,
      ...(this.mapLantern ? [this.mapLantern] : []),
      // The hexes' tiles and symbols are hidden from it as they are made (see makeView).
      ...this.fog.objects(),
    ]);
    this.cameras.main.setZoom(
      Phaser.Math.Clamp((this.registry.get('mapZoom') as number) ?? 1, MIN_ZOOM, MAX_ZOOM),
    );

    this.setupInput();
    this.layout();
    this.centerOn(parseHexKey(this.save.world.position));
    this.refreshView();
    // Coming back from a fight next to the tower completes the quest.
    this.commit(this.save);

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.holdTween?.remove();
      this.holdTween = null;
      this.menuPanel?.destroy();
      this.menuPanel = null;
      this.menuView = 'closed';
    });
  }

  override update(_t: number, deltaMs: number): void {
    this.time0 += deltaMs / 1000;
    this.keepCameraNearLand();
    this.refreshView();
    this.drawMap(deltaMs / 1000);
    // DEV: "fog off" also clears the drifting clouds, so the tiles can be checked unobscured.
    this.fog.update(
      deltaMs / 1000,
      this.time0,
      this.screenRect(),
      (key) => isLit(this.save.world, key),
      !this.devReveal(),
    );
    const pos = hexToPixelFlat(parseHexKey(this.save.world.position), this.hexSize);
    this.marker.setPosition(pos.x, pos.y - Math.abs(Math.sin(this.time0 * 3)) * 3 * this.u);
    this.updateLantern();
  }

  /** Hangs the lantern from the watchman's hand and lets it sway with his bobbing. */
  private updateLantern(): void {
    const lantern = this.mapLantern;
    const chain = this.lanternChain;
    chain.clear();
    // The elder hands it over at the very first start; until then his hands are empty.
    const has =
      this.save.quests.fire !== 'offered' && this.marker.texture.key === CHARACTER_SPRITES.player.key;
    lantern?.setVisible(has);
    if (!lantern || !has) return;
    // Same hand and drop as in a fight, scaled to the size of the watchman on the map.
    const s = this.marker.scaleX;
    const centreY = this.marker.y - (0.78 - 0.5) * this.marker.height * s;
    const hx = this.marker.x + LANTERN.handX * s;
    const hy = centreY + LANTERN.handY * s;
    const lx = hx + Math.sin(this.time0 * 2.4) * 2 * s;
    const ly = hy + LANTERN.drop * s - Math.cos(this.time0 * 3) * 0.8 * s;
    const angle = Math.atan2(lx - hx, ly - hy);
    lantern
      .setPosition(lx, ly)
      .setRotation(-angle)
      .setScale(s * this.lanternLook.scale);
    chain.lineStyle(Math.max(1, s), 0x4a4038, 1).lineBetween(hx, hy, lx, ly);
  }

  // ---------------------------------------------------------------- layout

  private onResize(): void {
    const pos = parseHexKey(this.save.world.position);
    this.layout();
    this.centerOn(this.selected ?? pos);
  }

  private layout(): void {
    const { width: W, height: H } = this.scale;
    this.cameras.main.setSize(W, H);
    this.hudCam.setSize(W, H);
    const cssSize = viewportSize();
    this.rs = W / cssSize.width;
    this.u = this.rs * Phaser.Math.Clamp(Math.min(cssSize.width, cssSize.height) / 400, 0.85, 1.25);
    const sa = safeArea();
    this.sa = {
      top: sa.top * this.rs,
      right: sa.right * this.rs,
      bottom: sa.bottom * this.rs,
      left: sa.left * this.rs,
    };
    if (this.hasTiles) {
      // Pixel art stays crisp at whole-number scales.
      this.tileScale = Math.max(1, Math.round((30 * this.u) / (TILESET.faceWidth / 2)));
      this.hexSize = (TILESET.faceWidth / 2) * this.tileScale;
    } else {
      this.hexSize = 30 * this.u;
    }
    this.headerH = this.sa.top + 64 * this.u;
    // In landscape the button sits beside the text, so the panel can be much shorter.
    this.panelH = this.sa.bottom + (this.isWide() ? 112 : 184) * this.u;

    for (const view of this.views.values()) this.layoutView(view);
    if (this.marker.texture.key === CHARACTER_SPRITES.player.key) {
      // The watchman fits on a hex with room to see the tile below.
      this.marker.setScale(this.hasTiles ? this.tileScale * 0.38 : 0.5 * this.u);
    } else {
      this.marker.setScale(1.1 * this.u);
    }
    this.fog.layout(this.hexSize, this.world.radius);
    // Hexes and fires sit elsewhere at the new size.
    this.refreshView(true);
    this.buildHud();
    // An open menu is drawn again to fit the new size.
    if (this.menuView !== 'closed') this.showMenu(this.menuView);
  }

  /**
   * The map has no edge, so the camera is kept near the land you know: its centre stays within a few rings of
   * the furthest hex you have seen (or the furthest quest goal).
   */
  private keepCameraNearLand(): void {
    const progress = this.save.world;
    if (this.reachFor !== progress) {
      this.reachFor = progress;
      let far: number = WORLD.towerRing;
      for (const key of progress.discovered) far = Math.max(far, hexDistance(parseHexKey(key), ORIGIN));
      this.reachRings = far + CAMERA_SPARE_RINGS;
    }
    const cam = this.cameras.main;
    const cx = cam.scrollX + cam.width / 2;
    const cy = cam.scrollY + cam.height / 2;
    const max = this.reachRings * this.hexSize * Math.sqrt(3);
    const d = Math.hypot(cx, cy);
    if (d <= max) return;
    cam.setScroll(cx * (max / d) - cam.width / 2, cy * (max / d) - cam.height / 2);
  }

  /** The part of the map on screen, in map coordinates. */
  private screenRect(): { left: number; top: number; right: number; bottom: number } {
    const a = this.screenToWorld(0, 0);
    const b = this.screenToWorld(this.cameras.main.width, this.cameras.main.height);
    return { left: a.x, top: a.y, right: b.x, bottom: b.y };
  }

  /**
   * Makes what is drawn for the hexes on screen (and one hex around it) and drops what scrolled out of view.
   * Only does the work when the view moved by about a hex, or when `force`d (a new hex size).
   */
  private refreshView(force = false): void {
    const view = this.screenRect();
    const size = this.hexSize;
    const at = [view.left, view.top, view.right, view.bottom].map((v) => Math.floor(v / size)).join(',');
    const key = `${at}|${size}`;
    if (!force && key === this.viewFor) return;
    this.viewFor = key;
    const wanted = new Set<string>();
    for (const h of hexesInRectFlat(view.left, view.top, view.right, view.bottom, size, 2)) {
      const info = this.world.hexes.get(hexKey(h));
      if (!info) continue;
      wanted.add(info.key);
      if (this.views.has(info.key)) continue;
      const made = this.makeView(info);
      this.views.set(info.key, made);
      this.layoutView(made);
    }
    for (const [k, v] of this.views) {
      if (wanted.has(k)) continue;
      this.dropView(v);
      this.views.delete(k);
      this.light.delete(k);
    }
    // Firelight reaches further than a hex: fires a little off screen still light its edge.
    const reach = Math.ceil(MapFog.glowReachHexes());
    const fires = new Map<string, { x: number; y: number }>();
    for (const h of hexesInRectFlat(view.left, view.top, view.right, view.bottom, size, reach)) {
      const info = this.world.hexes.get(hexKey(h));
      if (info?.poi === 'watchfire' || info?.poi === 'village')
        fires.set(info.key, hexToPixelFlat(info.hex, size));
    }
    this.fog.setFires(fires);
  }

  private makeView(h: WorldHex): HexView {
    const below = 0.3; // Below the fog, like the tiles they sit on.
    const tile = this.hasTiles
      ? this.add
          .image(0, 0, TILESET.key, this.tileFrame(h))
          .setOrigin(0.5, TILESET.faceCenterY / TILESET.frameHeight)
          // Back to front, so trees and mountains overlap the hexes behind them.
          .setDepth(
            TILE_DEPTH +
              Phaser.Math.Clamp(hexToPixelFlat(h.hex, 1).y * 1e-6, -TILE_DEPTH_SPREAD, TILE_DEPTH_SPREAD),
          )
      : null;
    // Watchfires are drawn as fires; points of interest with their own tile need no glyph.
    const glyph = h.poi && h.poi !== 'watchfire' && !(this.hasTiles && POI_TILES[h.poi] !== undefined);
    const label = glyph
      ? this.add
          .text(0, 0, POIS[h.poi!].glyph, {
            fontFamily: FONT,
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(below)
      : null;
    const herb = h.herbs
      ? this.add.image(0, 0, 'herb').setTint(herbForecast(h.biome, h.ring).common.color).setDepth(below)
      : null;
    // No fight in the village, and the tower is sealed.
    const fights = h.poi !== 'village' && h.poi !== 'tower';
    const goal = fights ? this.add.image(0, 0, GOALS.icons.survive).setDepth(below + 0.01) : null;
    const reward = fights ? this.add.image(0, 0, REWARDS.icons.embers).setDepth(below + 0.01) : null;
    const canHoldEvent = h.poi === null && h.ring >= EVENT_HEXES.minRing;
    const mark = canHoldEvent
      ? this.add
          .image(0, 0, EVENT_HEXES.icon)
          .setDepth(below + 0.02)
          .setVisible(false)
      : null;
    const view: HexView = { hex: h, tile, label, herb, goal, reward, mark };
    // Without this the HUD camera draws them a second time, unscrolled and unzoomed.
    this.hudCam.ignore(this.viewObjects(view));
    return view;
  }

  private viewObjects(v: HexView): Phaser.GameObjects.GameObject[] {
    return [v.tile, v.label, v.herb, v.goal, v.reward, v.mark].filter(
      (o): o is NonNullable<typeof o> => o !== null,
    );
  }

  private dropView(v: HexView): void {
    for (const o of this.viewObjects(v)) o.destroy();
  }

  /** Places a hex's tile and symbols for the current hex size. */
  private layoutView(v: HexView): void {
    const p = hexToPixelFlat(v.hex.hex, this.hexSize);
    v.tile?.setPosition(p.x, p.y).setScale(this.tileScale);
    v.label?.setPosition(p.x, p.y).setFontSize(Math.round(15 * this.u));
    // Herbs at the bottom of the hex, so they do not cover point-of-interest glyphs or the player.
    v.herb?.setPosition(p.x, p.y + this.hexSize * 0.58).setDisplaySize(11 * this.u, 12 * this.u);
    // The goal top left, the reward top right: the player and place symbols sit in the middle.
    v.goal
      ?.setPosition(p.x - this.hexSize * 0.42, p.y - this.hexSize * 0.48)
      .setDisplaySize(18 * this.u, 18 * this.u);
    v.reward
      ?.setPosition(p.x + this.hexSize * 0.42, p.y - this.hexSize * 0.48)
      .setDisplaySize(18 * this.u, 18 * this.u);
    v.mark?.setPosition(p.x, p.y - this.hexSize * 0.1).setDisplaySize(24 * this.u, 24 * this.u);
  }

  private isWide(): boolean {
    return this.scale.width > this.scale.height * 1.3;
  }

  /** Centres the camera on a hex, inside the area between header and panel. */
  private centerOn(hex: Hex): void {
    const p = hexToPixelFlat(hex, this.hexSize);
    const cam = this.cameras.main;
    cam.centerOn(p.x, p.y + (this.panelH - this.headerH) / 2 / cam.zoom);
  }

  /** The world point under a screen point (independent of when the camera matrix updates). */
  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const cam = this.cameras.main;
    return {
      x: cam.scrollX + cam.width / 2 + (sx - cam.width / 2) / cam.zoom,
      y: cam.scrollY + cam.height / 2 + (sy - cam.height / 2) / cam.zoom,
    };
  }

  private worldToScreen(wx: number, wy: number): { x: number; y: number } {
    const cam = this.cameras.main;
    return {
      x: (wx - cam.scrollX - cam.width / 2) * cam.zoom + cam.width / 2,
      y: (wy - cam.scrollY - cam.height / 2) * cam.zoom + cam.height / 2,
    };
  }

  /** Zooms so that the world point (wx, wy) ends up under the screen point (sx, sy). */
  private zoomTo(zoom: number, wx: number, wy: number, sx: number, sy: number): void {
    const cam = this.cameras.main;
    const z = Phaser.Math.Clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    cam.setZoom(z);
    cam.setScroll(
      wx - cam.width / 2 - (sx - cam.width / 2) / z,
      wy - cam.height / 2 - (sy - cam.height / 2) / z,
    );
    this.registry.set('mapZoom', z);
  }

  /** Whether a screen point is on the map (not on the header or the bottom panel). */
  private onMapArea(y: number): boolean {
    return y >= this.headerH && y <= this.scale.height - this.panelH;
  }

  // ---------------------------------------------------------------- drawing

  private drawMap(deltaSec: number): void {
    const g = this.map;
    const u = this.u;
    const progress = this.save.world;
    this.updateLight(progress, deltaSec);
    const pulse = 0.55 + Math.sin(this.time0 * 4) * 0.35;
    const withTiles = this.hasTiles;
    // With tiles only unexplored hexes are drawn here, so it only changes with the view or what is visible.
    const seen = this.seenNow();
    const same = withTiles && this.mapDrawnFor?.view === this.viewFor && this.mapDrawnFor.seen === seen;
    if (!same) this.mapDrawnFor = { view: this.viewFor, seen };
    if (!same) g.clear();
    const unexplored: { x: number; y: number }[] = [];

    for (const { hex: h } of same ? [] : this.views.values()) {
      const p = hexToPixelFlat(h.hex, this.hexSize);
      const discovered = this.isVisible(h.key);
      if (!discovered) {
        unexplored.push(p);
        g.fillStyle(FOG_FILL, 1).lineStyle(1.5 * u, FOG_EDGE, 1);
      } else if (withTiles) continue;
      else {
        const fill = h.poi === 'village' ? VILLAGE_FILL : BIOMES[h.biome].color;
        const alpha = Phaser.Math.Linear(MAP_FOG.dim.fillAlpha, 0.85, this.lightOf(h.key));
        g.fillStyle(fill, alpha).lineStyle(1.5 * u, 0x0d0b12, 0.9);
      }
      this.hexPath(g, p.x, p.y, this.hexSize - 1.5 * u);
      g.fillPath().strokePath();
    }
    // The fog stays faint over unexplored hexes: they should look as black as ever.
    if (!same) this.fog.drawCover(unexplored, FOG_FILL, this.hexSize - 1.5 * u);
    // Hexes that are not cleared and not next to you, the village or a lit watchfire are dimmed.
    for (const { hex, tile: image } of this.views.values()) {
      if (!image) continue;
      const discovered = this.isVisible(hex.key);
      image.setVisible(discovered);
      if (discovered) {
        // The deep dark beyond the tower stays darker and colder, even when lit.
        const full = isLitLand(progress, hex.key)
          ? LIT_LAND_TINT
          : isDeepDark(hex.ring)
            ? DEEP_DARK.mapTint
            : lightModeOn()
              ? DARK_LAND_TINT
              : 0xffffff;
        image.setTint(mixColor(MAP_FOG.dim.tint, full, this.lightOf(hex.key)));
      }
    }

    this.drawFootprints(progress);

    const o = this.outlines;
    o.clear();
    if (this.selected) {
      const p = hexToPixelFlat(this.selected, this.hexSize);
      o.lineStyle(3.5 * u, 0xffffff, 1);
      this.hexPath(o, p.x, p.y, this.hexSize - 3 * u);
      o.strokePath();
    }

    // Lit land (prototype): the village gets a warm ring, so home is easy to find on the map.
    if (lightModeOn()) {
      const p = hexToPixelFlat(ORIGIN, this.hexSize);
      o.lineStyle(4 * u, COLORS.accent, 0.55 + 0.45 * pulse);
      this.hexPath(o, p.x, p.y, this.hexSize - 4 * u);
      o.strokePath();
    }

    // Quest goals: a ring and a bobbing pin above the hex, visible through the fog.
    const bob = Math.sin(this.time0 * 3) * 3 * u;
    for (const key of questMarked(this.save.quests, this.world, progress)) {
      const p = hexToPixelFlat(parseHexKey(key), this.hexSize);
      o.lineStyle(3 * u, QUEST_COLOR, pulse);
      this.hexPath(o, p.x, p.y, this.hexSize - 6 * u);
      o.strokePath();
      const top = p.y - this.hexSize * 1.05 + bob;
      const s = 9 * u;
      o.fillStyle(0x000000, 0.5).fillCircle(p.x, top - s * 0.4, s * 1.25);
      o.fillStyle(QUEST_COLOR, 1).fillTriangle(p.x - s, top - s, p.x + s, top - s, p.x, top + s * 0.6);
      o.fillCircle(p.x, top - s, s);
      o.fillStyle(0x1c1917, 1).fillCircle(p.x, top - s, s * 0.4);
    }

    this.drawWatchfires();
    this.drawQuestArrows(pulse);

    for (const { hex, herb: icon } of this.views.values()) {
      if (!icon) continue;
      // No herb symbol on a hex next to you that is shut (behind you, or no sideways steps left).
      const shown =
        this.isVisible(hex.key) &&
        !isUsedUp(progress, hex.key) &&
        blockedBecause(this.world, progress, hex.hex) === null;
      icon.setVisible(shown);
      icon.setAlpha(Phaser.Math.Linear(MAP_FOG.dim.symbolAlpha, 1, this.lightOf(hex.key)));
    }
    // Goals change with every expedition, so the symbols follow the current one. They only show next to
    // the player; in the light, with no dark hex next to you, on the few at its edge nearest to you.
    const at = parseHexKey(progress.position);
    const nearest = isLitLand(progress, progress.position) ? this.nearestEdge(progress, at) : null;
    const nearYou = (key: string, hex: Hex) =>
      nearest ? nearest.has(key) : hexDistance(at, hex) <= GOALS.iconReach;
    for (const { hex, goal: icon } of this.views.values()) {
      if (!icon) continue;
      const near = nearYou(hex.key, hex.hex);
      const shown = near && this.isVisible(hex.key) && this.canEnter(hex.hex);
      icon.setVisible(shown);
      if (shown) {
        const goal = segmentForHex(hex, progress.expeditions, isLit(progress, hex.key), this.world).goal;
        icon.setTexture(GOALS.icons[goal.kind]);
        // An event hex shows its "?" in the middle instead.
        if (goal.kind === 'event') icon.setVisible(false);
      }
    }
    this.drawDanger(progress);
    // Rewards show where goals show.
    for (const { hex, reward: icon } of this.views.values()) {
      if (!icon) continue;
      const near = nearYou(hex.key, hex.hex);
      const shown = near && this.isVisible(hex.key) && this.canEnter(hex.hex);
      icon.setVisible(shown);
      const reward = shown ? segmentForHex(hex, progress.expeditions, false, this.world).reward : null;
      if (shown && !reward) icon.setVisible(false);
      if (reward) icon.setTexture(REWARDS.icons[reward]);
    }
    // Event hexes of this expedition: a "?" you can see from afar, until the event is done.
    for (const { hex, mark } of this.views.values()) {
      if (!mark) continue;
      const shown =
        this.isVisible(hex.key) &&
        !isUsedUp(progress, hex.key) &&
        !isLitLand(progress, hex.key) &&
        this.isEventHere(hex);
      mark.setVisible(shown);
      if (shown) mark.setAlpha(Phaser.Math.Linear(MAP_FOG.dim.symbolAlpha, 1, this.lightOf(hex.key)));
    }
    for (const { hex, label: text } of this.views.values()) {
      if (!text) continue;
      text.setVisible(this.isVisible(hex.key));
      text.setAlpha(Phaser.Math.Linear(MAP_FOG.dim.symbolAlpha, 1, this.lightOf(hex.key)));
      text.setColor(isLit(progress, hex.key) ? css(COLORS.accent) : '#ffffff');
    }
  }

  /**
   * Lit land (prototype): on every hex you can enter, the ring its fight plays as in Roman numerals at the
   * bottom (easier right past the edge of the light), so the danger shows without counting rings.
   */
  private drawDanger(progress: WorldProgress): void {
    let used = 0;
    if (lightModeOn()) {
      const cleared = progress.expedition?.cleared.length ?? 0;
      for (const key of this.enterableFor(progress)) {
        const h = this.world.hexes.get(key);
        if (!h || !this.isVisible(key)) continue;
        if (used >= this.dangerLabels.length) this.dangerLabels.push(this.makeDangerLabel());
        const p = hexToPixelFlat(h.hex, this.hexSize);
        this.dangerLabels[used++]
          .setText(toRoman(playsAsRing(h.ring, cleared)))
          .setFontSize(Math.round(12 * this.u))
          .setPosition(p.x, p.y + this.hexSize * 0.5)
          .setVisible(true);
      }
    }
    for (let i = used; i < this.dangerLabels.length; i++) this.dangerLabels[i].setVisible(false);
  }

  /**
   * The hexes a fight can be entered in from where you stand: the neighbours, and in the light every dark hex
   * at its edge. Worked out again only when the progress or the light changes.
   */
  private enterableFor(progress: WorldProgress): string[] {
    const { villageRadius, fireRadius, bridge, pocketMax } = lightSettings();
    const stamp = `${villageRadius}/${fireRadius}/${bridge}/${pocketMax}`;
    if (this.enterable && this.enterable.progress === progress && this.enterable.stamp === stamp) {
      return this.enterable.keys;
    }
    const candidates = new Set<string>();
    for (const n of hexNeighbors(parseHexKey(progress.position))) candidates.add(hexKey(n));
    if (isLitLand(progress, progress.position)) {
      const reach = lightReach() + 1;
      for (const center of [hexKey(ORIGIN), ...progress.litWatchfires]) {
        for (const h of hexesAround(parseHexKey(center), reach)) candidates.add(hexKey(h));
      }
    }
    const keys = [...candidates].filter((k) => this.canEnter(parseHexKey(k)));
    this.enterable = { progress, stamp, keys };
    return keys;
  }

  /**
   * The dark hexes at the light's edge that get goal and reward symbols: all of them next to you, or, with
   * none next to you, the `LIGHT.edgeIconCount` nearest.
   */
  private nearestEdge(progress: WorldProgress, at: Hex): Set<string> {
    const byDistance = this.enterableFor(progress)
      .map((key) => ({ key, d: hexDistance(at, parseHexKey(key)) }))
      .sort((a, b) => a.d - b.d || (a.key < b.key ? -1 : 1));
    const next = byDistance.filter((e) => e.d <= GOALS.iconReach);
    const keys = next.length > 0 ? next : byDistance.slice(0, LIGHT.edgeIconCount);
    return new Set(keys.map((e) => e.key));
  }

  private makeDangerLabel(): Phaser.GameObjects.Text {
    const t = this.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontStyle: 'bold',
        color: '#fde68a',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      // Above the fog, so the number reads even where the night drifts over the hex.
      .setDepth(2.9)
      .setVisible(false);
    this.hudCam.ignore(t);
    return t;
  }

  /** The ring of a hex for the info panel, and with lit land how hard its fight plays from here. */
  private dangerText(ring: number): string {
    const plays = playsAsRing(ring, this.save.world.expedition?.cleared.length ?? 0);
    return plays === ring ? ringLabel(ring) : `${ringLabel(ring)}, plays as ring ${plays}`;
  }

  /** True when a fight can be entered in this hex from where you stand; goals and rewards show only there. */
  private canEnter(hex: Hex): boolean {
    return travelKind(this.world, this.save.world, hex) === 'fight';
  }

  /** The way walked on this expedition. Only redrawn when the path, what is visible or the reveal switch changes. */
  private drawFootprints(progress: WorldProgress): void {
    const path = progress.expedition?.path ?? null;
    const reveal = this.devReveal(); // DEV: "fog off" shows the whole path.
    const last = this.footprintsFor;
    if (last && last.path === path && last.discovered === progress.discovered && last.reveal === reveal)
      return;
    if (!last || last.path !== path) this.footsteps = path ? footstepsOf(path) : [];
    this.footprintsFor = { path, discovered: progress.discovered, reveal };

    const g = this.footprints;
    g.clear();
    const size = this.hexSize;
    for (const step of this.footsteps) {
      if (!this.isVisible(step.key)) continue;
      // The foot turns a little outwards, like a real step.
      const angle = step.angle + step.side * 0.14;
      const x = step.x * size;
      const y = step.y * size;
      // A dark shadow first, so the print also shows on light tiles.
      g.fillStyle(FOOTSTEPS.shadowColor, step.alpha * FOOTSTEPS.shadowAlpha);
      this.fillPrint(g, x, y + FOOTSTEPS.shadowShift * size, angle, size);
      g.fillStyle(FOOTSTEPS.color, step.alpha);
      this.fillPrint(g, x, y, angle, size);
    }
  }

  /** One footprint: the ball of the foot and a smaller heel behind it. */
  private fillPrint(g: Phaser.GameObjects.Graphics, x: number, y: number, angle: number, size: number): void {
    this.fillOval(g, x, y, angle, FOOTSTEPS.length * size, FOOTSTEPS.width * size, 0.28, 0.55);
    this.fillOval(g, x, y, angle, FOOTSTEPS.length * size, FOOTSTEPS.width * size, -0.95, 0.38);
  }

  /**
   * A small filled oval for a footprint: `shift` moves it along the direction of the foot as a share of
   * `length`, `scale` shrinks it (the ball of the foot is the big oval, the heel a small one).
   */
  private fillOval(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    shift: number,
    scale: number,
  ): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const cx = x + cos * length * shift * 0.5;
    const cy = y + sin * length * shift * 0.5;
    const rx = (length * scale) / 2;
    const ry = (width * (scale < 0.4 ? 0.8 : 1)) / 2;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const t = (i / 10) * Math.PI * 2;
      const px = Math.cos(t) * rx;
      const py = Math.sin(t) * ry;
      const ox = cx + px * cos - py * sin;
      const oy = cy + px * sin + py * cos;
      if (i === 0) g.moveTo(ox, oy);
      else g.lineTo(ox, oy);
    }
    g.closePath();
    g.fillPath();
  }

  /** Eases the light level of every hex towards its target (bright or dimmed). */
  private updateLight(progress: WorldProgress, deltaSec: number): void {
    if (this.brightFor !== progress) {
      this.brightFor = progress;
      this.bright = brightHexes(this.world, progress);
    }
    const step = deltaSec / MAP_FOG.dim.fadeSec;
    const reveal = this.devReveal(); // DEV: "fog off" shows every tile at full brightness.
    for (const key of this.views.keys()) {
      const target = reveal || this.bright.has(key) ? 1 : 0;
      const now = this.light.get(key) ?? target;
      this.light.set(key, now < target ? Math.min(target, now + step) : Math.max(target, now - step));
    }
  }

  /** Whether a hex holds an event on this expedition (worked out once per hex and expedition). */
  private isEventHere(h: WorldHex): boolean {
    const expedition = this.save.world.expeditions;
    if (this.eventsFor !== expedition) {
      this.eventsFor = expedition;
      this.eventHexes.clear();
    }
    let here = this.eventHexes.get(h.key);
    if (here === undefined) {
      here = isEventHex(this.world, h, expedition, SEASON.seed);
      this.eventHexes.set(h.key, here);
    }
    return here;
  }

  /** How strongly an unexplored watchfire glows (`distantGlow`), worked out once per change of what you have seen. */
  private distantGlowOf(h: WorldHex): number {
    const seen = this.seenNow();
    if (this.glowsFor !== seen) {
      this.glowsFor = seen;
      this.glows.clear();
    }
    let glow = this.glows.get(h.key);
    if (glow === undefined) {
      glow = distantGlow(h.hex, (key) => seen.keys.has(key), WORLD.watchfireGlowRange);
      this.glows.set(h.key, glow);
    }
    return glow;
  }

  private lightOf(key: string): number {
    return this.light.get(key) ?? 1;
  }

  /**
   * Watchfires: a faint glow shows through the fog from far away; once explored you see a cold
   * brazier, and once lit a flickering fire with a warm light around it.
   */
  private drawWatchfires(): void {
    const g = this.fires;
    g.clear();
    const s = this.hexSize;
    const t = this.time0;
    for (const { hex: h } of this.views.values()) {
      if (h.poi !== 'watchfire') continue;
      const p = hexToPixelFlat(h.hex, s);
      const flicker = 0.85 + Math.sin(t * 7 + h.hex.q) * 0.08 + Math.sin(t * 13 + h.hex.r) * 0.07;
      if (isLit(this.save.world, h.key)) {
        for (let i = 0; i < 6; i++)
          g.fillStyle(0xf59e0b, 0.08).fillCircle(p.x, p.y, s * (1.7 - i * 0.24) * flicker);
        this.drawBrazier(g, p.x, p.y, s, flicker, 1);
      } else if (this.isVisible(h.key)) {
        this.drawBrazier(g, p.x, p.y, s, flicker, 0.35);
      } else if (this.distantGlowOf(h) > 0) {
        // Seen from afar: only a glow in the dark, fainter further beyond the land you know.
        const glow = (0.5 + Math.sin(t * 2 + h.hex.q * 3) * 0.2) * this.distantGlowOf(h);
        for (let i = 0; i < 4; i++)
          g.fillStyle(0xf97316, 0.07 * glow).fillCircle(p.x, p.y, s * (0.9 - i * 0.18));
        g.fillStyle(0xfdba74, 0.8 * glow).fillCircle(p.x, p.y, s * 0.08);
      }
    }
    this.drawNestFlame(g, hexToPixelFlat(ORIGIN, s));
  }

  /**
   * The flame of the Nest, drawn over the fire bowl painted on the village tile. Drawn in code, above
   * the fog, so it flickers and stays bright. Sizes are in pixels of the tile art (one tile pixel =
   * `tileScale` screen pixels); the bowl's rim sits half a pixel below the hex centre.
   */
  private drawNestFlame(g: Phaser.GameObjects.Graphics, center: { x: number; y: number }): void {
    const px = this.hasTiles ? this.tileScale : this.hexSize / 16;
    const t = this.time0;
    const flicker = 0.9 + Math.sin(t * 8) * 0.07 + Math.sin(t * 14 + 1) * 0.05;
    const sway = Math.sin(t * 5) * 0.7 * px;
    const x = center.x + px;
    const base = center.y - 0.5 * px;
    const h = 7.5 * px * flicker;
    g.fillStyle(0xdc4a0b, 0.95).fillTriangle(x - 3.5 * px, base, x + 3.5 * px, base, x + sway, base - h);
    g.fillStyle(0xf68c02, 1).fillTriangle(x - 2.6 * px, base, x + 2.6 * px, base, x + sway, base - h * 0.82);
    g.fillStyle(0xf1b81a, 1).fillTriangle(x - 1.8 * px, base, x + 1.8 * px, base, x + sway, base - h * 0.6);
    g.fillStyle(0xfbe7a2, 1).fillTriangle(x - 0.9 * px, base, x + 0.9 * px, base, x + sway, base - h * 0.34);
  }

  /** A stone brazier with a flame; `heat` 1 = burning, lower = embers only. */
  private drawBrazier(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    s: number,
    flicker: number,
    heat: number,
  ): void {
    const base = y + s * 0.25;
    g.fillStyle(0x1c1917, 0.6).fillEllipse(x, base + s * 0.12, s * 0.7, s * 0.2);
    g.fillStyle(0x57534e, 1).fillRect(x - s * 0.06, base - s * 0.2, s * 0.12, s * 0.32);
    g.fillStyle(0x78716c, 1).fillEllipse(x, base - s * 0.22, s * 0.5, s * 0.16);
    const fh = s * 0.7 * flicker * heat;
    const top = base - s * 0.26;
    g.fillStyle(0xea580c, 0.9).fillTriangle(x - s * 0.18, top, x + s * 0.18, top, x, top - fh);
    g.fillStyle(0xfacc15, 0.95).fillTriangle(x - s * 0.1, top, x + s * 0.1, top, x, top - fh * 0.65);
    if (heat >= 1)
      g.fillStyle(0xfef9c3, 1).fillTriangle(x - s * 0.04, top, x + s * 0.04, top, x, top - fh * 0.35);
  }

  /** Quest goals off screen get an arrow at the edge of the map area, pointing towards them. */
  private drawQuestArrows(pulse: number): void {
    const g = this.questArrows;
    g.clear();
    const u = this.u;
    const { width: W, height: H } = this.scale;
    const inset = 26 * u;
    const left = this.sa.left + inset;
    const right = W - this.sa.right - inset;
    const top = this.headerH + inset;
    const bottom = H - this.panelH - inset;
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    for (const key of questMarked(this.save.quests, this.world, this.save.world)) {
      const p = hexToPixelFlat(parseHexKey(key), this.hexSize);
      const { x: sx, y: sy } = this.worldToScreen(p.x, p.y);
      if (sx >= left && sx <= right && sy >= top && sy <= bottom) continue;
      const angle = Math.atan2(sy - cy, sx - cx);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      // Walk along the direction until the inset map area is hit.
      const tx = dx > 0 ? (right - cx) / dx : dx < 0 ? (left - cx) / dx : Infinity;
      const ty = dy > 0 ? (bottom - cy) / dy : dy < 0 ? (top - cy) / dy : Infinity;
      const t = Math.min(tx, ty);
      const x = cx + dx * t;
      const y = cy + dy * t;
      const size = 12 * u * (0.9 + pulse * 0.2);
      const tip = { x: x + dx * size * 1.2, y: y + dy * size * 1.2 };
      const back = { x: x - dx * size * 0.7, y: y - dy * size * 0.7 };
      const side = { x: -dy * size * 0.65, y: dx * size * 0.65 };
      g.fillStyle(0x000000, 0.55).fillCircle(x, y, size * 1.3);
      g.fillStyle(QUEST_COLOR, 1).fillTriangle(
        tip.x,
        tip.y,
        back.x + side.x,
        back.y + side.y,
        back.x - side.x,
        back.y - side.y,
      );
    }
  }

  /** Whether a hex is shown. Dev mode can lift the fog for testing; travel rules stay the same. */
  private isVisible(key: string): boolean {
    const seen = this.seenNow();
    return seen.all || seen.keys.has(key);
  }

  /** The hexes you can see, worked out once for the current progress (and the same object until it changes). */
  private seenNow(): { all: boolean; keys: ReadonlySet<string> } {
    const all = this.devReveal(); // DEV:
    const { world, quests } = this.save;
    const last = this.seen;
    if (last && last.world === world && last.quests === quests && last.value.all === all) return last.value;
    const keys = new Set(world.discovered);
    for (const key of questRevealed(quests, this.world, world)) keys.add(key);
    for (const key of litLandAndEdge(world)) keys.add(key);
    const value = { all, keys };
    this.seen = { world, quests, value };
    return value;
  }

  // DEV: the map reveal toggle.
  private devReveal(): boolean {
    return isDevMode() && this.registry.get('devReveal') === true;
  }

  /** Tile variant for a hex: points of interest have their own tile, others vary by position. */
  private tileFrame(h: WorldHex): number {
    const poiTile = h.poi ? POI_TILES[h.poi] : undefined;
    if (poiTile !== undefined) return poiTile;
    const variants = BIOME_TILES[h.biome];
    return variants[hash32(this.world.seed, 77, h.hex.q, h.hex.r) % variants.length];
  }

  /** Flat-top hexagon outline. */
  private hexPath(g: Phaser.GameObjects.Graphics, x: number, y: number, size: number): void {
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Phaser.Math.DegToRad(60 * i);
      const px = x + size * Math.cos(a);
      const py = y + size * Math.sin(a);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  }

  // ---------------------------------------------------------------- HUD (fixed to the screen)

  private fixed<T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor>(
    o: T,
  ): T {
    o.setScrollFactor(0);
    this.cameras.main.ignore(o);
    this.hud.push(o);
    return o;
  }

  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    opts: Phaser.Types.GameObjects.Text.TextStyle = {},
  ) {
    return this.fixed(
      this.add
        .text(x, y, value, {
          fontFamily: FONT,
          fontSize: `${Math.round(size * this.u)}px`,
          color: '#ffffff',
          ...opts,
        })
        .setDepth(11),
    );
  }

  private buildHud(): void {
    this.holdTween?.remove();
    this.holdTween = null;
    for (const o of this.hud) o.destroy();
    this.hud = [];
    const { width: W, height: H } = this.scale;
    const u = this.u;
    const left = this.sa.left + 16 * u;

    const header = this.fixed(this.add.graphics().setDepth(10));
    header.fillStyle(COLORS.bg, 0.92).fillRect(0, 0, W, this.headerH);
    this.text(left, this.sa.top + 12 * u, 'NIGHTWATCH', 20, {
      fontStyle: 'bold',
      color: css(COLORS.accent),
    });
    if (isDevMode()) {
      // DEV: the dev buttons fold away behind one, so a stray tap while playing changes nothing.
      const open = this.registry.get('devMapOpen') === true;
      const fold = this.devFoldButton(W - this.sa.right - 16 * u - 52 * u, this.sa.top + 14 * u, open);
      if (open) {
        // Reveal and light all watchfires, side by side in the header, left of the fold button.
        const reveal = this.devRevealButton(fold.x - fold.width - 8 * u, this.sa.top + 14 * u);
        this.devFiresButton(reveal.x - reveal.width - 8 * u, this.sa.top + 14 * u);
        // Below the others, level with the status line: the row above would cover the title.
        this.devPathButton(W - this.sa.right - 16 * u - 52 * u, this.sa.top + 44 * u);
        // On the left below the header: the header's rows are full on a phone.
        this.devLightButtons(left, this.headerH + 10 * u);
      }
    }
    this.menuButton(W - this.sa.right - 16 * u - 20 * u, this.sa.top + 14 * u + 20 * u);
    if (questGoals(this.save.quests, this.world, this.save.world).length > 0) {
      this.trackingButton(W - this.sa.right - 16 * u, this.headerH + 10 * u);
    }
    this.text(left, this.sa.top + 38 * u, this.statusLine(), 12, {
      color: '#a1a1aa',
    });

    const panelY = H - this.panelH;
    const panel = this.fixed(this.add.graphics().setDepth(10));
    panel.fillStyle(COLORS.panel, 0.97).fillRect(0, panelY, W, this.panelH);
    panel.lineStyle(2 * u, COLORS.panelEdge, 1).lineBetween(0, panelY, W, panelY);

    const info = this.describeSelection();
    const textW = this.isWide() ? W - left - 280 * u : W - left * 2;
    // DEV: jump to the selected hex without a fight.
    if (isDevMode() && this.selected && hexKey(this.selected) !== this.save.world.position) {
      const right = W - this.sa.right - 16 * u;
      this.devJumpButton(this.isWide() ? right - 240 * u : right, panelY + 12 * u, this.selected);
    }
    const title = this.text(left, panelY + 16 * u, info.title, 18, { fontStyle: 'bold' });
    // The goal's and the reward's symbols follow the title.
    let iconX = title.x + title.width + 8 * u;
    for (const texture of [info.goalIcon, info.rewardIcon]) {
      if (!texture) continue;
      const size = 20 * u;
      this.hud.push(
        this.fixed(
          this.add
            .image(iconX + size / 2, title.y + title.height / 2, texture)
            .setDisplaySize(size, size)
            .setDepth(11),
        ),
      );
      iconX += size + 6 * u;
    }
    const detail = this.text(left, panelY + 44 * u, info.detail, 13, {
      color: '#c4c0cf',
      wordWrap: { width: textW },
    });
    if (info.herbs) {
      this.text(left, detail.y + detail.height + 6 * u, info.herbs.text, 13, {
        fontStyle: 'bold',
        color: css(info.herbs.color),
        wordWrap: { width: textW },
      });
    }
    if (info.action) {
      const { label, run, hold } = info.action;
      if (this.isWide()) {
        const right = W - this.sa.right - 16 * u;
        this.button(right - 110 * u, panelY + 52 * u, label, run, hold);
      } else {
        this.button(W / 2, panelY + 138 * u, label, run, hold);
      }
    }
  }

  // DEV: moves the player to any hex; the expedition and its loot stay.
  private devJumpButton(x: number, y: number, hex: Hex): void {
    const t = this.text(x, y, 'DEV  jump here', 12, devButtonStyle(this.u)).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      const next = jumpTo(this.world, this.save, hex);
      this.commit(next);
      this.centerOn(parseHexKey(next.world.position));
    });
  }

  /** Switches the quest marks (ring, pin, edge arrow) on the map on and off. */
  private trackingButton(x: number, y: number): void {
    const u = this.u;
    const on = this.save.quests.tracked;
    const t = this.text(x, y, on ? '◆  Quest marks on' : '◇  Quest marks off', 12, {
      fontStyle: 'bold',
      color: on ? '#1c1917' : '#d8b4fe',
      backgroundColor: on ? css(QUEST_COLOR) : '#2e1065',
      padding: { x: Math.round(10 * u), y: Math.round(7 * u) },
    }).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      this.save = { ...this.save, quests: toggleTracking(this.save.quests) };
      writeSave(safeStorage(), this.save);
      this.buildHud();
    });
  }

  // DEV: lights every watchfire (they become waypoints), or puts them all out again.
  private devFiresButton(x: number, y: number): void {
    const fires = allHexes(this.world, DEV_FIRES_RADIUS).filter((h) => h.poi === 'watchfire');
    const allLit = fires.every((h) => isLit(this.save.world, h.key));
    const label = allLit ? 'DEV  fires out' : 'DEV  light fires';
    const t = this.text(x, y, label, 12, devButtonStyle(this.u, allLit)).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () =>
      this.commit(toggleAllWatchfires(this.world, this.save)),
    );
  }

  // DEV: how many sideways steps per ring the path rule allows (0 = pure outward).
  private devPathButton(x: number, y: number): void {
    const n = sidewaysLimit();
    const t = this.text(x, y, `DEV  sideways ${n}`, 12, devButtonStyle(this.u, n > 0)).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      cyclePathDev();
      this.brightFor = null;
      this.buildHud();
    });
  }

  // DEV: the lit land prototype (docs/beta.md, B1): on or off, a watchfire's light radius, the easier edge.
  private devLightButtons(left: number, y: number): void {
    const u = this.u;
    const refresh = () => {
      this.brightFor = null;
      this.seen = null;
      this.selected = null;
      this.buildHud();
    };
    const on = lightModeOn();
    const buttons: { label: string; active: boolean; run: () => void }[] = [
      {
        label: on ? `DEV  light, village r${lightSettings().villageRadius}` : 'DEV  light off',
        active: on,
        run: toggleLightDev,
      },
    ];
    if (on) {
      buttons.push(
        { label: `fire r${lightSettings().fireRadius}`, active: true, run: cycleFireRadiusDev },
        { label: `edge -${edgeStart()}`, active: edgeStart() > 0, run: cycleEdgeDev },
        {
          label: `bridge ${lightSettings().bridge}`,
          active: lightSettings().bridge > 0,
          run: cycleBridgeDev,
        },
        {
          label: lightSettings().pocketMax > 0 ? 'pockets on' : 'pockets off',
          active: lightSettings().pocketMax > 0,
          run: cyclePocketsDev,
        },
      );
    }
    // Back to the config values: the lit land on with `LIGHT`, and the path rule's sideways steps.
    const isDefault = lightDevIsDefault() && sidewaysLimit() === PATH.sidewaysStepsPerRing;
    buttons.push({
      label: isDefault ? 'defaults ✓' : 'reset to defaults',
      active: !isDefault,
      run: () => {
        resetLightDev();
        resetPathDev();
      },
    });
    // Wraps to a second row before it reaches the quest button on the right.
    const maxRight = this.scale.width - this.sa.right - 150 * u;
    let x = left;
    let row = y;
    for (const b of buttons) {
      const t = this.text(x, row, b.label, 12, devButtonStyle(u, b.active));
      if (x > left && x + t.width > maxRight) {
        x = left;
        row += t.height + 6 * u;
        t.setPosition(x, row);
      }
      t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
        b.run();
        refresh();
      });
      x += t.width + 8 * u;
    }
  }

  // DEV: opens and folds away the map's dev buttons; folded by default.
  private devFoldButton(x: number, y: number, open: boolean): Phaser.GameObjects.Text {
    const t = this.text(x, y, open ? 'DEV  ▾' : 'DEV  ▸', 12, devButtonStyle(this.u, open)).setOrigin(1, 0);
    t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      this.registry.set('devMapOpen', !open);
      this.buildHud();
    });
    return t;
  }

  /** Dev mode only: shows the whole map without saving anything as discovered. */
  // DEV: lifts the fog on screen only; nothing is saved as discovered.
  private devRevealButton(x: number, y: number): Phaser.GameObjects.Text {
    const on = this.devReveal();
    const t = this.text(x, y, on ? 'DEV  fog off' : 'DEV  reveal', 12, devButtonStyle(this.u, on)).setOrigin(
      1,
      0,
    );
    t.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      this.registry.set('devReveal', !on);
      this.buildHud();
    });
    return t;
  }

  /** Header line: the expedition while out, otherwise the season summary. */
  private statusLine(): string {
    const exp = this.save.world.expedition;
    if (exp) {
      const b = exp.build;
      const hp = b
        ? `HP ${Math.ceil(b.hp)}/${computePlayerStats(b.loadout, hearthBonus(this.save.hearth)).maxHp} · Level ${b.level}`
        : 'Fresh start';
      const loot = lootCount(exp.loot);
      return `Expedition · ${hp} · ${exp.areasCleared} areas${loot > 0 ? ` · ${loot} loot` : ''}`;
    }
    const feathers = this.save.feathers > 0 ? ` · ${plural(this.save.feathers, 'Phoenix Feather')}` : '';
    return `${plural(this.save.segmentsCleared, 'area')} cleared · ${plural(this.save.world.litWatchfires.length, 'watchfire')} lit${feathers}`;
  }

  private describeSelection(): {
    title: string;
    detail: string;
    /** Which herbs grow in the selected hex */
    herbs?: { text: string; color: number };
    /** Symbol of the fight goal, shown next to the title */
    goalIcon?: string;
    /** Symbol of the reward, next to the goal's */
    rewardIcon?: string;
    /** `hold`: the button must be held down for a moment before it runs */
    action?: { label: string; run: () => void; hold?: boolean };
  } {
    const progress = this.save.world;
    if (!this.selected && isAtHome(progress)) {
      return {
        title: 'Village',
        detail:
          'Tap a glowing hex to set out. Watchfires you light become waypoints you can travel to from here.',
        action: { label: 'Enter village', run: () => this.enterVillage() },
      };
    }
    // Going home: free next to the village and at a lit watchfire, elsewhere it burns a Phoenix Feather.
    // No step left to take (the map's edge): going home is free.
    const deadEnd = isDeadEnd(this.world, progress);
    const way = homeWay(this.save, deadEnd);
    const goHome =
      way === 'none'
        ? undefined
        : {
            label: way === 'free' ? 'Return to village' : `Phoenix Feather (${this.save.feathers} left)`,
            run: () => this.goHome(),
            // Held to confirm, so a stray tap does not end the expedition.
            hold: true,
          };
    const homeNote = deadEnd
      ? 'Nowhere further to go: go home and keep all your loot.'
      : way === 'free'
        ? 'Move on, or go home and keep all your loot.'
        : way === 'feather'
          ? 'Move on, or burn a Phoenix Feather to go home with all your loot.'
          : 'No way home from here without a Phoenix Feather: reach a lit watchfire or the land next to the village.';
    if (!this.selected && isLitLand(progress, progress.position)) {
      return {
        title: 'Your land',
        detail:
          'You stand in your light. Walk freely through it, and tap a dark hex at its edge to set out: the first fights past the edge are easier.',
        action: goHome,
      };
    }
    if (!this.selected) {
      return {
        title: 'Choose your path',
        detail: `Tap a glowing hex further out to move on: the dark closes behind you. ${homeNote}`,
        action: goHome,
      };
    }
    const key = hexKey(this.selected);
    const h = this.world.hexes.get(key);
    if (!h || !this.isVisible(key)) {
      if (h?.poi === 'watchfire' && this.distantGlowOf(h) > 0) {
        return {
          title: 'A distant glow',
          detail: 'Something burns out there in the dark. Travel closer to find out what it is.',
        };
      }
      return { title: 'Unknown land', detail: 'Explore further to reveal what lies here.' };
    }
    const forecast = herbForecast(h.biome, h.ring);
    // Only some hexes have herbs; the others say nothing about them.
    const herbs = h.herbs
      ? {
          text:
            `Herbs: ${forecast.count} ${forecast.common.name}` +
            (forecast.rare.length > 0
              ? ` · rare ${forecast.rare.map((r) => r.name).join(', ')} possible`
              : ''),
          color: forecast.common.color,
        }
      : undefined;
    const kind: TravelKind = travelKind(this.world, progress, this.selected);
    const here = hexEquals(this.selected, parseHexKey(progress.position));
    if (h.poi === 'tower') {
      const stage = this.save.quests.tower;
      return {
        title: POIS.tower.name,
        detail:
          stage === 'done'
            ? TOWER_QUEST.towerSealed
            : stage === 'active'
              ? `${ringLabel(h.ring)} · Quest goal. ${TOWER_QUEST.towerFar}`
              : `${ringLabel(h.ring)} · An old tower. Beyond it lies the deep dark.`,
      };
    }
    if (h.poi === 'village') {
      const homeAction =
        kind === 'walk'
          ? { label: 'Go home', run: () => this.walkHome(h.hex) }
          : kind === 'teleport'
            ? { label: 'Return to village', run: () => this.teleport(h.hex), hold: true }
            : undefined;
      return {
        title: 'Village',
        detail: here
          ? 'You are home. Safe from the night. Visit your stash before setting out.'
          : homeAction
            ? 'Going home ends the expedition. You keep all your loot.'
            : 'Your home. No monsters here.',
        action: here ? { label: 'Enter village', run: () => this.enterVillage() } : homeAction,
      };
    }
    // Lit land (prototype): no fights; walked through, or travelled to at a lit watchfire.
    if (isLitLand(progress, key) && kind !== 'teleport') {
      return {
        title: `${BIOMES[h.biome].name}${h.poi ? ` · ${POIS[h.poi].name}` : ''} · Your land`,
        detail: here
          ? 'You stand in your light. Tap a dark hex at its edge to set out.'
          : kind === 'walk'
            ? 'Lit land: no fights here.'
            : 'Lit land: walk closer through your light.',
        herbs,
        action: here
          ? goHome
          : kind === 'walk'
            ? { label: 'Walk here', run: () => this.walk(h.hex) }
            : undefined,
      };
    }
    if (kind === 'teleport') {
      return {
        title: `${BIOMES[h.biome].name} · Watchfire`,
        detail: `Waypoint · ${ringLabel(h.ring)}. Travel here to start a new expedition from this watchfire.`,
        herbs,
        action: { label: 'Travel here', run: () => this.teleport(h.hex) },
      };
    }
    if (isUsedUp(progress, key)) {
      return {
        title: `${BIOMES[h.biome].name}${h.poi ? ` · ${POIS[h.poi].name}` : ''}`,
        detail:
          (h.poi === 'watchfire' && isLit(progress, key) ? 'The watchfire burns. ' : '') +
          (here
            ? `You are here. ${homeNote}`
            : 'Cleared on this expedition. The dark has closed behind you.'),
        action: here
          ? goHome
          : kind === 'walk'
            ? { label: 'Walk here', run: () => this.walkThrough(h.hex) }
            : undefined,
      };
    }
    const why = blockedBecause(this.world, progress, h.hex);
    const poi = h.poi ? ` · ${POIS[h.poi].name}` : '';
    // A hex next to you that you cannot enter shows no goal, reward or herbs: only why it is shut.
    if (why === 'behind' || why === 'spent') {
      return {
        title: `${BIOMES[h.biome].name}${poi}`,
        detail:
          why === 'behind'
            ? 'The dark has closed behind you: only hexes further out are open.'
            : 'No sideways steps left in this ring: go further out.',
      };
    }
    const seg = segmentForHex(h, progress.expeditions, isLit(progress, key), this.world);
    if (seg.goal.kind === 'event') {
      // What waits there stays a secret until you go in.
      const note = here
        ? 'You are here.'
        : kind === 'blocked'
          ? 'Too far: travel to a hex next to it first.'
          : '';
      return {
        title: `${BIOMES[h.biome].name} · ?`,
        goalIcon: EVENT_HEXES.icon,
        detail:
          `${this.dangerText(h.ring)} · Something waits here, quiet in the dark. No fight to start with.\n${note}`.trim(),
        action: kind === 'fight' ? { label: 'Go and see', run: () => this.fight(h.hex) } : undefined,
      };
    }
    const fireNote =
      h.poi !== 'watchfire'
        ? ''
        : isLit(progress, key)
          ? 'The watchfire burns. '
          : 'Cold watchfire: find it in the dark and light it. ';
    const status =
      fireNote +
      (here ? 'You are here.' : kind === 'blocked' ? 'Too far: travel to a hex next to it first.' : '');
    return {
      title: `${BIOMES[h.biome].name}${poi}`,
      goalIcon: GOALS.icons[seg.goal.kind],
      rewardIcon: seg.reward ? REWARDS.icons[seg.reward] : undefined,
      detail:
        `${this.dangerText(h.ring)} · ${goalLabel(seg.goal)}${seg.reward ? ` · ${rewardLabel(seg.reward)}` : ''}${isCleared(progress, key) ? ' · cleared before' : ''}\n${status}`.trim(),
      herbs,
      action:
        kind === 'fight' ? { label: 'Enter area', run: () => this.fight(h.hex) } : here ? goHome : undefined,
    };
  }

  /** A panel button. With `hold` it runs only after being held down for HOLD_TO_CONFIRM_MS. */
  private button(x: number, y: number, label: string, onClick: () => void, hold = false): void {
    const u = this.u;
    const w = 220 * u;
    const h = 48 * u;
    const g = this.fixed(this.add.graphics().setDepth(11));
    /** progress 0..1 is the share of the hold that is done; it fills the button from the left */
    const draw = (hover: boolean, progress = 0) => {
      g.clear();
      g.fillStyle(COLORS.accent, hover ? 1 : 0.92).fillRoundedRect(x - w / 2, y - h / 2, w, h, 12 * u);
      if (progress > 0) {
        // Darker bar inside the button, clipped to rounded corners by staying inset.
        g.fillStyle(0x1c1917, 0.35).fillRoundedRect(
          x - w / 2,
          y - h / 2,
          Math.max(w * progress, 12 * u),
          h,
          12 * u,
        );
      }
    };
    draw(false);
    this.text(x, y, hold ? `Hold: ${label}` : label, hold ? 15 : 17, {
      fontStyle: 'bold',
      color: '#1c1917',
    })
      .setOrigin(0.5)
      .setDepth(12);
    const zone = this.fixed(this.add.zone(x, y, w, h).setDepth(13).setInteractive({ useHandCursor: true }));
    zone.on('pointerover', () => draw(true));
    if (!hold) {
      zone.on('pointerout', () => draw(false));
      zone.on('pointerup', onClick);
      return;
    }
    const cancel = () => {
      this.holdTween?.remove();
      this.holdTween = null;
      draw(false);
    };
    zone.on('pointerdown', () => {
      this.holdTween?.remove();
      this.holdTween = this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: HOLD_TO_CONFIRM_MS,
        onUpdate: (tween) => draw(true, tween.getValue() ?? 0),
        onComplete: () => {
          this.holdTween = null;
          onClick();
        },
      });
    });
    // Letting go or sliding off the button cancels; nothing happens on a short tap.
    zone.on('pointerup', cancel);
    zone.on('pointerout', cancel);
  }

  // ---------------------------------------------------------------- menu

  /** The button in the header's corner that opens the menu. */
  private menuButton(cx: number, cy: number): void {
    const u = this.u;
    const size = 40 * u;
    const g = this.fixed(this.add.graphics().setDepth(11));
    g.fillStyle(COLORS.panel, 0.95).fillRoundedRect(cx - size / 2, cy - size / 2, size, size, 10 * u);
    g.lineStyle(2 * u, COLORS.panelEdge, 1).strokeRoundedRect(
      cx - size / 2,
      cy - size / 2,
      size,
      size,
      10 * u,
    );
    this.text(cx, cy, '☰', 22, { fontStyle: 'bold', color: '#d4d4d8' }).setOrigin(0.5).setDepth(12);
    const zone = this.fixed(
      this.add
        .zone(cx, cy, size + 8 * u, size + 8 * u)
        .setDepth(13)
        .setInteractive({ useHandCursor: true }),
    );
    zone.on('pointerup', () => this.showMenu('menu'));
  }

  /** Opens (or redraws) the menu, or its build page. */
  private showMenu(view: 'menu' | 'build'): void {
    this.menuPanel?.destroy();
    this.menuView = view;
    const { width: W, height: H } = this.scale;
    const frame = { width: W, height: H, u: this.u, sa: this.sa };
    // Everything the panel makes belongs to the HUD camera, fixed on screen.
    const adopt = (o: Phaser.GameObjects.GameObject) => {
      (o as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor).setScrollFactor(0);
      this.cameras.main.ignore(o);
    };
    if (view === 'build') {
      const expedition = this.save.world.expedition;
      const loadout = expedition?.build?.loadout ?? createStartLoadout(this.save.mainWeapon);
      this.menuPanel = new BuildPanel(this, frame, {
        loadout,
        stats: computePlayerStats(loadout, hearthBonus(this.save.hearth)),
        subtitle: expedition?.build
          ? `Expedition · Level ${expedition.build.level}`
          : 'What you set out with',
        shade: true,
        adopt,
        onClose: () => this.showMenu('menu'),
      });
      return;
    }
    const settings = loadSettings(safeStorage());
    const change = (next: Settings) => {
      writeSettings(safeStorage(), next);
      this.showMenu('menu');
    };
    this.menuPanel = new MenuPanel(this, frame, {
      title: 'Menu',
      buttons: [
        { label: 'Resume', run: () => this.closeMenu(), primary: true },
        { label: 'Build & stats', run: () => this.showMenu('build') },
        {
          label: `Skills: ${settings.skillSide} side`,
          run: () => change({ ...settings, skillSide: otherSide(settings.skillSide) }),
        },
        {
          label: `Night light: ${settings.lighting ? 'on' : 'off'}`,
          run: () => change({ ...settings, lighting: !settings.lighting }),
        },
        {
          label: `Health bars: ${healthBarsLabel(settings)}`,
          run: () => change(nextHealthBars(settings)),
        },
      ],
      hint: 'These settings apply to every fight.',
      adopt,
    });
  }

  private closeMenu(): void {
    this.menuPanel?.destroy();
    this.menuPanel = null;
    this.menuView = 'closed';
  }

  // ---------------------------------------------------------------- input & actions

  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0) return;
      if (p.wasTouch && this.onMapArea(p.y)) {
        this.touches.set(p.id, { x: p.x, y: p.y });
        if (this.touches.size === 2) this.startPinch();
      }
      if (this.drag || this.pinch) return;
      const cam = this.cameras.main;
      this.drag = {
        id: p.id,
        startX: p.x,
        startY: p.y,
        scrollX: cam.scrollX,
        scrollY: cam.scrollY,
        moved: false,
      };
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.touches.has(p.id)) {
        this.touches.set(p.id, { x: p.x, y: p.y });
        if (this.pinch) {
          this.updatePinch();
          return;
        }
      }
      const d = this.drag;
      if (!d || p.id !== d.id) return;
      if (!d.moved && Math.hypot(p.x - d.startX, p.y - d.startY) > DRAG_THRESHOLD * this.rs) d.moved = true;
      const zoom = this.cameras.main.zoom;
      if (d.moved) {
        this.cameras.main.setScroll(d.scrollX - (p.x - d.startX) / zoom, d.scrollY - (p.y - d.startY) / zoom);
      }
    });
    // Mouse wheel and touchpad: zoom around the pointer. A touchpad pinch arrives as a wheel
    // event with the ctrl key held and small steps, so it gets a stronger factor.
    this.input.on('wheel', (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      if (this.menuView !== 'closed') return;
      if (!this.onMapArea(p.y)) return;
      const pinchGesture = (p.event as WheelEvent | undefined)?.ctrlKey ?? false;
      const factor = Math.exp(-dy * (pinchGesture ? 0.01 : 0.0015));
      const w = this.screenToWorld(p.x, p.y);
      this.zoomTo(this.cameras.main.zoom * factor, w.x, w.y, p.x, p.y);
    });
    const release = (p: Phaser.Input.Pointer) => {
      this.touches.delete(p.id);
      if (this.pinch) {
        // Lifting a finger ends the pinch; nothing is selected until all fingers are up.
        if (this.touches.size < 2) this.pinch = null;
        return;
      }
      const d = this.drag;
      if (!d || p.id !== d.id) return;
      this.drag = null;
      if (d.moved || p.y > this.scale.height - this.panelH || p.y < this.headerH) return;
      const world = this.cameras.main.getWorldPoint(p.x, p.y);
      const hex = pixelToHexFlat(world.x, world.y, this.hexSize);
      if (!this.world.hexes.has(hexKey(hex))) return;
      this.selected = hex;
      this.buildHud();
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.menuView === 'closed') this.showMenu('menu');
      else if (this.menuView === 'build') this.showMenu('menu');
      else this.closeMenu();
    });
    this.input.keyboard?.on('keydown-ENTER', () => {
      if (!this.selected || this.menuView !== 'closed') return;
      const kind = travelKind(this.world, this.save.world, this.selected);
      if (kind === 'fight') this.fight(this.selected);
      else if (kind === 'walk') this.walk(this.selected);
      else if (kind === 'teleport') this.teleport(this.selected);
    });
  }

  private startPinch(): void {
    const [a, b] = [...this.touches.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const w = this.screenToWorld(mid.x, mid.y);
    this.pinch = {
      startDistance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      startZoom: this.cameras.main.zoom,
      worldX: w.x,
      worldY: w.y,
    };
    this.drag = null;
  }

  private updatePinch(): void {
    const pinch = this.pinch;
    if (!pinch || this.touches.size < 2) return;
    const [a, b] = [...this.touches.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.zoomTo((pinch.startZoom * distance) / pinch.startDistance, pinch.worldX, pinch.worldY, mid.x, mid.y);
  }

  private fight(hex: Hex): void {
    // Lit land (prototype): a dark hex at the light's edge further away: first step onto the lit hex next to it.
    if (lightModeOn() && !areNeighbors(parseHexKey(this.save.world.position), hex)) {
      const launch = launchHexFor(this.save.world, hex);
      if (launch) this.commit(walkInLight(this.save, launch));
    }
    const data: GameSceneData = { hexKey: hexKey(hex) };
    this.scene.start('Game', data);
  }

  private walkHome(hex: Hex): void {
    this.arriveHome(walkHome(this.save, hex));
  }

  /** Walking without a fight: into the village, or back through a hex cleared on this expedition. */
  private walk(hex: Hex): void {
    if (this.world.hexes.get(hexKey(hex))?.poi === 'village') this.walkHome(hex);
    else if (isLitLand(this.save.world, hexKey(hex))) {
      // Back into the light (prototype): the expedition ends here, its loot goes into the stash.
      this.commit(walkInLight(this.save, hex));
      this.centerOn(hex);
    } else this.walkThrough(hex);
  }

  private walkThrough(hex: Hex): void {
    this.commit(walkThrough(this.save, hex));
    this.centerOn(hex);
  }

  /** Going home after a won fight: free next to the village or at a lit watchfire, else a Phoenix Feather. */
  private goHome(): void {
    const next = goHome(this.save);
    if (next) this.arriveHome(next);
  }

  private teleport(hex: Hex): void {
    const next = teleport(this.save, hex);
    if (next.world.position === '0,0') {
      this.arriveHome(next);
      return;
    }
    this.commit(next);
    this.centerOn(hex);
  }

  /** Coming home ends the expedition: save, then show what was brought back. */
  private arriveHome(next: SaveData): void {
    const kept = lootGained(this.save.stash, next.stash);
    // A burnt Phoenix Feather wakes him in the Nest's fire; walking home brings him to the gate.
    const reason = next.feathers < this.save.feathers ? 'feather' : 'returned';
    this.commit(next);
    expeditionHome(); // DEV: expedition stats
    const data: VillageSceneData = { arrival: { reason, kept, lost: {} } };
    this.scene.start('Village', data);
  }

  private enterVillage(): void {
    this.scene.start('Village');
  }

  private commit(next: SaveData): void {
    // Standing next to the tower completes the quest: show its sealed gate.
    const quests = questsAfterMove(next.quests, this.world, next.world);
    const reachedTower = quests !== next.quests;
    // Deeds earned on the map: reaching the tower, or progress made before deeds existed.
    const { save, earned } = earnDeeds(reachedTower ? { ...next, quests } : next, this.world);
    this.save = save;
    writeSave(safeStorage(), this.save);
    this.selected = reachedTower ? parseHexKey(this.world.tower) : null;
    this.buildHud();
    if (earned.length > 0) this.showDeedToast(describeEarned(earned));
  }

  /** A notice below the header that fades out after a few seconds. */
  private showDeedToast(message: string): void {
    const u = this.u;
    this.deedToast?.destroy();
    const toast = this.add
      .text(this.scale.width / 2, this.headerH + 56 * u, message, {
        fontFamily: FONT,
        fontSize: `${Math.round(14 * u)}px`,
        fontStyle: 'bold',
        color: css(COLORS.accent),
        backgroundColor: '#1c1917',
        align: 'center',
        padding: { x: Math.round(14 * u), y: Math.round(9 * u) },
        wordWrap: { width: this.scale.width - this.sa.left - this.sa.right - 48 * u },
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(12);
    this.cameras.main.ignore(toast);
    this.deedToast = toast;
    this.tweens.add({
      targets: toast,
      alpha: 0,
      delay: 4500,
      duration: 900,
      onComplete: () => {
        toast.destroy();
        if (this.deedToast === toast) this.deedToast = null;
      },
    });
  }
}

/** Blends two 0xRRGGBB colours: `t` = 0 gives `a`, 1 gives `b`. */
function mixColor(a: number, b: number, t: number): number {
  const channel = (shift: number) => Math.round(((a >> shift) & 0xff) * (1 - t) + ((b >> shift) & 0xff) * t);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}
