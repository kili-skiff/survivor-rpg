"""Generates the fight ground details: small sprites (plants, stones, bones ...) scattered over the ground.

Usage: python3 scripts/ground/build_decor.py

Original pixel art made for this game (no third-party art). Every detail is drawn here with a few
primitives, in a dark, muted palette that matches the ground tiles (build_ground.py): details must never be
mistaken for pickups, herbs or enemies, so there is no bright blue, orange or red. Each sprite gets a soft
outline and a small shadow below it (flat details like puddles and cracks get none).

Output (read by BootScene through config/decor.ts):
  public/assets/ground/decor.png    one atlas with every frame, padded so nearest-neighbour scaling never bleeds
  public/assets/ground/decor.json   Phaser atlas data; frame names are "<biome>-<detail>-<variant>"
  public/assets/ground/patches.png  a seamless 512 px overlay of large soft dark and light patches: it breaks up
                                    the repeating look of the ground tiles
Replace these files (and keep the frame names) to give the details other art later. Needs Pillow and numpy.
"""

import json
import random
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / "public" / "assets" / "ground"
VARIANTS = 3
PAD = 2
ATLAS_WIDTH = 512
OUTLINE = (12, 10, 16)


def hexc(s: str) -> tuple[int, int, int]:
    return int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16)


class Sprite:
    """A small RGBA canvas. Draw inside a margin of 3 px: `finish` adds an outline and a shadow."""

    def __init__(self, w: int, h: int, seed: int, flat: bool = False):
        self.w, self.h, self.flat = w, h, flat
        self.r = random.Random(seed)
        self.px = np.zeros((h, w, 4), dtype=np.uint8)

    def dot(self, x: int, y: int, color: str, alpha: float = 1.0) -> None:
        if not (0 <= x < self.w and 0 <= y < self.h):
            return
        c = hexc(color)
        old = self.px[y, x]
        if old[3] == 0:
            self.px[y, x] = (*c, int(255 * alpha))
        else:
            self.px[y, x, :3] = (old[:3] * (1 - alpha) + np.array(c) * alpha).astype(np.uint8)
            self.px[y, x, 3] = max(old[3], int(255 * alpha))

    def line(self, x0: int, y0: int, x1: int, y1: int, color: str, alpha: float = 1.0) -> None:
        steps = max(abs(x1 - x0), abs(y1 - y0), 1)
        for s in range(steps + 1):
            self.dot(round(x0 + (x1 - x0) * s / steps), round(y0 + (y1 - y0) * s / steps), color, alpha)

    def blob(self, cx: float, cy: float, rx: float, ry: float, color: str, light: str | None = None,
             dark: str | None = None, alpha: float = 1.0) -> None:
        """A filled ellipse; with `light` and `dark` it is shaded from the top left."""
        for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
            for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
                nx, ny = (x - cx) / max(rx, 0.5), (y - cy) / max(ry, 0.5)
                if nx * nx + ny * ny > 1:
                    continue
                shade = nx * 0.7 + ny * 0.7
                c = light if light and shade < -0.45 else dark if dark and shade > 0.5 else color
                self.dot(x, y, c, alpha)

    def finish(self) -> "Sprite":
        """Outline around the shape, then a soft shadow under it."""
        a = self.px[:, :, 3] > 0
        pad = np.pad(a, 1)
        near = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
        if not self.flat:
            edge = near & ~a
            self.px[edge] = (*OUTLINE, 190)
        if not self.flat and a.any():
            ys, xs = np.nonzero(a)
            bottom, cx = ys.max(), (xs.min() + xs.max()) / 2
            half = max((xs.max() - xs.min()) * 0.5, 3)
            for y in range(bottom - 1, min(bottom + 3, self.h)):
                for x in range(self.w):
                    k = ((x - cx) / half) ** 2 + ((y - (bottom + 0.5)) / 2.2) ** 2
                    if k <= 1 and self.px[y, x, 3] == 0:
                        self.px[y, x] = (8, 7, 12, int(110 * (1 - k * 0.6)))
        return self


