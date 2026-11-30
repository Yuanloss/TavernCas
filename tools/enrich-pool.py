import json
pool_path = r"S:\TavernCas\data\meta\pool-index.json"
comm_path = r"S:\TavernCas\data\meta\community-37.2.json"
hs_path = r"S:\TavernCas\data\meta\hsjson-latest.json"

pool = json.load(open(pool_path, encoding="utf-8"))
comm = json.load(open(comm_path, encoding="utf-8"))
hs = json.load(open(hs_path, encoding="utf-8"))

size_of = {}
for s in comm["sections"]:
    t = s["title"]
    if "时空扭曲" not in t:
        continue
    size = "large" if t.startswith("从大型") or t.startswith("大型") else ("small" if "小型" in t else "")
    regime = "big" if "大型" in t else ("small" if "小型" in t else "")
    for n in s.get("names") or []:
        size_of.setdefault(n, regime)

race_of = {}
for c in hs:
    if c.get("set") != "BATTLEGROUNDS":
        continue
    if c.get("minionType") or c.get("minionTypeId"):
        race_of[c.get("name")] = c.get("minionTypeId") or 0

from collections import Counter
sizes = Counter()
for r in pool.get("timewarp", []):
    r["size"] = size_of.get(r["name"], "")
    mt = race_of.get(r["name"])
    if mt:
        r["minionTypeId"] = mt
    sizes[r["size"] or "(无)"] += 1

json.dump(pool, open(pool_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("时空扭曲大小分布:", dict(sizes))
print("样例:", json.dumps(pool["timewarp"][:2], ensure_ascii=False)[:300])
