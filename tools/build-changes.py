import json, os

SNAP = r"S:\TavernCas\data\snapshots\v1\cards.json"
OUT = r"S:\TavernCas\data\meta\changes-37.2.json"
IMG = r"S:\TavernCas\data\images"

snap = json.load(open(SNAP, encoding="utf-8"))
byname = {}
for c in snap:
    byname.setdefault(c["name"], []).append(c)

pool = json.load(open(r"S:\TavernCas\data\meta\pool-index.json", encoding="utf-8"))
pool_by_name = {}
for group in pool.values():
    for item in group:
        pool_by_name.setdefault(item["name"], item["dbfId"])

def card_id(name):
    hits = byname.get(name) or []
    if hits:
        return hits[0]["id"]
    return pool_by_name.get(name)

def find_by_text(keyword, type_hint=None):
    for c in snap:
        if keyword in (c.get("text") or "") and (type_hint is None or c["type"] == type_hint):
            return c["id"]
    return None

ENTRIES = [
    ("新英雄", "伊特努丝", "第一回合直接进入大型时空扭曲；锁定的牌需花掉 45 枚铸币后解锁。"),
    ("新英雄", "大头目梵妮莎", "2 费发现一个等级 1 随从；本回合每购买一个随从，发现等级提升 1。"),

    ("英雄改动", "穆克拉", "改为「香蕉明猩」：每回合开始获取 2 张香蕉果盘，其他所有人各获 1 张。"),

    ("英雄对局限制", "克隆大师泽里克", "解除时空扭曲限制。"),
    ("英雄对局限制", "辛达苟萨", "海盗对局中禁用。"),
    ("英雄对局限制", "米尔豪斯·法力风暴", "海盗对局中禁用。"),
    ("英雄对局限制", "无限巨龙姆诺兹多", "不再在畸变怪对局中禁用。"),
    ("英雄对局限制", "米罗克", "不再在畸变怪对局中禁用。"),

    ("神明（旧神）", "克苏恩", "神明召唤：仍需 4 个友方畸变怪（种族）死亡。"),
    ("神明（旧神）", "亚煞极", "神明召唤：仍需 4 个友方畸变怪（种族）死亡。"),
    ("神明（旧神）", "恩佐斯", "新神明：只需 3 个友方畸变怪（种族）死亡；所有神明改为在最近死亡的畸变怪处召唤。"),

    ("机制与系统", "使命", "完成卡牌指定目标后获得一次性奖励；部分卡显示剩余计数。"),
    ("机制与系统", "坚韧", "被攻击时受到的伤害减半（向上取整）；加入额外关键词池，潜行暂时退出。"),
    ("机制与系统", "元素祈咒", "四种酒馆法术提供属性；对元素施放时额外给予直到下回合的关键词。"),
    ("机制与系统", "时空扭曲酒馆回归", "第 6 / 第 9 回合用时光标记购买特殊牌。"),
    ("机制与系统", "饰品轮换下线", "37.2 上线时饰品机制轮换下线（37.0.3 仍保留）。"),
]

# 机制类用一个代表性卡做缩略图
subjects = {
    "使命": "聚集的奴隶主",
    "坚韧": "强韧地狱犬",
    "元素祈咒": "土之祈咒",
    "时空扭曲酒馆回归": "时空扭曲之果",
    "饰品轮换下线": "阿格姆标签",
}

rows, unresolved = [], []
for category, name, detail in ENTRIES:
    cid = card_id(subjects.get(name, name))
    if cid is None:
        unresolved.append(name)
    rows.append({
        "category": category,
        "name": name,
        "detail": detail,
        "cardId": cid,
        "hasImage": bool(cid and os.path.exists(os.path.join(IMG, str(cid) + "-n.webp"))),
    })

OTHERS = [
    ("其他内容", "竞技模式调整", "公告包含竞技模式更新（选牌与轮抽规则），本工具不展开。"),
    ("其他内容", "限时乱斗双打", "37.2 期间限时开放双人乱斗模式。"),
    ("其他内容", "赠送五张活动卡牌", "活动期间登录赠送 5 张新卡牌。"),
    ("其他内容", "奖励路线与外观更新", "新增奖励路线奖励与英雄皮肤等外观。"),
]
for category, name, detail in OTHERS:
    rows.append({"category": category, "name": name, "detail": detail, "cardId": None, "hasImage": False})

out = {
    "patch": "37.2",
    "source": "hs.blizzard.cn/news/24316976 + bg-db 37.2",
    "categories": ["新英雄", "英雄改动", "英雄对局限制", "神明（旧神）", "机制与系统", "其他内容"],
    "glossary": "畸变怪＝种族；畸变（模式）＝全局规则；神明＝旧神（克苏恩 / 亚煞极 / 恩佐斯）",
    "entries": rows,
}
json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

from collections import Counter
print("条目", len(rows), "| 有图", sum(1 for r in rows if r["hasImage"]), "| 未解析", unresolved)
print("分类", Counter(r["category"] for r in rows).most_common())