# ---------------------------------------------------------------- details, per biome
# Each function draws one variant: (rng seed) -> Sprite. Colours are muted and dark on purpose.


def grass_tall(seed: int, base: str, tip: str, dry: str) -> Sprite:
    s = Sprite(22, 18, seed)
    for dx in range(-6, 7, 2):
        h = s.r.randrange(6, 13) - abs(dx) // 3
        bend = s.r.choice((-2, -1, 0, 1, 2))
        s.line(11 + dx, 15, 11 + dx + bend, 15 - h, base)
        s.dot(11 + dx + bend, 15 - h, tip)
    s.line(11, 15, 11 + s.r.choice((-3, 3)), 15 - 13, dry)
    return s.finish()


def flowers(seed: int, stem: str, petal: str, centre: str) -> Sprite:
    s = Sprite(20, 16, seed)
    for _ in range(s.r.randrange(3, 6)):
        x, y = s.r.randrange(4, 16), s.r.randrange(4, 9)
        s.line(x, 13, x, y, stem)
        for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            s.dot(x + ox, y + oy, petal)
        s.dot(x, y, centre)
    s.blob(10, 13, 6, 2, stem, alpha=0.7)
    return s.finish()


def stone_small(seed: int, base: str, light: str, dark: str) -> Sprite:
    s = Sprite(18, 12, seed)
    n = s.r.randrange(1, 4)
    for i in range(n):
        s.blob(5 + i * 5 + s.r.randrange(-1, 2), 7 + s.r.randrange(-1, 2), s.r.randrange(3, 5), s.r.randrange(2, 4),
               base, light, dark)
    return s.finish()


def rock_big(seed: int, base: str, light: str, dark: str, moss: str | None = None) -> Sprite:
    """Two or three overlapping lumps with a lit top edge and a crack, so no two rocks are the same shape."""
    s = Sprite(36, 28, seed)
    cx, cy = 18, 17
    s.blob(cx, cy, s.r.randrange(9, 13), s.r.randrange(6, 9), base, light, dark)
    for _ in range(s.r.randrange(1, 3)):
        s.blob(cx + s.r.randrange(-8, 9), cy + s.r.randrange(-1, 4), s.r.randrange(4, 8), s.r.randrange(3, 6),
               base, light, dark)
    top = cy - 7
    s.line(cx - 6, top + 1, cx + 2, top, light)
    s.line(cx + s.r.randrange(-3, 3), cy - 3, cx + s.r.randrange(-1, 5), cy + 4, dark)
    s.line(cx + s.r.randrange(-8, -4), cy + 2, cx + s.r.randrange(-4, 0), cy + 5, dark)
    if moss:
        for _ in range(6):
            s.dot(s.r.randrange(cx - 9, cx + 6), s.r.randrange(top + 1, cy - 1), moss, 0.85)
    return s.finish()


def fern(seed: int, base: str, light: str) -> Sprite:
    s = Sprite(32, 22, seed)
    for ang in (-2.4, -1.9, -1.5, -1.1, -0.7):
        length = s.r.randrange(9, 14)
        ex, ey = 16 + int(length * np.cos(ang) * 1.2), 19 + int(length * np.sin(ang))
        s.line(16, 19, ex, ey, base)
        for t in range(2, length, 2):
            mx, my = 16 + int(t * np.cos(ang) * 1.2), 19 + int(t * np.sin(ang))
            s.dot(mx - 1, my, light)
            s.dot(mx + 1, my + 1, light)
    return s.finish()


def leaf_pile(seed: int, colours: tuple[str, ...]) -> Sprite:
    s = Sprite(26, 14, seed, flat=True)
    for _ in range(14):
        s.blob(s.r.randrange(5, 21), s.r.randrange(4, 10), 2, 1, s.r.choice(colours))
    return s.finish()


