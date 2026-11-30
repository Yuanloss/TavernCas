# -*- coding: utf-8 -*-
import json, io, os, re, shutil
HSBG_DIR = r"S:\TavernCas\网页数据\hsbg"
IMG_DIR = r"S:\TavernCas\data\images"

# 建立 文件名 -> 绝对路径 索引（图片在 _files 子目录）
index = {}
for root_dir, _, files in os.walk(HSBG_DIR):
    for f in files:
        if f.lower().endswith(".webp"):
            index.setdefault(f, os.path.join(root_dir, f))
print("可用 webp", len(index))

build = json.load(io.open(r"S:\TavernCas\data\meta\timewarp-37.2.build.json", encoding="utf-8"))
copied = missing = 0
rows = []
for c in build["cards"]:
    dbf = c.get("dbfId")
    fname = c.get("imageFile") or ""
    src_file = index.get(fname)
    has_img = False
    if dbf and src_file:
        shutil.copyfile(src_file, os.path.join(IMG_DIR, str(dbf) + "-n.webp"))
        copied += 1
        has_img = True
    else:
        missing += 1
    rows.append({
        "pool": "timewarp", "name": c["name"], "hsId": "", "dbfId": dbf,
        "type": "MINION" if c.get("attack") is not None else "BATTLEGROUND_SPELL",
        "tier": c.get("tier"), "attack": c.get("attack"), "health": c.get("health"),
        "text": c.get("text") or c.get("detail") or "",
        "size": c.get("size"), "cost": c.get("cost", ""), "section": c.get("section", ""),
        "before": c.get("before", ""), "after": c.get("after", ""),
        "hasImage": has_img, "source": "官方公告 + hsbg.cards 37.2",
    })

pool_path = r"S:\TavernCas\data\meta\pool-index.json"
pool = json.load(io.open(pool_path, encoding="utf-8"))
pool["timewarp"] = rows
json.dump(pool, io.open(pool_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("时空扭曲", len(rows), "| 拷图", copied, "| 缺图", missing)

# 改动卡新图
html_path = os.path.join(HSBG_DIR, "37.2 第15赛季：扭曲帝国 — 第15赛季 — 炉石传说酒馆战棋.html")
src = io.open(html_path, encoding="utf-8").read()
name2file = {}
for m in re.finditer(r"<img[^>]*>", src):
    tag = m.group(0)
    ma = re.search(r'alt="([^"]+)"', tag); ms = re.search(r'src="([^"]+)"', tag)
    if not ma or not ms: continue
    name = ma.group(1).strip(); base = ms.group(1).split("/")[-1].split("?")[0]
    if name and base.endswith(".webp"):
        name2file.setdefault(name, base)

cp_path = r"S:\TavernCas\data\meta\changed-cards-37.2.json"
changed = json.load(io.open(cp_path, encoding="utf-8"))
hit = 0
for c in changed["cards"]:
    f = name2file.get(c["name"])
    if not f: continue
    c["afterImage"] = f
    src_file = index.get(f)
    if not src_file: continue
    base = f.rsplit(".", 1)[0]
    if base.isdigit():
        shutil.copyfile(src_file, os.path.join(IMG_DIR, base + "-n.webp"))
    hit += 1
json.dump(changed, io.open(cp_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("改动卡有 37.2 图", hit, "/", len(changed["cards"]))
print("样例", json.dumps(rows[5], ensure_ascii=False)[:300])
