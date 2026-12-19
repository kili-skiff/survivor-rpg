import * as Phaser from 'phaser';
import { BALANCE, BOONS, CHEST, ELITE, FEATHER_FLIGHT, LIGHT } from '../config/balance';
import { DEATH } from '../config/death';
import { DIRECTOR } from '../config/director';
import { GOALS } from '../config/goals';
import { ENEMIES } from '../config/enemies';
import { PASSIVES } from '../config/passives';
import { summarizeBuild, type BuildSummary } from '../logic/buildSummary';
import { POTION_IDS, POTIONS } from '../config/potions';
import { DEFAULT_SEGMENT } from '../config/segments';
import type {
  BoonId,
  PassiveId,
  PlayerStats,
  PotionId,
  SegmentDef,
  SkillId,
  SkillStats,
  WeaponId,
  WeaponStats,
} from '../config/types';
import { START_WEAPON, WEAPONS } from '../config/weapons';
import type { Enemy } from '../entities/Enemy';
import type { Pickup } from '../entities/Pickup';
import { InputState } from '../input/InputState';
import { deathFrame } from '../logic/deathSequence';
import { isDeadEnd } from '../logic/worldProgress';
import { pickGreeting } from '../logic/greeting';
import { addXp } from '../logic/progression';
import { lootGained } from '../logic/expedition';
import { hearthBonus } from '../logic/hearth';
import { EMBERS } from '../config/merchant';
import {
  bankEmbers,
  embersPerDrop,
  embersText,
  lanternLightsAll,
  lanternMultiplier,
} from '../logic/merchant';
import { dropsChest, rollChest, type ChestReward } from '../logic/chest';
import type { ExpeditionBuild } from '../logic/expedition';
import { GROUND_TEXTURES, GROUND_TILE } from '../config/ground';
import { parseHexKey } from '../logic/hex';
import { planHerbBlooms } from '../logic/herbs';
import { applyBuffs, damageTakenMultiplier } from '../logic/potions';
import {
  breaksFeather,
  canFleeWithFeather,
  featherAfterHit,
  currentBuild,
  finishFight,
  goHome,
  homeWay,
  type FightReport,
  type HomeWay,
} from '../logic/journey';
import { loadSave, recordRun, safeStorage, writeSave, type SaveData } from '../logic/save';
import { loadSettings } from '../logic/settings';
import type { RunOutcome } from '../logic/segment';
import { foundPlacement, isGoalDone, type GoalState } from '../logic/goals';
import { ambushSize, eventCard, type EventCard } from '../logic/events';
import { ambushSpots } from '../logic/hutRoom';
import { EVENT_HEXES, HUT_ROOM } from '../config/events';
import {
  computePlayerStats,
  computeSkillStats,
  computeWeaponStats,
  createStartLoadout,
  damageAfterArmor,
  skillMaxLevel,
  weaponMaxLevel,
  weaponSteps,
  type Loadout,
} from '../logic/stats';
import { applyModifierStats, isModifierLevel, modifiersOf, rollModifierOptions } from '../logic/modifiers';
import {
  applyUpgrade,
  mainWeaponCanGrow,
  offersMainWeapon,
  rollRareOptions,
  rollUpgradeOptions,
  type UpgradeOption,
} from '../logic/upgrades';
import { REWARDS } from '../config/rewards';
import { situationalDamage } from '../logic/hitEffects';
import { seasonWorld, segmentForHex } from '../logic/worldgen';
import type { CombatContext } from '../systems/CombatContext';
import type { VillageSceneData } from './VillageScene';
import { DamageNumbers } from '../systems/DamageNumbers';
import { HerbSystem, type EdgeIndicator, type HerbIndicator, type HerbSlot } from '../systems/HerbSystem';
import { EnemySystem } from '../systems/EnemySystem';
import { PickupSystem } from '../systems/PickupSystem';
import { PlayerController } from '../systems/PlayerController';
import { PlayerHealthBar } from '../systems/PlayerHealthBar';
import { FeatherFx } from '../systems/FeatherFx';
import { GroundDecor } from '../systems/GroundDecor';
import { DECOR_ATLAS, GROUND_PATCHES } from '../config/decor';
import { PotionSystem } from '../systems/PotionSystem';
import { visionRange } from '../logic/vision';
import { LanternSystem } from '../systems/LanternSystem';
import { LightingSystem } from '../systems/LightingSystem';
import { WatchfireSystem } from '../systems/WatchfireSystem';
import { EventSystem } from '../systems/EventSystem';
import { HutInterior } from '../systems/HutInterior';
import {
  autopilotDirection,
  devMainWeapon,
  devSwapMainWeapon,
  godModeStats,
  randomBuild,
} from '../dev/devLogic'; // DEV:
import {
  ARENA,
  buildSummary,
  DamageMeter,
  dummyPositions,
  logLine,
  newArenaState,
  stepRing,
  type ArenaState,
} from '../dev/arenaLogic'; // DEV:
import { devNoDecor, isDevMode } from '../dev/devMode'; // DEV:
import { FightRecorder } from '../dev/expeditionStats'; // DEV:
import {
  beginFight,
  copyExpeditionStats,
  copyToast,
  expeditionHome,
  recordFight,
} from '../dev/expeditionStatsStore'; // DEV:
import type { DevFightStats } from '../dev/DevPanel'; // DEV:
import { castFrostNova } from '../systems/skills/frostNova';
import { ImpactFx } from '../systems/ImpactFx';
import { SoundSystem } from '../systems/SoundSystem';
import { createWeapon, type Weapon } from '../systems/weapons';
import { viewportSize } from '../ui/display';
import { COLORS, css } from '../ui/theme';

/** Everything the HUD needs to know about the current run. */
/** Data passed when starting the Game scene. */
export interface GameSceneData {
  /** Hex on the world map this fight takes place in. Without it a default segment is used. */
  hexKey?: string;
  /** DEV: the test arena (a fight outside the map that saves nothing) */
  arena?: boolean;
}

export interface RunState {
  started: boolean;
  /** True while the segment is being played (not cleared, not fallen) */
  alive: boolean;
  segment: SegmentDef;
  outcome: RunOutcome | null;
  time: number;
  hp: number;
  level: number;
  xp: number;
  kills: number;
  /** Embers picked up in this fight */
  embers: number;
  /** Herbs gathered in this fight */
  herbsGathered: number;
  herbsTotal: number;
  /** How far the watchfire is lit, 0..1 (goal "find the light"; 0 otherwise) */
  lit: number;
  /** Whether the watchfire has been found (goal "find the light") */
  found: boolean;
  loadout: Loadout;
  stats: PlayerStats;
}

export interface RunEndInfo {
  outcome: RunOutcome;
  hexKey: string | null;
  segment: SegmentDef;
  time: number;
  level: number;
  kills: number;
  embers: number;
  /** Embers of the whole expedition so far, this fight included */
  expeditionEmbers: number;
  herbsGathered: number;
  herbsTotal: number;
  save: SaveData;
  /** Expedition consequences; null for fights outside the world map */
  report: FightReport | null;
  /** After a fall on an expedition: the build and progress that are gone; null otherwise */
  lostBuild: LostBuild | null;
  newBestTime: boolean;
}

/** What a fall takes from the expedition (embers and everything permanent stay). */
export interface LostBuild extends BuildSummary {
  level: number;
  /** Areas cleared on this expedition */
  areas: number;
  /** The stats the build had */
  stats: PlayerStats;
}

/** From the watchman's middle down to his feet, as a share of his sprite's height: where the feather's ring lies */
const FEATHER_FEET = 0.46;

/** HP restored by the fallback upgrade when everything is maxed */
const FULL_LOADOUT_HEAL = 50;

/**
 * Runs one game: owns the run state and the systems, and wires them together.
 * The actual behaviour lives in src/systems/.
 */
export class GameScene extends Phaser.Scene {
  run!: RunState;
  controls!: InputState;

  private ctx!: CombatContext;
  private player!: PlayerController;
  private healthBar!: PlayerHealthBar;
  /** Soft dark and light patches over the ground tile; null without a biome's ground */
  private patches: Phaser.GameObjects.TileSprite | null = null;
  /** Plants, stones and bones on the ground; null without a biome's ground */
  private decor: GroundDecor | null = null;
  private enemies!: EnemySystem;
  private pickups!: PickupSystem;
  private numbers!: DamageNumbers;
  private impact!: ImpactFx;
  /** The physics stand still for a short freeze (hitstop) */
  private physicsFrozen = false;
  private herbs!: HerbSystem;
  private potions!: PotionSystem;
  /** Ring of this fight's hex (1 for fights outside the map) */
  private ring = 1;
  /** Lantern tiers bought from the merchant: a bigger light, for good */
  private lanternLevel = 0;
  /** Permanent bonuses from deeds, added to the player stats */
  /** Permanent bonuses bought at the Hearth */
  private hearthBonus: Partial<PlayerStats> = {};
  private lantern!: LanternSystem;
  private lighting!: LightingSystem;
  private ground!: Phaser.GameObjects.TileSprite;

