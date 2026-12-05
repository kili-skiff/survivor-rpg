import * as Phaser from 'phaser';
import { REBIRTH, REBIRTH_TOTAL_MS } from '../config/rebirth';
import { SHEET, type Facing } from '../config/sprites';
import {
  STATIONS,
  VILLAGE,
  GATE_ENTRY,
  VILLAGE_ASSETS,
  VILLAGER_SPRITES,
  type StationId,
  type VillagerSpriteId,
} from '../config/village';
import { facingFor } from '../logic/facing';
import { InputState } from '../input/InputState';
import { loadSave, safeStorage } from '../logic/save';
import { loadSettings } from '../logic/settings';
import {
  center,
  contains,
  findPath,
  steer,
  WalkGrid,
  zoneAt,
  reachZones,
  type StationSpot,
  type Point,
  type Rect,
  type Zone,
} from '../logic/village';
import { newsMark, type Arrival, type News } from '../panels/villagePanels';
import { LanternSystem } from '../systems/LanternSystem';
import { PlayerController } from '../systems/PlayerController';
import { rebirthFrame } from '../logic/rebirth';
import { RebirthFx } from '../systems/RebirthFx';
import { VillageAmbience, type AmbienceSpots } from '../systems/VillageAmbience';
import { viewportSize } from '../ui/display';
import { COLORS, css, FONT } from '../ui/theme';

export interface VillageSceneData {
  /** Coming home from an expedition: what came with you */
  arrival?: Arrival;
  /** Coming out of the house (the menu village): you stand at its door */
  from?: 'house';
}

/** Our own data per prop in the atlas (see scripts/village/build_village.py) */
interface PropMeta {
  frames: number;
  fps: number;
  /** Collision box: x from the bottom centre, y up from the bottom, width, height */
  foot: [number, number, number, number] | null;
  /** Glow: x from the bottom centre, y up from the bottom, radius */
  light: [number, number, number] | null;
}

/** A light in the village: where it burns, the ground it lights, how far it reaches */
interface Glow {
  x: number;
  /** Height of the flame or window (y of the source) */
  sourceY: number;
  /** The ground below it: the bottom of its prop */
  groundY: number;
  radius: number;
  /** Fires and lanterns flicker and give off a little warm haze; windows burn steady */
  flame: boolean;
}

/** Soft round falloff without a bright plateau, for cutting light into the night */
const SOFT_LIGHT = 'village-soft-light';
/** The night layer is drawn at a quarter of the map size and scaled up: it is all soft gradients */
const NIGHT_SCALE = 4;

export type WalkTarget = StationId | 'gate';

/** A villager standing at their place */
interface Villager {
  sprite: Phaser.GameObjects.Sprite;
  /** Where the feet are */
  x: number;
  y: number;
  /** The way they look while you are far away */
  rest: Facing;
  facing: Facing;
}

interface Sign {
  id: WalkTarget;
  x: number;
  y: number;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  badge: Phaser.GameObjects.Text;
  phase: number;
}

/** The watchman's feet, below the centre of his sprite (px) */
const FEET_Y = 22;

/** A colour between two colours (0..1). */
function lerpColor(a: number, b: number, t: number): number {
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(
    Phaser.Display.Color.ValueToColor(a),
    Phaser.Display.Color.ValueToColor(b),
    100,
    Math.min(1, Math.max(0, t)) * 100,
  );
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}
/** Things further down the screen are drawn in front */
const depthAt = (y: number) => 1 + y / 100000;
/** Seconds without getting closer to the next way point before a walk gives up */
const STUCK_SEC = 1.2;

/**
 * The walkable village: the map from public/assets/village, the watchman walking with keys or the touch
 * stick (read from the shared InputState), houses and fences in his way, night light. Walking to a
 * station (by tapping it in the menu of places) finds a way around the houses. The buttons, the panels
 * and the stick live in VillageHudScene on top, which talks to this scene through its events:
 * `station` (the station you stand at changed) and `arrived` (a walk to a station ended).
 * Without the village art (e.g. in the single-file build) it opens the menu village instead.
 */
