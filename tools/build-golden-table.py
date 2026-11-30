# -*- coding: utf-8 -*-
"""金色卡图缺失盘点（只读，不改数据）。输出 data/meta/golden-missing.xlsx"""
import json, os, re
import openpyxl
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = r'S:\TavernCas'
META = os.path.join(ROOT, 'data', 'meta')
DATA = os.path.join(ROOT, 'data')
IMG = os.path.join(DATA, 'images')
XLSX = r'C:\Users\l2625\Desktop\炉石酒馆战棋37.2_卡牌中文名与图片文件名索引.xlsx'
HSBG_DIR = os.path.join(ROOT, '网页数据', 'hsbg')
OUT = os.path.join(META, 'golden-missing.xlsx')

def load(p, fb=None):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return fb

def has(p):
    try:
        return os.path.getsize(p) > 1000
    except Exception:
        return False

def has_n(cid):
    return has(os.path.join(IMG, '%s-n.webp' % cid))

def has_g(cid):
    return has(os.path.join(IMG, '%s-g.webp' % cid))

def size_kb(cid, suf):
    try:
        return round(os.path.getsize(os.path.join(IMG, '%s%s.webp' % (cid, suf))) / 1024, 1)
    except Exception:
        return ''

# 官方索引里的金色 ID
excel_gold = set()
if os.path.exists(XLSX):
    wb0 = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
    for sheet in ('卡图文件明细', '时空扭曲卡图'):
        if sheet not in wb0.sheetnames:
            continue
        rows = list(wb0[sheet].iter_rows(values_only=True))
        if not rows:
            continue
        idx = {str(h): i for i, h in enumerate(rows[0]) if h}
        for r in rows[1:]:
            if not r or '卡牌ID' not in idx:
                continue
            try:
                cid = int(r[idx['卡牌ID']])
            except Exception:
                continue
            fn = r[idx['图片文件名']] if '图片文件名' in idx and idx['图片文件名'] < len(r) else ''
            mark = r[idx['图片版本标记']] if '图片版本标记' in idx and idx['图片版本标记'] < len(r) else ''
            if (fn and '_golden' in str(fn).lower()) or ('金色' in str(mark)):
                excel_gold.add(cid)

# 37.2 网页文件夹 / ZIP 里的金色 ID
zip_gold = set()
for root, dirs, files in os.walk(HSBG_DIR):
    for f in files:
        if '_golden' not in f.lower():
            continue
        m = re.search(r'(\d{5,6})', f)
        if m:
            zip_gold.add(int(m.group(1)))

# 游戏客户端金色定义
game = load(os.path.join(META, 'game-carddb.json'), {})
defs = load(os.path.join(META, 'game-carddef-map.json'), {})
def game_hs(cid):
    g = game.get(str(cid)) or {}
    return g.get('hsId') or ''

def game_gold(cid):
    hs = game_hs(cid)
    d = defs.get(hs) or {}
    return bool(d.get('golden'))

v1 = load(os.path.join(DATA, 'snapshots', 'v1', 'cards.json'), [])
pool = load(os.path.join(META, 'pool-index.json'), {})
removed = load(os.path.join(META, 'removed-index.json'), [])
TYPE_ZH = {'MINION': '随从', 'BATTLEGROUND_SPELL': '酒馆法术', 'BATTLEGROUND_TRINKET': '饰品'}

rows = []
has_rows = []
seen = set()
all_count = {}
def add(source, cid, name, typ, tier, section, api_gold=False):
    key = (source, cid)
    if key in seen:
        return
    seen.add(key)
    all_count[source] = all_count.get(source, 0) + 1
    gn, gg = has_n(cid), has_g(cid)
    srcs = []
    if cid in excel_gold or cid in zip_gold:
        srcs.append('官方索引/37.2网页')
    if game_gold(cid):
        srcs.append('游戏客户端')
    if api_gold:
        srcs.append('卡池接口金色URL')
    row = [source, cid, name, typ, tier, section, '有' if gn else '缺', '有' if gg else '缺',
           size_kb(cid, '-n'), size_kb(cid, '-g'),
           '有' if cid in excel_gold else '',
           '有' if cid in zip_gold else '',
           '有' if game_gold(cid) else '',
           '有' if api_gold else '',
           '、'.join(srcs) if srcs else '无公开来源', '']
    if gg:
        has_rows.append(row)
    else:
        rows.append(row)

