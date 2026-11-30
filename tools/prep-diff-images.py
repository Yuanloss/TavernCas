# -*- coding: utf-8 -*-
import json, io, os, re, shutil
HSBG_DIR = r"S:\TavernCas\网页数据\hsbg"
IMG_DIR = r"S:\TavernCas\data\images"
index = {}
for d, _, files in os.walk(HSBG_DIR):
    for f in files:
        if f.lower().endswith(".webp"):
            index.setdefault(f, os.path.join(d, f))

cp = r"S:\TavernCas\data\meta\changed-cards-37.2.json"
data = json.load(io.open(cp, encoding="utf-8"))
snap = {c["name"]: c for c in json.load(io.open(r"S:\TavernCas\data\snapshots\v1\cards.json", encoding="utf-8"))}
ok = 0
for c in data["cards"]:
    s = snap.get(c["name"])
    f = c.get("afterImage")
    if not s or not f:
        continue
    src = index.get(f)
    if not src:
        continue
    dst = os.path.join(IMG_DIR, str(s["id"]) + "-37.2.webp")
    shutil.copyfile(src, dst)
    c["beforeImage"] = str(s["id"]) + "-n.webp"
    c["afterImageId"] = str(s["id"])
    ok += 1
json.dump(data, io.open(cp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("改动卡新旧图就绪", ok, "/", len(data["cards"]))
