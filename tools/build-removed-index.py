import json
from collections import Counter

HS = r"S:\TavernCas\data\meta\hsjson-latest.json"
PATCH = r"S:\TavernCas\data\meta\community-37.2.json"
OUT = r"S:\TavernCas\data\meta\removed-index.json"

cards = json.load(open(HS, encoding="utf-8"))
patch = json.load(open(PATCH, encoding="utf-8"))

PREFERRED = {
    "被移除的随从": ["MINION"],
    "酒馆法术移除": ["BATTLEGROUND_SPELL", "SPELL"],
    "从大型时空扭曲中移除": ["MINION", "BATTLEGROUND_SPELL", "SPELL", "BATTLEGROUND_TRINKET"],
    "从小型时空扭曲中移除": ["MINION", "BATTLEGROUND_SPELL", "SPELL", "BATTLEGROUND_TRINKET"],
    "被移除的大型饰品": ["BATTLEGROUND_TRINKET"],
    "被移除的小型饰品": ["BATTLEGROUND_TRINKET"],
}
ALLOWED = {"MINION", "BATTLEGROUND_SPELL", "SPELL", "BATTLEGROUND_TRINKET", "BATTLEGROUND_HERO_POWER", "HERO"}

byname = {}
for c in cards:
    if c.get("set") != "BATTLEGROUNDS":
        continue
    byname.setdefault(c.get("name"), []).append(c)

def pick(name, section):
    cands = [c for c in byname.get(name, []) if c.get("type") in ALLOWED]
    if not cands:
        return None
    order = PREFERRED.get(section, ["MINION"])
    def rank(c):
        t = c.get("type")
        idx = order.index(t) if t in order else len(order)
        is_token = str(c.get("id", "")).endswith(("e", "te", "t2e", "t3e"))
        return (idx, 1 if is_token else 0, c.get("dbfId") or 0)
    cands.sort(key=rank)
    return cands[0]

rows, missing = [], []
seen_keys = set()
for s in patch["sections"]:
    if "移除" not in s["title"]:
        continue
    for name in s["names"]:
        key = (name, s["title"])
        if key in seen_keys:
            continue
        seen_keys.add(key)
        c = pick(name, s["title"])
        if not c:
            missing.append((name, s["title"]))
            continue
        rows.append({
            "name": name,
            "section": s["title"],
            "hsId": c.get("id"),
            "dbfId": c.get("dbfId"),
            "type": c.get("type"),
            "tier": c.get("techLevel"),
            "attack": c.get("attack"),
            "health": c.get("health"),
            "text": (c.get("text") or "").replace("<b>", "").replace("</b>", ""),
        })

json.dump(rows, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("移除条目", len(rows), "| 无法匹配", len(missing))
if missing:
    print("缺:", missing[:6])
print("类型分布", Counter(r["type"] for r in rows).most_common())
print("分区分布", Counter(r["section"] for r in rows).most_common())
bad = [r for r in rows if r["type"] not in ALLOWED or not r["dbfId"]]
print("异常行", len(bad))
print("红色扩音机 ->", [r for r in rows if r["name"] == "红色扩音机"])
