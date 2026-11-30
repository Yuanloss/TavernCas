# -*- coding: utf-8 -*-
"""hsbg.cards 接口 vs 本地数据库对比（只读）。输出 data/meta/hsbg-site-compare.xlsx"""
import json, os, re
import openpyxl
from openpyxl.styles import Font, PatternFill

ROOT = r'S:\TavernCas'
DATA = os.path.join(ROOT, 'data')
META = os.path.join(DATA, 'meta')
OUT = os.path.join(META, 'hsbg-site-compare.xlsx')
UP = os.path.join(DATA, '.tmp', 'hsbg-upcoming-zh-cn.json')
LIVE = os.path.join(DATA, '.tmp', 'hsbg-live-zh-cn.json')

def load(p):
    return json.load(open(p, encoding='utf-8'))

def norm(t):
    return re.sub(r'\s+', '', re.sub(r'<[^>]+>', '', t or ''))

up = load(UP)
live = load(LIVE)
upby = {c['id']: c for c in up['cards']}
liveby = {c['id']: c for c in live['cards']}
v1 = {c['id']: c for c in load(os.path.join(DATA, 'snapshots', 'v1', 'cards.json'))}
changed = {c['id']: c for c in load(os.path.join(META, 'changed-cards-37.2.json')).get('cards', [])}

RACE_ZH = {'Beast': 20, 'Mechanical': 17, 'Mech': 17, 'Quilboar': 43, 'Murloc': 14, 'Dragon': 24,
           'Elemental': 18, 'Pirate': 23, 'Demon': 15, 'Undead': 11, 'Naga': 92, 'Aberration': 126, 'All': 26}

diff_rows = []
counts = {'name': 0, 'text': 0, 'tier': 0, 'attack': 0, 'health': 0, 'race': 0}
common = sorted(set(v1) & set(upby))
for cid in common:
    a = upby[cid]
    b = v1[cid]
    issues = []
    if (a.get('name') or '') != (b.get('name') or ''):
        counts['name'] += 1; issues.append('名称')
    if norm(a.get('text')) != norm(b.get('text')):
        counts['text'] += 1; issues.append('描述')
    if (a.get('tier') or 0) != (b.get('tier') or 0):
        counts['tier'] += 1; issues.append('星级')
    if a.get('attack') != b.get('attack'):
        counts['attack'] += 1; issues.append('攻击')
    if a.get('health') != b.get('health'):
        counts['health'] += 1; issues.append('生命')
    sr = sorted({RACE_ZH.get(x, x) for x in (a.get('minionTypes') or []) if x})
    br = sorted({int(x) for x in (b.get('minionTypeIds') or []) if int(x) != 0})
    if sr and sr != br:
        counts['race'] += 1; issues.append('种族')
    if issues:
        diff_rows.append([cid, b.get('name'), a.get('name'), '/'.join(issues),
                          '站点：%s星 %s/%s %s' % (a.get('tier'), a.get('attack'), a.get('health'), (a.get('text') or '')[:40]),
                          '本地：%s星 %s/%s %s' % (b.get('tier'), b.get('attack'), b.get('health'), (b.get('text') or '')[:40])])

missing = sorted(set(v1) - set(upby))
missing_rows = [[cid, v1[cid].get('name'), v1[cid].get('type'), v1[cid].get('tier')] for cid in missing]

# 站点 live vs upcoming 可计算的改动
site_changes = []
for cid in sorted(set(liveby) & set(upby)):
    a, b = liveby[cid], upby[cid]
    if norm(a.get('text')) != norm(b.get('text')) or a.get('tier') != b.get('tier') or a.get('attack') != b.get('attack') or a.get('health') != b.get('health'):
        site_changes.append([cid, b.get('name'), 'live：%s星 %s/%s' % (a.get('tier'), a.get('attack'), a.get('health')),
                             'upcoming：%s星 %s/%s' % (b.get('tier'), b.get('attack'), b.get('health')),
                             '本地改动表' if cid in changed else ''])

wb = openpyxl.Workbook()
ws = wb.active
ws.title = '概览'
rows = [
    ['hsbg.cards 接口 vs 本地数据库'],
    [],
    ['项目', '数值', '说明'],
    ['站点 S14（37.0.3）', len(liveby), 'https://hsbg.cards/api/cards?locale=zh-cn'],
    ['站点 S15（37.2）', len(upby), 'https://hsbg.cards/api/cards/upcoming?locale=zh-cn'],
    ['本地 v1（S15）', len(v1), 'data/snapshots/v1/cards.json'],
    ['v1 与 S15 站点交集', len(common), ''],
    ['站点 S15 缺少的 v1 卡', len(missing), '多为退役饰品/畸变/奖励，需合并而非替换'],
    ['字段差异卡（名称/描述/星级/攻击/生命/种族）', len(diff_rows), dict(counts).__str__()],
    ['站点可计算的改动（live→upcoming）', len(site_changes), '本地改动表 79 张'],
    [],
    ['金色图'],
    ['站点 S14 有 imageGold', sum(1 for c in liveby.values() if c.get('imageGold')), 'URL 可下载（本次补了 201 张）'],
    ['站点 S15 有 imageGold', sum(1 for c in upby.values() if c.get('imageGold')), 'patch-notes 路径大量 404，暂不能补'],
]
for r in rows:
    ws.append(r)
ws['A1'].font = Font(bold=True, size=14)
ws.column_dimensions['A'].width = 30
ws.column_dimensions['B'].width = 14
ws.column_dimensions['C'].width = 90

ws2 = wb.create_sheet('v1字段差异')
ws2.append(['卡牌ID', '本地名称', '站点名称', '差异字段', '站点', '本地'])
for h in ws2[1]:
    h.font = Font(bold=True); h.fill = PatternFill('solid', fgColor='EFE3C8')
for r in diff_rows:
    ws2.append(r)
for i, w in enumerate([10, 22, 22, 18, 60, 60], 1):
    ws2.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w

ws3 = wb.create_sheet('站点缺少的v1卡')
ws3.append(['卡牌ID', '名称', '类型', '星级'])
for h in ws3[1]:
    h.font = Font(bold=True)
for r in missing_rows:
    ws3.append(r)
for i, w in enumerate([10, 26, 10, 8], 1):
    ws3.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w

ws4 = wb.create_sheet('站点改动对照')
ws4.append(['卡牌ID', '名称', 'S14（live）', 'S15（upcoming）', '本地改动表'])
for h in ws4[1]:
    h.font = Font(bold=True)
for r in site_changes:
    ws4.append(r)
for i, w in enumerate([10, 24, 30, 30, 14], 1):
    ws4.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w

wb.save(OUT)
print('写出', OUT)
print('common', len(common), 'diffs', len(diff_rows), counts, 'missing', len(missing), 'site changes', len(site_changes))
