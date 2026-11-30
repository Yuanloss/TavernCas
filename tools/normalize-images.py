# -*- coding: utf-8 -*-
import os
from PIL import Image
IMG = r"S:\TavernCas\data\images"
total_before = total_after = 0
changed = 0
for name in os.listdir(IMG):
    if not name.lower().endswith(".webp"):
        continue
    p = os.path.join(IMG, name)
    size = os.path.getsize(p)
    total_before += size
    try:
        im = Image.open(p).convert("RGBA")
    except Exception:
        total_after += size
        continue
    need = size > 260_000 or im.width > 720
    if need:
        if im.width > 700:
            im.thumbnail((700, 1000), Image.LANCZOS)
        im.save(p, "WEBP", quality=82, method=2)
        changed += 1
    total_after += os.path.getsize(p)
print("压缩文件数", changed)
print("前 MB", round(total_before/1048576,1), "后 MB", round(total_after/1048576,1))
