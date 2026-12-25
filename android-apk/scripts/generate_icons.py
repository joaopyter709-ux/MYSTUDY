#!/usr/bin/env python3
"""Generate legacy launcher PNGs matching the MYBALANCE emerald/dark brand mark."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / "app" / "src" / "main" / "res"

BG = (10, 13, 12, 255)
CARD = (15, 44, 34, 255)
CARD_STROKE = (31, 86, 66, 255)
EMERALD = (22, 199, 132, 255)
TEAL = (34, 184, 207, 255)

MIPMAP_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}


def draw_mark(size: int, rounded: bool) -> Image.Image:
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if rounded:
        draw.ellipse((0, 0, size - 1, size - 1), fill=BG)
    else:
        radius = max(8, size // 6)
        draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=BG)

    inset = size * 0.18
    card = (inset, inset, size - inset, size - inset)
    card_radius = max(6, size // 10)
    draw.rounded_rectangle(card, radius=card_radius, fill=CARD, outline=CARD_STROKE, width=max(1, size // 48))

    def p(x: float, y: float) -> tuple[float, float]:
        return (inset + (size - 2 * inset) * x, inset + (size - 2 * inset) * y)

    stroke = max(3, size // 16)
    line = [p(0.22, 0.68), p(0.40, 0.46), p(0.55, 0.58), p(0.78, 0.30)]
    draw.line(line, fill=EMERALD, width=stroke, joint="curve")
    arrow = [p(0.64, 0.30), p(0.78, 0.30), p(0.78, 0.44)]
    draw.line(arrow, fill=TEAL, width=stroke, joint="curve")
    return image


def main() -> None:
    for folder, size in MIPMAP_SIZES.items():
        dest = ROOT / folder
        dest.mkdir(parents=True, exist_ok=True)
        draw_mark(size, rounded=False).save(dest / "ic_launcher.png")
        draw_mark(size, rounded=True).save(dest / "ic_launcher_round.png")
    print("Generated launcher mipmaps")


if __name__ == "__main__":
    main()