def mushrooms(seed: int, cap: str, cap_light: str, stalk: str) -> Sprite:
    s = Sprite(22, 16, seed)
    for _ in range(s.r.randrange(2, 4)):
        x, y = s.r.randrange(5, 17), s.r.randrange(9, 13)
        h = s.r.randrange(3, 6)
        s.line(x, y, x, y - h, stalk)
        s.blob(x, y - h, s.r.randrange(2, 4), 2, cap, cap_light)
    return s.finish()


def root(seed: int, base: str, dark: str) -> Sprite:
    s = Sprite(32, 16, seed)
    x, y = 4, 10
    for _ in range(14):
        nx, ny = x + 2, y + s.r.choice((-1, 0, 0, 1))
        s.line(x, y, nx, ny, base)
        s.dot(nx, ny + 1, dark)
        x, y = nx, max(5, min(12, ny))
    return s.finish()


def branch(seed: int, base: str, dark: str) -> Sprite:
    s = Sprite(38, 14, seed)
    y = 8
    s.line(4, y, 33, y + s.r.choice((-2, 0, 2)), base)
    s.line(4, y + 1, 33, y + 1, dark)
    for x in (12, 20, 27):
        s.line(x, y, x + 3, y - s.r.randrange(3, 5), base)
    return s.finish()


