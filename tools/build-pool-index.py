import json
from collections import Counter

HS = r"S:\TavernCas\data\meta\hsjson-latest.json"
PATCH = r"S:\TavernCas\data\meta\community-37.2.json"
OUT = r"S:\TavernCas\data\meta\pool-index.json"

cards = json.load(open(HS, encoding="utf-8"))
patch = json.load(open(PATCH, encoding="utf-8"))
ALLOWED = {"MINION", "BATTLEGROUND_SPELL", "SPELL", "BATTLEGROUND_TRINKET"}

byname = {}
for c in cards:
    if c.get("set") != "BATTLEGROUNDS":
        continue
    byname.setdefault(c.get("name"), []).append(c)

def pick(name, prefer=("MINION", "BATTLEGROUND_SPELL", "BATTLEGROUND_TRINKET", "SPELL")):
    cands = [c for c in byname.get(name, []) if c.get("type") in ALLOWED]
    if not cands:
        return None
    cands.sort(key=lambda c: (
        prefer.index(c.get("type")) if c.get("type") in prefer else 99,
        1 if str(c.get("id", "")).endswith(("e", "te", "t2e", "t3e")) else 0,
        c.get("dbfId") or 0))
    return cands[0]

def build(kind, names):
    rows, missing = [], []
    seen = set()
    for name in names:
        if name in seen:
            continue
        seen.add(name)
        c = pick(name)
        if not c:
            missing.append(name)
            continue
        rows.append({
            "pool": kind,
            "name": name,
            "hsId": c.get("id"),
            "dbfId": c.get("dbfId"),
            "type": c.get("type"),
            "tier": c.get("techLevel"),
            "text": (c.get("text") or "").replace("<b>", "").replace("</b>", ""),
            "attack": c.get("attack"),
            "health": c.get("health"),
        })
    return rows, missing

# 时空扭曲：所有含「时空扭曲」的分区
tw_names = []
for s in patch["sections"]:
    if "时空扭曲" in s["title"]:
        tw_names += list(s.get("names") or [])
tw_rows, tw_missing = build("timewarp", tw_names)

# 伙伴：从英雄的 battlegroundsBuddyDbfId 取
by_id = {c.get("dbfId"): c for c in cards}
buddy_rows, buddy_missing = [], []
seen_b = set()
for c in cards:
    if c.get("set") != "BATTLEGROUNDS" or c.get("type") != "HERO":
        continue
    bid = c.get("battlegroundsBuddyDbfId")
    if not bid or bid in seen_b:
        continue
    seen_b.add(bid)
    buddy = by_id.get(bid)
    if not buddy:
        continue
    buddy_rows.append({
        "pool": "buddy",
        "name": buddy.get("name"),
        "hsId": buddy.get("id"),
        "dbfId": buddy.get("dbfId"),
        "type": buddy.get("type"),
        "tier": buddy.get("techLevel"),
        "text": (buddy.get("text") or "").replace("<b>", "").replace("</b>", ""),
        "attack": buddy.get("attack"),
        "health": buddy.get("health"),
        "owner": c.get("name"),
    })

data = {"timewarp": tw_rows, "buddy": buddy_rows}
json.dump(data, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("时空扭曲", len(tw_rows), "缺", len(tw_missing), tw_missing[:5])
print("伙伴", len(buddy_rows))
print("时空扭曲类型", Counter(r["type"] for r in tw_rows).most_common())
print("伙伴类型", Counter(r["type"] for r in buddy_rows).most_common())
print("样例", json.dumps(tw_rows[:2], ensure_ascii=False)[:300])
print("伙伴样例", json.dumps(buddy_rows[:2], ensure_ascii=False)[:300])
