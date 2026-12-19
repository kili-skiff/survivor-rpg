"""Builds the game's sound effects: recorded impacts layered with our own noise, tones and a small room.

Usage: python3 scripts/sfx/build_sfx.py

A first set meant to be replaced by better ones later. The mood is dark and heavy (see docs/beta.md, Darkest
Dungeon): dull thuds, flesh, wood and iron, no bright chimes. Recorded layers come from Kenney's "Impact Sounds"
and "RPG Audio" (CC0, by Kenney Vleugels, kenney.nl), copied into scripts/sfx/sources/; everything else is made
here, and every sound gets a touch of reverb so it sits in a space.

Output (read by BootScene through config/sounds.ts):
  public/assets/sfx/<name>.ogg   Ogg Vorbis, for most browsers
  public/assets/sfx/<name>.mp3   MP3, the fallback for Safari
To use other sounds, put files with the same names there (or change the file names in config/sounds.ts).
Needs numpy and ffmpeg (with libvorbis and libmp3lame).
"""

import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parents[2] / "public" / "assets" / "sfx"
SOURCES = Path(__file__).resolve().parent / "sources"
SR = 44100
rng = np.random.default_rng(7)


# ---------------------------------------------------------------- building blocks


def t_of(dur: float) -> np.ndarray:
    return np.arange(int(dur * SR)) / SR


def noise(dur: float) -> np.ndarray:
    return rng.uniform(-1, 1, int(dur * SR))


def env(dur: float, attack: float, decay: float, curve: float = 1.0) -> np.ndarray:
    """A fast rise over `attack` seconds, then an exponential fall with time constant `decay`."""
    t = t_of(dur)
    rise = np.clip(t / max(attack, 1e-4), 0, 1)
    fall = np.exp(-np.maximum(0, t - attack) / decay)
    return rise * fall**curve


def sweep(dur: float, f0: float, f1: float, shape: float = 1.0) -> np.ndarray:
    """A sine whose frequency glides exponentially from f0 to f1."""
    t = t_of(dur)
    k = (t / dur) ** shape
    f = f0 * (f1 / f0) ** k
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def bell(dur: float, f: float, decay: float, partials=((1, 1), (2.76, 0.45), (5.4, 0.22), (8.93, 0.1))) -> np.ndarray:
    """An inharmonic bell or glass tone; higher partials fade faster."""
    t = t_of(dur)
    out = np.zeros_like(t)
    for ratio, amp in partials:
        out += amp * np.sin(2 * np.pi * f * ratio * t + rng.uniform(0, 6)) * np.exp(-t / (decay / ratio**0.6))
    return out * np.clip(t / 0.002, 0, 1)


def biquad(x: np.ndarray, kind: str, f, q: float = 0.7) -> np.ndarray:
    """RBJ biquad (lowpass, highpass, bandpass); `f` may be a number or an array (a moving filter)."""
    n = len(x)
    fa = np.broadcast_to(np.asarray(f, dtype=float), (n,))
    y = np.zeros(n)
    x1 = x2 = y1 = y2 = 0.0
    step = 32  # coefficients are recomputed every few samples: fast enough and smooth enough
    for start in range(0, n, step):
        w = 2 * np.pi * min(fa[start], SR * 0.45) / SR
        cw, sw = np.cos(w), np.sin(w)
        alpha = sw / (2 * q)
        if kind == "lp":
            b0, b1, b2 = (1 - cw) / 2, 1 - cw, (1 - cw) / 2
        elif kind == "hp":
            b0, b1, b2 = (1 + cw) / 2, -(1 + cw), (1 + cw) / 2
        else:  # band pass, 0 dB peak
            b0, b1, b2 = alpha, 0.0, -alpha
        a0, a1, a2 = 1 + alpha, -2 * cw, 1 - alpha
        b0, b1, b2, a1, a2 = b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0
        for i in range(start, min(start + step, n)):
            xi = x[i]
            yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
            x2, x1, y2, y1 = x1, xi, y1, yi
            y[i] = yi
    return y


def room(x: np.ndarray, mix: float, size: float = 1.0, tail: float = 0.35) -> np.ndarray:
    """A small Schroeder reverb: four combs in parallel, two allpasses in a row."""
    pad = np.concatenate([x, np.zeros(int(tail * SR))])
    wet = np.zeros_like(pad)
    for ms, g in ((29.7, 0.77), (37.1, 0.75), (41.1, 0.73), (43.7, 0.71)):
        d = int(ms * size * SR / 1000)
        buf = pad.copy()
        for i in range(d, len(buf)):
            buf[i] += g * buf[i - d]
        wet += buf
    for ms, g in ((5.0, 0.7), (1.7, 0.7)):
        d = int(ms * SR / 1000)
        out = np.zeros_like(wet)
        for i in range(len(wet)):
            xd = wet[i - d] if i >= d else 0.0
            yd = out[i - d] if i >= d else 0.0
            out[i] = -g * wet[i] + xd + g * yd
        wet = out
    wet = biquad(wet, "lp", 5000)
    wet *= np.max(np.abs(x)) / (np.max(np.abs(wet)) + 1e-9)
    return (1 - mix) * pad + mix * wet


