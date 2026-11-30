# -*- coding: utf-8 -*-
"""重建 v2 历史基线快照（第14赛季 / 37.0.3）。

只读取 37.0.3 官方卡牌数据（hsjson build 256589）与 37.2 页面关系，不改 v1（37.2）数据。

卡池（S14）：
- v1 中 37.2 关系为「保留 / 改动」的卡
- 37.2 移除名单中的标准池卡（不含时空扭曲池）
文本/属性/卡图按版本：
- 改动卡：37.2 页面「改动前」文本与数值，卡图标记使用 -old-n
- 移除卡：37.2 移除名单文本
- 保留卡：v1 干净文本 + 37.0.3 数值
- 英雄：英雄技能描述（v1 文本；改动英雄用页面改动前）
"""
import json, os, re, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
META = os.path.join(DATA, 'meta')
SNAPS = os.path.join(DATA, 'snapshots')
CACHE = os.path.join(DATA, '.tmp', 'hsjson-256589.json')
URL = 'https://api.hearthstonejson.com/v1/256589/zhCN/cards.json'

RACE_ID = {'BEAST': 20, 'MECH': 17, 'MECHANICAL': 17, 'QUILBOAR': 43, 'MURLOC': 14, 'DRAGON': 24,
           'ELEMENTAL': 18, 'PIRATE': 23, 'DEMON': 15, 'UNDEAD': 11, 'NAGA': 92,
           'ABERRATION': 126, 'ALL': 26}
TYPE_ZH = {'MINION': '随从', 'SPELL': '法术', 'HERO': '英雄',
           'BATTLEGROUND_SPELL': '酒馆法术', 'BATTLEGROUND_TRINKET': '饰品',
           'BATTLEGROUND_ANOMALY': '畸变', 'BATTLEGROUND_QUEST_REWARD': '奖励'}
KW_BY_EN = {'Divine Shield': 3, 'Taunt': 1, 'Windfury': 11, 'Deathrattle': 12, 'Battlecry': 8,
            'Reborn': 78, 'Magnetic': 66, 'Spellcraft': 234, 'Avenge': 198, 'Venomous': 261,
            'Stealth': 6, 'Discover': 21, 'Rally': 360, 'Pass': 300, 'Refresh': 196,
            'Activate': 434, 'Poisonous': 32}
KW_BY_TEXT = [('任务：', 31), ('鲜血宝石', 109), ('塑造法术', 234), ('复生', 78), ('嘲讽', 1),
              ('圣盾', 3), ('风怒', 11), ('亡语', 12), ('战吼', 8), ('磁力', 66), ('烈毒', 261),
              ('剧毒', 32), ('潜行', 6), ('复仇（', 198), ('传递', 300), ('刷新', 196), ('进击', 360)]


def norm_mech(s):
    return re.sub(r'[^A-Z0-9]', '', str(s or '').upper())


MECH2KW = {norm_mech(k): v for k, v in KW_BY_EN.items()}


def strip_tags(s):
    return re.sub(r'<[^>]+>', '', s or '').replace('&nbsp;', ' ').strip()


def load(p, fb):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return fb


def fetch_cards():
    if os.path.exists(CACHE):
        cards = load(CACHE, [])
        if cards:
            return cards
    req = urllib.request.Request(URL, headers={'User-Agent': 'Mozilla/5.0'})
    raw = urllib.request.urlopen(req, timeout=180).read()
    cards = json.loads(raw)
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    open(CACHE, 'wb').write(raw)
    return cards


def race_ids(races):
    out = []
    for r in races or []:
        rid = RACE_ID.get(str(r or '').upper())
        if rid is not None and rid not in out:
            out.append(rid)
    return out


def keyword_ids(rec, text):
    ids = []
    for m in rec.get('mechanics') or []:
        i = MECH2KW.get(norm_mech(m))
        if i and i not in ids:
            ids.append(i)
    for kw, i in KW_BY_TEXT:
        if kw in text and i not in ids:
            ids.append(i)
    return ids


