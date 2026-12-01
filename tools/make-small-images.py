#!/usr/bin/env python3
"""Make the small copies of covers and screenshots that phones and the app cards download.

Run from the repository root after adding or replacing images:  python3 tools/make-small-images.py
Needs Pillow (pip install pillow). It writes img/sm/<same name>.webp:
  - covers (img/*cover*): 720 px wide   (originals are 1280 px)
  - screenshots (other images taller than wide, e.g. img/app-en-1.webp): 540 px wide (originals are 780 px)
The site picks the small copy when it is sharp enough for the screen and falls back to the
original if a small copy is missing, so forgetting to run this only makes the page slower.
Copies that are already newer than their original are skipped; copies whose original is gone are deleted.
"""
import pathlib
from PIL import Image

IMG = pathlib.Path("img")
SM = IMG / "sm"
SM.mkdir(exist_ok=True)
wanted = set()
made = 0
for src in sorted(IMG.iterdir()):
    if src.suffix.lower() not in (".webp", ".jpg", ".jpeg", ".png") or "logo" in src.name:
        continue
    with Image.open(src) as im:
        w, h = im.size
        if "cover" in src.name:
            width = 720
        elif h > w:
            width = 540
        else:
            continue
        dst = SM / (src.stem + ".webp")
        wanted.add(dst.name)
        if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
            continue
        im = im.convert("RGB")
        if w > width:
            im = im.resize((width, round(h * width / w)), Image.LANCZOS)
        im.save(dst, "WEBP", quality=80, method=6)
        made += 1
removed = 0
for old in SM.glob("*.webp"):
    if old.name not in wanted:
        old.unlink()
        removed += 1
print(f"made {made}, removed {removed}, total {len(wanted)} small images in {SM}/")