def mix(*layers: np.ndarray) -> np.ndarray:
    n = max(len(l) for l in layers)
    out = np.zeros(n)
    for l in layers:
        out[: len(l)] += l
    return out


def delay(x: np.ndarray, sec: float) -> np.ndarray:
    return np.concatenate([np.zeros(int(sec * SR)), x])


def finish(x: np.ndarray, drive: float = 1.0, peak: float = 0.89) -> np.ndarray:
    """Gentle saturation, trimmed silence, a short fade out and a normalised peak."""
    x = np.tanh(x * drive) / np.tanh(drive) if drive != 1.0 else x
    x = x - np.mean(x)
    loud = np.nonzero(np.abs(x) > 1e-3 * np.max(np.abs(x)))[0]
    x = x[: loud[-1] + 1] if len(loud) else x
    fade = min(len(x), int(0.008 * SR))
    x[-fade:] *= np.linspace(1, 0, fade)
    return x / (np.max(np.abs(x)) + 1e-9) * peak


# ---------------------------------------------------------------- recorded sources (CC0, see sources/)


def load(name: str) -> np.ndarray:
    """A recording from scripts/sfx/sources/, as mono floats at SR, with its leading silence cut."""
    raw = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", str(SOURCES / f"{name}.ogg"), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    x = np.frombuffer(raw, dtype="<i2").astype(float) / 32768
    loud = np.nonzero(np.abs(x) > 0.02 * np.max(np.abs(x)))[0]
    return x[max(0, loud[0] - 40) :] / (np.max(np.abs(x)) + 1e-9) if len(loud) else x


def pitch(x: np.ndarray, rate: float) -> np.ndarray:
    """Plays `x` faster (rate > 1, higher) or slower (rate < 1, deeper and longer)."""
    idx = np.arange(0, len(x) - 1, rate)
    return np.interp(idx, np.arange(len(x)), x)


def cut(x: np.ndarray, dur: float, fade: float = 0.03) -> np.ndarray:
    """The first `dur` seconds of `x`, faded out at the end."""
    y = x[: int(dur * SR)].copy()
    f = min(len(y), int(fade * SR))
    y[-f:] *= np.linspace(1, 0, f)
    return y


# ---------------------------------------------------------------- the sounds
# Dark and heavy, like the world: dull thuds, flesh and wood, iron; no bright chimes or bleeps.


def hit_bolt():
    """An arcane bolt landing: a dull, dark thump with a short hiss of burnt air."""
    body = pitch(load("impact_soft_medium_000"), 0.72) * 0.9
    thrum = sweep(0.14, 240, 70, 0.6) * env(0.14, 0.001, 0.04) * 0.7
    hiss = biquad(noise(0.08), "bp", 1100, 0.9) * env(0.08, 0.001, 0.02) * 0.35
    return finish(room(mix(body, thrum, hiss), 0.1, 0.7, 0.15), 1.4)


def hit_boomerang():
    """A heavy wooden blade striking: a hard knock of wood."""
    knock = pitch(load("impact_wood_heavy_000"), 0.82)
    punch = pitch(load("impact_punch_medium_001"), 0.9) * 0.45
    return finish(room(mix(cut(knock, 0.22), cut(punch, 0.18)), 0.08, 0.6, 0.12), 1.3)


def hit_blades():
    """A blade cutting through: a short, dry slice."""
    slice_ = cut(pitch(load("knife_slice_2"), 1.05), 0.2, 0.06)
    thud = pitch(load("impact_soft_medium_001"), 0.8) * 0.35
    return finish(room(mix(slice_, thud), 0.08, 0.5, 0.1), 1.2)


def hit_aura():
    """Embers biting: a low, smouldering crackle."""
    n = 0.12
    pops = np.zeros(int(n * SR))
    for _ in range(7):
        i = rng.integers(0, int(0.07 * SR))
        pops[i] += rng.uniform(0.5, 1) * rng.choice([-1, 1])
    crackle = biquad(pops, "bp", 1300, 1.2) * 6
    hiss = biquad(noise(n), "lp", 900) * env(n, 0.005, 0.03) * 0.5
    return finish(mix(crackle, hiss) * env(n, 0.001, 0.05), 1.5)


