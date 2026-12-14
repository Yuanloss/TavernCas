#!/usr/bin/env python3
"""Build the 37.2 -> 37.2.2 change set from the official 37.2.2 notes.

This is intentionally a local data builder. It does not publish anything.
It rewrites the current v3 snapshot in place and writes the 37.2.2 meta files.
"""
from __future__ import annotations

import json
import os
import shutil
from datetime import datetime, timezone

ROOT = r"S:\TavernCas"
DATA = os.path.join(ROOT, "data")
CARDS_PATH = os.path.join(DATA, "snapshots", "v3", "cards.json")
MANIFEST_PATH = os.path.join(DATA, "snapshots", "v3", "manifest.json")
POOL_PATH = os.path.join(DATA, "meta", "pool-index.json")

SOURCE = "https://hs.blizzard.cn/news/24323167/index.html"
BUILD_VERSION = "37.2.3.62133"

# dbfId -> fields changed in 37.2.2. Text is only present where the text changed.
CARD_CHANGES: dict[int, dict] = {
    134513: {"attack": 3, "health": 3},
    95286: {"text": "圣盾。风怒。进击：移除目标的嘲讽、复生和坚韧。"},
    136053: {"tier": 5, "attack": 6, "health": 8},
    136346: {
        "attack": 8,
        "health": 6,
        "text": "在你的回合结束时，使每个类型的各一个友方随从获得+4/+3并提升此效果。",
    },
    136344: {"tier": 4, "attack": 4, "health": 6},
    133104: {"attack": 2, "health": 1},
    131716: {
        "attack": 10,
        "health": 10,
        "text": "每当一张卡牌被置入你的手牌，使你的神明获得+5/+5。",
    },
    136110: {
        "attack": 3,
        "health": 9,
        "text": "复仇（3）：在本局对战中，你的酒馆法术使随从额外获得+2/+1。",
    },
    136129: {
        "attack": 12,
        "health": 8,
        "text": "每当你对本随从施放法术，使你的野兽在本局对战中获得+3/+3（无论它们在哪）。",
    },
    59955: {
        "attack": 6,
        "health": 6,
        "text": "亡语：在本局对战中，你的野兽拥有+6/+6（无论它们在哪）。",
    },
    130711: {
        "attack": 3,
        "health": 9,
        "text": "每当你召唤野兽时，使其获得+3攻击力并永久提升此效果。",
    },
    62230: {"tier": 4},
    136112: {
        "text": "使命：一旦本随从造成40点伤害，随机获取一张等级7的随从牌。（还剩40点！）",
    },
    98939: {
        "attack": 1,
        "health": 3,
        "text": "战斗开始时：在本场战斗的剩余时间内，你的随从拥有+1攻击力。",
    },
    134521: {"attack": 2, "health": 4},
    134527: {"attack": 3, "health": 5},
    121687: {
        "attack": 8,
        "health": 8,
        "text": "在你的英雄受到伤害后，回溯该伤害并使酒馆中的随从在本回合中获得+1/+1。",
    },
    130078: {
        "attack": 5,
        "health": 5,
        "text": "战吼：在本局对战中，使酒馆中等级3或以下的随从获得+5/+5。",
    },
    132901: {
        "attack": 4,
        "health": 8,
        "text": "每当你对本随从施放法术，使酒馆中的随从在本局对战中获得+1/+2。",
    },
    92397: {"text": "在你的回合结束时，使你的龙获得+2/+1并提升此效果。"},
    116023: {"text": "战吼：对一个友方随从施放回响咆哮。"},
    60630: {"text": "在你触发一个战吼后，使你的龙获得+3/+3。"},
    134539: {
        "attack": 9,
        "health": 3,
        "text": "亡语：使你的元素获得+3/+2。（在本局对战中，你每使用过一张元素牌都会提升！）",
    },
    135215: {
        "attack": 4,
        "health": 9,
        "text": "在你的回合结束时，使你的元素获得+4/+3。你的战队中每有一个不同的额外关键词，重复一次。",
    },
    126169: {
        "attack": 3,
        "health": 1,
        "text": "亡语：在本局对战中，在酒馆刷新后，使酒馆中一个随机随从获得+6/+6。",
    },
    135023: {"text": "在一个友方随从失去圣盾后，你的酒馆法术在本局对战中使随从额外获得+2攻击力。"},
    135013: {"text": "圣盾。在你对本随从施放法术后，施放圣洁庇护。"},
    134547: {"tier": 4, "attack": 2, "health": 6},
    120025: {"tier": 3},
    108432: {"text": "在本局对战中，你每召唤过一个其他星元自动机，便拥有+4/+2。"},
    135473: {
        "tier": 4,
        "attack": 5,
        "health": 6,
        "text": "使命：一旦本随从造成15点伤害，获取一张布莱恩的好戏。（还剩15点！）",
    },
    120689: {"tier": 3, "attack": 3, "health": 3},
    122516: {
        "attack": 6,
        "health": 10,
        "text": "在你花掉10枚铸币后，随机获取一张悬赏令。（还剩10枚！）",
    },
    136262: {"text": "使命：在你的回合结束时本随从具有6点或以上攻击力，即可使你的铸币上限提高1枚。"},
    119994: {"attack": 3, "health": 5},
    132987: {"text": "使命：一旦本随从造成30点伤害，获取一张点金之触。（还剩30点！）"},
    134577: {"text": "每当你购买消耗为（2）或以下的牌，使你的海盗获得+5/+5。"},
    134585: {
        "attack": 5,
        "health": 6,
        "text": "使命：一旦对本随从施放8个法术，你的鲜血宝石在本局对战中使随从额外获得+2/+2。（还剩8个！）",
    },
    134579: {"attack": 6, "health": 7, "text": "每当一个友方随从获得一个额外关键词，本随从对你的其他随从各施放2张鲜血宝石。"},
    130149: {
        "attack": 4,
        "health": 8,
        "text": "风怒。在你的回合结束时，本随从对你的其他随从各使用一张鲜血宝石。本随从每拥有一个额外关键词，重复一次。",
    },
    134581: {
        "tier": 4,
        "attack": 5,
        "health": 5,
        "text": "发动（1）：本随从对另一个友方随从使用2张鲜血宝石。（你的战队中每有一个不同的额外关键词都会提升！）",
    },
    130145: {"attack": 4, "health": 3},
    70157: {"health": 5},
    134595: {"text": "使命：一旦15个友方随从死亡，在本局对战中你的亡灵拥有+10攻击力（无论它们在哪）。（还剩15个！）"},
    135914: {"text": "每当一个友方亡语随从死亡，你的亡灵在本局对战中拥有+3攻击力（无论它们在哪）。"},
    126451: {
        "attack": 6,
        "health": 3,
        "text": "亡语：在本局对战中，你的亡灵拥有+3攻击力，无论它们在哪。（如果在战斗之外触发，改为+6！）",
    },
    114379: {"text": "每当你即将召唤放不下的随从，使你的随从永久获得+3/+2。"},
    134589: {"text": "每当你即将召唤放不下的随从，使你生命值最高的随从获得+12/+12。"},
    113156: {"text": "每当你召唤一个亡灵，永久获得+3/+3。（如果放不下，改为+9/+9！）"},
    127109: {
        "attack": 8,
        "health": 8,
        "text": "进击：使每个类型的各一个友方随从永久获得+8/+8并提升此效果。",
    },
    126959: {"text": "发动（0）：使你在本回合中购买的下一个随从获得+30/+30并使其属性值翻倍。"},
    # tavern spells
    135260: {"text": "使一个亡灵获得“亡语：召唤一个1/1的骷髅。”"},
    136104: {"text": "在本局对战中，你的野兽拥有+2/+2（无论它们在哪）。"},
    122899: {"text": "使你具有圣盾的随从获得+4/+2。"},
    100601: {"cost": 5},
    126909: {"text": "在本局对战中，在酒馆刷新后，使酒馆中一个随机随从获得+10/+10。"},
    # duos
    134693: {"text": "在你弃掉一张非时空扭曲牌后，传递一张该牌的原始版复制。（每回合一次。）"},
    # hero power
    60212: {"text": "每局对战限一次。使一个友方随从变为金色。"},
}

