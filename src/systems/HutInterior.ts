import * as Phaser from 'phaser';
import { HUT_ROOM } from '../config/events';
import { HUT_TEXTURES } from '../config/ground';
import { hutRoom, type HutRoom, type Point } from '../logic/hutRoom';
import type { LightSource } from './LightingSystem';

/** Darkness around the room, over the fight ground (which goes on under it) */
const OUTSIDE_COLOR = 0x050408;
const CANDLE_LIGHT = { radius: 120, color: 0xffb04a, strength: 0.32 };

/**
 * The inside of the abandoned hut (event hexes): a small room far off in the same fight area, with a plank
 * floor, timber walls you cannot pass, a closed door behind you, and a chest by a candle in a back corner.
 * Where things go comes from `logic/hutRoom.ts`; what happens in it is up to the scene.
 */
export class HutInterior {
  readonly room: HutRoom;
  private readonly scene: Phaser.Scene;
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly walls: Phaser.Physics.Arcade.StaticGroup;
  private readonly chest: Phaser.GameObjects.Image;
  private readonly door: Phaser.GameObjects.Graphics;
  private chestOpen = false;

  constructor(scene: Phaser.Scene, cx: number, cy: number, side: 'left' | 'right') {
    this.scene = scene;
    const room = hutRoom(cx, cy, side);
    this.room = room;
    const f = room.floor;
    const keep = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.objects.push(o);
      return o;
    };

    // Plain dark all around, so the fight ground does not show past the walls.
    keep(scene.add.rectangle(cx, cy, 6000, 6000, OUTSIDE_COLOR).setDepth(-8));
    keep(scene.add.tileSprite(f.x, f.y, f.w, f.h, HUT_TEXTURES.floor.key).setOrigin(0, 0).setDepth(-7));
    // Shade along the walls: the floor is darker where the walls meet it.
    const shade = keep(scene.add.graphics().setDepth(-6.9));
    for (let i = 0; i < 6; i++) {
      const a = 0.09 * (1 - i / 6);
      shade.fillStyle(0x000000, a);
      shade.fillRect(f.x, f.y + i * 4, f.w, 4);
      shade.fillRect(f.x + i * 3, f.y, 3, f.h);
      shade.fillRect(f.x + f.w - (i + 1) * 3, f.y, 3, f.h);
    }
    const [back, left, right, front] = room.walls;
    keep(
      scene.add
        .tileSprite(back.x, back.y, back.w, back.h, HUT_TEXTURES.wall.key)
        .setOrigin(0, 0)
        .setDepth(-6),
    );
    for (const w of [left, right, front]) {
      keep(scene.add.tileSprite(w.x, w.y, w.w, w.h, HUT_TEXTURES.beam.key).setOrigin(0, 0).setDepth(-6));
    }
    // Rims on the wall tops, so the walls read as walls.
    const rims = keep(scene.add.graphics().setDepth(-5.9));
    rims.lineStyle(2, 0x4a382a, 1);
    rims.strokeRect(left.x, back.y, front.x + front.w - left.x, front.y + front.h - back.y);
    rims.strokeRect(f.x, f.y, f.w, f.h);

    // The door you came in by, shut, in the front wall.
    this.door = keep(scene.add.graphics().setDepth(-5.8));
    this.drawDoor(0);

    this.chest = keep(scene.add.image(room.chest.x, room.chest.y, 'chest-big').setDepth(1.4).setScale(0.2));
    keep(scene.add.image(room.candle.x, room.candle.y, 'hut-candle').setOrigin(0.5, 0.9).setDepth(1.4));

    // Walls you cannot walk through, for the player and enemies alike.
    this.walls = scene.physics.add.staticGroup();
    for (const w of room.walls) {
      const zone = scene.add.zone(w.x + w.w / 2, w.y + w.h / 2, w.w, w.h);
      this.walls.add(zone);
      this.objects.push(zone);
    }
  }

  /** Lets `target` (the player sprite, the enemy group) bump into the walls. */
  collide(target: Phaser.Types.Physics.Arcade.ArcadeColliderType): void {
    this.scene.physics.add.collider(target, this.walls);
  }

  /** Whether (x, y) is close enough to the chest to open it, while it is still shut. */
  atChest(p: Point): boolean {
    return (
      !this.chestOpen && Math.hypot(p.x - this.room.chest.x, p.y - this.room.chest.y) <= HUT_ROOM.chestReach
    );
  }

  /** The chest stands open. */
  openChest(): void {
    this.chestOpen = true;
    this.chest.setTexture('chest-big-open');
  }

  /** The door slams shut: it shakes in its frame. */
  slamDoor(): void {
    this.scene.tweens.addCounter({
      from: 1,
      to: 0,
      duration: 500,
      onUpdate: (t) => this.drawDoor((t.getValue() ?? 0) * Math.sin(this.scene.time.now / 18) * 3),
    });
  }

  /** The candle's light by the chest. */
  light(): LightSource {
    const flicker = 0.92 + 0.08 * Math.sin(this.scene.time.now / 110);
    return {
      x: this.room.candle.x,
      y: this.room.candle.y - 10,
      radius: CANDLE_LIGHT.radius * flicker,
      color: CANDLE_LIGHT.color,
      strength: CANDLE_LIGHT.strength * flicker,
      soft: true,
    };
  }

  private drawDoor(shakeX: number): void {
    const g = this.door;
    const { x, y } = this.room.door;
    const w = 44;
    const h = HUT_ROOM.wall + 6;
    g.clear();
    g.fillStyle(0x1a120c).fillRect(x - w / 2 - 3, y - h / 2 - 2, w + 6, h + 4);
    g.fillStyle(0x4a3424).fillRect(x - w / 2 + shakeX, y - h / 2, w, h);
    g.fillStyle(0x3a281b);
    for (let i = 1; i < 4; i++) g.fillRect(x - w / 2 + (i * w) / 4 - 1 + shakeX, y - h / 2, 2, h);
    g.fillStyle(0x57534e).fillRect(x - w / 2 + shakeX, y - 2, w, 3);
  }
}