def hit_chain():
    """Lightning striking flesh: a dark, gritty crack with a short buzz."""
    n = 0.2
    t = t_of(n)
    f = 70 * (1 + 0.15 * rng.standard_normal(len(t)).cumsum() / np.sqrt(np.arange(1, len(t) + 1)))
    saw = 2 * ((np.cumsum(f) / SR) % 1) - 1
    flicker = (rng.uniform(0, 1, len(t) // 220 + 1) > 0.35).repeat(220)[: len(t)]
    arc = biquad(saw * noise(n), "bp", 1400, 0.8) * flicker * env(n, 0.001, 0.05) * 2.5
    crack = biquad(noise(0.03), "bp", 2200, 0.7) * env(0.03, 0.0003, 0.006) * 1.2
    thump = sweep(0.1, 160, 60) * env(0.1, 0.001, 0.03) * 0.6
    return finish(room(mix(arc, crack, thump), 0.12, 0.6, 0.15), 2.0)


def hit_burst():
    """A small blast: a deep thump and a short roar of noise."""
    n = 0.35
    roar = biquad(noise(n), "lp", np.geomspace(1800, 200, int(n * SR))) * env(n, 0.002, 0.08) * 1.4
    thump = sweep(0.22, 110, 38) * env(0.22, 0.001, 0.08)
    punch = pitch(load("impact_punch_heavy_001"), 0.6) * 0.6
    return finish(room(mix(roar, thump, cut(punch, 0.3)), 0.15, 0.8, 0.25), 1.6)


def kill():
    """A creature going down: a heavy, wet blow into flesh."""
    blow = pitch(load("impact_punch_heavy_000"), 0.78)
    wet = pitch(load("impact_soft_heavy_001"), 0.85) * 0.6
    low = sweep(0.16, 120, 45) * env(0.16, 0.001, 0.05) * 0.5
    return finish(room(mix(cut(blow, 0.32), cut(wet, 0.3), low), 0.1, 0.7, 0.15), 1.4)


def kill_elite():
    """A big one going down: a crushing blow, a deep boom and a dark, rumbling tail."""
    blow = pitch(load("impact_punch_heavy_002"), 0.55) * 1.1
    boom = sweep(0.7, 75, 28, 0.7) * env(0.7, 0.002, 0.22) * 1.1
    roar = biquad(noise(0.9), "lp", np.geomspace(1500, 120, int(0.9 * SR))) * env(0.9, 0.004, 0.22) * 1.1
    sub = np.sin(2 * np.pi * 41 * t_of(1.0)) * env(1.0, 0.01, 0.35) * 0.4
    return finish(room(mix(blow, boom, roar, sub), 0.25, 1.3, 0.6), 1.8)


def crit():
    """A critical hit: iron biting deep, a dark clang on a heavy blow."""
    clang = pitch(load("impact_metal_heavy_000"), 0.68) * 0.7
    blow = pitch(load("impact_punch_medium_000"), 0.8)
    return finish(room(mix(cut(clang, 0.35), cut(blow, 0.25)), 0.15, 0.8, 0.2), 1.4)


def player_hurt():
    """The watchman is hit: a hard blow to the body and the thud of leather."""
    blow = pitch(load("impact_punch_heavy_001"), 0.85)
    leather = pitch(load("drop_leather"), 0.8) * 0.5
    low = sweep(0.2, 110, 45) * env(0.2, 0.001, 0.06) * 0.6
    return finish(room(mix(cut(blow, 0.35), cut(leather, 0.3), low), 0.12, 0.7, 0.2), 1.6)


def saw_chord(dur: float, freqs, detune: float = 0.004) -> np.ndarray:
    """A soft chord of slightly detuned saw waves, for swells and drones."""
    t = t_of(dur)
    out = np.zeros_like(t)
    for f in freqs:
        for d in (-detune, 0, detune):
            out += 2 * ((t * f * (1 + d) + rng.uniform(0, 1)) % 1) - 1
    return out / (3 * len(freqs))


def level_up():
    """Power rising: a dark minor chord that swells open, on a deep boom."""
    n = 1.4
    chord = saw_chord(n, [110.0, 130.8, 164.8, 220.0])
    swell = biquad(chord, "lp", np.geomspace(250, 2600, int(n * SR)), 0.9)
    shape = np.clip(t_of(n) / 0.45, 0, 1) ** 1.5 * np.exp(-np.maximum(0, t_of(n) - 0.55) / 0.35)
    boom = sweep(0.6, 80, 35, 0.7) * env(0.6, 0.002, 0.2) * 0.8
    air = biquad(noise(n), "bp", np.geomspace(400, 3000, int(n * SR)), 0.8) * shape * 0.25
    return finish(room(mix(swell * shape * 1.4, boom, air), 0.3, 1.3, 0.7), 1.3)


def gem():
    """Picking up experience: a tiny, soft ember pop, felt more than heard."""
    pop = biquad(noise(0.05), "bp", 1100, 1.5) * env(0.05, 0.0005, 0.008) * 1.5
    tone = np.sin(2 * np.pi * 520 * t_of(0.07)) * env(0.07, 0.001, 0.018) * 0.5
    return finish(room(mix(pop, tone), 0.08, 0.4, 0.06))


def embers():
    """Embers caught: a handful of coins clinking in a pouch."""
    return finish(room(cut(pitch(load("handle_coins_2"), 0.9), 0.35, 0.08), 0.1, 0.6, 0.12))


def heal():
    """Health back: a warm, low breath of light."""
    n = 0.7
    t = t_of(n)
    warm = (np.sin(2 * np.pi * 196 * t) + 0.6 * np.sin(2 * np.pi * 293.7 * t) + 0.3 * np.sin(2 * np.pi * 392 * t))
    shape = np.clip(t / 0.18, 0, 1) * np.exp(-np.maximum(0, t - 0.2) / 0.18)
    breath = biquad(biquad(noise(n), "lp", 900), "bp", 600, 0.7) * shape * 0.3
    return finish(room(mix(biquad(warm, "lp", 1200) * shape, breath), 0.3, 1.0, 0.4))


def chest():
    """A chest opens: an iron latch, a creaking lid, coins shifting inside."""
    latch = pitch(load("metal_latch"), 0.85)
    creak = delay(pitch(load("creak_1"), 0.8) * 0.8, 0.12)
    coins = delay(pitch(load("handle_coins"), 0.9) * 0.6, 0.45)
    thud = delay(sweep(0.25, 110, 45) * env(0.25, 0.002, 0.08) * 0.5, 0.05)
    return finish(room(mix(latch, creak, cut(coins, 0.7, 0.2), thud), 0.2, 1.0, 0.4))


def dash():
    """Shadow Dash: a cloak snapping through the air."""
    cloak = pitch(load("cloth_1"), 1.15)
    n = 0.24
    centre = np.concatenate(
        [np.geomspace(300, 1400, int(0.1 * SR)), np.geomspace(1400, 400, int(n * SR) - int(0.1 * SR))]
    )
    whoosh = biquad(noise(n), "bp", centre, 1.5) * env(n, 0.06, 0.06) * 0.8
    return finish(room(mix(cut(cloak, 0.4, 0.1), whoosh), 0.1, 0.6, 0.12))


def nova():
    """Frost Nova: ice cracking, a cold blast outwards and a low rumble."""
    crack = biquad(noise(0.05), "bp", 1800, 0.8) * env(0.05, 0.0005, 0.01) * 1.3
    n = 0.5
    blast = biquad(noise(n), "bp", np.geomspace(500, 2200, int(n * SR)), 1.0) * env(n, 0.01, 0.13) * 1.1
    shards = mix(*[delay(bell(0.4, rng.uniform(1600, 2800), 0.06) * 0.08, rng.uniform(0, 0.2)) for _ in range(5)])
    thud = pitch(load("impact_soft_heavy_000"), 0.6) * 0.7
    return finish(room(mix(crack, blast, shards, cut(thud, 0.5)), 0.3, 1.2, 0.5), 1.4)


SOUNDS = {
    "hit-bolt": hit_bolt,
    "hit-boomerang": hit_boomerang,
    "hit-blades": hit_blades,
    "hit-aura": hit_aura,
    "hit-chain": hit_chain,
    "hit-burst": hit_burst,
    "kill": kill,
    "kill-elite": kill_elite,
    "crit": crit,
    "player-hurt": player_hurt,
    "level-up": level_up,
    "gem": gem,
    "embers": embers,
    "heal": heal,
    "chest": chest,
    "dash": dash,
    "nova": nova,
}


def write_wav(path: Path, x: np.ndarray) -> None:
    data = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, build in SOUNDS.items():
            wav = Path(tmp) / f"{name}.wav"
            sound = build()
            write_wav(wav, sound)
            for ext, codec in (("ogg", ["-c:a", "libvorbis", "-q:a", "5"]), ("mp3", ["-c:a", "libmp3lame", "-b:a", "112k"])):
                subprocess.run(
                    ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), *codec, str(OUT / f"{name}.{ext}")],
                    check=True,
                )
            print(f"{name}: {len(sound) / SR:.2f} s")


if __name__ == "__main__":
    main()