RETURNING = {130294, 133455, 130311}
ADD_CARDS = [
    {
        "id": 134693, "name": "虚空祭神复制师", "type": "随从", "typeId": 4, "tier": 3,
        "attack": 5, "health": 6, "minionTypeId": 126, "minionTypeIds": [126],
        "text": "在你弃掉一张牌后，传递一张该牌的原始版复制。（每回合两次。）",
        "textRaw": "在你弃掉一张牌后，<b>传递</b>一张该牌的原始版复制。<i>（每回合两次。）</i>",
        "image": "cached", "imageGold": "cached", "source": "37.2.2 补录",
    },
    {
        "id": 130294, "name": "魔网浮灵", "type": "随从", "typeId": 4, "tier": 4,
        "attack": 4, "health": 6, "minionTypeId": 18, "minionTypeIds": [18],
        "text": "战吼，亡语：获取一张奥术吸收。",
        "textRaw": "<b>战吼，亡语：</b>获取一张奥术吸收。",
        "image": "cached", "imageGold": "cached", "source": "37.2.2 回归补录",
    },
    {
        "id": 133455, "name": "空气投球手", "type": "随从", "typeId": 4, "tier": 4,
        "attack": 6, "health": 6, "minionTypeId": 18, "minionTypeIds": [18],
        "text": "当你出售本随从时，使你的随从获得+1/+1。提升你此后投球手的效果。",
        "textRaw": "当你出售本随从时，使你的随从获得+{0}/+{1}。提升你此后投球手的效果。",
        "image": "cached", "imageGold": "cached", "source": "37.2.2 回归补录",
    },
    {
        "id": 130311, "name": "奥术吸收", "type": "酒馆法术", "typeId": 42, "tier": 4,
        "attack": None, "health": 0, "minionTypeId": 0, "minionTypeIds": [0], "cost": 1,
        "text": "使一个友方元素获得酒馆中生命值最高的随从的一半属性值。",
        "textRaw": "使一个友方元素获得酒馆中生命值最高的随从的一半属性值。",
        "image": "cached", "imageGold": "", "source": "37.2.2 回归补录",
    },
]

