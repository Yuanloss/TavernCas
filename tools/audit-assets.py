import json, os

DATA = r"S:\TavernCas\data"
IMG = os.path.join(DATA, "images")
meta = os.path.join(DATA, "meta")

def load(p, default=None):
    try:
        return json.load(open(p, encoding="utf-8"))
    except Exception:
        return default

need = {}
def add(cid, why):
    if cid is None:
        return
    need.setdefault(int(cid), set()).add(why)

for v in ("v1", "v2"):
    cards = load(os.path.join(DATA, "snapshots", v, "cards.json"), [])
    for c in cards:
        add(c.get("id"), v)

for r in load(os.path.join(meta, "removed-index.json"), []):
    add(r.get("dbfId"), "removed")
for group in (load(os.path.join(meta, "pool-index.json"), {}) or {}).values():
    for r in group:
        add(r.get("dbfId"), "pool")
for e in (load(os.path.join(meta, "changes-37.2.json"), {}) or {}).get("entries", []):
    add(e.get("cardId"), "changes")

missing_n = [cid for cid in need if not os.path.exists(os.path.join(IMG, str(cid) + "-n.webp"))]
have_n = len(need) - len(missing_n)
print("引用的卡 id 共", len(need), "| 普通卡图缺失", len(missing_n), missing_n[:8])
print("其中缺失来源统计:", {why: sum(1 for cid in missing_n for why in need[cid]) for why in ("v1","v2","removed","pool","changes")})

# 金色图（可选素材）
gold = sum(1 for cid in need if os.path.exists(os.path.join(IMG, str(cid) + "-g.webp")))
print("金色卡图可用", gold, "/", len(need))

# 发布包里带了哪些 meta
stage = r"S:\TavernCas\dist\TavernCas-0.1.0-exe\data\meta"
project = sorted(os.listdir(meta))
shipped = sorted(os.listdir(stage)) if os.path.isdir(stage) else []
print()
print("项目 meta 文件:", project)
print("发布包 meta 文件:", shipped)
print("缺失:", [f for f in project if f not in shipped])
