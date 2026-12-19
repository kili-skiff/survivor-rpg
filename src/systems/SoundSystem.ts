import * as Phaser from 'phaser';
import { SFX_PATH, SOUNDS, type SoundId } from '../config/sounds';
import { SoundGate, jitteredRate, soundVolume } from '../logic/impact';

/** The cache key of a sound's audio */
export function soundKey(id: SoundId): string {
  return `sfx-${SOUNDS[id].file}`;
}

/** Queues every sound file for loading (BootScene). Missing files are skipped: the game stays silent. */
export function loadSounds(load: Phaser.Loader.LoaderPlugin): void {
  for (const id of Object.keys(SOUNDS) as SoundId[]) {
    const file = SOUNDS[id].file;
    load.audio(soundKey(id), [`${SFX_PATH}${file}.ogg`, `${SFX_PATH}${file}.mp3`]);
  }
}

/**
 * Plays sound effects by name. The rest of the game only says what happened ('kill', 'gem'); which file
 * plays, how loud and how often lives in config/sounds.ts. Every sound has a few voices made up front, so
 * playing creates no objects, and a gate drops starts that come too soon after each other.
 */
export class SoundSystem {
  private readonly voices = new Map<SoundId, Phaser.Sound.BaseSound[]>();
  private readonly gate = new SoundGate();
  private volume: number;

  constructor(
    private readonly scene: Phaser.Scene,
    volume: number,
  ) {
    this.volume = volume;
    for (const id of Object.keys(SOUNDS) as SoundId[]) {
      const key = soundKey(id);
      if (!scene.cache.audio.exists(key)) continue;
      const voices: Phaser.Sound.BaseSound[] = [];
      for (let i = 0; i < SOUNDS[id].maxVoices; i++) voices.push(scene.sound.add(key));
      this.voices.set(id, voices);
    }
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /** The player's volume setting, 0..1 (0 = off). */
  setVolume(volume: number): void {
    this.volume = volume;
  }

  /** Plays a sound; `rate` changes its pitch (1 = as recorded), on top of its own variation. */
  play(id: SoundId, rate = 1): void {
    if (this.volume <= 0) return;
    const voices = this.voices.get(id);
    if (!voices) return;
    const def = SOUNDS[id];
    let free: Phaser.Sound.BaseSound | undefined;
    let playing = 0;
    for (const v of voices) {
      if (v.isPlaying) playing += 1;
      else free ??= v;
    }
    if (!free || !this.gate.tryStart(id, this.scene.time.now, def, playing)) return;
    free.play({
      volume: soundVolume(def.volume, this.volume),
      rate: rate * jitteredRate(def.pitchJitter, Math.random),
    });
  }

  private destroy(): void {
    for (const voices of this.voices.values()) for (const v of voices) v.destroy();
    this.voices.clear();
    this.gate.reset();
  }
}