export class VillageScene extends Phaser.Scene {
  controls!: InputState;
  private data0: VillageSceneData = {};
  private player!: PlayerController;
  private lantern!: LanternSystem;
  private zones: Zone<StationId>[] = [];
  /** Where walking to a station ends, when not its middle (in front of the villager who stands there) */
  private walkGoals = new Map<StationId, Point>();
  private gate: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private grid!: WalkGrid;
  private path: Point[] | null = null;
  private target: WalkTarget | null = null;
  private bestDist = Infinity;
  private stuckFor = 0;
  private here: StationId | null = null;
  /** Signs floating above the places */
  private signs: Sign[] = [];
  private villagers: Villager[] = [];
  /** Sparks, smoke, bats and fog, and where they happen (filled while the map is built) */
  private ambience: VillageAmbience | null = null;
  /** Waking up in the Nest after a fall: the fire burst and when it began (scene clock); null otherwise */
  private rebirth: RebirthFx | null = null;
  /** -1 until the first frame: the scene clock is not running yet in create() */
  private rebirthStart = -1;
  /** Where he stands on the ground while he floats (the sprite's own position) */
  private rebirthBase: Point = { x: 0, y: 0 };
  /** His own scale and height, which the hunch squashes */
  private rebirthScale = { x: 1, y: 1, height: 1 };
  /** The way out of the fire (unit vector), whether he is in the middle of a lunge, and whether he is still drawn above the fire */
  private rebirthDir = new Phaser.Math.Vector2(0, 1);
  private rebirthStepping = false;
  private rebirthAbove = true;
  /** The sprite's position over the Nest's flame, where he rises from */
  private rebirthNest: Point = { x: 0, y: 0 };
  /** When the tap or key that skips the rebirth went down (null: not held) */
  private skipHeldSince: number | null = null;
  /** "Hold to skip" and the ring that fills while held */
  private skipUi: { ring: Phaser.GameObjects.Graphics; text: Phaser.GameObjects.Text } | null = null;
  /** The feet of whoever stands in the Nest's bowl (null when the village has no Nest) */
  private nestFeet: Point | null = null;
  private lifeSpots: AmbienceSpots = { fires: [], chimneys: [], width: 0, height: 0 };
  /** Standing in the gate when the scene starts must not send you off at once */
  private inGate = true;
  private frozen = false;
  private leaving = false;
  private night: Phaser.GameObjects.RenderTexture | null = null;
  private glows: Glow[] = [];
  /** A faint warm haze right around each flame (additive) */
  private hazes: Phaser.GameObjects.Image[] = [];
  private blockers: Phaser.Physics.Arcade.StaticGroup | null = null;
  private mapW = 0;
  private mapH = 0;

  constructor() {
    super('Village');
  }

  init(data: VillageSceneData): void {
    this.data0 = data ?? {};
    // Phaser hands the data of the last start to a start without data. Why you came is only true once.
    this.sys.settings.data = {};
  }