# dbfId: (old solo, new solo, old duos, new duos)
ARMOR = {
    134502: (12, 10, 10, 8),
    103477: (18, 15, 15, 12),
    89293: (10, 8, 8, 6),
    129173: (8, 7, 6, 5),
    136236: (18, 15, 18, 13),
    57635: (18, 16, 16, 14),
    57944: (15, 13, 13, 11),
    58535: (12, 10, 10, 8),
    60212: (12, 10, 10, 8),
    59831: (14, 18, 12, 16),
    118510: (18, 20, 15, 18),
    118509: (16, 20, 14, 18),
    61488: (8, 10, 6, 8),
    58044: (18, 20, 15, 18),
    120358: (14, 18, 12, 16),
    70838: (18, 20, 16, 18),
    57633: (15, 18, 15, 16),
    74646: (10, 15, 8, 13),
    61910: (12, 16, 10, 14),
    82110: (10, 15, 8, 13),
    67553: (16, 18, 14, 16),
    116920: (13, 17, 11, 15),
}

# dbfId -> pool changes. cost/stats/text; disabled is set separately below.
POOL_CHANGES: dict[int, dict] = {
    135966: {"cost": 2},
    136447: {"cost": 2},
    136264: {"cost": 2},
    136443: {"cost": 1},
    127430: {"cost": 1},
    126754: {"cost": 1},
    136445: {"cost": 1},
    136274: {"cost": 1},
    128111: {"cost": 2},
    135896: {"cost": 2},
    127443: {"cost": 2},
    127647: {"cost": 1},
    136139: {"cost": 1},
    135898: {"cost": 1},
    136409: {"cost": 1},
    136272: {"attack": 3, "health": 4},
    135908: {"text": "发动（3）：使你攻击力最低的两个随从的属性值翻倍。"},
    136266: {
        "cost": 2,
        "attack": 5,
        "health": 7,
        "text": "在战斗之外，每当本随从获得属性值，使你的神明获得等量属性值。",
    },
    127539: {"attack": 6, "health": 7, "text": "在你的英雄受到伤害后，回溯该伤害并使你的恶魔获得+1生命值。"},
    136342: {"text": "发动（2）：发现一张酒馆法术牌，获取一张1/1的鱼人并教会它该法术。"},
    136270: {"attack": 3, "health": 3, "text": "在本局对战中，你每弃掉一张牌，便拥有+3/+3（无论本随从在哪）。"},
    136064: {"text": "发动（2）：发现一张来自小型时空扭曲的消耗为2的随从牌。"},
    127126: {"attack": 5, "health": 4, "text": "在你触发一个亡语后，永久获得+5/+4。"},
    135912: {"attack": 4, "health": 8},
    136276: {
        "attack": 6,
        "health": 8,
        "text": "当你出售本随从，获取2张具有本随从额外关键词和属性值的磁力卫星。",
    },
    127181: {"attack": 9, "text": "圣盾。每当本随从消灭一个随从时，使你手牌中最左边的随从牌获得+6/+6。"},
    127431: {"attack": 6, "text": "亡语：在本局对战中，你的鲜血宝石使随从额外获得+3生命值。"},
    127096: {"health": 10},
    127714: {"attack": 3, "health": 4, "text": "每当一只友方野兽死亡，永久获得+3/+4。"},
    127962: {
        "attack": 3,
        "text": "复仇（3）：随机获取一张来自小型时空扭曲的消耗为1的牌。",
    },
    135007: {"attack": 6, "health": 6},
    127556: {"attack": 8, "health": 4},
    126351: {
        "attack": 5,
        "health": 5,
        "text": "嘲讽。亡语：随机使你手牌中的一张随从牌获得+10/+10并召唤它，其登场仅限本场战斗。",
    },
    127790: {"attack": 5, "health": 7},
    127868: {
        "attack": 8,
        "health": 14,
        "text": "发动（0）：弃一张牌以使本随从对你的所有随从各使用3张鲜血宝石。",
    },
    127167: {"text": "进击：本随从的属性值翻倍。（每场战斗限2次）"},
    136290: {"attack": 8, "health": 8, "text": "亡语：使你的神明获得本随从的最大攻击力。"},
    136284: {"attack": 8, "health": 6, "text": "亡语：使你的神明获得+3/+3。（在本局对战中你每弃掉一张牌都会提升！）"},
    136280: {"attack": 7, "health": 8, "text": "发动（0）：弃掉你的所有手牌。每弃掉一张，使你的随从获得+3/+3。"},
    136238: {
        "cost": 1,
        "attack": 3,
        "text": "复仇（3）：施放戈德林的祝福。",
    },
    136024: {"attack": 10, "health": 7, "text": "每当一个友方亡语随从死亡，在本局对战中，你的酒馆法术使随从额外获得+2攻击力。"},
    126584: {"attack": 10, "text": "在你使用一张亡灵牌后，在本局对战中，你的亡灵额外拥有+5攻击力。"},
    136433: {"health": 12, "text": "坚韧。发动（1）：使另一个恶魔获得+30生命值和坚韧。"},
    127780: {
        "attack": 11,
        "health": 11,
        "text": "每当酒馆刷新，酒馆额外提供两个具有+11/+11的恶魔。（每回合都会升级！）",
    },
    127739: {"health": 6, "text": "每当你使用或磁力吸附一个机械时，使你的机械获得+6/+6。"},
    128044: {"health": 14, "text": "在你触发一个亡语后，使你的随从永久获得+4/+3。"},
    127508: {
        "attack": 8,
        "health": 4,
        "text": "每当一张卡牌被置入你的手牌，使你的海盗获得+2/+3。",
    },
    126560: {"health": 8, "text": "在你花掉7枚铸币后，使酒馆中的随从在本局对战中获得+4/+4。（还剩7枚！）"},
    126578: {
        "attack": 13,
        "text": "在你使用一张等级4或以上的牌后，使你的海盗获得+5/+4。",
    },
    126548: {"health": 11, "text": "潜行。在你召唤一只野兽后，使其获得+4/+4。在你施放一个法术后提升。"},
    126574: {"attack": 5, "text": "在你使用一张鱼人牌后，使你手牌中和场上的随从获得+3/+2。"},
    126514: {"attack": 9, "health": 9, "text": "在你使用一张元素牌后，使酒馆中的随从在本局对战中获得+6/+6。"},
    126558: {"attack": 5, "text": "在你购买一张牌后，使你的恶魔获得+5/+5。"},
    136133: {"attack": 6, "health": 13},
    126398: {"text": "选择一个随从。将其变形成为你发现的等级6的随从。其属性值变为40/40。"},
}

