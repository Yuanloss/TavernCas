# -*- coding: utf-8 -*-
import json, io, os, shutil
from PIL import Image
HSBG_DIR = r"S:\TavernCas\网页数据\hsbg"
IMG_DIR = r"S:\TavernCas\data\images"
index = {}
for root_dir, _, files in os.walk(HSBG_DIR):
    for f in files:
        if f.lower().endswith(".webp"):
            index.setdefault(f, os.path.join(root_dir, f))

pool = json.load(io.open(r"S:\TavernCas\data\meta\pool-index.json", encoding="utf-8"))
build = json.load(io.open(r"S:\TavernCas\data\meta\timewarp-37.2.build.json", encoding="utf-8"))
by_name = {c["name"]: c for c in build["cards"]}

# 占位图源（已存在的一张）
ph = None
for r in pool["timewarp"]:
    if r.get("dbfId"):
        p = os.path.join(IMG_DIR, str(r["dbfId"]) + "-n.webp")
        if os.path.exists(p):
            ph = p
            break

next_id = 930001
real = fake = 0
for r in pool["timewarp"]:
    b = by_name.get(r["name"], {})
    fname = b.get("imageFile") or ""
    src = index.get(fname)
    dbf = r.get("dbfId")
    if not isinstance(dbf, int):
        base = fname.rsplit(".", 1)[0] if fname else ""
        dbf = int(base) if base.isdigit() else next_id
        if not base.isdigit():
            next_id += 1
        r["dbfId"] = dbf
    dst = os.path.join(IMG_DIR, str(dbf) + "-n.webp")
    if src and not os.path.exists(dst):
        shutil.copyfile(src, dst)
        r["hasImage"] = True
        real += 1
    elif not os.path.exists(dst):
        if ph:
            shutil.copyfile(ph, dst)
        r["hasImage"] = False
        fake += 1
    else:
        r["hasImage"] = True

json.dump(pool, io.open(r"S:\TavernCas\data\meta\pool-index.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("时空扭曲", len(pool["timewarp"]), "| 真实图", real, "| 占位", fake)
print("样例", json.dumps(pool["timewarp"][5], ensure_ascii=False)[:260])