  private weapons = new Map<WeaponId, Weapon>();
  private weaponStats: Partial<Record<WeaponId, WeaponStats>> = {};
  private skillStats!: Record<SkillId, SkillStats>;
  private skillReadyAt: Record<SkillId, number> = { dash: 0, nova: 0 };

  /** Game time in ms, only advances while the scene is not paused */
  private clock = 0;
  private levelUpOpen = false;
  private chestOpen = false;
  /** Chests picked up while a menu was open; they open one after another */
  private pendingChests: ChestReward[] = [];
  /** Fight time of the last chest that dropped (for `CHEST.minGapSec`) */
  private lastChestDropAt = -Infinity;
  private pendingLevelUps = 0;
  /** Revives left (Second Wind) */
  private secondWinds = 0;
  /** Game time (ms) until which Ember Surge lasts */
  private surgeUntil = 0;
  private viewW = 800;
  private viewH = 600;
  private hexKey: string | null = null;
  private endInfo: RunEndInfo | null = null;
  /** When the watchman fell (scene clock), while the lantern goes out; the result screen waits for it */
  private dyingSince: number | null = null;
  /** The cold watchfire of a "find the light" fight, or null */
  private watchfire: WatchfireSystem | null = null;
  /** The thing waiting on an event hex ("?", config/events.ts), or null */
  private eventSys: EventSystem | null = null;
  /** Where the event is: waiting to be reached, its card open, the beast getting up, a fight it started, or all done */
  private eventStage: 'explore' | 'card' | 'waking' | 'entering' | 'inside' | 'fight' | 'done' = 'explore';
  /** The inside of the hut once the player went in, or null */
  private hut: HutInterior | null = null;
  /** The event's card while it is open */
  private eventCardShown: EventCard | null = null;
  /** What the event gives once its fight is won */
  private eventAfterFight: { chest: boolean; embers: number } | null = null;
  /** Game clock (ms) when the event was done; the fight ends `EVENT_HEXES.quietSec` later */
  private eventDoneAt = 0;
  /** Seconds the player has moved through the dark looking for the watchfire */
  private searched = 0;
  /** The hex's reward was given (or its menu opened) once the goal was reached */
  private rewardGiven = false;
  /** A reward menu is open; when it closes, the fight ends */
  private endAfterMenu = false;
  /** DEV: "clear area" was pressed; the fight counts as won */
  private devCleared = false;
  /** A Phoenix Feather can be burnt in this fight (on an expedition, with one in the bag) */
  private featherReady = false;
  /** When the feather began to burn (fight clock, ms), or null while none burns */
  private featherSince: number | null = null;
  /** Feathers in the bag when the fight began (they cannot change during it) */
  private featherBag = 0;
  private featherFx: FeatherFx | null = null;
  /** Embers caught in the earlier fights of this expedition (this fight's come on top) */
  expeditionEmbersBefore = 0;
  /** Embers caught in this fight, with parts of an ember (Greed); `run.embers` is the whole number */
  private emberCount = 0;
  /** Level-ups in a row without a main weapon card (MAIN_WEAPON_OFFER) */
  private mainMisses = 0;
  /** DEV: the test arena: started with `arena: true`; its state while it runs */
  private devArenaOn = false;
  private devArena: ArenaState | null = null;
  /** DEV: where the autopilot circles around */
  private devAutopilotHome: { x: number; y: number } | null = null;
  /** DEV: the damage meter of this fight (null outside dev mode) */
  private devMeter: DamageMeter | null = null;
  /** DEV: watches this fight for the expedition stats (null outside dev mode, the arena and map-less fights) */
  private devRecorder: FightRecorder | null = null;

  constructor() {
    super('Game');
  }

  init(data: GameSceneData): void {
    this.hexKey = data?.hexKey ?? null;
    this.devArenaOn = isDevMode() && data?.arena === true; // DEV: test arena
  }

