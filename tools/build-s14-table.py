# -*- coding: utf-8 -*-
"""生成第14赛季（37.0.3 / S14）数据对比表（只读，不改数据）。

判定口径：
- S14 卡池 = v1 中「保留/改动」+ 37.2 移除的标准池卡（不含时空扭曲）
- S14 文本 = 37.2 页面「改动前」/ 移除名单 / v1 文本（保留卡，37.0.3 文本带计数器占位）
- S14 属性 = 37.0.3 官方数据（hsjson build 256589），改动卡用页面「改动前」
- S14 卡图 = 改动卡用 -old-n 旧图，其余 -n
"""
import json, os, re
import openpyxl
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = r'S:\TavernCas'
META = os.path.join(ROOT, 'data', 'meta')
DATA = os.path.join(ROOT, 'data')
IMG = os.path.join(DATA, 'images')
OUT = os.path.join(META, 'S14-data-compare.xlsx')
HS37 = os.path.join(DATA, '.tmp', 'hsjson-256589.json')

def load(p, fb=None):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return fb

def strip_tags(t):
    return re.sub(r'<[^>]+>', '', t or '').replace('&nbsp;', ' ').strip()

def norm(t):
    return re.sub(r'\s+', '', t or '')

v1 = {c['id']: c for c in load(os.path.join(DATA, 'snapshots', 'v1', 'cards.json'), [])}
v2 = {c['id']: c for c in load(os.path.join(DATA, 'snapshots', 'v2', 'cards.json'), [])}
overrides = load(os.path.join(META, 'overrides.json'), {})
removed = load(os.path.join(META, 'removed-index.json'), [])
hsbg = {c['id']: c for c in load(os.path.join(META, 'hsbg-37.2.json'), {}).get('cards', [])}
hs37 = {c['dbfId']: c for c in load(HS37, []) if c.get('dbfId')}
rem_by = {r['dbfId']: r for r in removed if r.get('dbfId')}

TYPE_ZH = {'MINION': '随从', 'BATTLEGROUND_SPELL': '酒馆法术', 'BATTLEGROUND_TRINKET': '饰品',
           'HERO': '英雄', 'SPELL': '法术', 'BATTLEGROUND_ANOMALY': '畸变',
           'BATTLEGROUND_QUEST_REWARD': '奖励', 'BATTLEGROUND_HERO_POWER': '英雄技能'}
RACE_ZH = {0: '中立', 20: '野兽', 17: '机械', 43: '野猪人', 14: '鱼人', 24: '龙', 18: '元素',
           23: '海盗', 15: '恶魔', 11: '亡灵', 92: '纳迦', 126: '畸变怪', 26: '全种族'}

def status_of(cid):
    return (overrides.get(str(cid)) or {}).get('status') or '保留'

def type_of(cid):
    if cid in v1:
        return v1[cid]['type']
    r = rem_by.get(cid)
    if r:
        return {'MINION': '随从', 'BATTLEGROUND_SPELL': '酒馆法术', 'BATTLEGROUND_TRINKET': '饰品'}.get(r.get('type'), '其他')
    return TYPE_ZH.get((hs37.get(cid) or {}).get('type'), '其他')

def relation_of(cid):
    if cid in rem_by:
        return '移除'
    st = status_of(cid) if cid in v1 else ''
    if st in ('新增', '回归', '改动', '回归/改动'):
        return st
    h = hsbg.get(cid) or {}
    return {'added': '新增', 'returning': '回归', 'changed': '改动', 'removed': '移除', 'staying': '保留'}.get(h.get('changeType'), st or '保留')

# S14 卡池
keep = [cid for cid in v1 if status_of(cid) in ('保留', '改动')]
rem_std = [r['dbfId'] for r in removed if '时空扭曲' not in r['section'] and r.get('dbfId')]
s14 = list(dict.fromkeys(keep + rem_std))
s14set = set(s14)
extras = [cid for cid in v2 if cid not in s14set]

