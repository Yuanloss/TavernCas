# -*- coding: utf-8 -*-
"""按 hsbg.cards 接口（S14 live / S15 upcoming）迁移本地 v1/v2 字段。

- 有交集的卡：采用站点名称、描述、星级、攻击/生命、种族、关键词、单双打标记、画师/风味
- 站点缺少的卡：保留本地数据
- 英雄：站点英雄卡无文本，保留本地英雄技能描述
- 改动表：本地 79 条为主，补入站点 live→upcoming 可计算的改动（站点版本对比）
"""
import json, os, re, shutil, time

ROOT = r'S:\TavernCas'
DATA = os.path.join(ROOT, 'data')
META = os.path.join(DATA, 'meta')
SNAPS = os.path.join(DATA, 'snapshots')
IMG = os.path.join(DATA, 'images')
UP = os.path.join(DATA, '.tmp', 'hsbg-upcoming-zh-cn.json')
LIVE = os.path.join(DATA, '.tmp', 'hsbg-live-zh-cn.json')

RACE_ID = {'BEAST': 20, 'MECH': 17, 'MECHANICAL': 17, 'QUILBOAR': 43, 'MURLOC': 14, 'DRAGON': 24,
           'ELEMENTAL': 18, 'PIRATE': 23, 'DEMON': 15, 'UNDEAD': 11, 'NAGA': 92,
           'ABERRATION': 126, 'ALL': 26}
KW_BY_EN = {'Divine Shield': 3, 'Taunt': 1, 'Windfury': 11, 'Deathrattle': 12, 'Battlecry': 8,
            'Reborn': 78, 'Magnetic': 66, 'Spellcraft': 234, 'Avenge': 198, 'Venomous': 261,
            'Stealth': 6, 'Discover': 21, 'Rally': 360, 'Pass': 300, 'Refresh': 196,
            'Activate': 434, 'Poisonous': 32}


def load(p, fb=None):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return fb


def strip_tags(t):
    return re.sub(r'<[^>]+>', '', t or '').replace('&nbsp;', ' ').strip()


def race_ids(names):
    out = []
    for n in names or []:
        rid = RACE_ID.get(str(n or '').upper())
        if rid is not None and rid not in out:
            out.append(rid)
    return out


def keyword_ids(site_card, old_ids):
    ids = [int(x) for x in (old_ids or []) if int(x)]
    for name in site_card.get('keywords') or []:
        i = KW_BY_EN.get(name)
        if i and i not in ids:
            ids.append(i)
    return ids


def has_img(cid, suf):
    p = os.path.join(IMG, '%s%s.webp' % (cid, suf))
    return os.path.exists(p) and os.path.getsize(p) > 1000


def merge_card(base, site, keep_type=True):
    """用站点字段更新一张本地卡（base 会被复制）。"""
    c = dict(base)
    if not site:
        return c
    typ = c.get('type')
    if site.get('name'):
        c['name'] = site['name']
    # 文本：英雄站点为空，保留本地英雄技能描述
    stext = site.get('text') or ''
    if stext.strip():
        c['text'] = strip_tags(stext)
        c['textRaw'] = stext
    if site.get('tier') is not None:
        c['tier'] = site.get('tier') or 0
    if typ == '随从':
        if site.get('attack') is not None:
            c['attack'] = site.get('attack')
        if site.get('health') is not None:
            c['health'] = site.get('health')
    elif typ == '英雄':
        c['attack'] = None
        if site.get('health'):
            c['health'] = site.get('health')
    else:
        c['attack'] = None
        c['health'] = 0
        if typ in ('酒馆法术', '法术') and site.get('tier') is not None:
            c['tier'] = site.get('tier') or 0
    races = race_ids(site.get('minionTypes') or [])
    if races:
        c['minionTypeIds'] = races
        c['minionTypeId'] = races[0]
    elif typ in ('随从',):
        c['minionTypeIds'] = [c.get('minionTypeId') or 0]
    c['keywordIds'] = keyword_ids(site, c.get('keywordIds'))
    c['duosOnly'] = bool(site.get('isDuosOnly'))
    c['solosOnly'] = bool(site.get('isSolosOnly'))
    c['hero'] = typ == '英雄'
    c['quest'] = bool(site.get('isQuest'))
    c['reward'] = bool(site.get('isReward')) or typ == '奖励'
    if site.get('childIds'):
        c['childIds'] = site['childIds']
    if site.get('artist'):
        c['artist'] = site['artist']
    if site.get('flavorText'):
        c['flavor'] = site['flavorText']
    c['image'] = 'cached' if has_img(c['id'], '-n') else ''
    c['imageGold'] = 'cached' if has_img(c['id'], '-g') else ''
    return c