  create(): void {
    // Scene instances are reused on restart(); systems are rebuilt, plain fields reset here.
    this.weapons = new Map();
    this.weaponStats = {};
    this.skillReadyAt = { dash: 0, nova: 0 };
    this.clock = 0;
    this.levelUpOpen = false;
    this.chestOpen = false;
    this.pendingChests = [];
    this.lastChestDropAt = -Infinity;
    this.pendingLevelUps = 0;
    this.mainMisses = 0;
    this.emberCount = 0;
    this.secondWinds = 0;
    this.surgeUntil = 0;
    this.endInfo = null;
    this.dyingSince = null;
    this.devCleared = false;
    this.devAutopilotHome = null;
    this.rewardGiven = false;
    this.endAfterMenu = false;
    this.watchfire = null;
    this.eventSys = null;
    this.hut = null;
    this.eventStage = 'explore';
    this.eventCardShown = null;
    this.eventAfterFight = null;
    this.eventDoneAt = 0;

    let controls = this.registry.get('input') as InputState | undefined;
    if (!controls) {
      controls = new InputState();
      this.registry.set('input', controls);
    }
    this.controls = controls;
    this.controls.reset();

    this.cameras.main.setBackgroundColor(COLORS.bg);
    this.ground = this.add.tileSprite(0, 0, 64, 64, 'ground').setOrigin(0, 0).setDepth(-10);
    this.patches = null;
    this.decor?.destroy();
    this.decor = null;

    const now = () => this.clock;
    this.numbers = new DamageNumbers(this, now);
    this.player = new PlayerController(this, now);
    this.healthBar = new PlayerHealthBar(this);
    this.enemies = new EnemySystem(
      this,
      this.player,
      now,
      this.numbers,
      (e) => this.onEnemyKilled(e),
      (e) => this.onPlayerTouched(e, true),
      (a) => this.events.emit('surge', a),
    );
    this.enemies.devNoDamage = this.devInvincible(); // DEV: invincible mode
    this.pickups = new PickupSystem(this, this.player, (p) => this.onPickup(p));
    this.impact = new ImpactFx(this, new SoundSystem(this, loadSettings(safeStorage()).sfxVolume));
    this.enemies.impact = this.impact;
    this.physicsFrozen = false;
    this.ctx = {
      scene: this,
      player: this.player,
      enemies: this.enemies,
      now,
      visionRange: () =>
        visionRange(this.run.stats.light, lanternLightsAll(this.lanternLevel) || this.devFullLight()), // DEV: full light
      hasModifier: (id) => this.run.loadout.modifiers?.includes(id) ?? false,
    };

    this.physics.add.overlap(this.player.sprite, this.enemies.group, (_p, e) =>
      this.onPlayerTouched(e as Enemy),
    );

    // The save comes first: the hex's goal depends on how many expeditions are finished.
    const saved = loadSave(safeStorage());
    const hexInfo = this.hexKey ? seasonWorld().hexes.get(this.hexKey) : undefined;
    const fireLit = this.hexKey !== null && saved.world.litWatchfires.includes(this.hexKey);
    let segment = hexInfo
      ? segmentForHex(hexInfo, saved.world.expeditions, fireLit, seasonWorld())
      : DEFAULT_SEGMENT;
    this.ring = hexInfo?.ring ?? 1;
    // DEV: the test arena: no goal that ends it, its own ring, every bit of damage measured.
    this.devArena = this.devArenaOn ? newArenaState() : null;
    if (this.devArena) {
      const arena = this.devArena;
      segment = {
        ...DEFAULT_SEGMENT,
        id: 'arena',
        name: 'Test arena',
        goal: { kind: 'survive', durationSec: ARENA.durationSec },
        durationSec: ARENA.durationSec,
      };
      this.ring = arena.ring;
    }
    // DEV: expedition stats: a fight on the map is recorded; the first of an expedition starts a new log.
    this.devRecorder = null;
    if (isDevMode() && this.hexKey && !this.devArena) {
      beginFight(saved.world.expedition, saved.mainWeapon); // DEV: expedition stats
    }
    // DEV: the damage meter, in every fight (the arena's own in the arena).
    this.devMeter = isDevMode() ? (this.devArena?.meter ?? new DamageMeter()) : null;
    const meter = this.devMeter;
    if (meter) this.enemies.devOnDamage = (source, amount) => meter.add(source, amount, this.clock);
    this.enemies.setRing(this.ring);
    // Each biome has its own ground tile; without one, the grey placeholder is tinted instead.
    const groundTile = segment.biome ? GROUND_TEXTURES[segment.biome] : undefined;
    if (groundTile && this.textures.exists(groundTile.key)) {
      this.ground.setTexture(groundTile.key).clearTint();
    } else {
      this.ground.setTexture('ground').setTint(segment.groundTint);
    }
    // Soft patches and scattered details break up the repeating tile (only on a biome's own ground).
    if (groundTile && this.textures.exists(groundTile.key) && !devNoDecor()) {
      // DEV: ?nodecor leaves the plain tile
      if (this.textures.exists(GROUND_PATCHES.key)) {
        this.textures.get(GROUND_PATCHES.key).setFilter(Phaser.Textures.FilterMode.LINEAR);
        this.patches = this.add
          .tileSprite(0, 0, 64, 64, GROUND_PATCHES.key)
          .setOrigin(0, 0)
          .setDepth(-9.5)
          .setTileScale(GROUND_PATCHES.scale)
          .setAlpha(GROUND_PATCHES.alpha);
      }
      if (segment.biome && this.textures.exists(DECOR_ATLAS.key)) {
        this.decor = new GroundDecor(this, segment.biome, this.hexKey ?? 'arena');
      }
    }

    // On an expedition the character keeps its build from the previous hex.
    const build = this.hexKey ? currentBuild(saved) : null;
    this.lanternLevel = saved.lanternLevel;
    this.featherReady = this.hexKey !== null && !this.devArenaOn && canFleeWithFeather(saved, true);
    this.featherSince = null;
    this.featherBag = saved.feathers;
    this.featherFx = new FeatherFx(this);
    this.expeditionEmbersBefore = this.hexKey ? (saved.world.expedition?.embers ?? 0) : 0;
    this.hearthBonus = hearthBonus(saved.hearth);
    this.potions = new PotionSystem(saved.belt, now);
    // A fresh expedition starts with the main weapon chosen in the armory.
    const loadout = build?.loadout ?? createStartLoadout(saved.mainWeapon);
    const stats = computePlayerStats(loadout, this.hearthBonus);
    this.run = {
      started: true,
      alive: true,
      segment,
      outcome: null,
      time: 0,
      hp: Math.min(build?.hp ?? stats.maxHp, stats.maxHp),
      level: build?.level ?? 1,
      xp: build?.xp ?? 0,
      kills: 0,
      embers: 0,
      herbsGathered: 0,
      herbsTotal: 0,
      lit: 0,
      found: false,
      loadout,
      stats,
    };
    this.refreshStats();
    if (isDevMode() && this.hexKey && !this.devArena) {
      // DEV: expedition stats
      this.devRecorder = new FightRecorder({
        ring: this.ring,
        biome: segment.biome ?? 'unknown',
        goal: segment.goal.kind,
        level: this.run.level,
        maxHp: this.run.stats.maxHp,
      });
    }

    // Find the light: the cold watchfire is hidden until the player has searched the dark long enough.
    this.searched = 0;
    if (segment.goal.kind === 'light') this.watchfire = new WatchfireSystem(this, this.player);

    // Fresh herbs every time a hex is entered. They bloom one by one at random moments;
    // nothing grows back during the fight.
    const blooms = segment.herbs
      ? planHerbBlooms(
          segment.herbs.biome,
          segment.herbs.ring,
          segment.durationSec,
          Math.random,
          segment.reward === 'herbs' ? REWARDS.herbsMul : 1,
        )
      : [];
    this.herbs = new HerbSystem(this, blooms, this.player, this.numbers, (herb) =>
      this.events.emit('herbbloom', herb),
    );
    this.run.herbsTotal = this.herbs.totalCount;
    // Night: darkness with the player's light, torches around and faintly glowing herbs.
    this.lantern = new LanternSystem(this, this.player, this.lanternLevel);
    this.lighting = new LightingSystem(
      this,
      this.lantern,
      () => [
        ...[this.lantern.light(this.time.now)].filter((l) => l !== null),
        ...this.herbs.lights(),
        ...[this.watchfire?.light() ?? null].filter((l) => l !== null),
        ...[this.eventSys?.light() ?? null].filter((l) => l !== null),
        ...(this.hut ? [this.hut.light()] : []),
        ...this.pickups.chests().map((c) => ({ ...c, radius: LIGHT.chestRadius, color: LIGHT.chestColor })),
      ],
      () => this.enemies.group.getChildren() as Enemy[],
      () => this.pickups.gems(),
      Math.floor(Math.random() * 2 ** 31),
    );
    const settings = loadSettings(safeStorage());
    this.lighting.setEnabled(settings.lighting);
    this.healthBar.setEnabled(settings.healthBar);
    this.enemies.showBars = settings.enemyBars;
    this.lighting.setRadiusScale(this.run.stats.light);
    this.lighting.setLightsAll(lanternLightsAll(this.lanternLevel) || this.devFullLight()); // DEV: full light

    this.cameras.main.startFollow(this.player.sprite, false, 1, 1);
    this.onResize();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.decor?.destroy();
      this.decor = null;
      this.patches = null;
      this.featherFx?.destroy();
      this.featherFx = null;
    });

    this.scene.launch('UI');
  }

  // ---------------------------------------------------------------- Public API for the HUD

  /** 0 = ready, 1 = just used */
  skillCooldownFraction(id: SkillId): number {
    const remaining = this.skillReadyAt[id] - this.clock;
    return remaining <= 0 ? 0 : remaining / this.skillStats[id].cooldown;
  }

  skillCooldownRemaining(id: SkillId): number {
    return Math.max(0, this.skillReadyAt[id] - this.clock);
  }

  /** The small health bar under the player on or off (from the pause menu). */
  setHealthBar(on: boolean): void {
    this.healthBar.setEnabled(on);
  }

  /** Health bars over enemies on or off (from the pause menu). */
  setEnemyBars(on: boolean): void {
    this.enemies.showBars = on;
  }

  /** Volume of the sound effects, 0..1 (from the pause menu). */
  setSfxVolume(volume: number): void {
    this.impact.sound.setVolume(volume);
  }

  /** Night lighting on or off (from the pause menu). */
  setLighting(on: boolean): void {
    this.lighting.setEnabled(on);
  }

  /** Potions of this kind left in the belt. */
  potionCount(id: PotionId): number {
    return this.potions.count(id);
  }

  /** 1 = buff just started, 0 = not active. */
  potionBuffFraction(id: PotionId): number {
    return this.potions.buffFraction(id);
  }

  chooseUpgrade(option: UpgradeOption): void {
    if (option.kind === 'heal') {
      this.heal(FULL_LOADOUT_HEAL);
    } else if (option.kind === 'boon') {
      this.applyBoon(option.id);
    } else {
      this.run.loadout = applyUpgrade(this.run.loadout, option);
      this.refreshStats();
    }
    this.pendingLevelUps -= 1;
    if (this.pendingLevelUps > 0) {
      this.emitLevelUp();
    } else {
      this.levelUpOpen = false;
      const chest = this.pendingChests.shift();
      if (chest) {
        this.openChest(chest);
        return;
      }
      if (this.endIfRewardDone()) return;
      this.controls.reset();
      this.scene.resume();
    }
  }

  /** Takes what the chest held (after its roll was shown) and goes on with the fight. */
  takeChest(reward: ChestReward): void {
    if (!this.chestOpen) return;
    this.gainEmbers(reward.embers);
    for (const option of reward.upgrades) this.run.loadout = applyUpgrade(this.run.loadout, option);
    if (reward.upgrades.length > 0) this.refreshStats();
    this.chestOpen = false;
    const next = this.pendingChests.shift();
    if (next) {
      this.openChest(next);
      return;
    }
    if (this.endIfRewardDone()) return;
    this.controls.reset();
    this.scene.resume();
  }

  pauseGame(): boolean {
    if (
      !this.run.started ||
      !this.run.alive ||
      this.levelUpOpen ||
      this.chestOpen ||
      this.eventStage === 'card' ||
      this.scene.isPaused()
    )
      return false;
    this.controls.reset();
    this.scene.pause();
    return true;
  }

  resumeGame(): void {
    if (this.levelUpOpen || this.chestOpen || this.eventStage === 'card' || !this.run.alive) return;
    this.controls.reset();
    this.scene.resume();
  }

  /** Edge arrows for nearby herbs that are off screen. */
  herbIndicators(): HerbIndicator[] {
    return this.run.alive ? this.herbs.indicators(this.viewW, this.viewH) : [];
  }

  /** Edge arrows for treasure chests off screen, however far away. */
  chestIndicators(): EdgeIndicator[] {
    if (!this.run.alive) return [];
    const { x: px, y: py } = this.player;
    const out: EdgeIndicator[] = [];
    for (const c of this.pickups.chests()) {
      const dx = c.x - px;
      const dy = c.y - py;
      const outX = Math.max(0, Math.abs(dx) - (this.viewW / 2 - 20));
      const outY = Math.max(0, Math.abs(dy) - (this.viewH / 2 - 20));
      const distance = Math.hypot(outX, outY);
      if (distance > 0) out.push({ angle: Math.atan2(dy, dx), distance, color: LIGHT.chestColor });
    }
    return out;
  }

  /**
   * Searching counts only while the player moves. Once they have searched long enough, the fire shows up
   * just outside the view in the direction they walk, so it feels like spotting it.
   */
  private searchForFire(dt: number): void {
    const goal = this.run.segment.goal;
    if (!this.watchfire || this.watchfire.found || goal.kind !== 'light') return;
    const { moveX, moveY } = this.controls;
    if (Math.hypot(moveX, moveY) <= 0.1) return;
    this.searched += dt;
    if (this.searched < goal.searchSec) return;
    const at = foundPlacement(Math.atan2(moveY, moveX), Math.random, this.viewW / 2, this.viewH / 2);
    this.watchfire.place(this.player.x + at.x, this.player.y + at.y);
    // A breather, so the way to the fire is not blocked by fresh enemies.
    this.enemies.calm(DIRECTOR.foundCalmSec);
    this.events.emit('firefound');
  }

  /** How far the fight's goal is, for the check and the HUD's counter. */
  goalState(): GoalState {
    const fighting = this.eventStage === 'fight';
    // An event is done once it is over, the place has been quiet a moment and no chest is left on the ground.
    const eventDone =
      this.eventStage === 'done' &&
      this.clock - this.eventDoneAt >= EVENT_HEXES.quietSec * 1000 &&
      this.pickups.chests().length === 0;
    return {
      time: this.run.time,
      kills: this.run.kills,
      lit: this.run.lit,
      found: this.run.found,
      eventDone,
      eventLeft: fighting ? this.enemies.group.countActive(true) : undefined,
    };
  }

  /** Edge arrow to what waits on an event hex while it is off screen. */
  eventIndicator(): EdgeIndicator | null {
    return this.run.alive && this.eventSys ? this.eventSys.indicator(this.viewW, this.viewH) : null;
  }

  /**
   * An event hex: a few seconds in, the thing appears a way off in the dark, ahead of where the player walks
   * (`EVENT_HEXES.appearSec`), so whichever way they go leads to it.
   */
  private placeEvent(): void {
    const goal = this.run.segment.goal;
    if (this.eventSys || goal.kind !== 'event' || this.run.time < EVENT_HEXES.appearSec) return;
    const v = this.player.velocity;
    const walking = v.lengthSq() > 100;
    const angle = walking
      ? Math.atan2(v.y, v.x) + (Math.random() * 2 - 1) * EVENT_HEXES.aimJitter
      : Math.random() * Math.PI * 2;
    this.eventSys = new EventSystem(this, this.player, goal.event, angle);
    if (this.eventSys.house) this.physics.add.collider(this.player.sprite, this.eventSys.house);
  }

  /**
   * The event: once it is reached its card opens (the game pauses); a fight it started is won when its last
   * enemy falls, and then gives what was promised.
   */
  private updateEvent(): void {
    const ev = this.eventSys!;
    const goal = this.run.segment.goal;
    ev.update();
    if (this.eventStage === 'explore' && ev.reached && goal.kind === 'event') {
      const card = eventCard({ id: goal.event, trap: goal.trap }, this.ring);
      if (!card) {
        this.enterHut();
        return;
      }
      this.eventStage = 'card';
      this.eventCardShown = card;
      this.controls.reset();
      this.scene.pause();
      this.events.emit('eventcard', this.eventCardShown);
      return;
    }
    if (this.eventStage === 'inside' && this.hut?.atChest(this.player) && goal.kind === 'event') {
      this.reachHutChest(goal.trap);
      return;
    }
    if (this.eventStage === 'fight' && this.enemies.group.countActive(true) === 0) {
      this.hut?.openChest();
      const after = this.eventAfterFight;
      this.eventAfterFight = null;
      this.finishEvent();
      if (after && after.embers > 0) this.showEmbers(this.gainEmbers(after.embers));
      if (after?.chest) this.openChest(rollChest(this.run.loadout, this.ring, Math.random));
    }
  }

  /** The player picked option `index` on the event's card. */
  chooseEvent(index: number): void {
    const card = this.eventCardShown;
    const ev = this.eventSys;
    if (this.eventStage !== 'card' || !card || !ev) return;
    const option = card.options[index];
    if (!option) return;
    this.eventCardShown = null;
    this.controls.reset();
    this.scene.resume();
    const runTime = this.run.time + this.run.segment.difficultyOffsetSec;
    const outcome = option.outcome;
    switch (outcome.kind) {
      case 'embers':
        if (ev.event === 'lantern') ev.vanish();
        this.showEmbers(this.gainEmbers(outcome.amount));
        this.finishEvent();
        return;
      case 'wake':
        // It gets up first; the fight starts once it stands.
        this.eventStage = 'waking';
        this.eventAfterFight = { chest: true, embers: outcome.embers };
        this.events.emit('eventhint', 'It wakes!');
        ev.wake(() => {
          if (this.eventStage !== 'waking') return;
          this.enemies.eliteAt(ev.x, ev.y, outcome.beast, runTime, this.run.time, outcome.hpMul);
          this.eventStage = 'fight';
        });
        return;
    }
  }

  /**
   * The player walked up to the hut's door: a short fade, and they stand inside, the door shut behind them.
   * The room lies far off in the same fight area (`HUT_ROOM.offset`), so everything else just goes on.
   */
  private enterHut(): void {
    const ev = this.eventSys!;
    this.eventStage = 'entering';
    this.controls.reset();
    const cam = this.cameras.main;
    cam.fadeOut(HUT_ROOM.fadeMs, 0, 0, 0);
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (this.eventStage !== 'entering' || !this.run.alive) return;
      const hut = new HutInterior(this, ev.x + HUT_ROOM.offset, ev.y, Math.random() < 0.5 ? 'left' : 'right');
      this.hut = hut;
      hut.collide(this.player.sprite);
      hut.collide(this.enemies.group);
      this.enemies.stayPut = true;
      this.lighting.torchesOn = false;
      (this.player.sprite.body as Phaser.Physics.Arcade.Body).reset(hut.room.entry.x, hut.room.entry.y);
      cam.centerOn(hut.room.entry.x, hut.room.entry.y);
      this.eventStage = 'inside';
      cam.fadeIn(HUT_ROOM.fadeMs, 0, 0, 0);
    });
  }

  /** At the chest in the hut: it opens, or the door slams and they come out of the dark corners first. */
  private reachHutChest(trap: boolean): void {
    const hut = this.hut!;
    if (!trap) {
      hut.openChest();
      this.finishEvent();
      this.openChest(rollChest(this.run.loadout, this.ring, Math.random));
      return;
    }
    this.eventStage = 'fight';
    this.eventAfterFight = { chest: true, embers: 0 };
    hut.slamDoor();
    this.cameras.main.shake(220, 0.008);
    const spots = ambushSpots(hut.room, ambushSize(this.ring), Math.random(), this.player);
    const runTime = this.run.time + this.run.segment.difficultyOffsetSec;
    this.enemies.ambushAt(spots, 1, runTime, this.run.time);
    this.events.emit('eventhint', 'The door slams shut!');
  }

  private finishEvent(): void {
    this.eventStage = 'done';
    this.eventDoneAt = this.clock;
  }

  private showEmbers(embers: number): void {
    this.numbers.show(this.player.x, this.player.y - 26, `+${embersText(embers)}`, '#fdba74', true);
  }

  /** Edge arrow to the cold watchfire while it is off screen (goal "find the light"). */
  fireIndicator(): EdgeIndicator | null {
    return this.run.alive && this.watchfire ? this.watchfire.indicator(this.viewW, this.viewH) : null;
  }

  /** Gathered, bloomed and upcoming herbs of this fight, for the HUD. */
  herbSlots(): HerbSlot[] {
    return this.herbs.slots();
  }

  /** Herbs gathered in this fight, by id. */
  gatheredHerbs(): Record<string, number> {
    return this.herbs.loot;
  }

  /** Giving up counts like falling: the expedition ends. */
  // DEV: god mode (no damage, much stronger), kept for the session in the registry.
  devGodMode(): boolean {
    return isDevMode() && this.registry.get('devGod') === true;
  }

  // DEV: switches god mode and applies it right away. It replaces invincible mode.
  devToggleGodMode(): void {
    const on = !this.devGodMode();
    this.registry.set('devGod', on);
    if (on) {
      this.registry.set('devInvincible', false);
      this.enemies.devNoDamage = false;
    }
    this.refreshStats();
    this.run.hp = this.run.stats.maxHp;
  }

  // DEV: invincible mode: you take no damage and deal none, and the whole screen is lit. For watching
  // a horde in peace (nothing dies). Kept for the session in the registry; it replaces god mode.
  devInvincible(): boolean {
    return isDevMode() && this.registry.get('devInvincible') === true;
  }

  // DEV: switches invincible mode and applies it right away.
  devToggleInvincible(): void {
    const on = !this.devInvincible();
    this.registry.set('devInvincible', on);
    if (on) this.registry.set('devGod', false);
    this.enemies.devNoDamage = on;
    this.refreshStats();
    this.run.hp = this.run.stats.maxHp;
  }

  // DEV: whole screen lit, in god mode, in invincible mode and in the test arena.
  private devFullLight(): boolean {
    return this.devGodMode() || this.devInvincible() || this.devArenaOn;
  }

  // DEV: the autopilot, kept for the session in the registry.
  devAutopilot(): boolean {
    return isDevMode() && this.registry.get('devAutopilot') === true;
  }

  devToggleAutopilot(): void {
    const on = !this.devAutopilot();
    this.registry.set('devAutopilot', on);
    this.devAutopilotHome = this.devAutopilotStart();
  }

  // DEV: the autopilot circles around a point a little beside where it starts, so it moves right away.
  private devAutopilotStart(): { x: number; y: number } {
    return { x: this.player.x - 120, y: this.player.y };
  }

  // DEV: where the autopilot wants to go this frame, or null when it is off.
  private devAutopilotMove(): { x: number; y: number } | null {
    if (!this.devAutopilot()) return null;
    this.devAutopilotHome ??= this.devAutopilotStart();
    const near: { x: number; y: number }[] = [];
    for (const e of this.enemies.active()) if (!e.airborne && !e.devPinned) near.push(e);
    return autopilotDirection(this.player.x, this.player.y, near, this.devAutopilotHome);
  }

  // DEV: the damage meter of this fight.
  devDamageMeter(): DamageMeter | null {
    return this.devMeter;
  }

  // DEV: the test arena's state (null outside the arena).
  devArenaState(): ArenaState | null {
    return this.devArena;
  }

  // DEV: switches the arena between a horde and standing dummies; starts the measuring over.
  devArenaToggleMode(): void {
    const arena = this.devArena;
    if (!arena || !this.run.alive) return;
    arena.mode = arena.mode === 'horde' ? 'dummies' : 'horde';
    this.enemies.devClearAll();
    if (arena.mode === 'dummies') this.devPlaceDummies();
    arena.meter.reset();
  }

  // DEV: the dummies stand in a circle around the player.
  private devPlaceDummies(): void {
    for (const p of dummyPositions(this.player.x, this.player.y)) {
      this.enemies.devSpawnDummy(ENEMIES.zombie, p.x, p.y);
    }
  }

  // DEV: a harder or easier ring (horde and dummies); starts the measuring over.
  devArenaRing(delta: number): void {
    const arena = this.devArena;
    if (!arena) return;
    arena.ring = stepRing(arena.ring, delta);
    this.ring = arena.ring;
    this.enemies.setRing(arena.ring);
    arena.meter.reset();
    // Dummies get the health of the new ring.
    if (arena.mode === 'dummies' && this.run.alive) {
      this.enemies.devClearAll();
      this.devPlaceDummies();
    }
  }

  // DEV: starts the measuring over (e.g. after changing the build); dummies come back around the player.
  devArenaReset(): void {
    const arena = this.devArena;
    if (!arena) return;
    arena.meter.reset();
    arena.falls = 0;
    arena.taken = 0;
    if (arena.mode === 'dummies' && this.run.alive) {
      this.enemies.devClearAll();
      this.devPlaceDummies();
    }
  }

  // DEV: leaves the arena for the village; nothing of it is saved.
  devLeaveArena(): void {
    this.scene.stop('UI');
    this.scene.start('Village');
  }

  // DEV: numbers for the dev panel (the game clock stops while paused).
  devStats(): DevFightStats {
    return {
      enemies: this.enemies.group.countActive(true),
      kills: this.run.kills,
      nowMs: this.clock,
      director: this.enemies.directorState,
    };
  }

  // DEV: spawns an elite at the edge of the view.
  devSpawnElite(): void {
    if (this.run.alive) this.enemies.devSpawnElite(ENEMIES.zombie, this.run.time);
  }

  // DEV: opens a level-up menu right away (stacks like normal level-ups).
  devLevelUp(): void {
    if (!this.run.alive) return;
    this.pendingLevelUps += 1;
    if (!this.levelUpOpen) this.openLevelUp();
  }

  // DEV: every weapon and item at its highest level, to test absurd builds.
  devWildBuild(): void {
    if (!this.run.alive) return;
    const loadout = this.run.loadout;
    const weapons: Loadout['weapons'] = { ...loadout.weapons };
    for (const id of Object.keys(WEAPONS) as WeaponId[]) weapons[id] = weaponMaxLevel(id);
    const passives: Loadout['passives'] = {};
    for (const id of Object.keys(PASSIVES) as PassiveId[]) passives[id] = PASSIVES[id].maxLevel;
    this.run.loadout = {
      weapons,
      passives,
      skills: { dash: skillMaxLevel('dash'), nova: skillMaxLevel('nova') },
    };
    this.refreshStats();
    this.run.hp = this.run.stats.maxHp;
  }

  // DEV: applies an upgrade picked from the dev list right away (no level-up needed).
  devApplyUpgrade(option: UpgradeOption): void {
    if (!this.run.alive) return;
    if (option.kind === 'boon') this.applyBoon(option.id);
    else if (option.kind === 'heal') this.heal(FULL_LOADOUT_HEAL);
    else {
      this.run.loadout = applyUpgrade(this.run.loadout, option);
      this.refreshStats();
    }
  }

  // DEV: swaps the main weapon for the next one at level 1, to compare them in the same fight.
  devSwapMainWeapon(): void {
    if (!this.run.alive) return;
    this.devSetLoadout(devSwapMainWeapon(this.run.loadout));
  }

  // DEV: takes a new loadout; weapons it no longer has are put away.
  private devSetLoadout(loadout: Loadout): void {
    this.run.loadout = loadout;
    for (const [id, weapon] of this.weapons) {
      if (this.run.loadout.weapons[id]) continue;
      weapon.clear?.();
      this.weapons.delete(id);
    }
    this.refreshStats();
  }

  // DEV: the level for "random build", kept for the session.
  devBuildLevel(): number {
    return (this.registry.get('devBuildLevel') as number | undefined) ?? 10;
  }

  devStepBuildLevel(delta: number): void {
    this.registry.set('devBuildLevel', Math.min(40, Math.max(1, this.devBuildLevel() + delta)));
  }

  // DEV: a build as it could come in a real run at the chosen level, with the current main weapon.
  devRandomBuild(): void {
    if (!this.run.alive) return;
    const level = this.devBuildLevel();
    const main = devMainWeapon(this.run.loadout) ?? START_WEAPON;
    this.devSetLoadout(randomBuild(createStartLoadout(main), level, Math.random));
    this.run.level = level;
    this.run.xp = 0;
    this.run.hp = this.run.stats.maxHp;
    this.devArena?.meter.reset();
  }

  // DEV: saves the arena's current measurement in the log (kept for the session).
  devArenaLog(): void {
    const arena = this.devArena;
    if (!arena) return;
    const line = logLine({
      ...arena,
      now: this.clock,
      build: buildSummary(this.run.loadout, this.run.level),
    });
    this.registry.set('devArenaLog', [...this.devArenaLogLines(), line]);
    this.numbers.show(this.player.x, this.player.y - 34, 'logged', '#f0abfc', true);
  }

  devArenaLogLines(): string[] {
    return (this.registry.get('devArenaLog') as string[] | undefined) ?? [];
  }

  // DEV: copies the log as text (to paste it somewhere), and writes it to the console as well.
  devArenaCopy(): void {
    const text = this.devArenaLogLines().join('\n');
    console.info(text);
    const done = (msg: string) => this.numbers.show(this.player.x, this.player.y - 34, msg, '#f0abfc', true);
    try {
      navigator.clipboard.writeText(text).then(
        () => done(`copied ${this.devArenaLogLines().length}`),
        () => done('copy failed'),
      );
    } catch {
      done('copy failed');
    }
  }

  // DEV: the fight goes into the expedition stats.
  private devRecordFight(outcome: RunOutcome, time: number, mainWeapon: WeaponId): void {
    if (!this.devRecorder) return;
    const meter = this.devMeter;
    const fight = this.devRecorder.finish({
      outcome,
      timeSec: time,
      level: this.run.level,
      embers: this.run.embers,
      damage: meter?.total ?? 0,
      shares: (meter?.shares() ?? []).map((x) => ({ source: x.source, share: x.share })),
      loadout: this.run.loadout,
    });
    recordFight(fight, mainWeapon);
    this.devRecorder = null;
  }

  // DEV: copies the expedition stats as text and shows what happened.
  devCopyExpeditionStats(): void {
    void copyExpeditionStats().then((r) =>
      this.numbers.show(this.player.x, this.player.y - 34, copyToast(r), '#f0abfc', true),
    );
  }

  // DEV: empties the log.
  devArenaClearLog(): void {
    this.registry.set('devArenaLog', []);
  }

  // DEV: wins the fight at once (on the next frame), whatever its goal.
  devClearArea(): void {
    if (this.run.alive) this.devCleared = true;
  }

  // ---------------------------------------------------------------- Phoenix Feather in a fight

  /** How many feathers could be burnt now (0 when none can, e.g. outside an expedition) */
  featherCount(): number {
    return this.featherReady ? this.featherBag : 0;
  }

  /** How far the burning feather is (0..1), or null while none burns */
  featherProgress(): number | null {
    return this.featherSince === null ? null : (this.clock - this.featherSince) / FEATHER_FLIGHT.channelMs;
  }

  private cancelFeather(): void {
    if (this.featherSince === null) return;
    this.featherSince = null;
    this.featherFx?.stop();
    this.events.emit('feather', 'broken');
  }

  /**
   * Starts a feather on the button, breaks it off when he moves, and takes him home once it has burnt.
   * Returns true when the fight has just ended this way.
   */
  private updateFeather(move: { x: number; y: number }, dt: number): boolean {
    const pressed = this.controls.consume('feather');
    if (this.featherSince === null) {
      if (pressed && this.featherReady && this.featherCount() > 0) {
        this.featherSince = this.clock;
        this.events.emit('feather', 'burning');
      }
      return false;
    }
    if (breaksFeather(move.x, move.y, FEATHER_FLIGHT.cancelMove)) {
      this.cancelFeather();
      return false;
    }
    const progress = this.featherProgress() ?? 0;
    const feet = { x: this.player.x, y: this.player.y + this.player.sprite.displayHeight * FEATHER_FEET };
    this.featherFx?.update(feet.x, feet.y, progress, dt);
    if (progress < 1) return false;
    this.featherSince = null;
    this.featherFx?.burst(feet.x, feet.y);
    this.endRun('fled');
    return true;
  }

  /** The feather has burnt: a moment of fire and light, then he wakes up in the village with all he carried. */
  private flyHome(before: SaveData, after: SaveData): void {
    this.events.emit('feather', 'done');
    expeditionHome(); // DEV: expedition stats
    const cam = this.cameras.main;
    cam.flash(260, 255, 200, 140);
    this.time.delayedCall(320, () => {
      cam.fadeOut(420, 8, 6, 12);
      cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.scene.stop('UI');
        const data: VillageSceneData = {
          arrival: { reason: 'feather', kept: lootGained(before.stash, after.stash), lost: {} },
        };
        this.scene.start('Village', data);
      });
    });
  }

  giveUp(): void {
    if (!this.run.alive) return;
    this.scene.resume();
    this.endRun('fallen');
  }

  /** Returns to the world map after the result screen. */
  /** True when the fight was won on an expedition, so the result screen can offer to go home. */
  canReturnHome(): boolean {
    return this.endInfo?.report?.outcome === 'cleared';
  }

  /** How the player can go home after this won fight: free, with a Phoenix Feather, or not at all. */
  homeWayAfterFight(): { way: HomeWay; feathers: number } {
    const save = this.endInfo?.save;
    if (!save) return { way: 'none', feathers: 0 };
    // With no step left to take (the map's edge) going home is free.
    return { way: homeWay(save, isDeadEnd(seasonWorld(), save.world)), feathers: save.feathers };
  }

  /** After a won fight: end the expedition right away and bring all loot home (a feather if needed). */
  returnHomeFromFight(): void {
    if (!this.canReturnHome()) return;
    const storage = safeStorage();
    const before = loadSave(storage);
    const home = goHome(before, isDeadEnd(seasonWorld(), before.world));
    if (!home) return;
    writeSave(storage, home);
    expeditionHome(); // DEV: expedition stats
    this.scene.stop('UI');
    const data: VillageSceneData = {
      arrival: { reason: 'returned', kept: lootGained(before.stash, home.stash), lost: {} },
    };
    this.scene.start('Village', data);
  }

  returnToMap(): void {
    this.scene.stop('UI');
    const report = this.endInfo?.report;
    if (report && report.outcome === 'fallen') {
      // Falling ends the expedition: you wake up in the village.
      const data: VillageSceneData = {
        arrival: {
          reason: 'fallen',
          kept: report.lootKept ?? {},
          lost: report.lootLost ?? {},
          greeting: pickGreeting(),
        },
      };
      this.scene.start('Village', data);
      return;
    }
    this.scene.start('WorldMap');
  }

  // ---------------------------------------------------------------- Game loop

  override update(_time: number, deltaMs: number): void {
    if (!this.run.started || !this.run.alive) {
      this.player.stop();
      this.healthBar.update(this.player.x, this.player.y, this.run.hp / this.run.stats.maxHp);
      this.updateGround();
      this.updateDeath();
      this.lantern.update(Math.min(deltaMs, 50) / 1000);
      this.lighting.update(this.time.now);
      return;
    }
    // A short freeze (hitstop) on a big moment: the fight stands still, only the light keeps flickering.
    if (this.impact.frozen()) {
      if (!this.physicsFrozen) this.physics.world.pause();
      this.physicsFrozen = true;
      this.lighting.update(this.time.now);
      return;
    }
    if (this.physicsFrozen) {
      this.physics.world.resume();
      this.physicsFrozen = false;
    }
    const dms = Math.min(deltaMs, 50);
    const dt = dms / 1000;
    this.clock += dms;
    this.run.time += dt;

    this.handleSkillInput();
    this.handlePotionInput();
    // DEV: expedition stats
    this.devRecorder?.sample(dt, this.enemies.group.countActive(true), this.run.hp, this.run.stats.maxHp);
    if (this.potions.update()) this.refreshStats();
    // DEV: the autopilot kites like a player (for measuring a ring); otherwise the controls steer.
    let move = this.devAutopilotMove() ?? { x: this.controls.moveX, y: this.controls.moveY };
    if (this.updateFeather(move, dt)) return;
    // While a feather burns he stands still.
    if (this.featherSince !== null) move = { x: 0, y: 0 };
    this.player.update(move.x, move.y, this.run.stats.moveSpeed, this.enemies);
    this.healthBar.update(this.player.x, this.player.y, this.run.hp / this.run.stats.maxHp);
    this.updateGround();
    this.lantern.update(dt);
    this.lighting.update(this.time.now);
    this.enemies.mods.damageMul = situationalDamage({
      moving: Math.hypot(move.x, move.y) > 0.1,
      momentum: this.run.stats.momentum,
      hpShare: this.run.hp / this.run.stats.maxHp,
      desperation: this.run.stats.desperation,
      surge: this.clock < this.surgeUntil ? BOONS.surgeBonus : 0,
    });
    // Event hexes are quiet: no waves, only the enemies an event brings all at once.
    if (this.devArena?.mode !== 'dummies' && this.run.segment.goal.kind !== 'event') {
      this.enemies.spawn(dms, this.run.time + this.run.segment.difficultyOffsetSec, this.run.time);
    } // DEV: no horde while the arena shows dummies
    this.enemies.update();
    for (const [id, weapon] of this.weapons) weapon.update(this.weaponStats[id]!, dms, dt);
    this.pickups.update(dt, this.run.stats.magnet);
    this.herbs.update(dt, this.run.time, this.viewW, this.viewH);
    if (this.watchfire) {
      this.searchForFire(dt);
      this.watchfire.update(dt);
      // Its light holds the night back while you light it.
      if (this.watchfire.lighting) {
        const { holdBackRadius, holdBackSlow } = GOALS.light;
        this.enemies.slowAround(this.watchfire.x, this.watchfire.y, holdBackRadius, holdBackSlow);
      }
      this.run.lit = this.watchfire.progress;
      this.run.found = this.watchfire.found;
    }
    if (this.run.segment.goal.kind === 'event') this.placeEvent();
    if (this.eventSys) this.updateEvent();
    this.run.herbsGathered = this.herbs.gatheredCount;
    this.numbers.update(dt);

    if (this.run.stats.regen > 0) this.heal(this.run.stats.regen * dt);
    // Survival fights end with an announced last surge, then nothing new comes.
    const goal = this.run.segment.goal;
    if (goal.kind === 'survive' && goal.durationSec - this.run.time <= DIRECTOR.finaleLeadSec)
      this.enemies.finale();
    if (this.devArena) return; // DEV: the test arena has no goal
    if (isGoalDone(this.run.segment.goal, this.goalState()) || this.devCleared) this.reachGoal(); // DEV: clear area
  }

  /** Recomputes all stats after the loadout changed and creates newly acquired weapons. */
  private refreshStats(): void {
    const prevMax = this.run.stats.maxHp;
    this.run.stats = applyBuffs(computePlayerStats(this.run.loadout, this.hearthBonus), this.potions.active);
    this.run.stats.light *= lanternMultiplier(this.lanternLevel);
    if (this.devGodMode()) this.run.stats = godModeStats(this.run.stats); // DEV:
    this.lighting?.setRadiusScale(this.run.stats.light);
    this.lighting?.setLightsAll(lanternLightsAll(this.lanternLevel) || this.devFullLight()); // DEV: full light
    if (this.run.stats.maxHp > prevMax) this.run.hp += this.run.stats.maxHp - prevMax;

    const st = this.run.stats;
    this.enemies.mods.crit = st.crit;
    this.enemies.mods.critMul = st.critMul;
    this.enemies.mods.execute = st.execute;
    this.enemies.mods.eliteMul = st.eliteMul;
    this.enemies.hpMul = 1 + st.curse;

    this.weaponStats = {};
    for (const id of Object.keys(this.run.loadout.weapons) as WeaponId[]) {
      this.weaponStats[id] = applyModifierStats(
        computeWeaponStats(
          id,
          this.run.loadout.weapons[id]!,
          this.run.stats,
          weaponSteps(this.run.loadout, id),
        ),
        modifiersOf(this.run.loadout, id),
      );
      if (!this.weapons.has(id)) this.weapons.set(id, createWeapon(id, this.ctx));
    }
    this.skillStats = {
      dash: computeSkillStats('dash', this.run.loadout.skills.dash, this.run.stats),
      nova: computeSkillStats('nova', this.run.loadout.skills.nova, this.run.stats),
    };
  }

  private handleSkillInput(): void {
    const { controls } = this;
    if (controls.consume('dash') && this.clock >= this.skillReadyAt.dash) {
      // A dash breaks off a burning feather, like walking does.
      this.cancelFeather();
      this.player.startDash(this.skillStats.dash, controls.moveX, controls.moveY);
      this.impact.sound.play('dash');
      this.skillReadyAt.dash = this.clock + this.skillStats.dash.cooldown;
    }
    if (controls.consume('nova') && this.clock >= this.skillReadyAt.nova) {
      castFrostNova(this.ctx, this.skillStats.nova);
      this.impact.sound.play('nova');
      this.skillReadyAt.nova = this.clock + this.skillStats.nova.cooldown;
    }
  }

  private handlePotionInput(): void {
    for (const id of POTION_IDS) {
      if (!this.controls.consume(`drink:${id}`)) continue;
      const result = this.potions.drink(id, this.run.hp, this.run.stats.maxHp);
      if (!result) continue;
      this.devRecorder?.potion(); // DEV: expedition stats
      if (result.heal > 0) {
        this.heal(result.heal);
        this.numbers.show(this.player.x, this.player.y - 24, `+${result.heal}`, '#4ade80', true);
      }
      if (result.buffStarted) {
        this.refreshStats();
        this.numbers.show(this.player.x, this.player.y - 30, POTIONS[id].short, css(POTIONS[id].color), true);
      }
    }
  }

  /**
   * Catches embers: Greed from the Hearth adds to them, and parts of an ember carry over to the next catch.
   * Returns the whole embers this catch added.
   */
  private gainEmbers(n: number): number {
    const before = Math.floor(this.emberCount);
    this.emberCount += n * this.run.stats.emberGain;
    this.run.embers = Math.floor(this.emberCount);
    return this.run.embers - before;
  }

  /** One-time cards (config/boons.ts): they act at once and are not part of the build. */
  private applyBoon(id: BoonId): void {
    const { x, y } = this.player;
    switch (id) {
      case 'cache': {
        const embers = this.gainEmbers(embersPerDrop(this.ring) * BOONS.cacheDrops);
        this.numbers.show(x, y - 26, `+${embersText(embers)}`, '#fdba74', true);
        break;
      }
      case 'gemstorm':
        this.pickups.attractGems();
        break;
      case 'feast':
        this.heal(this.run.stats.maxHp);
        break;
      case 'novaburst':
        this.shockwave();
        break;
      case 'judgement':
        for (const e of this.enemies.active()) {
          if (e.airborne || Math.hypot(e.x - x, e.y - y) > BOONS.judgementRadius) continue;
          this.enemies.damage(e, e.elite ? e.hp * BOONS.judgementElite : e.hp, 0, 0, '#fde047');
        }
        this.cameras.main.flash(180, 255, 240, 180);
        break;
      case 'secondwind':
        this.secondWinds += 1;
        break;
      case 'embers':
        this.surgeUntil = this.clock + BOONS.surgeMs;
        break;
    }
  }

  /** A blast around the player that hurts and throws back everything near (Shockwave, Second Wind). */
  private shockwave(): void {
    const { x, y } = this.player;
    const damage = BOONS.shockDamage * this.run.stats.might;
    const fx = { knockback: BOONS.shockPush, percent: BOONS.shockPercent };
    for (const e of this.enemies.active()) {
      if (Math.hypot(e.x - x, e.y - y) <= BOONS.shockRadius + e.def.radius) {
        this.enemies.hit(e, damage, fx, x, y);
      }
    }
    const ring = this.add.image(x, y, 'ring').setTint(COLORS.accent).setDepth(5).setScale(0.15);
    this.tweens.add({
      targets: ring,
      scale: (BOONS.shockRadius * 2) / 120,
      alpha: 0,
      duration: 450,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    this.cameras.main.shake(160, 0.006);
  }

  private heal(amount: number): void {
    this.run.hp = Math.min(this.run.stats.maxHp, this.run.hp + amount);
  }

  // ---------------------------------------------------------------- Camera & ground

  private onResize(): void {
    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    const css = viewportSize();
    const rs = width / css.width;
    const zoom = rs * Phaser.Math.Clamp(Math.min(css.width, css.height) / 560, 0.55, 1.6);
    this.cameras.main.setZoom(zoom);
    this.viewW = width / zoom;
    this.viewH = height / zoom;
    this.enemies.viewDiag = Math.hypot(this.viewW, this.viewH);
    this.enemies.viewW = this.viewW;
    this.enemies.viewH = this.viewH;
    this.ground.setSize(this.viewW + GROUND_TILE * 2, this.viewH + GROUND_TILE * 2);
    this.patches?.setSize(this.viewW + GROUND_TILE * 2, this.viewH + GROUND_TILE * 2);
    this.lighting.resize(this.viewW, this.viewH);
  }

  /** Keeps the tiled ground under the camera, snapped to the tile grid. */
  private updateGround(): void {
    const x = Math.floor((this.player.x - this.viewW / 2) / GROUND_TILE) * GROUND_TILE - GROUND_TILE;
    const y = Math.floor((this.player.y - this.viewH / 2) / GROUND_TILE) * GROUND_TILE - GROUND_TILE;
    this.ground.setPosition(x, y);
    // The patches are scaled, so their texture is shifted to stay fixed in the world while the sprite follows.
    this.patches?.setPosition(x, y).setTilePosition(x / GROUND_PATCHES.scale, y / GROUND_PATCHES.scale);
    this.decor?.update(this.player.x, this.player.y, this.viewW, this.viewH);
  }

  // ---------------------------------------------------------------- Events from the systems

  /** `landing`: the hit of a leap that came down on the player; otherwise plain touching. */
  private onPlayerTouched(e: Enemy, landing = false): void {
    if (
      !e.active ||
      (e.airborne && !landing) ||
      e.devPinned || // DEV: arena dummies never hurt
      !this.run.alive ||
      this.devGodMode() ||
      this.devInvincible() ||
      !this.player.tryTakeHit()
    )
      return; // DEV: god mode, invincible
    if (Math.random() < this.run.stats.dodge) {
      this.numbers.show(this.player.x, this.player.y - 22, 'dodge', '#93c5fd', true);
      return;
    }
    this.herbs.interrupt();
    // A hit throws a burning feather back (it does not break it off; moving does).
    if (this.featherSince !== null)
      this.featherSince = featherAfterHit(this.featherSince, this.clock, FEATHER_FLIGHT.hitSetbackMs);
    const thorns = this.run.stats.thorns;
    if (thorns > 0) this.enemies.damage(e, thorns, 0, 0, '#a3e635');
    const dmg = damageAfterArmor(e.damage, this.run.stats.armor) * damageTakenMultiplier(this.potions.active);
    this.run.hp -= dmg;
    this.impact.onPlayerHurt();
    this.devRecorder?.damageTaken(dmg); // DEV: expedition stats
    if (this.devArena) this.devArena.taken += dmg; // DEV: arena: damage taken
    this.numbers.show(this.player.x, this.player.y - 22, `-${Math.round(dmg)}`, '#ff6b81', true);
    if (this.run.hp <= 0 && this.secondWinds > 0) {
      this.secondWinds -= 1;
      this.run.hp = this.run.stats.maxHp * BOONS.windHeal;
      this.player.protect(BOONS.windProtectMs);
      this.shockwave();
      this.numbers.show(this.player.x, this.player.y - 34, 'second wind!', '#fde047', true);
      return;
    }
    if (this.run.hp <= 0 && this.devArena) {
      // DEV: in the test arena falling only counts; health fills up again.
      this.devArena.falls += 1;
      this.run.hp = this.run.stats.maxHp;
      this.player.protect(BOONS.windProtectMs);
      this.numbers.show(this.player.x, this.player.y - 34, 'fell!', '#f87171', true);
      return;
    }
    if (this.run.hp <= 0) {
      this.run.hp = 0;
      this.endRun('fallen');
    }
  }

  private onEnemyKilled(e: Enemy): void {
    this.run.kills += 1;
    this.impact.onKill(e);
    this.devMeter?.kill(this.clock); // DEV: damage meter
    this.devRecorder?.kill(); // DEV: expedition stats
    if (Math.random() < BALANCE.healDropChance) this.pickups.drop(e.x, e.y, 'heal', BALANCE.healAmount);
    else this.pickups.drop(e.x, e.y, 'xp', e.def.xp * (e.elite ? ELITE.xp : 1) * this.run.stats.xpGain);
    if (this.run.stats.bloodthirst > 0) this.heal(this.run.stats.bloodthirst);
    // Any enemy may leave a treasure chest (elites much more often) or a few embers.
    // Ordinary enemies leave at most one chest per `CHEST.minGapSec`, however much Fortune you stack.
    const chestReady = e.elite || this.run.time - this.lastChestDropAt >= CHEST.minGapSec;
    if (chestReady && dropsChest(e.elite, Math.random, this.run.stats.fortune)) {
      this.lastChestDropAt = this.run.time;
      this.pickups.drop(e.x, e.y + 10, 'chest', 0);
      this.events.emit('chestdrop');
      this.devRecorder?.chest(); // DEV: expedition stats
    }
    const embersMul = this.run.segment.reward === 'embers' ? REWARDS.embersDropMul : 1;
    if (Math.random() < EMBERS.dropChance * embersMul)
      this.pickups.drop(e.x + 8, e.y - 6, 'embers', embersPerDrop(this.ring));
  }

  private onPickup(p: Pickup): void {
    if (p.kind === 'chest') {
      const reward = rollChest(this.run.loadout, this.ring, Math.random);
      // A level-up menu comes first; the chest opens right after it.
      if (this.levelUpOpen) this.pendingChests.push(reward);
      else this.openChest(reward);
      return;
    }
    if (p.kind === 'embers') {
      const embers = this.gainEmbers(p.value);
      this.impact.sound.play('embers');
      this.numbers.show(this.player.x, this.player.y - 26, `+${embersText(embers)}`, '#fdba74', true);
      return;
    }
    if (p.kind === 'heal') {
      this.heal(p.value);
      this.impact.sound.play('heal');
      this.numbers.show(this.player.x, this.player.y - 24, `+${p.value}`, '#4ade80', true);
      return;
    }
    this.impact.onGem();
    const r = addXp({ level: this.run.level, xp: this.run.xp }, p.value);
    this.run.level = r.level;
    this.run.xp = r.xp;
    for (let i = 0; i < r.levelsGained; i++)
      this.devRecorder?.levelUp(r.level - r.levelsGained + 1 + i, this.run.time); // DEV: expedition stats
    if (r.levelsGained > 0) {
      this.impact.sound.play('level-up');
      this.pendingLevelUps += r.levelsGained;
      if (!this.levelUpOpen) this.openLevelUp();
    }
  }

  private openChest(reward: ChestReward): void {
    this.chestOpen = true;
    this.impact.sound.play('chest');
    this.controls.reset();
    this.scene.pause();
    this.events.emit('chest', reward);
  }

  private openLevelUp(): void {
    this.levelUpOpen = true;
    this.controls.reset();
    this.scene.pause();
    this.emitLevelUp();
  }

  /**
   * Shows the menu for the next pending level. At modifier levels (config/modifiers.ts) it offers
   * modifiers of the main weapon instead of the usual cards, while there are any left.
   */
  private emitLevelUp(): void {
    const level = this.run.level - this.pendingLevelUps + 1;
    if (isModifierLevel(level)) {
      const mods = rollModifierOptions(this.run.loadout, Math.random);
      if (mods.length > 0) {
        const options: UpgradeOption[] = mods.map((id) => ({ kind: 'modifier', id }));
        this.events.emit('levelup', options, level, 'Weapon modifier');
        return;
      }
    }
    const options = rollUpgradeOptions(this.run.loadout, Math.random, 3, true, this.mainMisses);
    // Count level-ups without a main weapon card, so it cannot stay away for long.
    if (mainWeaponCanGrow(this.run.loadout)) {
      this.mainMisses = offersMainWeapon(options, this.run.loadout) ? 0 : this.mainMisses + 1;
    }
    this.events.emit('levelup', options, level);
  }

  /**
   * The goal is reached: first the hex's reward (config/rewards.ts), then the fight ends. A chest or a rare
   * card opens its menu first; the fight ends when it is closed.
   */
  private reachGoal(): void {
    if (this.levelUpOpen || this.chestOpen) return; // a menu that is open comes first
    if (this.rewardGiven) {
      this.endRun('cleared');
      return;
    }
    this.rewardGiven = true;
    const { x, y } = this.player;
    switch (this.run.segment.reward) {
      case 'chest':
        this.endAfterMenu = true;
        this.openChest(rollChest(this.run.loadout, this.ring, Math.random));
        return;
      case 'card':
        this.endAfterMenu = true;
        this.levelUpOpen = true;
        this.pendingLevelUps += 1;
        this.controls.reset();
        this.scene.pause();
        this.events.emit(
          'levelup',
          rollRareOptions(this.run.loadout, Math.random, REWARDS.cardChoices),
          this.run.level,
          'Reward: a rare card',
        );
        return;
      case 'heal':
        this.run.hp = this.run.stats.maxHp;
        this.numbers.show(x, y - 26, 'full health', '#4ade80', true);
        break;
      case 'embers': {
        const embers = this.gainEmbers(embersPerDrop(this.ring) * REWARDS.embersBonusDrops);
        this.numbers.show(x, y - 26, `+${embersText(embers)}`, '#fdba74', true);
        break;
      }
      default:
        break;
    }
    this.endRun('cleared');
  }

  /** After the reward's menu: the fight ends instead of going on. Returns true when it did. */
  private endIfRewardDone(): boolean {
    if (!this.endAfterMenu) return false;
    this.endAfterMenu = false;
    this.controls.reset();
    this.scene.resume();
    this.endRun('cleared');
    return true;
  }

  /** Ends the segment, either cleared or fallen, and reports the result to the HUD. */
  private endRun(outcome: RunOutcome): void {
    if (!this.run.alive) return;
    if (this.devArena) {
      // DEV: giving up in the test arena goes home; nothing is saved.
      this.devLeaveArena();
      return;
    }
    this.run.alive = false;
    this.run.outcome = outcome;
    // A feather that was still burning goes out with the fight (it stays in the bag unless it burnt).
    if (outcome !== 'fled') this.cancelFeather();
    this.player.stop();
    this.physics.pause();

    const storage = safeStorage();
    const before = loadSave(storage);
    const time = Math.floor(this.run.time);
    const save = recordRun(before, {
      time,
      kills: this.run.kills,
      level: this.run.level,
      cleared: outcome === 'cleared',
    });
    let finalSave: SaveData = save;
    let report: FightReport | null = null;
    if (this.hexKey) {
      const build: ExpeditionBuild = {
        level: this.run.level,
        xp: this.run.xp,
        hp: Math.max(1, this.run.hp),
        loadout: this.run.loadout,
      };
      const result = finishFight(
        save,
        seasonWorld(),
        parseHexKey(this.hexKey),
        outcome,
        build,
        this.herbs.loot,
        this.run.embers,
      );
      finalSave = result.save;
      report = result.report;
    }
    // Embers count at once, whatever the outcome: they go straight into the stash.
    finalSave = bankEmbers(finalSave, this.run.embers);
    // Potions not drunk stay in the belt, whatever the outcome.
    finalSave = { ...finalSave, belt: this.potions.remaining };
    writeSave(storage, finalSave);
    this.devRecordFight(outcome, time, before.mainWeapon); // DEV: expedition stats

    const info: RunEndInfo = {
      outcome,
      hexKey: this.hexKey,
      segment: this.run.segment,
      time,
      level: this.run.level,
      kills: this.run.kills,
      embers: this.run.embers,
      expeditionEmbers: this.expeditionEmbersBefore + this.run.embers,
      herbsGathered: this.herbs.gatheredCount,
      herbsTotal: this.herbs.totalCount,
      save: finalSave,
      report,
      lostBuild:
        report?.outcome === 'fallen'
          ? {
              level: this.run.level,
              ...summarizeBuild(this.run.loadout),
              areas: before.world.expedition?.areasCleared ?? 0,
              stats: this.run.stats,
            }
          : null,
      newBestTime: time > before.bestTime,
    };
    this.endInfo = info;
    this.controls.reset();
    if (outcome === 'fled') {
      this.flyHome(before, finalSave);
      return;
    }
    if (outcome === 'fallen') {
      // The result is saved already; he falls, the lantern goes out, then the result screen opens.
      this.player.showDefeated();
      this.dyingSince = this.time.now;
      this.events.emit('dying', DEATH.hudFadeMs);
      return;
    }
    this.events.emit('runend', info);
  }

  /** The lantern burns down after a fall; when it is dark, the result screen opens. */
  private updateDeath(): void {
    if (this.dyingSince === null) return;
    const elapsed = this.time.now - this.dyingSince;
    const f = deathFrame(elapsed / DEATH.fadeMs, this.time.now);
    // The flame flickers; the light circle around him follows the smooth envelope, so it never jumps.
    this.lantern.dim(f.light);
    this.lighting.setFade(f.envelope, f.black);
    if (elapsed < DEATH.fadeMs + DEATH.holdMs || !this.endInfo) return;
    this.dyingSince = null;
    this.events.emit('runend', this.endInfo);
  }

  /** A tap skips the fade (not at once, so a button pressed in panic does not). */
  skipDeathFade(): void {
    if (this.dyingSince === null || this.time.now - this.dyingSince < DEATH.skipAfterMs) return;
    this.dyingSince = this.time.now - DEATH.fadeMs - DEATH.holdMs;
  }
}