for c in v1:
    add('S15 资料库', c['id'], c['name'], c['type'], c.get('tier'), '37.2 当前池', str(c.get('imageGold') or '').startswith('http'))
for r in pool.get('timewarp') or []:
    add('时空扭曲', r['dbfId'], r['name'], TYPE_ZH.get(r.get('type'), r.get('type')), r.get('tier'), r.get('section'))
for b in pool.get('buddy') or []:
    add('伙伴', b['dbfId'], b['name'], '随从', b.get('tier'), b.get('owner') or '伙伴池')
for r in removed:
    add('已移除', r['dbfId'], r['name'], TYPE_ZH.get(r.get('type'), r.get('type')), r.get('tier'), r.get('section'))

missing = [r for r in rows if r[7] == '缺']
from collections import Counter
by_src = Counter(r[0] for r in missing)
total_by_src = all_count

wb = openpyxl.Workbook()
ws = wb.active
ws.title = '概览'
ws.append(['TavernCas · 金色卡图缺失盘点'])
ws['A1'].font = Font(bold=True, size=14)
ws.append([])
ws.append(['来源', '卡牌数', '缺金色', '占比', '其中可补来源', '完全无来源'])
for s in ('S15 资料库', '时空扭曲', '伙伴', '已移除'):
    m = [r for r in missing if r[0] == s]
    fixable = [r for r in m if r[14] != '无公开来源']
    ws.append([s, total_by_src[s], len(m), '%.0f%%' % (100 * len(m) / max(1, total_by_src[s])),
               len(fixable), len(m) - len(fixable)])
ws.append(['合计', sum(total_by_src.values()), len(missing), '', len([r for r in missing if r[14] != '无公开来源']),
           len([r for r in missing if r[14] == '无公开来源'])])
for c, w in [('A', 16), ('B', 10), ('C', 10), ('D', 10), ('E', 14), ('F', 14)]:
    ws.column_dimensions[c].width = w
ws.append([])
ws.append(['说明'])
ws.append(['- 判定：data/images/<id>-g.webp 不存在或 ≤1KB 记为缺金色'])
ws.append(['- 官方索引/37.2 网页：Excel 索引与 37.2 网页文件夹/ ZIP 里有 _golden 文件'])
ws.append(['- 游戏客户端：本机 dbf 的 carddef 里该卡有 golden 纹理'])
ws.append(['- 卡池接口金色URL：v1 卡牌 imageGold 字段（国服卡池接口）'])
ws.append(['- 时空扭曲 / 伙伴 / 已移除的卡不在 v1 接口里，所以没有接口金色URL'])

ws2 = wb.create_sheet('缺失明细')
headers = ['来源', '卡牌ID', '名称', '类型', '星级', '章节/归属', '普通图', '金色图', '普通图KB', '金色图KB',
           '官方索引金色', '37.2网页金色', '游戏客户端金色', '卡池金色URL', '可补来源', '备注']
ws2.append(headers)
for h in ws2[1]:
    h.font = Font(bold=True)
    h.fill = PatternFill('solid', fgColor='EFE3C8')
ws2.freeze_panes = 'A2'
for r in sorted(missing, key=lambda x: (x[0], x[4] or 99, x[2])):
    ws2.append(r)
for i, w in enumerate([12, 10, 24, 10, 8, 26, 8, 8, 10, 10, 12, 12, 14, 14, 26, 20], 1):
    ws2.column_dimensions[get_column_letter(i)].width = w

ws3 = wb.create_sheet('有金色')
ws3.append(['来源', '卡牌ID', '名称', '类型', '金色图KB'])
for h in ws3[1]:
    h.font = Font(bold=True)
for r in sorted(has_rows, key=lambda x: (x[0], x[2])):
    ws3.append([r[0], r[1], r[2], r[3], r[9]])
for i, w in enumerate([12, 10, 24, 10, 10], 1):
    ws3.column_dimensions[get_column_letter(i)].width = w

wb.save(OUT)
print('写出', OUT)
print('总卡', sum(all_count.values()), '缺金色', len(missing), '有金色', len(has_rows))
print('按来源', dict(by_src))
print('可补', len([r for r in missing if r[14] != '无公开来源']), '无来源', len([r for r in missing if r[14] == '无公开来源']))