def main():
    stamp = time.strftime('%Y%m%d-%H%M%S')
    backup = os.path.join(DATA, '.backup-' + stamp)
    os.makedirs(backup, exist_ok=True)
    for rel in ('snapshots/v1/cards.json', 'snapshots/v2/cards.json', 'meta/changed-cards-37.2.json'):
        dst = os.path.join(backup, rel.replace('/', '_'))
        shutil.copy2(os.path.join(DATA, rel), dst)
    print('备份到', backup)

    up = json.load(open(UP, encoding='utf-8'))
    live = json.load(open(LIVE, encoding='utf-8'))
    upby = {c['id']: c for c in up['cards']}
    liveby = {c['id']: c for c in live['cards']}

    for name, siteby in (('v1', upby), ('v2', liveby)):
        path = os.path.join(SNAPS, name, 'cards.json')
        cards = json.load(open(path, encoding='utf-8'))
        merged = []
        hit = 0
        for c in cards:
            s = siteby.get(c['id'])
            if s:
                hit += 1
                c = merge_card(c, s)
            merged.append(c)
        json.dump(merged, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
        print(name, '合并', hit, '/', len(cards))

    # 改动表：本地为主 + 站点补充
    ch_path = os.path.join(META, 'changed-cards-37.2.json')
    ch = load(ch_path, {'cards': []})
    existing = {c['id'] for c in ch['cards']}
    added = []
    for cid in sorted(set(liveby) & set(upby)):
        if cid in existing:
            continue
        a, b = liveby[cid], upby[cid]
        before = strip_tags(a.get('text'))
        after = strip_tags(b.get('text'))
        os_ = [a.get('tier') or 0, a.get('attack'), a.get('health')]
        ns_ = [b.get('tier') or 0, b.get('attack'), b.get('health')]
        text_same = re.sub(r'\s+', '', before) == re.sub(r'\s+', '', after)
        stat_same = os_ == ns_
        if text_same and stat_same:
            continue
        if not before and not after:
            continue
        fields = []
        if not text_same:
            fields.append('text')
        if os_[0] != ns_[0]:
            fields.append('tier')
        if os_[1] != ns_[1]:
            fields.append('attack')
        if os_[2] != ns_[2]:
            fields.append('health')
        added.append({
            'id': cid, 'name': b.get('name') or a.get('name'), 'section': '站点版本对比',
            'changeType': 'changed', 'before': before, 'after': after,
            'beforeHtml': a.get('text') or '', 'afterHtml': b.get('text') or '',
            'beforeGold': strip_tags(a.get('textGold')), 'afterGold': strip_tags(b.get('textGold')),
            'beforeImageId': cid if has_img(cid, '-old-n') else '', 'afterImageId': cid,
            'beforeImage': '%s-old-n.webp' % cid if has_img(cid, '-old-n') else '',
            'afterImage': '%s-n.webp' % cid,
            'oldStats': os_, 'newStats': ns_,
            'note': 'hsbg.cards 版本对比（37.0.3 → 37.2）',
            'fields': fields,
            'changesDetail': [{'field': f} for f in fields],
            'source': 'hsbg.cards',
        })
    ch['cards'] = ch['cards'] + added
    ch['cards'].sort(key=lambda x: (x.get('section') or '', x.get('id') or 0))
    json.dump(ch, open(ch_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('改动表新增', len(added), '总', len(ch['cards']))


if __name__ == '__main__':
    main()