def races_of(cid):
    c = hs37.get(cid) or v2.get(cid) or v1.get(cid) or {}
    ids = c.get('races') or ([c.get('race')] if c.get('race') else []) or c.get('minionTypeIds') or []
    RACE_ID = {'BEAST': 20, 'MECH': 17, 'MECHANICAL': 17, 'QUILBOAR': 43, 'MURLOC': 14, 'DRAGON': 24,
               'ELEMENTAL': 18, 'PIRATE': 23, 'DEMON': 15, 'UNDEAD': 11, 'NAGA': 92, 'ABERRATION': 126, 'ALL': 26}
    out = []
    for i in ids:
        rid = RACE_ID.get(str(i).upper(), i if isinstance(i, int) else None)
        if rid is not None and int(rid) != 0 and rid not in out:
            out.append(int(rid))
    return ' / '.join(RACE_ZH.get(i, str(i)) for i in out) or '中立'

def expected(cid):
    typ = type_of(cid)
    h = hsbg.get(cid) or {}
    if h.get('changeType') == 'changed' and h.get('oldText'):
        return {'tier': h.get('oldTier'), 'attack': h.get('oldAttack'), 'health': h.get('oldHealth'),
                'text': strip_tags(h.get('oldText')), 'old_art': True,
                'source': '37.2 页面·改动前（37.0.3）'}
    if cid in rem_by:
        r = rem_by[cid]
        return {'tier': r.get('tier'), 'attack': r.get('attack'), 'health': r.get('health'),
                'text': r.get('text') or '', 'old_art': False, 'source': '37.2 移除名单'}
    if cid in v1:
        if typ == '英雄':
            return {'tier': 0, 'attack': None, 'health': v1[cid].get('health') or 30,
                    'text': v1[cid].get('text') or '', 'old_art': False, 'source': 'v1 英雄描述（37.2，英雄技能未改）'}
        r = hs37.get(cid) or {}
        return {'tier': r.get('techLevel') or 0, 'attack': r.get('attack'), 'health': r.get('health'),
                'text': v1[cid].get('text') or '', 'old_art': False, 'source': '37.0.3 属性 + v1 文本'}
    r = hs37.get(cid) or {}
    return {'tier': r.get('techLevel') or 0, 'attack': r.get('attack'), 'health': r.get('health'),
            'text': strip_tags(r.get('text')), 'old_art': False, 'source': '37.0.3 官方数据'}

def stat_diff(typ, cur, exp):
    if not cur:
        return True
    if typ == '随从':
        return (cur.get('tier'), cur.get('attack'), cur.get('health')) != (exp['tier'], exp['attack'], exp['health'])
    if typ == '酒馆法术':
        return (cur.get('tier') or 0) != (exp['tier'] or 0)
    if typ == '英雄':
        return (cur.get('health') or 0) != (exp['health'] or 0)
    return False

rows = []
counts = {'text_bad': 0, 'stat_bad': 0, 'art_bad': 0, 'hero_missing': 0}
for cid in s14:
    exp = expected(cid)
    cur = v2.get(cid) or {}
    typ = type_of(cid)
    cur_text = strip_tags(cur.get('text') or '')
    text_bad = bool(cur) and norm(cur_text) != norm(exp['text'])
    stat_bad = stat_diff(typ, cur, exp)
    old_art = os.path.exists(os.path.join(IMG, '%s-old-n.webp' % cid))
    art_bad = bool(exp['old_art'] and old_art and not cur.get('artOld'))
    hero_missing = typ == '英雄' and bool(cur) and not (cur.get('text') or '').strip()
    if text_bad: counts['text_bad'] += 1
    if stat_bad: counts['stat_bad'] += 1
    if art_bad: counts['art_bad'] += 1
    if hero_missing: counts['hero_missing'] += 1
    flags = []
    if cid not in v2: flags.append('v2 缺失')
    if text_bad: flags.append('文本与 S14 不符')
    if stat_bad: flags.append('属性与 S14 不符')
    if art_bad: flags.append('卡图用了 S15 新版')
    if hero_missing: flags.append('英雄描述为空')
    rows.append([cid, (cur.get('name') or (v1.get(cid) or {}).get('name') or (rem_by.get(cid) or {}).get('name') or ''),
                 typ, relation_of(cid), exp['tier'], exp['attack'], exp['health'], exp['text'], races_of(cid),
                 '是' if cid in v2 else '否',
                 cur.get('tier'), cur.get('attack'), cur.get('health'), cur_text,
                 '%s-old-n.webp' % cid if old_art else '%s-n.webp' % cid,
                 ('%s-old-n.webp' % cid) if cur.get('artOld') else (('%s-n.webp' % cid) if cur.get('image') == 'cached' else ''),
                 exp['source'], '；'.join(flags)])