def main():
    cards37 = fetch_cards()
    by37 = {c['dbfId']: c for c in cards37 if c.get('dbfId')}

    v1 = {c['id']: c for c in load(os.path.join(SNAPS, 'v1', 'cards.json'), [])}
    overrides = load(os.path.join(META, 'overrides.json'), {})
    removed = load(os.path.join(META, 'removed-index.json'), [])
    hsbg = {c['id']: c for c in load(os.path.join(META, 'hsbg-37.2.json'), {}).get('cards', [])}
    rem_by = {r['dbfId']: r for r in removed if r.get('dbfId')}

    status = {cid: (overrides.get(str(cid)) or {}).get('status') or '保留' for cid in v1}
    keep = [cid for cid in v1 if status[cid] in ('保留', '改动')]
    rem_std = [r['dbfId'] for r in removed if '时空扭曲' not in r['section'] and r.get('dbfId')]
    ids = list(dict.fromkeys(keep + rem_std))

    out = []
    missing_img = []
    changed_ids = []
    for cid in ids:
        base37 = by37.get(cid) or {}
        h = hsbg.get(cid) or {}
        is_changed = h.get('changeType') == 'changed' and bool(h.get('oldText'))
        if is_changed:
            changed_ids.append(cid)
        typ = (v1.get(cid) or {}).get('type')
        if not typ:
            if cid in rem_by:
                typ = {'MINION': '随从', 'BATTLEGROUND_SPELL': '酒馆法术', 'BATTLEGROUND_TRINKET': '饰品'}.get(rem_by[cid].get('type'), '其他')
            else:
                typ = TYPE_ZH.get(base37.get('type'))
        if not typ or typ == '其他':
            continue

        # 文本 / 数值 / 卡图 按版本
        if is_changed:
            text = strip_tags(h.get('oldText'))
            text_raw = h.get('oldText') or text
            tier = h.get('oldTier')
            attack = h.get('oldAttack')
            health = h.get('oldHealth')
        elif cid in rem_by:
            r = rem_by[cid]
            text = r.get('text') or ''
            text_raw = text
            tier = r.get('tier')
            attack = r.get('attack')
            health = r.get('health')
        else:
            text = (v1.get(cid) or {}).get('text') or ''
            text_raw = (v1.get(cid) or {}).get('textRaw') or text
            tier = base37.get('techLevel') if isinstance(base37.get('techLevel'), int) and base37['techLevel'] > 0 else 0
            attack = base37.get('attack')
            health = base37.get('health')
            if typ == '英雄':
                health = (v1.get(cid) or {}).get('health') or 30

        if typ == '英雄':
            tier = 0
            if not text and cid in v1:
                text = v1[cid].get('text') or ''
                text_raw = v1[cid].get('textRaw') or text

        races = race_ids(base37.get('races') or ([base37['race']] if base37.get('race') else []))
        if not races and cid in v1:
            races = [int(x) for x in (v1[cid].get('minionTypeIds') or []) if int(x) != 0]
        if typ == '随从' and not races:
            races = [0]
        if not races:
            races = [0]

        has_n = os.path.exists(os.path.join(DATA, 'images', '%s-n.webp' % cid))
        has_g = os.path.exists(os.path.join(DATA, 'images', '%s-g.webp' % cid))
        old_n = os.path.exists(os.path.join(DATA, 'images', '%s-old-n.webp' % cid))
        old_g = os.path.exists(os.path.join(DATA, 'images', '%s-old-g.webp' % cid))
        if not has_n:
            missing_img.append(cid)
        live = v1.get(cid) or {}
        out.append({
            'id': cid,
            'name': (v1.get(cid) or {}).get('name') or (rem_by.get(cid) or {}).get('name') or base37.get('name') or '',
            'text': text,
            'textRaw': text_raw,
            'flavor': base37.get('flavor') or '',
            'tier': tier if tier is not None else 0,
            'type': typ,
            'typeId': None,
            'minionTypeId': races[0],
            'minionTypeIds': races,
            'attack': attack,
            'health': health if health is not None else (30 if typ == '英雄' else 0),
            'keywordIds': keyword_ids(base37, text),
            'spellSchoolId': 0,
            'hero': typ == '英雄',
            'quest': 'QUEST' in [str(m).upper() for m in (base37.get('mechanics') or [])] or text.startswith('任务'),
            'reward': typ == '奖励',
            'duosOnly': bool(live.get('duosOnly')),
            'solosOnly': bool(live.get('solosOnly')),
            'childIds': [],
            'upgradeId': None,
            'parentId': 0,
            'image': 'cached' if has_n else '',
            'imageGold': 'cached' if has_g else '',
            'artOld': bool(is_changed and old_n),
            'artOldGold': bool(is_changed and old_g),
            'artist': base37.get('artist') or '',
            'slug': base37.get('id') or str(cid),
        })

    out.sort(key=lambda x: (x['tier'] or 99, x['type'], x['name']))
    dir2 = os.path.join(SNAPS, 'v2')
    os.makedirs(dir2, exist_ok=True)
    json.dump(out, open(os.path.join(dir2, 'cards.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    manifest = {
        'dataVersion': 2,
        'fetchedAt': '2026-11-03T00:00:00.000Z',
        'source': 'api.hearthstonejson.com build 256589（37.0.3）+ 37.2 页面改动前数据',
        'patch': '37.0.3',
        'season': '酒馆战棋第14赛季 · 达拉然的黑暗之赐',
        'seasonState': 'archived',
        'cardCount': len(out),
        'imageCount': sum(1 for x in out if x['image'] == 'cached'),
        'note': '按 37.0.3 官方数据重建：仅 S14 卡池；改动卡文本/数值取 37.2 页面「改动前」，卡图用 -old-*；英雄补英雄技能描述',
        'poolRestricted': True,
    }
    json.dump(manifest, open(os.path.join(dir2, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    from collections import Counter
    print('v2 写入', len(out), '张 · 改动卡', len(changed_ids), '· 旧卡图', sum(1 for x in out if x['artOld']),
          '· 缺图', len(missing_img), missing_img[:5])
    print('类型', dict(Counter(x['type'] for x in out)))
    print('英雄描述为空', sum(1 for x in out if x['type'] == '英雄' and not x['text']))


if __name__ == '__main__':
    main()
