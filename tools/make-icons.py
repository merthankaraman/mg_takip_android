"""Generates Android launcher icons and splash screens from the sourced icon.

Run: python tools/make-icons.py
Requires Pillow.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android" / "app" / "src" / "main" / "res"
SOURCE = ROOT / "shared" / "public" / "icon-512.png"
BACKGROUND = (11, 24, 30, 255)  # #0B181E, matches the icon corner
LEGACY = {
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}
FOREGROUND = {
    "mdpi": 108,
    "hdpi": 162,
    "xhdpi": 216,
    "xxhdpi": 324,
    "xxxhdpi": 432,
}


def rounded(image: Image.Image, radius_ratio: float = 0.22) -> Image.Image:
    image = image.convert("RGBA")
    mask = Image.new("L", image.size, 0)
    draw = ImageDraw.Draw(mask)
    radius = int(min(image.size) * radius_ratio)
    draw.rounded_rectangle((0, 0, image.width - 1, image.height - 1), radius=radius, fill=255)
    image.putalpha(mask)
    return image


def circular(image: Image.Image) -> Image.Image:
    image = image.convert("RGBA")
    mask = Image.new("L", image.size, 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, image.width - 1, image.height - 1), fill=255)
    image.putalpha(mask)
    return image


def main() -> None:
    source = Image.open(SOURCE).convert("RGBA")

    for density, size in LEGACY.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        icon = source.resize((size, size), Image.Resampling.LANCZOS)
        icon.save(folder / "ic_launcher.png")
        circular(icon).save(folder / "ic_launcher_round.png")

    for density, size in FOREGROUND.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        source.resize((size, size), Image.Resampling.LANCZOS).save(
            folder / "ic_launcher_foreground.png"
        )

    for splash_path in RES.glob("drawable*/splash.png"):
        size = Image.open(splash_path).size
        canvas = Image.new("RGBA", size, BACKGROUND)
        icon_size = int(min(size) * 0.36)
        icon = source.resize((icon_size, icon_size), Image.Resampling.LANCZOS)
        canvas.alpha_composite(
            icon,
            ((size[0] - icon_size) // 2, (size[1] - icon_size) // 2),
        )
        canvas.save(splash_path)
        print(f"splash {splash_path.relative_to(RES)} {size}")


if __name__ == "__main__":
    main()
