#!/usr/bin/env python3
"""Generate Tauri app icons: gold 8-point star on obsidian #0a0a0c.
Binary icons are not committed via the snapshot push route; CI/release
workflows run this script (needs Pillow) before building."""
import math, os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), "..", "src-tauri", "icons")
os.makedirs(OUT, exist_ok=True)

def draw(size):
    img = Image.new("RGBA", (size, size), (10, 10, 12, 255))
    d = ImageDraw.Draw(img)
    cx = cy = size / 2
    R, r = size * 0.36, size * 0.15
    pts = []
    for i in range(16):
        ang = math.pi / 8 * i - math.pi / 2
        rad = R if i % 2 == 0 else r
        pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
    d.polygon(pts, outline=(212, 175, 55, 255), width=max(2, size // 64))
    d.ellipse([cx - size*0.05, cy - size*0.05, cx + size*0.05, cy + size*0.05],
              fill=(212, 175, 55, 255))
    return img

base = draw(1024)
for name, size in [("32x32.png",32),("128x128.png",128),("128x128@2x.png",256),
                   ("256x256.png",256),("512x512.png",512),("icon.png",512)]:
    base.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name))
base.save(os.path.join(OUT, "icon.ico"),
          sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
try:
    base.save(os.path.join(OUT, "icon.icns"))
except Exception as e:
    print("icns skipped:", e)
print("icons written to", OUT)