  create(): void {
    const { map: mapAsset, props: propsAsset } = VILLAGE_ASSETS;
    if (!this.cache.tilemap.exists(mapAsset.key) || !this.textures.exists(propsAsset.key)) {
      this.scene.start('VillageMenu', this.data0);
      return;
    }
    this.zones = [];
    this.glows = [];
    this.hazes = [];
    this.night = null;
    this.path = null;
    this.target = null;
    this.here = null;
    this.signs = [];
    this.villagers = [];
    this.ambience = null;
    this.rebirth = null;
    this.nestFeet = null;
    this.lifeSpots = { fires: [], chimneys: [], width: 0, height: 0 };
    this.inGate = true;
    this.frozen = false;
    this.leaving = false;

    let controls = this.registry.get('input') as InputState | undefined;
    if (!controls) {
      controls = new InputState();
      this.registry.set('input', controls);
    }
    this.controls = controls;
    this.controls.reset();

    const walls = this.buildMap();
    this.grid = new WalkGrid(this.mapW, this.mapH, VILLAGE.pathCell, walls, VILLAGE.pathClearance);

    // The watchman with his lantern
    this.player = new PlayerController(this, () => this.time.now);
    const start = this.startPoint();
    this.player.sprite.setPosition(start.x, start.y - FEET_Y);
    this.player.sprite.setCollideWorldBounds(true);
    if (this.blockers) this.physics.add.collider(this.player.sprite, this.blockers);
    this.physics.world.setBounds(0, 0, this.mapW, this.mapH);
    const save = loadSave(safeStorage());
    this.lantern = new LanternSystem(this, this.player, save.lanternLevel);
    this.lantern.depthSpread = 0.000004;

    this.buildLight();
    this.ambience = new VillageAmbience(
      this,
      { ...this.lifeSpots, width: this.mapW, height: this.mapH },
      5.2,
    );
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.mapW, this.mapH);
    cam.setBackgroundColor(0x0b0a10);
    cam.startFollow(this.player.sprite, true, 0.18, 0.18);
    this.onResize();
    this.scale.on('resize', this.onResize, this);
    // After a fall, or a burnt Phoenix Feather, the watchman rises from the Nest's fire first; the HUD comes after.
    const reason = this.data0.arrival?.reason;
    if (reason === 'fallen' || reason === 'feather') this.beginRebirth(start);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.stopSkipInput();
      this.rebirth?.destroy();
      this.rebirth = null;
      this.controls.reset();
      // The HUD belongs to this scene; it never stays behind on its own.
      this.scene.stop('VillageHud');
    });
    if (!this.rebirth) this.launchHud();
  }

  private launchHud(): void {
    this.scene.launch('VillageHud', { arrival: this.data0.arrival });
  }

  // ---------------------------------------------------------------- waking up in the Nest

  /**
   * Black screen, a burst of fire in the Nest, and the watchman wakes up in it: hunched, trembling and in pain,
   * he gets up in the flames and staggers out of them, step by step (timeline: logic/rebirth.ts).
   */
  private beginRebirth(feet: Point): void {
    this.frozen = true;
    this.rebirthStart = -1;
    // He stands in the fire, so he must not collide with the Nest, and the camera stays calm.
    const sprite = this.player.sprite;
    this.rebirthBase = { x: sprite.x, y: sprite.y };
    this.rebirthScale = { x: sprite.scaleX, y: sprite.scaleY, height: sprite.displayHeight };
    (sprite.body as Phaser.Physics.Arcade.Body).enable = false;
    this.cameras.main.stopFollow();
    // The fire stands in the Nest's bowl (or where he wakes up, when the village has no Nest).
    const nest = this.nestFeet ?? feet;
    this.rebirthNest = { x: nest.x, y: nest.y - FEET_Y - REBIRTH.bowlLiftPx };
    const away = new Phaser.Math.Vector2(feet.x - nest.x, feet.y - nest.y);
    this.rebirthDir = away.length() > 1 ? away.normalize() : new Phaser.Math.Vector2(0, 1);
    this.rebirthStepping = false;
    this.rebirthAbove = true;
    this.cameras.main.centerOn((nest.x + feet.x) / 2, (nest.y + feet.y) / 2 - FEET_Y);
    // Above the night layer (5) and the sparks (5.2), so the fire shines in the dark.
    this.rebirth = new RebirthFx(this, nest.x, nest.y - 4, 5.3);
    this.lantern.extinguish();
    this.lantern.setAlpha(0);
    this.cameras.main.fadeIn(REBIRTH.fadeInMs, 0, 0, 0);
    this.skipHeldSince = null;
    this.skipUi = {
      ring: this.add.graphics().setDepth(20),
      text: this.add
        .text(0, 0, 'Hold to skip', {
          fontFamily: FONT,
          fontStyle: 'bold',
          color: '#e4e4e7',
          stroke: '#000000',
          strokeThickness: 3,
        })
        .setOrigin(0, 0.5)
        .setDepth(20)
        .setAlpha(0),
    };
    this.input.on('pointerdown', this.holdSkip, this);
    this.input.on('pointerup', this.releaseSkip, this);
    this.input.keyboard?.on('keydown', this.holdSkip, this);
    this.input.keyboard?.on('keyup', this.releaseSkip, this);
  }

  /** Holding a tap or key skips the rest (not at once, so a tap that was still on its way does not). */
  private holdSkip(): void {
    if (!this.rebirth || this.rebirthStart < 0 || this.time.now - this.rebirthStart < REBIRTH.skipAfterMs)
      return;
    this.skipHeldSince ??= this.time.now;
  }

  private releaseSkip(): void {
    this.skipHeldSince = null;
  }

  private stopSkipInput(): void {
    this.input.off('pointerdown', this.holdSkip, this);
    this.input.off('pointerup', this.releaseSkip, this);
    this.input.keyboard?.off('keydown', this.holdSkip, this);
    this.input.keyboard?.off('keyup', this.releaseSkip, this);
    this.skipUi?.ring.destroy();
    this.skipUi?.text.destroy();
    this.skipUi = null;
    this.skipHeldSince = null;
  }

  /** "Hold to skip" at the bottom of the screen, with a ring that fills while it is held. */
  private drawSkipUi(elapsed: number): void {
    const ui = this.skipUi;
    if (!ui) return;
    const cam = this.cameras.main;
    const view = cam.worldView;
    // World units per CSS pixel, so the hint keeps its size whatever the zoom.
    const px = this.scale.width / viewportSize().width / cam.zoom;
    const shown = elapsed >= REBIRTH.skipAfterMs;
    const held = this.skipHeldSince === null ? 0 : (this.time.now - this.skipHeldSince) / REBIRTH.skipHoldMs;
    const r = 9 * px;
    const y = view.bottom - 44 * px;
    ui.text
      .setFontSize(Math.round((13 * this.scale.width) / viewportSize().width))
      .setScale(1 / cam.zoom)
      .setAlpha(shown ? 0.85 : 0);
    const x = view.centerX - (ui.text.displayWidth + r * 2 + 8 * px) / 2;
    ui.text.setPosition(x + r * 2 + 8 * px, y);
    const g = ui.ring.clear();
    if (!shown) return;
    g.lineStyle(2.5 * px, 0xffffff, 0.3).strokeCircle(x + r, y, r);
    if (held > 0) {
      g.lineStyle(2.5 * px, COLORS.accent, 1);
      g.beginPath();
      g.arc(x + r, y, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, held) * Math.PI * 2, false);
      g.strokePath();
    }
  }

  /** One frame of the rebirth: shows the watchman as the timeline says; at the end the village is his. */
  private updateRebirth(dt: number): void {
    const fx = this.rebirth;
    if (!fx) return;
    if (this.rebirthStart < 0) this.rebirthStart = this.time.now;
    if (this.skipHeldSince !== null && this.time.now - this.skipHeldSince >= REBIRTH.skipHoldMs)
      this.rebirthStart = Math.min(this.rebirthStart, this.time.now - REBIRTH_TOTAL_MS);
    this.drawSkipUi(this.time.now - this.rebirthStart);
    const elapsed = this.time.now - this.rebirthStart;
    const f = rebirthFrame(elapsed);
    const sprite = this.player.sprite;
    const R = REBIRTH;

    // Where he is: in the Nest's bowl first, then staggering out to where he used to wake up.
    const gx = Phaser.Math.Linear(this.rebirthNest.x, this.rebirthBase.x, f.walk);
    const gy = Phaser.Math.Linear(this.rebirthNest.y, this.rebirthBase.y, f.walk);
    fx.update(elapsed, dt, { x: gx, y: gy + FEET_Y + (R.bowlLiftPx - R.flameLiftPx) * (1 - f.walk) });
    this.rebirthStepping = f.stepping;
    this.rebirthAbove = f.walk < 0.4;

    // Hunched over (squashed, feet stay on the ground), shaking, leaning from step to step, jolted by pain.
    const shake = R.trembleBase * f.tremble;
    const jx = ((Math.sin(elapsed * 0.09) + Math.sin(elapsed * 0.047 + 2)) / 2) * shake;
    const jy = Math.sin(elapsed * 0.11 + 1) * 0.4 * shake;
    sprite.setScale(this.rebirthScale.x, this.rebirthScale.y * (1 - R.hunchSquash * f.hunch));
    const dropped = this.rebirthScale.height - sprite.displayHeight;
    sprite
      .setPosition(gx + jx, gy + jy - f.lurch * 2 - f.flinch * 2 + (1 - sprite.originY) * dropped)
      .setRotation(f.lean * f.lurch * 0.1 + Math.sin(elapsed * 0.004) * 0.03 * f.hunch + f.flinch * 0.12);
    if (f.body < 1) sprite.setAlpha(f.body);

    // A glowing shape of fire first, cooling to ashen, pale colours; red-faced for a moment when pain hits.
    if (f.glow > 0.55) sprite.setTint(0xffcf8a).setTintMode(Phaser.TintModes.FILL);
    else {
      const ashen = lerpColor(0xffffff, 0xd6cdc4, 0.7 * f.hunch);
      const warm = lerpColor(ashen, 0xffb070, f.glow / 0.55);
      sprite
        .setTint(lerpColor(warm, 0xff8a8a, Math.min(1, f.flinch) * 0.8))
        .setTintMode(Phaser.TintModes.MULTIPLY);
    }
    this.lantern.dim(f.lantern);
    this.lantern.setAlpha(f.body);
    if (!f.done) return;

    fx.destroy();
    this.rebirth = null;
    this.frozen = false;
    // Out of the fire: the body takes over again, he stands straight and the camera follows him.
    sprite.setScale(this.rebirthScale.x, this.rebirthScale.y).setRotation(0);
    sprite.setPosition(this.rebirthBase.x, this.rebirthBase.y);
    (sprite.body as Phaser.Physics.Arcade.Body).enable = true;
    (sprite.body as Phaser.Physics.Arcade.Body).reset(this.rebirthBase.x, this.rebirthBase.y);
    this.cameras.main.startFollow(sprite, true, 0.18, 0.18);
    this.lantern.setAlpha(1);
    this.stopSkipInput();
    this.launchHud();
  }

  // ---------------------------------------------------------------- the map

  /** Ground, fences, props, colliders and zones from the map. Returns everything that blocks the way. */
  private buildMap(): Rect[] {
    const villagerSpots: StationSpot<StationId>[] = [];
    const map = this.make.tilemap({ key: VILLAGE_ASSETS.map.key });
    this.mapW = map.widthInPixels;
    this.mapH = map.heightInPixels;
    const tileset = map.addTilesetImage(VILLAGE_ASSETS.tilesetName, VILLAGE_ASSETS.tiles.key);
    const walls: Rect[] = [];
    map.layers.forEach((layer, i) => {
      if (layer.name === 'fences') {
        // Fences stand up: each piece is drawn in order with the props, by its bottom edge.
        for (const row of layer.data) {
          for (const tile of row) {
            if (tile.index < 0) continue;
            const bottom = (tile.y + 1) * map.tileHeight;
            this.add
              .image(tile.pixelX + map.tileWidth / 2, bottom, VILLAGE_ASSETS.tiles.key, tile.index - 1)
              .setOrigin(0.5, 1)
              .setDepth(depthAt(bottom));
          }
        }
      } else if (tileset) {
        map.createLayer(layer.name, tileset, 0, 0)?.setDepth(i * 0.01);
      }
    });

    const texture = this.textures.get(VILLAGE_ASSETS.props.key);
    const meta = (texture.customData as { meta?: { props?: Record<string, PropMeta> } }).meta?.props ?? {};
    const blockers = this.physics.add.staticGroup();
    const block = (r: Rect) => {
      walls.push(r);
      const z = this.add.zone(r.x + r.w / 2, r.y + r.h / 2, r.w, r.h);
      blockers.add(z);
    };

    for (const o of map.getObjectLayer('props')?.objects ?? []) {
      const key = o.name;
      const m = meta[key];
      if (!m) continue;
      const bx = (o.x ?? 0) + (o.width ?? 0) / 2;
      const by = (o.y ?? 0) + (o.height ?? 0);
      const thing =
        m.frames > 1
          ? this.add.sprite(bx, by, VILLAGE_ASSETS.props.key, `${key}-0`).play(this.propAnim(key, m))
          : this.add.image(bx, by, VILLAGE_ASSETS.props.key, key);
      thing.setOrigin(0.5, 1).setDepth(depthAt(by));
      // Known props get small signs of life: sparks over open fires, smoke from the forge.
      const h = o.height ?? 0;
      if (key === 'nest') {
        this.lifeSpots.fires.push({ x: bx, y: by - 32 });
        this.nestFeet = { x: bx, y: by - 8 };
      }
      if (key === 'forge') {
        this.lifeSpots.fires.push({ x: bx, y: by - 42 });
        this.lifeSpots.chimneys.push({ x: bx - 2, y: by - h + 6 });
      }
      if (m.foot) {
        const [fx, fy, fw, fh] = m.foot;
        block({ x: bx + fx, y: by - fy - fh, w: fw, h: fh });
      }
      if (m.light) {
        const [lx, ly, r] = m.light;
        this.glows.push({ x: bx + lx, sourceY: by - ly, groundY: by, radius: r, flame: m.frames > 1 });
      }
    }
    for (const o of map.getObjectLayer('colliders')?.objects ?? []) {
      block({ x: o.x ?? 0, y: o.y ?? 0, w: o.width ?? 0, h: o.height ?? 0 });
    }
    for (const o of map.getObjectLayer('stations')?.objects ?? []) {
      const zone = { id: o.name as StationId, x: o.x ?? 0, y: o.y ?? 0, w: o.width ?? 0, h: o.height ?? 0 };
      this.zones.push(zone);
      const prop = (name: string) =>
        (o.properties as { name: string; value: unknown }[] | undefined)?.find((p) => p.name === name)?.value;
      const sx = typeof prop('signX') === 'number' ? (prop('signX') as number) : zone.x + zone.w / 2;
      const sy = typeof prop('signY') === 'number' ? (prop('signY') as number) : zone.y - 60;
      this.addSign(zone.id, sx, sy);
    }
    for (const o of map.getObjectLayer('marks')?.objects ?? []) {
      if (o.name === 'gate') {
        this.gate = { x: o.x ?? 0, y: o.y ?? 0, w: o.width ?? 0, h: o.height ?? 0 };
        const prop = (name: string) =>
          (o.properties as { name: string; value: unknown }[] | undefined)?.find((p) => p.name === name)
            ?.value;
        const sx =
          typeof prop('signX') === 'number' ? (prop('signX') as number) : this.gate.x + this.gate.w / 2;
        const sy = typeof prop('signY') === 'number' ? (prop('signY') as number) : this.gate.y - 60;
        this.addSign('gate', sx, sy);
      }
      if (o.name === 'spawn') this.registry.set('villageSpawn', { x: o.x ?? 0, y: o.y ?? 0 });
      if (o.name?.startsWith('villager-')) {
        const facing = (o.properties as { name: string; value: unknown }[] | undefined)?.find(
          (p) => p.name === 'facing',
        )?.value;
        const v = this.addVillager(
          o.name.slice('villager-'.length) as VillagerSpriteId,
          o.x ?? 0,
          o.y ?? 0,
          facing === 'up' || facing === 'left' || facing === 'right' ? facing : 'down',
        );
        // They are in the way like anything else: a small box at their feet.
        if (v) {
          block({ x: v.x - 9, y: v.y - 8, w: 18, h: 10 });
          const station = STATIONS.find((s) => s.villager === o.name!.slice('villager-'.length));
          if (station) villagerSpots.push({ id: station.id, x: v.x, y: v.y });
        }
      }
    }
    this.blockers = blockers;
    // You use a place from all around it, and talk to a villager wherever they stand.
    this.zones = reachZones(this.zones, villagerSpots, VILLAGE.stationReach, VILLAGE.villagerBox);
    this.walkGoals = new Map(villagerSpots.map((s) => [s.id, { x: s.x, y: s.y + VILLAGE.villagerFront }]));
    return walls;
  }

  /** A villager standing at their place, breathing gently. Missing art: nobody stands there. */
  private addVillager(id: VillagerSpriteId, x: number, y: number, rest: Facing): Villager | null {
    const look = VILLAGER_SPRITES[id];
    if (!look || !this.textures.exists(look.key)) return null;
    const sprite = this.add
      .sprite(x, y, look.key, SHEET.rows[rest] * SHEET.columns)
      .setOrigin(0.5, VILLAGE.villagerFeetY / SHEET.frameSize)
      .setDepth(depthAt(y));
    // A breath: a little taller and back, each at their own pace.
    this.tweens.add({
      targets: sprite,
      scaleY: 1 + VILLAGE.villagerBreath,
      duration: VILLAGE.villagerBreathMs * (0.9 + this.villagers.length * 0.08),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      delay: this.villagers.length * 400,
    });
    const v = { sprite, x, y, rest, facing: rest };
    this.villagers.push(v);
    return v;
  }

  /** Villagers turn to the watchman when he comes close, and back when he leaves. */
  private updateVillagers(feet: Point): void {
    for (const v of this.villagers) {
      const dx = feet.x - v.x;
      const dy = feet.y - v.y;
      const facing = Math.hypot(dx, dy) < VILLAGE.villagerTurnNear ? facingFor(dx, dy) : v.rest;
      if (facing !== v.facing) {
        v.facing = facing;
        v.sprite.setFrame(SHEET.rows[facing] * SHEET.columns);
      }
    }
  }

  /** A sign above a place: its symbol, its name below (shown up close) and a "!" when there is news. */
  private addSign(id: WalkTarget, x: number, y: number): void {
    const def = id === 'gate' ? GATE_ENTRY : STATIONS.find((s) => s.id === id);
    if (!def) return;
    const depth = 6.5;
    const icon = this.add
      .image(x, y, def.icon)
      .setDepth(depth)
      .setDisplaySize(VILLAGE.signSize, VILLAGE.signSize);
    const name = this.add
      .text(x, y + VILLAGE.signSize / 2 + 2, def.short, {
        fontFamily: FONT,
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b0a10',
        strokeThickness: 3,
      })
      .setResolution(4)
      .setOrigin(0.5, 0)
      .setDepth(depth)
      .setAlpha(0);
    const badge = this.add
      .text(x + VILLAGE.signSize / 2 - 1, y - VILLAGE.signSize / 2 + 1, '!', {
        fontFamily: FONT,
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#1c1917',
        backgroundColor: css(COLORS.accent),
        padding: { x: 2.5, y: 0 },
      })
      .setResolution(4)
      .setOrigin(0.5)
      .setDepth(depth + 0.01)
      .setVisible(false);
    this.signs.push({ id, x, y, icon, name, badge, phase: this.signs.length * 1.3 });
  }

  /** Where the sign of a place floats (for the arrow to a place with news) */
  signOf(id: StationId): Point | null {
    const s = this.signs.find((sign) => sign.id === id);
    return s ? { x: s.x, y: s.y } : null;
  }

  /** Shows a "!" (a quest) or "?" (a reward) on a place's sign, or hides it. */
  setNews(id: StationId, news: News): void {
    const badge = this.signs.find((s) => s.id === id)?.badge;
    if (!badge) return;
    badge.setVisible(news !== null);
    if (news && badge.text !== newsMark(news)) badge.setText(newsMark(news));
  }

  private updateSigns(time: number, feet: Point): void {
    for (const s of this.signs) {
      const bob = Math.sin(time * 0.0022 + s.phase) * VILLAGE.signBob;
      const zone = s.id === 'gate' ? this.gate : this.zones.find((z) => z.id === s.id);
      const near = zone
        ? Math.hypot(feet.x - (zone.x + zone.w / 2), feet.y - (zone.y + zone.h / 2))
        : Infinity;
      // The name fades in as you come close; the place you stand at grows a little.
      const show = Phaser.Math.Clamp((VILLAGE.signNameNear - near) / 40, 0, 1);
      const size = VILLAGE.signSize * (this.here === s.id ? 1.2 : 1);
      // While he rises from the Nest the signs stay away, so they do not cover him.
      const hide = this.rebirth !== null;
      s.icon
        .setPosition(s.x, s.y + bob)
        .setDisplaySize(size, size)
        .setAlpha(hide ? 0 : 0.75 + show * 0.25);
      s.name.setPosition(s.x, s.y + bob + size / 2 + 2).setAlpha(hide ? 0 : show);
      s.badge.setPosition(s.x + size / 2 - 1, s.y + bob - size / 2 + 1);
    }
  }

  private propAnim(key: string, m: PropMeta): string {
    const anim = `village-${key}`;
    if (!this.anims.exists(anim)) {
      this.anims.create({
        key: anim,
        frames: Array.from({ length: m.frames }, (_, i) => ({
          key: VILLAGE_ASSETS.props.key,
          frame: `${key}-${i}`,
        })),
        frameRate: m.fps || 8,
        repeat: -1,
      });
    }
    return anim;
  }

  /** Where the watchman stands when the scene starts: at the gate when coming home, at the house door
   * when coming out of it, otherwise at the Nest (also when waking up after a fall). */
  private startPoint(): Point {
    if (this.data0.from === 'house') {
      const back = this.registry.get('villageReturn') as Point | undefined;
      this.registry.remove('villageReturn');
      if (back) return back;
      const house = this.zones.find((z) => z.id === 'house');
      if (house) return center(house);
    }
    if (this.data0.arrival?.reason === 'returned') {
      return { x: this.gate.x + this.gate.w / 2, y: this.gate.y - 6 };
    }
    const spawn = this.registry.get('villageSpawn') as Point | undefined;
    return spawn ?? { x: this.mapW / 2, y: this.mapH / 2 };
  }

  // ---------------------------------------------------------------- light

  private buildLight(): void {
    if (!loadSettings(safeStorage()).lighting) return;
    if (!this.textures.exists(SOFT_LIGHT)) {
      // Alpha falls off smoothly from the middle: (1 - r²)², no hard edge and no flat bright disc.
      const n = 128;
      const tex = this.textures.createCanvas(SOFT_LIGHT, n, n);
      if (!tex) return;
      const ctx = tex.getContext();
      const img = ctx.createImageData(n, n);
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
          const a = d >= 1 ? 0 : (1 - d * d) ** 2;
          const i = (y * n + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
          img.data[i + 3] = Math.round(a * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
      tex.refresh();
    }
    this.night = this.add
      .renderTexture(0, 0, Math.ceil(this.mapW / NIGHT_SCALE), Math.ceil(this.mapH / NIGHT_SCALE))
      .setOrigin(0)
      .setScale(NIGHT_SCALE)
      .setDepth(5);
    this.hazes = this.glows
      .filter((g) => g.flame)
      .map((g) =>
        this.add
          .image(g.x, g.sourceY, SOFT_LIGHT)
          .setDepth(5.1)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(VILLAGE.glowColor),
      );
  }

  /**
   * The night is one dark layer; every light erases a soft hole into it, so it shows the colours below
   * instead of painting orange on top: a pool on the ground (flattened, as the view looks down at an
   * angle) and a small bright spot at the flame or window itself.
   */
  private updateLight(time: number): void {
    const night = this.night;
    if (!night) return;
    const k = 1 / NIGHT_SCALE;
    const erase = Phaser.BlendModes.ERASE;
    const cut = (x: number, y: number, rx: number, ry: number, alpha: number) => {
      night.stamp(SOFT_LIGHT, undefined, x * k, y * k, {
        scaleX: (rx * 2 * k) / 128,
        scaleY: (ry * 2 * k) / 128,
        alpha,
        blendMode: erase,
      });
    };
    night.clear();
    night.fill(VILLAGE.nightColor, VILLAGE.nightDarkness);
    let haze = 0;
    for (const [i, g] of this.glows.entries()) {
      const flicker = g.flame
        ? 1 + Math.sin(time * 0.009 + i * 1.7) * 0.035 + Math.sin(time * 0.021 + i) * 0.02
        : 1;
      const r = g.radius * VILLAGE.lightReach * flicker;
      cut(g.x, g.groundY - r * 0.12, r, r * VILLAGE.groundSquash, VILLAGE.lightStrength);
      cut(g.x, g.sourceY, r * 0.4, r * 0.4, VILLAGE.lightStrength);
      if (g.flame) {
        const size = r * VILLAGE.hazeSize * flicker;
        this.hazes[haze++].setDisplaySize(size, size).setAlpha(VILLAGE.hazeStrength);
      }
    }
    // The watchman's lantern lights the ground around his feet.
    const l = this.lantern.light(time);
    if (l) {
      const r = VILLAGE.lanternRadius * (1 + Math.sin(time * 0.011) * 0.025);
      cut(
        this.player.x,
        this.player.y + FEET_Y - 4,
        r,
        r * VILLAGE.groundSquash,
        VILLAGE.lightStrength * 0.9,
      );
      cut(l.x, l.y, r * 0.35, r * 0.35, VILLAGE.lightStrength * 0.7);
    }
    // The burst of fire when the watchman wakes up lights the Nest and its surroundings.
    const rl = this.rebirth?.light();
    if (rl) {
      cut(rl.x, rl.y + 6, rl.radius, rl.radius * VILLAGE.groundSquash, VILLAGE.lightStrength * rl.strength);
      cut(rl.x, rl.y - 12, rl.radius * 0.45, rl.radius * 0.45, VILLAGE.lightStrength * rl.strength);
    }
    night.render();
  }

  // ---------------------------------------------------------------- camera

  private onResize(): void {
    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    const css = viewportSize();
    const rs = width / css.width;
    const zoom =
      rs *
      Phaser.Math.Clamp(Math.min(css.width, css.height) / VILLAGE.viewSize, VILLAGE.minZoom, VILLAGE.maxZoom);
    this.cameras.main.setZoom(zoom);
  }

  // ---------------------------------------------------------------- for the HUD

  /** The station you stand at, if any */
  stationHere(): StationId | null {
    return this.here;
  }

  /** Walks to a station (or the gate) on a way around the houses. */
  walkTo(target: WalkTarget): void {
    const zone = target === 'gate' ? this.gate : this.zones.find((z) => z.id === target);
    if (!zone) return;
    if (target !== 'gate' && this.here === target) {
      this.events.emit('arrived', target);
      return;
    }
    const goal =
      target === 'gate'
        ? { x: zone.x + zone.w / 2, y: zone.y + zone.h - 2 }
        : (this.walkGoals.get(target) ?? center(zone));
    const path = findPath(this.grid, this.feet(), goal);
    if (!path) return;
    this.path = path;
    this.target = target;
    this.bestDist = Infinity;
    this.stuckFor = 0;
  }

  /** The walk the watchman is on, if any */
  walkingTo(): WalkTarget | null {
    return this.target;
  }

  /** While a panel is open the watchman stands still. */
  setFrozen(on: boolean): void {
    this.frozen = on;
    if (on) this.cancelWalk();
  }

  /** Into the house: the stash and the belt (the menu village). */
  enterHouse(): void {
    // Remember where the watchman stands: coming out again puts him back there, not at the door.
    this.registry.set('villageReturn', this.feet());
    this.leave(() => this.scene.start('VillageMenu', {}));
  }

  /** Off through the gate to the world map; shut until the elder has handed over the lantern. */
  setOut(): void {
    if (loadSave(safeStorage()).quests.fire === 'offered') {
      this.events.emit('gatelocked');
      return;
    }
    this.leave(() => this.scene.start('WorldMap'));
  }

  private leave(go: () => void): void {
    if (this.leaving) return;
    this.leaving = true;
    this.cancelWalk();
    this.cameras.main.fadeOut(220, 8, 6, 12);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.stop('VillageHud');
      go();
    });
  }

  cancelWalk(): void {
    this.path = null;
    this.target = null;
  }

  // ---------------------------------------------------------------- every frame

  private feet(): Point {
    return { x: this.player.x, y: this.player.y + FEET_Y };
  }

  override update(time: number, deltaMs: number): void {
    if (!this.player) return;
    const dt = Math.min(deltaMs, 50) / 1000;
    let mx = 0;
    let my = 0;
    if (!this.frozen && !this.leaving) {
      mx = this.controls.moveX;
      my = this.controls.moveY;
      // Walking yourself ends a walk to a station.
      if (Math.hypot(mx, my) > 0.1) this.cancelWalk();
      else if (this.path) [mx, my] = this.followPath(dt);
    }
    // Staggering out of the fire: he takes his walking steps (the body is off, so this only plays the animation).
    if (this.rebirth && this.rebirthStepping) {
      mx = this.rebirthDir.x * 0.4;
      my = this.rebirthDir.y * 0.4;
    }
    this.player.update(mx, my, VILLAGE.walkSpeed);

    const feet = this.feet();
    // While he is in the fire he is drawn above it, so the flames do not swallow him.
    const depth = this.rebirth && this.rebirthAbove ? 5.35 : depthAt(feet.y);
    this.player.sprite.setDepth(depth);
    this.lantern.depth = depth;
    this.updateRebirth(dt);
    this.lantern.update(dt);
    this.updateLight(time);
    this.updateSigns(time, feet);
    this.updateVillagers(feet);
    this.ambience?.update(time, dt);

    const here = zoneAt(this.zones, feet.x, feet.y);
    if (here !== this.here) {
      this.here = here;
      this.events.emit('station', here);
    }
    const inGate = contains(this.gate, feet.x, feet.y);
    if (inGate && !this.inGate && !this.leaving) this.setOut();
    this.inGate = inGate;
  }

  /** Steers along the way points; ends the walk at the last one or when stuck. */
  private followPath(dt: number): [number, number] {
    const path = this.path!;
    const feet = this.feet();
    let s = steer(feet, path[0]);
    while (s.dist < VILLAGE.waypointReach && path.length > 0) {
      path.shift();
      this.bestDist = Infinity;
      this.stuckFor = 0;
      if (path.length === 0) {
        const target = this.target;
        this.cancelWalk();
        if (target === 'gate') this.setOut();
        else if (target) this.events.emit('arrived', target);
        return [0, 0];
      }
      s = steer(feet, path[0]);
    }
    if (s.dist < this.bestDist - 0.5) {
      this.bestDist = s.dist;
      this.stuckFor = 0;
    } else {
      this.stuckFor += dt;
      if (this.stuckFor > STUCK_SEC) {
        this.cancelWalk();
        return [0, 0];
      }
    }
    return [s.x, s.y];
  }
}
