"""Generates the inside of the abandoned hut (event hexes): a plank floor and the timber walls.

Usage: python3 scripts/ground/build_hut.py

Original pixel art made for this game (no third-party art), in the style of the fight ground
(build_ground.py). Output in public/assets/ground/:
- hut-floor.png (128x128): worn floor planks running left to right, seamless both ways.
- hut-wall.png (64x64): the back wall's face, upright dark boards, seamless left to right.
- hut-beam.png (32x32): the tops of the side and front walls, dark timber seen from above, seamless.
Replace these files (and keep the names and sizes) to give the hut other art later. Needs Pillow and numpy.
"""

import random
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / "public" / "assets" / "ground"


def hexc(s: str) -> np.ndarray:
    return np.array([int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16)], dtype=float)


def shade(px: np.ndarray, x: int, y: int, color: str, alpha: float = 1.0) -> None:
    h, w, _ = px.shape
    px[y % h, x % w] = px[y % h, x % w] * (1 - alpha) + hexc(color) * alpha


def grain(px: np.ndarray, rng: random.Random, x0: int, y0: int, length: int, color: str, alpha: float) -> None:
    """A thin streak of wood grain along x, wobbling a little."""
    y = y0
    for dx in range(length):
        if rng.random() < 0.08:
            y += rng.choice((-1, 1))
        shade(px, x0 + dx, y, color, alpha)


def floor() -> np.ndarray:
    size, plank = 128, 16
    rng = random.Random(7)
    tones = ["#3a2a1e", "#41301f", "#372719", "#45331f", "#3d2c1c"]
    px = np.zeros((size, size, 3))
    for row in range(size // plank):
        y0 = row * plank
        # Each row of planks is cut at its own points, so the joints do not line up.
        cuts = sorted(rng.sample(range(0, size, 8), 2))
        edges = cuts + [cuts[0] + size]
        for i in range(len(edges) - 1):
            tone = hexc(rng.choice(tones))
            for x in range(edges[i], edges[i + 1]):
                for y in range(y0, y0 + plank):
                    px[y % size, x % size] = tone + rng.uniform(-4, 4)
            shade(px, edges[i], y0 + plank // 2, "#1a120c", 0.0)
            for y in range(y0 + 1, y0 + plank - 1):
                shade(px, edges[i], y, "#1d140d", 0.85)
            # A nail at each end of the board.
            for nx in (edges[i] + 3, edges[i + 1] - 4):
                shade(px, nx, y0 + 4, "#6b6258", 0.7)
                shade(px, nx, y0 + plank - 5, "#6b6258", 0.7)
        for _ in range(5):
            grain(px, rng, rng.randrange(size), y0 + rng.randrange(3, plank - 3), rng.randrange(10, 40), "#2a1d13", 0.55)
        for _ in range(2):
            grain(px, rng, rng.randrange(size), y0 + rng.randrange(3, plank - 3), rng.randrange(6, 18), "#57412a", 0.4)
        # The gap between rows of planks, dark, and a lighter edge below it.
        for x in range(size):
            shade(px, x, y0, "#140d08", 0.9)
            shade(px, x, y0 + 1, "#4f3a25", 0.35)
    # Dust and wear: a few darker and lighter smudges.
    for _ in range(26):
        cx, cy, r = rng.randrange(size), rng.randrange(size), rng.uniform(2, 6)
        tone = rng.choice(("#21170f", "#5a4732"))
        for y in range(int(-r), int(r) + 1):
            for x in range(int(-r), int(r) + 1):
                if x * x + y * y <= r * r:
                    shade(px, cx + x, cy + y, tone, 0.12)
    return px


def wall() -> np.ndarray:
    size, board = 64, 8
    rng = random.Random(13)
    tones = ["#2b211b", "#30251d", "#271e18", "#33281f"]
    px = np.zeros((size, size, 3))
    for i in range(size // board):
        tone = hexc(rng.choice(tones))
        for x in range(i * board, (i + 1) * board):
            for y in range(size):
                px[y, x] = tone + rng.uniform(-3, 3)
        for y in range(size):
            shade(px, i * board, y, "#120c08", 0.85)
            shade(px, i * board + 1, y, "#3f3127", 0.4)
        for _ in range(3):
            x = i * board + rng.randrange(2, board - 1)
            y0 = rng.randrange(size)
            for dy in range(rng.randrange(8, 26)):
                shade(px, x, y0 + dy, "#1b140f", 0.5)
    # A cross beam near the top and one near the bottom, with pegs.
    for y0 in (6, size - 12):
        for y in range(y0, y0 + 6):
            for x in range(size):
                px[y, x] = hexc("#3a2c20") + rng.uniform(-3, 3)
        for x in range(size):
            shade(px, x, y0, "#57432f", 0.6)
            shade(px, x, y0 + 5, "#140d08", 0.8)
        for x in range(4, size, 16):
            shade(px, x, y0 + 2, "#6b6258", 0.8)
    # It gets darker towards the floor, where the light hardly reaches.
    for y in range(size):
        px[y] *= 1 - 0.25 * (y / size)
    return px


def beam() -> np.ndarray:
    size = 32
    rng = random.Random(29)
    px = np.zeros((size, size, 3))
    for y in range(size):
        for x in range(size):
            px[y, x] = hexc("#2a1f17") + rng.uniform(-3, 3)
    for _ in range(10):
        grain(px, rng, rng.randrange(size), rng.randrange(size), rng.randrange(6, 20), "#1a130d", 0.6)
    for _ in range(4):
        grain(px, rng, rng.randrange(size), rng.randrange(size), rng.randrange(4, 10), "#4a382a", 0.4)
    return px


def save(px: np.ndarray, name: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(px, 0, 255).astype(np.uint8), "RGB").save(OUT / f"{name}.png", optimize=True)
    print("wrote", OUT / f"{name}.png")


if __name__ == "__main__":
    save(floor(), "hut-floor")
    save(wall(), "hut-wall")
    save(beam(), "hut-beam")
