#!/usr/bin/env python3
"""Self-check for the 37.2 -> 37.2.2 data conversion."""
from __future__ import annotations

import json
import os
import sys

ROOT = r"S:\TavernCas"
DATA = os.path.join(ROOT, "data")
ERRORS: list[str] = []
WARNINGS: list[str] = []


def load(rel):
    return json.load(open(os.path.join(DATA, rel), encoding="utf-8"))


def check(ok, message):
    if not ok:
        ERRORS.append(message)


def warn(ok, message):
    if not ok:
        WARNINGS.append(message)


cards = load("snapshots/v3/cards.json")
manifest = load("snapshots/v3/manifest.json")
pool = load("meta/pool-index.json")
changed = load("meta/changed-cards-37.2.2.json")
overrides = load("meta/overrides-37.2.2.json")
lists = load("meta/lists-37.2.2.json")
hsbg = load("meta/hsbg-37.2.2.json")
by_id = {int(c["id"]): c for c in cards}

check(manifest.get("patch") == "37.2.2", "manifest patch 不是 37.2.2")
check(manifest.get("cardCount") == len(cards), "manifest cardCount 不一致")
check(len(cards) == 882, f"v3 卡牌数 {len(cards)}，期望 882")
check(manifest.get("buildVersion") == "37.2.3.62133", "buildVersion 不正确")
check(len(overrides) == 3, f"回归 overrides 数量 {len(overrides)}，期望 3")
check(lists.get("counts", {}).get("removed") == 0, "lists removed 不为 0")
check(lists.get("counts", {}).get("added") == 0, "lists added 不为 0")
check(lists.get("counts", {}).get("returning") == 3, "lists returning 不是 3")
check(hsbg.get("patch") == "37.2.2", "hsbg patch 不是 37.2.2")
check(hsbg.get("summary", {}).get("returning") == 3, "hsbg returning 不是 3")
check(hsbg.get("summary", {}).get("changed") == 136, "hsbg changed 不是 136")
check(hsbg.get("summary", {}).get("added") == 0, "hsbg added 不为 0")
check(hsbg.get("summary", {}).get("removed") == 0, "hsbg removed 不为 0")

# Required exact after values from the official notes.
EXPECT = {
    134513: {"attack": 3, "health": 3},
    136053: {"tier": 5, "attack": 6, "health": 8},
    136346: {"attack": 8, "health": 6},
    136344: {"tier": 4, "attack": 4, "health": 6},
    133104: {"attack": 2, "health": 1},
    131716: {"attack": 10, "health": 10},
    136110: {"attack": 3, "health": 9},
    136129: {"attack": 12, "health": 8},
    59955: {"attack": 6, "health": 6},
    130711: {"attack": 3, "health": 9},
    62230: {"tier": 4},
    98939: {"attack": 1, "health": 3},
    134521: {"attack": 2, "health": 4},
    134527: {"attack": 3, "health": 5},
    121687: {"attack": 8, "health": 8},
    130078: {"attack": 5, "health": 5},
    132901: {"attack": 4, "health": 8},
    134539: {"attack": 9, "health": 3},
    135215: {"attack": 4, "health": 9},
    126169: {"attack": 3, "health": 1},
    135013: {},
    134547: {"tier": 4, "attack": 2, "health": 6},
    120025: {"tier": 3},
    135473: {"tier": 4, "attack": 5, "health": 6},
    120689: {"tier": 3, "attack": 3, "health": 3},
    122516: {"attack": 6, "health": 10},
    119994: {"attack": 3, "health": 5},
    134585: {"attack": 5, "health": 6},
    134579: {"attack": 6, "health": 7},
    130149: {"attack": 4, "health": 8},
    134581: {"tier": 4, "attack": 5, "health": 5},
    130145: {"attack": 4, "health": 3},
    70157: {"health": 5},
    126451: {"attack": 6, "health": 3},
    127109: {"attack": 8, "health": 8},
    134693: {"attack": 5, "health": 6},
    100601: {"cost": 5},
}
for cid, expected in EXPECT.items():
    c = by_id.get(cid)
    check(c is not None, f"缺少改动卡 {cid}")
    if not c:
        continue
    for field, value in expected.items():
        check(c.get(field) == value, f"{cid} {field}={c.get(field)}，期望 {value}")

# Text checks: important changes must contain the new wording.
TEXT = {
    95286: "嘲讽、复生和坚韧",
    135260: "召唤一个1/1的骷髅",
    136104: "+2/+2",
    122899: "+4/+2",
    126909: "+10/+10",
    116023: "对一个友方随从",
    135023: "+2攻击力",
    134693: "非时空扭曲牌",
}
for cid, phrase in TEXT.items():
    c = by_id.get(cid)
    check(c is not None and phrase in str(c.get("text") or ""), f"{cid} 文本缺少: {phrase}")

# Armor values: all 22 heroes and a spot check on both modes.
ARMOR = {
    134502: (10, 8), 103477: (15, 12), 89293: (8, 6), 129173: (7, 5),
    136236: (15, 13), 57635: (16, 14), 57944: (13, 11), 58535: (10, 8),
    60212: (10, 8), 59831: (18, 16), 118510: (20, 18), 118509: (20, 18),
    61488: (10, 8), 58044: (20, 18), 120358: (18, 16), 70838: (20, 18),
    57633: (18, 16), 74646: (15, 13), 61910: (16, 14), 82110: (15, 13),
    67553: (18, 16), 116920: (17, 15),
}
for cid, (solo, duos) in ARMOR.items():
    c = by_id.get(cid)
    check(c is not None and c.get("armorSolo") == solo and c.get("armorDuos") == duos,
          f"{cid} 护甲错误")