DISABLED = {
    136286: ("duos", "战棋双打禁用"),
    135908: ("hero-power", "英雄技能来自沃恩、雷诺、泽里克、伊特努丝、米罗克或希尔瓦娜斯时禁用"),
    127129: ("hero-power", "英雄技能来自沃恩、雷诺、泽里克、伊特努丝、米罗克或希尔瓦娜斯时禁用"),
    136409: ("hero-power", "英雄技能来自沃恩、雷诺、泽里克、伊特努丝、米罗克、希尔瓦娜斯、加里维克斯、米尔豪斯、弗洛格尔、凯尔萨斯或辛达苟萨时禁用"),
}

TYPE_TO_PATCH = {
    "随从": "minion",
    "酒馆法术": "spell",
    "法术": "spell",
    "英雄": "hero",
    "饰品": "trinket",
}


def text_of(card):
    return str(card.get("text") or "")


def stats_of(card):
    return [card.get("tier") or 0, card.get("attack"), card.get("health") if "health" in card else 0]


def main():
    cards = json.load(open(CARDS_PATH, encoding="utf-8"))
    cards = [c for c in cards if int(c["id"]) != 134694]
    manifest = json.load(open(MANIFEST_PATH, encoding="utf-8"))
    pool = json.load(open(POOL_PATH, encoding="utf-8"))
    for extra in ADD_CARDS:
        existing = next((c for c in cards if int(c["id"]) == int(extra["id"])), None)
        if existing is None:
            cards.append(extra)
        else:
            for key in ("attack", "health", "tier", "minionTypeId", "minionTypeIds", "type", "typeId"):
                if key in extra:
                    existing[key] = extra[key]
    by_id = {int(c["id"]): c for c in cards}

    backup = os.path.join(DATA, ".backup-37.2.2-" + datetime.now().strftime("%Y%m%d%H%M%S"))
    os.makedirs(os.path.join(backup, "snapshots", "v3"), exist_ok=True)
    os.makedirs(os.path.join(backup, "meta"), exist_ok=True)
    shutil.copy2(CARDS_PATH, os.path.join(backup, "snapshots", "v3", "cards.json"))
    shutil.copy2(MANIFEST_PATH, os.path.join(backup, "snapshots", "v3", "manifest.json"))
    shutil.copy2(POOL_PATH, os.path.join(backup, "meta", "pool-index.json"))
    for name in ["changed-cards-37.2.json", "changes-37.2.json", "overrides.json", "hsbg-37.2.json"]:
        src = os.path.join(DATA, "meta", name)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(backup, "meta", name))

    changed = []
    change_by_id = {}

    # Apply card changes and build changed-cards entries.
    for cid, patch in CARD_CHANGES.items():
        card = by_id.get(cid)
        if not card:
            print("WARN card missing", cid)
            continue
        before = text_of(card)
        old = stats_of(card)
        changes = []
        fields = []
        for field in ("attack", "health", "tier", "cost", "text"):
            if field not in patch:
                continue
            old_value = card.get(field)
            new_value = patch[field]
            if old_value == new_value:
                continue
            card[field] = new_value
            fields.append(field)
            changes.append({"field": field, "oldValue": old_value, "newValue": new_value})
        after = text_of(card)
        if "text" in patch:
            card["textRaw"] = patch["text"]
        entry = {
            "id": cid,
            "name": card["name"],
            "section": "37.2.2 改动",
            "changeType": "changed",
            "before": before,
            "after": after,
            "beforeHtml": before,
            "afterHtml": after,
            "beforeImageId": str(cid),
            "afterImageId": str(cid),
            "beforeImage": f"{cid}-old-n.webp",
            "afterImage": f"{cid}-n.webp",
            "oldStats": old,
            "newStats": stats_of(card),
            "fields": fields,
            "changesDetail": changes,
            "note": "37.2 → 37.2.2",
            "source": SOURCE,
        }
        changed.append(entry)
        change_by_id[cid] = entry

    # Hero armor changes.
    for cid, (solo, new_solo, duos, new_duos) in ARMOR.items():
        card = by_id.get(cid)
        if not card:
            print("WARN hero missing", cid)
            continue
        card["armorSolo"] = new_solo
        card["armorDuos"] = new_duos
        card["oldArmorSolo"] = solo
        card["oldArmorDuos"] = duos
        entry = {
            "id": cid,
            "name": card["name"],
            "section": "37.2.2 英雄护甲",
            "changeType": "changed",
            "before": text_of(card),
            "after": text_of(card),
            "beforeHtml": text_of(card),
            "afterHtml": text_of(card),
            "beforeImageId": str(cid),
            "afterImageId": str(cid),
            "oldStats": stats_of(card),
            "newStats": stats_of(card),
            "fields": ["armorSolo", "armorDuos"],
            "changesDetail": [
                {"field": "armorSolo", "oldValue": solo, "newValue": new_solo},
                {"field": "armorDuos", "oldValue": duos, "newValue": new_duos},
            ],
            "note": "37.2 → 37.2.2",
            "source": SOURCE,
        }
        # existing hero-power text entry: merge instead of duplicate
        if cid in change_by_id:
            existing = change_by_id[cid]
            existing["fields"] = list(dict.fromkeys(existing["fields"] + entry["fields"]))
            existing["changesDetail"] += entry["changesDetail"]
            existing["section"] = "37.2.2 英雄与护甲"
        else:
            changed.append(entry)
            change_by_id[cid] = entry

    # Returning cards.
    returning_entries = []
    for cid in sorted(RETURNING):
        card = by_id.get(cid)
        if not card:
            print("WARN returning missing", cid)
            continue
        e = {
            "id": cid,
            "name": card["name"],
            "section": "37.2.2 回归",
            "changeType": "returning",
            "before": text_of(card),
            "after": text_of(card),
            "beforeHtml": text_of(card),
            "afterHtml": text_of(card),
            "beforeImageId": str(cid),
            "afterImageId": str(cid),
            "oldStats": stats_of(card),
            "newStats": stats_of(card),
            "fields": [],
            "changesDetail": [],
            "note": "37.2.2 回归",
            "source": SOURCE,
        }
        returned.append(e)

    # Apply pool changes; clear old 37.2 added/returning tags, keep old removed hidden.
    pool_by_id = {int(x["dbfId"]): x for x in pool.get("timewarp", []) if x.get("dbfId")}
    pool_entries = []
    for dbf, patch in POOL_CHANGES.items():
        item = pool_by_id.get(dbf)
        if not item:
            print("WARN pool missing", dbf)
            continue
        before = str(item.get("text") or "")
        old = [item.get("tier") or 0, item.get("attack"), item.get("health")]
        fields = []
        details = []
        for field in ("attack", "health", "cost", "text"):
            if field not in patch:
                continue
            oldv = item.get(field)
            newv = patch[field]
            if field == "cost":
                oldv = oldv if oldv not in ("", None) else None
            if oldv == newv:
                continue
            item[field] = newv
            fields.append(field)
            details.append({"field": field, "oldValue": oldv, "newValue": newv})
        item["changeType"] = "changed"
        item["before"] = before
        item["after"] = str(item.get("text") or "")
        item["changesDetail"] = details
        item["fields"] = fields
        item["note"] = "37.2 → 37.2.2"
        pool_entries.append({
            "dbfId": dbf,
            "name": item.get("name"),
            "cardType": "minion" if item.get("type") == "MINION" else "spell",
            "changeType": "changed",
            "tier": item.get("tier") or 0,
            "attack": item.get("attack"),
            "health": item.get("health"),
            "text": str(item.get("text") or ""),
            "oldText": before,
            "oldTier": old[0],
            "oldAttack": old[1],
            "oldHealth": old[2],
            "manaCost": item.get("cost"),
            "fields": fields,
            "changesDetail": details,
            "section": "时空扭曲改动",
        })

    for item in pool.get("timewarp", []):
        dbf = int(item.get("dbfId") or 0)
        if dbf in POOL_CHANGES:
            continue
        # Suppress old 37.2 new/returning labels. Keep removed hidden from the latest pool.
        if item.get("changeType") in ("added", "returning", "changed"):
            item["changeType"] = ""
    dbfs = set(POOL_CHANGES)
    for dbf, (scope, reason) in DISABLED.items():
        item = pool_by_id.get(dbf)
        if not item:
            print("WARN disabled missing", dbf)
            continue
        item["disabled"] = True
        item["disabledScope"] = scope
        item["disabledReason"] = reason
        # disabled cards are still shown on the board, but only minion/spell badges.
        if item.get("type") not in ("MINION", "SPELL"):
            item["disabled"] = False

    # Save current snapshot/meta.
    manifest.update({
        "dataVersion": 3,
        "patch": "37.2.2",
        "buildVersion": BUILD_VERSION,
        "gameVersion": BUILD_VERSION,
        "seasonState": "current",
        "fetchedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source": "37.2.2 官方公告 + 砰砰解析台",
        "cardCount": len(cards),
        "note": "37.2 → 37.2.2 补丁对比；不再生成 37.2.3 独立版本。",
    })
    json.dump(cards, open(CARDS_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(manifest, open(MANIFEST_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(pool, open(POOL_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # changed-cards data
    changed_all = changed + returned
    changed_all.sort(key=lambda x: (x["changeType"], x["id"]))
    changed_payload = {
        "patch": "37.2.2",
        "version": 3,
        "basePatch": "37.2",
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source": SOURCE,
        "cards": changed_all,
    }
    json.dump(changed_payload, open(os.path.join(DATA, "meta", "changed-cards-37.2.2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # overrides: only returning; no old new/removed statuses.
    overrides = {str(cid): {"isReturning": True, "status": "回归"} for cid in sorted(RETURNING) if cid in by_id}
    json.dump(overrides, open(os.path.join(DATA, "meta", "overrides-37.2.2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # hsbg-compatible patch view
    patch_cards = []
    by_patch_id = {}
    for e in changed_all:
        cid = int(e["id"])
        c = by_id.get(cid)
        if not c:
            continue
        pc = {
            "id": cid,
            "name": c["name"],
            "cardType": TYPE_TO_PATCH.get(c.get("type"), "minion"),
            "changeType": e["changeType"],
            "section": e["section"],
            "tier": c.get("tier") or 0,
            "attack": c.get("attack"),
            "health": c.get("health"),
            "minionTypes": c.get("minionTypeIds") or [],
            "keywords": [],
            "text": text_of(c),
            "oldText": e["before"],
            "oldTier": e["oldStats"][0],
            "oldAttack": e["oldStats"][1],
            "oldHealth": e["oldStats"][2],
            "tip": e.get("note"),
        }
        if "armorSolo" in c:
            pc["armorSolo"] = c["armorSolo"]
            pc["armorDuos"] = c["armorDuos"]
            pc["oldArmorSolo"] = c["oldArmorSolo"]
            pc["oldArmorDuos"] = c["oldArmorDuos"]
        patch_cards.append(pc)
        by_patch_id[cid] = pc
    for e in pool_entries:
        pc = {k: v for k, v in e.items() if k not in ("fields", "changesDetail", "dbfId")}
        pc["id"] = int(e["dbfId"])
        pc["minionTypes"] = []
        pc["keywords"] = []
        pc["disabled"] = bool(pool_by_id[e["dbfId"]].get("disabled"))
        pc["disabledReason"] = pool_by_id[e["dbfId"]].get("disabledReason")
        patch_cards.append(pc)
        by_patch_id[pc["id"]] = pc
    for dbf, (scope, reason) in DISABLED.items():
        if dbf in POOL_CHANGES:
            continue
        item = pool_by_id.get(dbf)
        if not item:
            continue
        pc = {
            "id": dbf,
            "name": item.get("name"),
            "cardType": "minion" if item.get("type") == "MINION" else "spell",
            "changeType": "changed",
            "section": "禁用卡",
            "tier": item.get("tier") or 0,
            "attack": item.get("attack"),
            "health": item.get("health"),
            "minionTypes": [],
            "keywords": [],
            "text": str(item.get("text") or ""),
            "oldText": item.get("before") or "",
            "oldTier": item.get("tier") or 0,
            "oldAttack": item.get("attack"),
            "oldHealth": item.get("health"),
            "disabled": True,
            "disabledReason": reason,
            "tip": reason,
        }
        patch_cards.append(pc)
        by_patch_id[dbf] = pc

    def ids_where(pred):
        return [int(x["id"]) for x in patch_cards if pred(x)]

    sections = [
        {"id": "minions", "label": "随从改动", "changeType": "changed", "cards": ids_where(lambda x: x["cardType"] == "minion" and x.get("section") != "时空扭曲改动" and not x.get("disabled") and x["changeType"] != "returning" and x["id"] != 134693)},
        {"id": "spells", "label": "酒馆法术改动", "changeType": "changed", "cards": ids_where(lambda x: x["cardType"] == "spell" and x.get("section") != "时空扭曲改动" and not x.get("disabled") and x["changeType"] != "returning")},
        {"id": "duos", "label": "双打改动", "changeType": "changed", "cards": ids_where(lambda x: x["id"] == 134693)},
        {"id": "heroes", "label": "英雄与护甲", "changeType": "changed", "cards": ids_where(lambda x: x["cardType"] == "hero")},
        {"id": "timewarp", "label": "时空扭曲改动", "changeType": "changed", "cards": ids_where(lambda x: x.get("section") == "时空扭曲改动" and not x.get("disabled"))},
        {"id": "returning", "label": "回归卡", "changeType": "returning", "cards": ids_where(lambda x: x["changeType"] == "returning")},
        {"id": "disabled", "label": "禁用卡", "changeType": "changed", "cards": ids_where(lambda x: x.get("disabled"))},
    ]
    hsbg = {
        "patch": "37.2.2",
        "season": "酒馆战棋",
        "intro": "对比 37.2 → 37.2.2，仅显示本次补丁的改动、回归和禁用卡。",
        "summary": {"added": 0, "returning": len(returned), "changed": len({x["id"] for x in patch_cards if x.get("changeType") == "changed"}), "removed": 0},
        "sections": [s for s in sections if s["cards"]],
        "stayingIds": [],
        "cards": patch_cards,
        "highlights": [],
    }
    json.dump(hsbg, open(os.path.join(DATA, "meta", "hsbg-37.2.2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # static version lists for the Lists page: adjusted + returning only.
    adjusted = []
    for e in changed:
        if e["changeType"] != "changed":
            continue
        c = by_id.get(int(e["id"]))
        if not c:
            continue
        adjusted.append({
            "id": e["id"],
            "name": e["name"],
            "type": c.get("type"),
            "tier": c.get("tier") or 0,
            "attack": c.get("attack"),
            "health": c.get("health"),
            "text": c.get("text"),
            "before": {"tier": e["oldStats"][0], "attack": e["oldStats"][1], "health": e["oldStats"][2], "text": e["before"]},
            "after": {"tier": c.get("tier") or 0, "attack": c.get("attack"), "health": c.get("health"), "text": c.get("text")},
        })
    returning_list = []
    for e in returned:
        c = by_id.get(int(e["id"]))
        if c:
            returning_list.append({"id": e["id"], "name": e["name"], "type": c.get("type"), "tier": c.get("tier") or 0, "attack": c.get("attack"), "health": c.get("health"), "text": c.get("text")})
    lists = {
        "version": 3,
        "baseVersion": 1,
        "counts": {"added": 0, "adjusted": len(adjusted), "removed": 0, "returning": len(returning_list)},
        "added": [],
        "adjusted": adjusted,
        "removed": [],
        "returning": returning_list,
        "hasBase": True,
        "basePoolRestricted": False,
    }
    json.dump(lists, open(os.path.join(DATA, "meta", "lists-37.2.2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # patch meta
    patch_meta = {
        "patch": "37.2.2",
        "status": "正式上线",
        "launch": "2026-12-11",
        "source": SOURCE,
        "overview": [
            {"title": "本次对比", "text": "对比 37.2 → 37.2.2，只展示本次补丁的改动、回归和禁用卡。"},
            {"title": "版本口径", "text": "本次只比较 37.2 与 37.2.2 两个内容版本；客户端构建号不单独作为补丁展示。"},
        ],
    }
    json.dump(patch_meta, open(os.path.join(DATA, "meta", "community-37.2.2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # changes-37.2.2 compatibility data
    changes_compat = {
        "patch": "37.2.2",
        "source": SOURCE,
        "categories": ["随从改动", "酒馆法术改动", "英雄与护甲", "时空扭曲改动", "回归卡", "禁用卡"],
        "glossary": "",
        "entries": [
            {"category": x.get("section", ""), "name": x["name"], "detail": x.get("tip") or x.get("note") or "", "cardId": x["id"], "hasImage": True}
            for x in patch_cards
        ],
    }
    json.dump(changes_compat, open(os.path.join(DATA, "meta", "changes-37.2.2.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    print("built 37.2.2")
    print("  cards changed:", len([e for e in changed if e["changeType"] == "changed"]))
    print("  returning:", len(returned))
    print("  pool changed:", len(pool_entries))
    print("  disabled:", len(DISABLED))
    print("  hsbg sections:", [(s["id"], len(s["cards"])) for s in hsbg["sections"]])
    print("  backup:", backup)


returned = []
# `returned` is populated in main; initialise before use.
if __name__ == "__main__":
    main()