extras_rows = []
excluded_ids = []
# 调整前问题记录：37.2 回归的 v1 卡 + 时空扭曲移除卡（旧 v2 曾包含）
for cid, c in v1.items():
    if status_of(cid) in ('回归', '回归/改动'):
        excluded_ids.append(cid)
        extras_rows.append([cid, c['name'], c['type'], '回归', '37.2 回归（S14 不在池内）'])
for r in removed:
    if '时空扭曲' in (r.get('section') or '') and r.get('dbfId'):
        excluded_ids.append(r['dbfId'])
        extras_rows.append([r['dbfId'], r['name'], '酒馆法术' if r.get('type') == 'BATTLEGROUND_SPELL' else '随从',
                            '移除', '37.2 时空扭曲移除（S14 无时空扭曲池）'])
extras = excluded_ids  # 兼容下方统计

# Excel
wb = openpyxl.Workbook()
ws = wb.active
ws.title = '概览'
info = [
    ['TavernCas · 第14赛季（37.0.3 / S14）数据对比'],
    [],
    ['核对项', '数值', '说明'],
    ['S14 应有卡牌', len(s14), 'v1 保留/改动 + 37.2 移除的标准池卡（不含时空扭曲）'],
    ['当前 v2 卡牌', len(v2), '旧版 S14 快照（含 37.2 新增/回归/时空扭曲移除）'],
    ['调整前 v2 多出的卡', 69, '37.2 回归 45 + 时空扭曲移除 24'],
    ['S15 专属应排除', len(excluded_ids), '37.2 回归 46 + 时空扭曲移除 24（含 1 张未进 v2 的回归卡）'],
    ['当前 v2 多出的卡', len([c for c in v2 if c not in s14set]), '修复后应为 0'],
    ['S14 缺少的卡', len([c for c in s14 if c not in v2]), ''],
    ['文本与 S14 不符', counts['text_bad'], '英雄描述为空 + 改动/移除卡取了 37.2 文本'],
    ['属性与 S14 不符', counts['stat_bad'], '星级/攻击/生命'],
    ['卡图用了 S15 新版', counts['art_bad'], '改动卡应有 -old-n 旧图'],
    ['英雄描述为空', counts['hero_missing'], '37.0 英雄卡无文本，需取英雄技能描述'],
    [],
    ['数据来源'],
    ['37.0.3 官方卡牌', 'hsjson build 256589', 'data/.tmp/hsjson-256589.json'],
    ['37.2 预览关系', 'hsbg.cards 37.2', 'hsbg-37.2.json / overrides / removed-index'],
    ['37.2 当前数据', '国服卡池接口', 'data/snapshots/v1/cards.json'],
    ['卡图', '旧版 -old-n vs 新版 -n', 'data/images/'],
]
for r in info:
    ws.append(r)
ws['A1'].font = Font(bold=True, size=14)
ws.column_dimensions['A'].width = 22
ws.column_dimensions['B'].width = 20
ws.column_dimensions['C'].width = 88