def stump(seed: int, bark: str, bark_dark: str, ring: str) -> Sprite:
    """A short cylinder: dark side wall with bark streaks, a lighter cut top with a ring."""
    s = Sprite(32, 30, seed)
    rx = s.r.randrange(9, 12)
    h = s.r.randrange(6, 10)
    for y in range(15, 15 + h):
        for x in range(16 - rx, 16 + rx + 1):
            nx = (x - 16) / rx
            if nx * nx <= 1:
                s.dot(x, y, bark_dark if x > 16 + rx // 3 else bark)
    s.blob(16, 15 + h, rx, 3.5, bark_dark)
    for _ in range(4):
        x = s.r.randrange(16 - rx + 2, 16 + rx - 1)
        s.line(x, 16, x, 14 + h, bark_dark, 0.8)
    s.blob(16, 15, rx, 4.5, ring)
    s.blob(16, 15, rx - 4, 2.5, bark, alpha=0.55)
    s.blob(16 + s.r.randrange(-1, 2), 15, 2, 1, bark_dark)
    if s.r.random() < 0.5:
        s.line(16 - rx + 1, 14, 16 - rx - 1, 11, bark)
    return s.finish()


def reeds(seed: int, base: str, tip: str) -> Sprite:
    s = Sprite(24, 34, seed)
    for dx in range(-6, 7, 3):
        h = s.r.randrange(14, 26)
        bend = s.r.choice((-1, 0, 1))
        s.line(12 + dx, 30, 12 + dx + bend, 30 - h, base)
        if s.r.random() < 0.6:
            s.line(12 + dx + bend, 30 - h, 12 + dx + bend, 30 - h + 3, tip)
            s.line(13 + dx + bend, 30 - h + 1, 13 + dx + bend, 30 - h + 3, tip)
    return s.finish()


def puddle(seed: int, rim: str, water: str, glint: str) -> Sprite:
    s = Sprite(40, 20, seed, flat=True)
    rx, ry = s.r.randrange(12, 17), s.r.randrange(5, 8)
    s.blob(20, 10, rx + 2, ry + 1.5, rim, alpha=0.8)
    s.blob(20, 10, rx, ry, water)
    s.blob(20 - rx // 4, 10 - ry // 3, rx * 0.5, ry * 0.3, glint, alpha=0.5)
    return s.finish()


def lily_pond(seed: int, rim: str, water: str, pad: str, pad_light: str) -> Sprite:
    s = Sprite(40, 22, seed, flat=True)
    s.blob(20, 11, 17, 7, rim, alpha=0.8)
    s.blob(20, 11, 15, 6, water)
    for _ in range(3):
        x, y = s.r.randrange(11, 29), s.r.randrange(7, 15)
        s.blob(x, y, 3, 2, pad, pad_light)
        s.dot(x + 1, y, water)
    return s.finish()


def bog_mushrooms(seed: int, cap: str, cap_light: str, stalk: str) -> Sprite:
    return mushrooms(seed, cap, cap_light, stalk)


def dead_branch(seed: int, base: str, dark: str) -> Sprite:
    s = Sprite(32, 24, seed)
    s.line(16, 20, 16 + s.r.choice((-2, 2)), 5, base)
    s.line(17, 20, 17 + s.r.choice((-2, 2)), 5, dark)
    for y in (16, 12, 8):
        d = s.r.choice((-1, 1))
        s.line(16, y, 16 + d * s.r.randrange(5, 9), y - s.r.randrange(2, 5), base)
    return s.finish()


def bones(seed: int, bone: str, shade: str) -> Sprite:
    s = Sprite(28, 14, seed)
    for _ in range(s.r.randrange(2, 4)):
        x, y = s.r.randrange(5, 15), s.r.randrange(4, 10)
        dy = s.r.choice((-2, -1, 0, 1))
        s.line(x, y, x + 8, y + dy, bone)
        s.dot(x, y - 1, bone)
        s.dot(x, y + 1, bone)
        s.dot(x + 8, y + dy - 1, bone)
        s.dot(x + 8, y + dy + 1, bone)
        s.line(x + 1, y + 1, x + 7, y + dy + 1, shade, 0.6)
    return s.finish()


def skull(seed: int, bone: str, shade: str) -> Sprite:
    s = Sprite(20, 18, seed)
    s.blob(10, 9, 5, 4.5, bone, None, shade)
    s.blob(10, 13, 3, 2, bone, None, shade)
    s.dot(8, 9, "#1c1824")
    s.dot(9, 9, "#1c1824")
    s.dot(11, 9, "#1c1824")
    s.dot(12, 9, "#1c1824")
    s.dot(10, 11, "#1c1824")
    return s.finish()


def broken_grave(seed: int, stone: str, light: str, dark: str, moss: str) -> Sprite:
    s = Sprite(30, 32, seed)
    s.blob(15, 25, 10, 3, dark, alpha=0.6)
    for x in range(9, 22):
        top = 11 + abs(x - 15) // 2 + s.r.randrange(0, 2) + (4 if x > 18 else 0)
        for y in range(top, 26):
            s.dot(x, y, stone if x > 11 else light)
    s.line(15, 13, 17, 22, dark)
    for _ in range(6):
        s.dot(s.r.randrange(9, 22), s.r.randrange(20, 26), moss, 0.9)
    return s.finish()


def cross_fragment(seed: int, wood: str, dark: str) -> Sprite:
    s = Sprite(24, 30, seed)
    lean = s.r.choice((-1, 1))
    s.line(12, 26, 12 + lean * 2, 6, wood)
    s.line(13, 26, 13 + lean * 2, 6, dark)
    s.line(7 + lean, 12, 17 + lean, 11, wood)
    s.line(8 + lean, 13, 17 + lean, 12, dark)
    s.blob(12, 26, 4, 1.5, dark, alpha=0.6)
    return s.finish()


def dead_grass(seed: int, base: str, tip: str) -> Sprite:
    s = Sprite(22, 16, seed)
    for dx in range(-5, 6, 2):
        s.line(11 + dx, 13, 11 + dx + s.r.choice((-2, 0, 2)), 13 - s.r.randrange(4, 9), base)
    s.dot(11, 4, tip)
    return s.finish()


def dry_shrub(seed: int, base: str, light: str) -> Sprite:
    s = Sprite(30, 24, seed)
    for ang in np.linspace(-2.8, -0.35, 9):
        length = s.r.randrange(7, 12)
        ex, ey = 15 + int(length * np.cos(ang)), 20 + int(length * np.sin(ang))
        s.line(15, 20, ex, ey, base)
        s.dot(ex, ey, light)
    return s.finish()


def gravel(seed: int, base: str, light: str) -> Sprite:
    s = Sprite(30, 14, seed, flat=True)
    for _ in range(22):
        x, y = s.r.randrange(4, 26), s.r.randrange(4, 10)
        s.dot(x, y, s.r.choice((base, light)))
        if s.r.random() < 0.4:
            s.dot(x + 1, y, base)
    return s.finish()


def crack(seed: int, colour: str) -> Sprite:
    s = Sprite(34, 16, seed, flat=True)
    x, y = 4, 8
    for _ in range(s.r.randrange(8, 13)):
        nx, ny = x + s.r.choice((2, 3)), y + s.r.choice((-1, 0, 1))
        s.line(x, y, nx, ny, colour)
        x, y = nx, max(4, min(11, ny))
    return s.finish()


# ---------------------------------------------------------------- the list


def build_all() -> dict[str, list[Sprite]]:
    """Frame groups: name -> variants. Names are "<biome>-<detail>"."""
    groups: dict[str, list[Sprite]] = {}

    def add(name: str, make) -> None:
        # crc32, not hash(): the build must give the same pixels on every run.
        groups[name] = [make(zlib.crc32(f"{name}-{v}".encode())) for v in range(VARIANTS)]

    # meadow
    add("meadow-grass", lambda s: grass_tall(s, "#4f6540", "#6a8452", "#7a7648"))
    add("meadow-flowers", lambda s: flowers(s, "#47573a", "#a9b6dc", "#d8d2a0"))
    add("meadow-flowers-dusk", lambda s: flowers(s, "#47573a", "#8f84b4", "#c9c08a"))
    add("meadow-stones", lambda s: stone_small(s, "#5f6558", "#7c8472", "#434a3e"))
    add("meadow-rock", lambda s: rock_big(s, "#4f5646", "#6a7360", "#363d30", "#486838"))
    # forest
    add("forest-fern", lambda s: fern(s, "#2f4a2c", "#43653b"))
    add("forest-leaves", lambda s: leaf_pile(s, ("#4a3524", "#5a3f26", "#3a2a1c", "#51412a")))
    add("forest-mushrooms", lambda s: mushrooms(s, "#5a4331", "#7a5c43", "#b0a58d"))
    add("forest-root", lambda s: root(s, "#4a3628", "#2c2018"))
    add("forest-branch", lambda s: branch(s, "#4b392a", "#2e231a"))
    add("forest-stump", lambda s: stump(s, "#4d392a", "#2c2017", "#6a5238"))
    add("forest-mossrock", lambda s: rock_big(s, "#3d443b", "#566052", "#2a2f28", "#3a5a30"))
    # swamp
    add("swamp-reeds", lambda s: reeds(s, "#4a5b3a", "#6b5236"))
    add("swamp-puddle", lambda s: puddle(s, "#2a2a22", "#14302f", "#4f857f"))
    add("swamp-pond", lambda s: lily_pond(s, "#2a2a22", "#14302f", "#2f5a3a", "#44764c"))
    add("swamp-mushrooms", lambda s: bog_mushrooms(s, "#3f4f4a", "#5b7068", "#a0a898"))
    add("swamp-deadbranch", lambda s: dead_branch(s, "#4a4636", "#2b2820"))
    add("swamp-stones", lambda s: stone_small(s, "#4b5550", "#677670", "#323b37"))
    # graveyard
    add("graveyard-bones", lambda s: bones(s, "#938e80", "#645f56"))
    add("graveyard-skull", lambda s: skull(s, "#938e80", "#6a665e"))
    add("graveyard-grave", lambda s: broken_grave(s, "#4b4758", "#625d72", "#2a2634", "#3d5a38"))
    add("graveyard-cross", lambda s: cross_fragment(s, "#4a4036", "#2c261f"))
    add("graveyard-deadgrass", lambda s: dead_grass(s, "#4a4630", "#6b6644"))
    add("graveyard-stones", lambda s: stone_small(s, "#4b4758", "#68637a", "#2d2a38"))
    # hills
    add("hills-rock", lambda s: rock_big(s, "#5a5247", "#7a6f5f", "#3b352d"))
    add("hills-stones", lambda s: stone_small(s, "#5a5247", "#756b5c", "#3a342c"))
    add("hills-shrub", lambda s: dry_shrub(s, "#6b5d3a", "#8a7a4c"))
    add("hills-gravel", lambda s: gravel(s, "#4a433a", "#6b6354"))
    add("hills-crack", lambda s: crack(s, "#1e1a15"))
    add("hills-drygrass", lambda s: dead_grass(s, "#6b5d3a", "#8a7a4c"))
    return groups


def pack(groups: dict[str, list[Sprite]]) -> tuple[Image.Image, dict]:
    """Shelf packing: every frame gets PAD px of clear space around it."""
    items = [(f"{name}-{i}", sp) for name, variants in groups.items() for i, sp in enumerate(variants)]
    items.sort(key=lambda it: -it[1].h)
    x = y = shelf = 0
    placed = []
    for name, sp in items:
        if x + sp.w + PAD > ATLAS_WIDTH:
            x, y, shelf = 0, y + shelf + PAD, 0
        placed.append((name, sp, x + PAD, y + PAD))
        x += sp.w + PAD
        shelf = max(shelf, sp.h + PAD)
    height = 1
    while height < y + shelf + PAD * 2:
        height *= 2
    atlas = Image.new("RGBA", (ATLAS_WIDTH, height), (0, 0, 0, 0))
    frames = {}
    for name, sp, px, py in placed:
        atlas.paste(Image.fromarray(sp.px, "RGBA"), (px, py))
        frames[name] = {
            "frame": {"x": px, "y": py, "w": sp.w, "h": sp.h},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": sp.w, "h": sp.h},
            "sourceSize": {"w": sp.w, "h": sp.h},
        }
    data = {
        "frames": frames,
        "meta": {"image": "decor.png", "format": "RGBA8888", "size": {"w": ATLAS_WIDTH, "h": height}, "scale": "1"},
    }
    return atlas, data


def patches(size: int = 512, seed: int = 91) -> Image.Image:
    """Large soft patches, seamless: dark ones (black, up to ~1/3 opaque) and a few faint light ones."""
    rng = np.random.default_rng(seed)

    def noise(cells: int) -> np.ndarray:
        grid = rng.random((cells, cells))
        t = np.arange(size) * cells / size
        i0 = np.floor(t).astype(int) % cells
        i1 = (i0 + 1) % cells
        f = t - np.floor(t)
        f = f * f * (3 - 2 * f)
        rows = grid[i0] * (1 - f)[:, None] + grid[i1] * f[:, None]
        return rows[:, i0] * (1 - f)[None, :] + rows[:, i1] * f[None, :]

    n = 0.5 * noise(3) + 0.3 * noise(6) + 0.2 * noise(12)
    n = (n - n.min()) / (n.max() - n.min())
    dark = np.clip((0.42 - n) / 0.25, 0, 1) * 0.34
    light = np.clip((n - 0.62) / 0.25, 0, 1) * 0.07
    rgb = np.where((dark > 0)[:, :, None], np.array([0, 0, 0]), np.array([232, 230, 205]))
    alpha = np.clip((dark + light) * 255, 0, 255)
    return Image.fromarray(np.dstack([rgb, alpha]).astype(np.uint8), "RGBA")


if __name__ == "__main__":
    random.seed(1)
    atlas, data = pack(build_all())
    OUT.mkdir(parents=True, exist_ok=True)
    atlas.save(OUT / "decor.png", optimize=True)
    (OUT / "decor.json").write_text(json.dumps(data, indent=1) + "\n")
    print("wrote", OUT / "decor.png", atlas.size, f"{len(data['frames'])} frames")
    patches().save(OUT / "patches.png", optimize=True)
    print("wrote", OUT / "patches.png")
