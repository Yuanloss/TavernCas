# -*- coding: utf-8 -*-
import json, io, os, re, shutil
HSBG_DIR = r"S:\TavernCas\网页数据\hsbg"
IMG_DIR = r"S:\TavernCas\data\images"
index = {}
for d, _, files in os.walk(HSBG_DIR):
    for f in files:
        if f.lower().endswith(".webp"):
            index.setdefault(f, os.path.join(d, f))

pool = json.load(io.open(r"S:\TavernCas\data\meta\pool-index.json", encoding="utf-8"))
build = json.load(io.open(r"S:\TavernCas\data\meta\timewarp-37.2.build.json", encoding="utf-8"))
by_name = {c["name"]: c for c in build["cards"]}

ph = None
for r in pool["timewarp"]:
    p = os.path.join(IMG_DIR, str(r["dbfId"]) + "-n.webp")
    if r.get("dbfId") and os.path.exists(p):
        ph = p
        break

real = fake = 0
next_id = 940000
for r in pool["timewarp"]:
    b = by_name.get(r["name"], {})
    fname = b.get("imageFile") or ""
    base = fname.rsplit(".", 1)[0] if fname else ""
    m = re.match(r"^(\d+)", base)
    digits = m.group(1) if m else ""
    src = index.get(fname) or (index.get(digits + ".webp") if digits else None)
    dbf = int(digits) if digits else r.get("dbfId")
    if not isinstance(dbf, int) or dbf in (930001, ) or dbf > 930000:
        dbf = next_id
        next_id += 1
    r["dbfId"] = dbf
    dst = os.path.join(IMG_DIR, str(dbf) + "-n.webp")
    if src:
        shutil.copyfile(src, dst)
        r["hasImage"] = True
        real += 1
    elif not os.path.exists(dst):
        if ph:
            shutil.copyfile(ph, dst)
        r["hasImage"] = False
        fake += 1

json.dump(pool, io.open(r"S:\TavernCas\data\meta\pool-index.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("时空扭曲", len(pool["timewarp"]), "| 真实图", real, "| 占位", fake)
print("样例", json.dumps(pool["timewarp"][5], ensure_ascii=False)[:300])