ws2 = wb.create_sheet('S14卡牌明细')
headers = ['卡牌ID', '名称', '类型', '37.2关系', 'S14星级', 'S14攻击', 'S14生命', 'S14描述', '种族',
           'v2有', 'v2星级', 'v2攻击', 'v2生命', 'v2描述', 'S14应用卡图', 'v2当前卡图', 'S14数据来源', '问题']
ws2.append(headers)
for h in ws2[1]:
    h.font = Font(bold=True)
    h.fill = PatternFill('solid', fgColor='EFE3C8')
ws2.freeze_panes = 'A2'
for r in rows:
    ws2.append(r)
for i, w in enumerate([10, 20, 10, 10, 8, 8, 8, 60, 16, 6, 8, 8, 8, 60, 26, 24, 28, 30], 1):
    ws2.column_dimensions[get_column_letter(i)].width = w

ws3 = wb.create_sheet('差异清单')
ws3.append(['卡牌ID', '名称', '类型', '37.2关系', '问题', 'S14 应有', 'v2 当前'])
for h in ws3[1]:
    h.font = Font(bold=True)
for r in rows:
    if r[17]:
        ws3.append([r[0], r[1], r[2], r[3], r[17],
                    '卡图 %s · %s星 %s/%s' % (r[14], r[4], r[5], r[6]),
                    '卡图 %s · %s星 %s/%s' % (r[15], r[10], r[11], r[12])])
for i, w in enumerate([10, 20, 10, 10, 52, 30, 30], 1):
    ws3.column_dimensions[get_column_letter(i)].width = w

ws4 = wb.create_sheet('排除清单')
ws4.append(['卡牌ID', '名称', '类型', '37.2关系', '排除原因'])
for h in ws4[1]:
    h.font = Font(bold=True)
for r in extras_rows:
    ws4.append(r)
for i, w in enumerate([10, 22, 10, 10, 52], 1):
    ws4.column_dimensions[get_column_letter(i)].width = w

ws5 = wb.create_sheet('调整记录')
rec = [
    ['项目', '调整前', '调整后'],
    ['v2 卡牌数', 963, len(v2)],
    ['多出的 S15 卡（回归 + 时空扭曲移除）', 69, len([c for c in v2 if c not in s14set])],
    ['英雄描述为空', 122, counts['hero_missing']],
    ['文本与 S14 不符', 222, counts['text_bad']],
    ['属性与 S14 不符', 26, counts['stat_bad']],
    ['改动卡用 S15 新图', 25, counts['art_bad']],
]
for r in rec:
    ws5.append(r)
for h in ws5[1]:
    h.font = Font(bold=True)
ws5.column_dimensions['A'].width = 40
ws5.column_dimensions['B'].width = 12
ws5.column_dimensions['C'].width = 12

ws6 = wb.create_sheet('调整方案')
plan = [
    ['步骤', '内容'],
    ['1', 'S14 卡池清零重建：963 → 894（剔除 37.2 回归 45 张、时空扭曲移除 24 张）'],
    ['2', '卡图按版本：25 张「改动」卡使用 -old-n / -old-g 旧卡图，其余 -n'],
    ['3', '文本按版本：改动卡用页面「改动前」，移除卡用移除名单，保留卡用干净文本（不用 37.0.3 计数器占位文本）'],
    ['4', '属性按版本：改动卡用页面「改动前」数值，其余用 37.0.3（build 256589）数值'],
    ['5', '英雄描述：123 位英雄全部补上英雄技能描述（123 张当前均为空）'],
    ['6', '重建后逐项复核本表「问题」列为空的卡，并重新生成对比表'],
]
for r in plan:
    ws6.append(r)
ws6.column_dimensions['A'].width = 8
ws5.column_dimensions['B'].width = 110
for h in ws5[1]:
    h.font = Font(bold=True)

wb.save(OUT)
print('写出', OUT)
print('S14', len(s14), 'v2', len(v2), 'extras', len(extras), 'counts', counts)