# Returning cards.
for cid in (130294, 133455, 130311):
    check(cid in by_id, f"回归卡 {cid} 未加入 v3")

# Pool checks.
pool_by = {int(x["dbfId"]): x for x in pool.get("timewarp", []) if x.get("dbfId")}
POOL_EXPECT = {
    135966: {"cost": 2}, 136447: {"cost": 2}, 136264: {"cost": 2},
    136443: {"cost": 1}, 127430: {"cost": 1}, 126754: {"cost": 1},
    136445: {"cost": 1}, 136274: {"cost": 1}, 128111: {"cost": 2},
    135896: {"cost": 2}, 127443: {"cost": 2}, 127647: {"cost": 1},
    136139: {"cost": 1}, 135898: {"cost": 1}, 136409: {"cost": 1},
    136272: {"attack": 3, "health": 4}, 136266: {"attack": 5, "health": 7},
    127539: {"attack": 6, "health": 7}, 136270: {"attack": 3, "health": 3},
    127126: {"attack": 5, "health": 4}, 135912: {"attack": 4, "health": 8},
    136276: {"attack": 6, "health": 8}, 127181: {"attack": 9},
    127431: {"attack": 6}, 127096: {"health": 10}, 127714: {"attack": 3, "health": 4},
    127962: {"attack": 3}, 135007: {"attack": 6, "health": 6},
    127556: {"attack": 8, "health": 4}, 126351: {"attack": 5, "health": 5},
    127790: {"attack": 5, "health": 7}, 127868: {"attack": 8, "health": 14},
    136290: {"attack": 8, "health": 8}, 136284: {"attack": 8, "health": 6},
    136280: {"attack": 7, "health": 8}, 136238: {"cost": 1, "attack": 3},
    136024: {"attack": 10, "health": 7}, 126584: {"attack": 10},
    136433: {"health": 12}, 127780: {"attack": 11, "health": 11},
    127739: {"health": 6}, 128044: {"health": 14}, 127508: {"attack": 8, "health": 4},
    126560: {"health": 8}, 126578: {"attack": 13}, 126548: {"health": 11},
    126574: {"attack": 5}, 126514: {"attack": 9, "health": 9},
    126558: {"attack": 5}, 136133: {"attack": 6, "health": 13},
}
for dbf, expected in POOL_EXPECT.items():
    item = pool_by.get(dbf)
    check(item is not None, f"缺少时空扭曲 {dbf}")
    if not item:
        continue
    for field, value in expected.items():
        check(item.get(field) == value, f"pool {dbf} {field}={item.get(field)}，期望 {value}")

# Disabled cards: only minions/spells, exactly four timewarp entries.
disabled = [x for x in pool.get("timewarp", []) if x.get("disabled")]
check(len(disabled) == 4, f"禁卡数量 {len(disabled)}，期望 4")
for item in disabled:
    check(item.get("type") in ("MINION", "SPELL"), f"禁卡 {item.get('dbfId')} 不是随从/法术")

# Sections should not duplicate returning/disabled into normal sections.
section_ids = {s["id"]: s.get("cards", []) for s in hsbg.get("sections", [])}
check(len(section_ids.get("minions", [])) == 51, "随从改动区不是 51")
check(len(section_ids.get("spells", [])) == 5, "法术改动区不是 5")
check(len(section_ids.get("duos", [])) == 1, "双打改动区不是 1")
check(len(section_ids.get("heroes", [])) == 22, "英雄护甲区不是 22")
check(len(section_ids.get("timewarp", [])) == 53, "时空扭曲区不是 53")
check(len(section_ids.get("returning", [])) == 3, "回归区不是 3")
check(len(section_ids.get("disabled", [])) == 4, "禁用区不是 4")
all_section_ids = [cid for ids in section_ids.values() for cid in ids]
check(len(all_section_ids) == len(set(all_section_ids)), "hsbg 区块存在重复卡")
check(len(all_section_ids) == 139, "hsbg 区块总数不是 139")

# New/missing images.
for cid in [130294, 133455, 130311]:
    check(os.path.exists(os.path.join(DATA, "images", f"{cid}-n.webp")), f"回归卡缺图 {cid}")
for cid in [134513, 136344, 131716, 136276, 136286, 127129]:
    check(os.path.exists(os.path.join(DATA, "images", f"{cid}-n.webp")), f"改动卡缺图 {cid}")

# Old v2 must not be an active snapshot.
check(not os.path.exists(os.path.join(DATA, "snapshots", "v2")), "旧 v2 仍在活动 snapshots")

print("== 37.2.2 self-check ==")
print("cards", len(cards), "changed entries", len(changed.get("cards", [])), "returning", len(overrides))
print("sections", [(k, len(v)) for k, v in section_ids.items()])
print("errors", len(ERRORS), "warnings", len(WARNINGS))
for e in ERRORS:
    print("[E]", e)
for w in WARNINGS:
    print("[W]", w)
sys.exit(1 if ERRORS else 0)
