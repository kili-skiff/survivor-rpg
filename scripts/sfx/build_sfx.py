"""Generates the game's sound effects from scratch: layered noise, tones, filters and a small room.

Usage: python3 scripts/sfx/build_sfx.py

Our own sounds (no third-party audio), a first set meant to be replaced by better ones later. Each sound is
built from a few layers: a short click or noise transient for the attack, a tone or a filtered noise for the
body, and a touch of reverb so it sits in a space instead of sounding dry and synthetic.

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


# ---------------------------------------------------------------- the sounds


def hit_bolt():
    """An arcane bolt landing: a bright spark and a short falling zap."""
    zap = sweep(0.11, 1900, 420, 0.6) * env(0.11, 0.001, 0.03)
    zap2 = sweep(0.11, 2850, 640, 0.6) * env(0.11, 0.001, 0.02) * 0.3
    spark = biquad(noise(0.04), "bp", 3800, 1.2) * env(0.04, 0.0005, 0.008) * 1.6
    thump = sweep(0.07, 260, 120) * env(0.07, 0.001, 0.025) * 0.5
    return finish(room(mix(zap, zap2, spark, thump), 0.12, 0.6, 0.15), 1.6)


def hit_boomerang():
    """A wooden thwack: a knock with a hollow body."""
    knock = biquad(noise(0.05), "bp", 1300, 2.0) * env(0.05, 0.0005, 0.01) * 2
    body = sweep(0.12, 210, 120) * env(0.12, 0.001, 0.035)
    hollow = biquad(noise(0.1), "bp", 620, 6.0) * env(0.1, 0.001, 0.03) * 3
    return finish(room(mix(knock, body, hollow), 0.1, 0.6, 0.12), 1.8)


def hit_blades():
    """A slash: a fast hiss through a falling filter and a faint metallic ring."""
    n = 0.14
    hiss = biquad(noise(n), "bp", np.geomspace(7000, 2600, int(n * SR)), 1.4) * env(n, 0.003, 0.03) * 1.8
    ring = bell(0.18, 2150, 0.06, ((1, 1), (1.58, 0.6), (2.46, 0.4))) * 0.18
    tick = biquad(noise(0.02), "hp", 4000) * env(0.02, 0.0003, 0.004)
    return finish(room(mix(hiss, ring, tick), 0.1, 0.5, 0.12), 1.4)


def hit_aura():
    """Embers biting: a soft crackle of tiny pops in a warm hiss."""
    n = 0.12
    pops = np.zeros(int(n * SR))
    for _ in range(9):
        i = rng.integers(0, int(0.07 * SR))
        pops[i] += rng.uniform(0.5, 1) * rng.choice([-1, 1])
    crackle = biquad(pops, "bp", 2600, 1.5) * 6
    hiss = biquad(noise(n), "bp", 1800, 0.8) * env(n, 0.005, 0.03) * 0.5
    return finish(mix(crackle, hiss) * env(n, 0.001, 0.05), 1.5)


def hit_chain():
    """An electric crack: a buzzing, flickering arc."""
    n = 0.2
    t = t_of(n)
    f = 95 * (1 + 0.15 * rng.standard_normal(len(t)).cumsum() / np.sqrt(np.arange(1, len(t) + 1)))
    saw = 2 * ((np.cumsum(f) / SR) % 1) - 1
    flicker = (rng.uniform(0, 1, len(t) // 220 + 1) > 0.35).repeat(220)[: len(t)]
    arc = biquad(saw * noise(n), "bp", 2400, 0.9) * flicker * env(n, 0.001, 0.06) * 2.5
    crack = biquad(noise(0.03), "hp", 2500) * env(0.03, 0.0003, 0.006) * 1.5
    return finish(room(mix(arc, crack), 0.12, 0.5, 0.15), 2.0)


def hit_burst():
    """A small blast: a thump and a short roar of noise."""
    n = 0.35
    roar = biquad(noise(n), "lp", np.geomspace(2600, 300, int(n * SR))) * env(n, 0.002, 0.08) * 1.6
    thump = sweep(0.2, 130, 45) * env(0.2, 0.001, 0.07)
    crack = biquad(noise(0.02), "bp", 3000, 1) * env(0.02, 0.0003, 0.005)
    return finish(room(mix(roar, thump, crack), 0.15, 0.8, 0.25), 1.8)


def kill():
    """A creature bursting: a wet pop that falls in pitch, with a short splatter."""
    pop = sweep(0.14, 460, 85, 0.5) * env(0.14, 0.001, 0.045)
    splat = biquad(noise(0.11), "bp", np.geomspace(1500, 500, int(0.11 * SR)), 1.6) * env(0.11, 0.002, 0.03) * 1.4
    tick = biquad(noise(0.015), "hp", 3000) * env(0.015, 0.0003, 0.003) * 0.6
    return finish(room(mix(pop, splat, tick), 0.12, 0.6, 0.15), 2.2)


def kill_elite():
    """A big one going down: a heavy boom, a crumbling roar and a dark ringing tail."""
    n = 0.9
    boom = sweep(0.55, 95, 32, 0.7) * env(0.55, 0.002, 0.18) * 1.2
    roar = biquad(noise(n), "lp", np.geomspace(3500, 180, int(n * SR))) * env(n, 0.004, 0.2) * 1.3
    crack = biquad(noise(0.04), "bp", 2200, 0.8) * env(0.04, 0.0005, 0.01) * 1.5
    tone = bell(1.0, 146, 0.35, ((1, 1), (2.0, 0.4), (2.97, 0.3))) * 0.35
    return finish(room(mix(boom, roar, crack, tone), 0.25, 1.2, 0.6), 2.0)


def crit():
    """A critical hit: a sharp metallic strike on top of a solid thump."""
    ping = bell(0.3, 2600, 0.09, ((1, 1), (1.51, 0.5), (2.32, 0.35))) * 0.55
    snap = biquad(noise(0.03), "hp", 3500) * env(0.03, 0.0003, 0.005) * 1.4
    thump = sweep(0.12, 220, 70) * env(0.12, 0.001, 0.04)
    return finish(room(mix(ping, snap, thump), 0.15, 0.7, 0.2), 1.6)


def player_hurt():
    """The watchman is hit: a dull blow and a short, rough groan of a tone."""
    blow = sweep(0.2, 150, 55) * env(0.2, 0.001, 0.06) * 1.3
    crunch = biquad(noise(0.16), "lp", 1400) * env(0.16, 0.001, 0.04) * 1.2
    groan_t = t_of(0.22)
    groan_f = 210 * (180 / 210) ** (groan_t / 0.22)
    groan = np.sign(np.sin(2 * np.pi * np.cumsum(groan_f) / SR)) * 0.25
    groan = biquad(groan, "lp", 900) * env(0.22, 0.01, 0.07)
    return finish(room(mix(blow, crunch, groan), 0.12, 0.7, 0.2), 2.4)


def level_up():
    """A bright rising arpeggio of bells with a shimmer on top."""
    notes = [523.25, 659.25, 783.99, 1046.5]
    layers = [delay(bell(0.9, f, 0.35) * (0.8 + 0.1 * i), 0.075 * i) for i, f in enumerate(notes)]
    shimmer = delay(biquad(noise(0.7), "bp", 7000, 2) * env(0.7, 0.15, 0.2) * 0.25, 0.2)
    low = sweep(0.5, 130.8, 261.6, 0.3) * env(0.5, 0.02, 0.2) * 0.3
    return finish(room(mix(*layers, shimmer, low), 0.28, 1.1, 0.6))


def gem():
    """Picking up experience: a tiny glassy tick (its pitch rises in the game when gems come quickly)."""
    tone = bell(0.12, 1760, 0.035, ((1, 1), (2.0, 0.35), (3.01, 0.15)))
    tick = biquad(noise(0.01), "hp", 5000) * env(0.01, 0.0002, 0.002) * 0.4
    return finish(room(mix(tone, tick), 0.1, 0.4, 0.08))


def embers():
    """Embers caught: a warm double clink."""
    a = bell(0.25, 1320, 0.07, ((1, 1), (2.4, 0.4), (4.1, 0.15)))
    b = delay(bell(0.25, 1760, 0.07, ((1, 1), (2.4, 0.4), (4.1, 0.15))) * 0.8, 0.06)
    return finish(room(mix(a, b), 0.15, 0.6, 0.15))


def heal():
    """Health back: two soft, rising tones."""
    t = t_of(0.35)
    a = np.sin(2 * np.pi * 587.3 * t) * env(0.35, 0.02, 0.1)
    b = delay(np.sin(2 * np.pi * 880 * t) * env(0.35, 0.02, 0.12), 0.08)
    return finish(room(mix(a, b, 0.3 * delay(np.sin(2 * np.pi * 1760 * t) * env(0.35, 0.02, 0.06), 0.08)), 0.25, 0.9, 0.3))


def chest():
    """A chest opens: a heavy creak and thud, then a sparkle of falling bells."""
    thud = sweep(0.25, 120, 50) * env(0.25, 0.002, 0.08)
    creak_t = t_of(0.2)
    creak = biquad(np.sign(np.sin(2 * np.pi * np.cumsum(70 + 40 * creak_t / 0.2) / SR)), "bp", 900, 3) * env(0.2, 0.03, 0.08) * 0.8
    sparkle = [
        delay(bell(0.6, f, 0.22) * 0.5, 0.18 + 0.055 * i)
        for i, f in enumerate([2093, 1760, 2349, 1975, 2637, 2217])
    ]
    return finish(room(mix(thud, creak, *sparkle), 0.25, 1.0, 0.5))


def dash():
    """Shadow Dash: a quick whoosh of air."""
    n = 0.24
    centre = np.concatenate([np.geomspace(500, 2600, int(0.1 * SR)), np.geomspace(2600, 700, int(n * SR) - int(0.1 * SR))])
    whoosh = biquad(noise(n), "bp", centre, 1.8) * env(n, 0.06, 0.06) * 2
    return finish(room(whoosh, 0.1, 0.6, 0.12))


def nova():
    """Frost Nova: a sharp crack of ice, a whoosh outwards and a cold, glittering ring."""
    crack = biquad(noise(0.05), "hp", 2000) * env(0.05, 0.0005, 0.01) * 1.5
    n = 0.45
    whoosh = biquad(noise(n), "bp", np.geomspace(800, 4000, int(n * SR)), 1.2) * env(n, 0.01, 0.12) * 1.2
    glitter = mix(*[delay(bell(0.6, rng.uniform(3500, 7500), 0.12) * 0.2, rng.uniform(0, 0.25)) for _ in range(10)])
    low = sweep(0.3, 180, 60) * env(0.3, 0.002, 0.08) * 0.6
    return finish(room(mix(crack, whoosh, glitter, low), 0.3, 1.1, 0.5), 1.4)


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
