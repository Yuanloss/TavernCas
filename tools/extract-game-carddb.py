# -*- coding: utf-8 -*-
"""从本机炉石客户端 dbf.unity3d 提取 CARD / CARD_TAG 表（游戏本地数据）。

产出：
  data/meta/game-carddb.json     dbfId -> {hsId, name, nameEn, text, textEn}
  data/meta/game-cardtags.json   dbfId -> {tagId: value}（仅白名单标签）

用法: python tools/extract-game-carddb.py [游戏根目录]
依赖: UnityPy（本机 Python311 已装 1.25.4）
"""
import UnityPy, json, os, sys

UnityPy.config.FALLBACK_UNITY_VERSION = "6000.3.11f1"

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAME = sys.argv[1] if len(sys.argv) > 1 else r"G:\Sofeware\Hearthstone"
DBF = os.path.join(GAME, "Data", "Win", "dbf.unity3d")
META = os.path.join(ROOT, "data", "meta")
os.makedirs(META, exist_ok=True)

if not os.path.exists(DBF):
    sys.exit("找不到 dbf.unity3d: " + DBF)

env = UnityPy.load(DBF)
tables = {}
for obj in env.objects:
    if obj.type.name != 'MonoBehaviour':
        continue
    try:
        d = obj.read()
        n = getattr(d, 'm_Name', '')
    except Exception:
        continue
    if n in ('CARD', 'CARD_TAG'):
        tables[n] = obj.read_typetree()
if 'CARD' not in tables:
    sys.exit('dbf 中未找到 CARD 表')
print('CARD 记录', len(tables['CARD']['Records']), '· CARD_TAG 记录',
      len(tables.get('CARD_TAG', {}).get('Records', [])))

# 语言列顺序（游戏内固定）：en, de, esES, esMX, fr, it, ja, ko, pl, ptBR, ru, th, zhCN, zhTW
ZH_CN = 12


def pick_loc(loc):
    if not isinstance(loc, dict):
        return ''
    vals = loc.get('m_locValues') or []
    if len(vals) > ZH_CN and vals[ZH_CN]:
        return vals[ZH_CN]
    return vals[0] if vals else ''


def clean(t):
    if not t:
        return ''
    t = t.replace('[x]', '').replace('_', ' ')
    # 变体分隔符 @ 之前的第一个版本即当前版本
    if '@' in t:
        head, tail = t.split('@', 1)
        if '{' in tail:
            t = head
    return ' '.join(t.split())


cards = {}
for r in tables['CARD']['Records']:
    cid = r.get('m_ID')
    if not cid:
        continue
    cards[str(cid)] = {
        'id': cid,
        'hsId': r.get('m_noteMiniGuid') or '',
        'name': clean(pick_loc(r.get('m_name'))),
        'nameEn': (r.get('m_name') or {}).get('m_locValues', [''])[0],
        'text': clean(pick_loc(r.get('m_textInHand'))),
        'textEn': (r.get('m_textInHand') or {}).get('m_locValues', [''])[0],
        'flavor': clean(pick_loc(r.get('m_flavorText'))),
    }

# 标签白名单：脚本数据 NUM_0..NUM_7（2..9）、攻击 47、生命 45、费用 48、耐久 49、科技等级 1452
WHITELIST = set(range(1, 11)) | {45, 47, 48, 49, 1452}
tags = {}
for r in tables.get('CARD_TAG', {}).get('Records', []):
    t = r['m_tagId']
    if t not in WHITELIST:
        continue
    tags.setdefault(str(r['m_cardId']), {})[str(t)] = r['m_tagValue']

json.dump(cards, open(os.path.join(META, 'game-carddb.json'), 'w', encoding='utf-8'), ensure_ascii=False)
json.dump(tags, open(os.path.join(META, 'game-cardtags.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('写出 game-carddb.json', len(cards), '张 · game-cardtags.json', len(tags), '张')
for cid in ('119996', '130711', '112082'):
    c = cards.get(cid, {})
    print(' 校验', cid, c.get('name'), '|', (c.get('text') or '')[:70])
