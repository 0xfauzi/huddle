"""Frames what tests/e2e/pictures.py took for README.md: a little room below, round corners, one thin line.

    python3 docs/pictures/frame.py FOLDER      # FOLDER holds approval-light.png and the rest; needs Pillow
"""
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
LINE = {"light": (222, 222, 224), "dark": (52, 54, 58)}

for name in ("approval", "file"):
    for theme, line in LINE.items():
        shot = Image.open(os.path.join(sys.argv[1], f"{name}-{theme}.png")).convert("RGB")
        w, h = shot.width, shot.height + 40
        page = Image.new("RGB", (w, h), shot.getpixel((4, 4)))
        page.paste(shot, (0, 0))
        r = round(w / 60)
        ImageDraw.Draw(page).rounded_rectangle((1, 1, w - 2, h - 2), r, outline=line, width=round(w / 800))
        mask = Image.new("L", (w * 2, h * 2), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, w * 2 - 1, h * 2 - 1), r * 2, fill=255)
        page.putalpha(mask.resize((w, h), Image.Resampling.LANCZOS))
        page.save(os.path.join(HERE, f"{name}-{theme}.png"), optimize=True)
