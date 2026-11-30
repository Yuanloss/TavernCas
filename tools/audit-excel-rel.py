# -*- coding: utf-8 -*-
"""核对 Excel 索引的「更新关系」与工具数据，并检查归档赛季（S14/v2）的卡池成员。

只读，不改任何数据。
"""
import json, os
import openpyxl

ROOT = r'S:\TavernCas'
META = os.path.join(ROOT, 'data', 'meta')
DATA = os.path.join(ROOT, 'data')
XLSX = r'C:\Users\l2625\Desktop\炉石酒馆战棋37.2_卡牌中文名与图片文件名索引.xlsx'

def load(p, fb):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return fb

v1 = load(os.path.join(DATA, 'snapshots', 'v1', 'cards.json'), [])
v2 = load(os.path.join(DATA, 'snapshots', 'v2', 'cards.json'), [])
pool = load(os.path.join(META, 'pool-index.json'), {})
removed = load(os.path.join(META, 'removed-index.json'), [])
overrides = load(os.path.join(META, 'overrides.json'), {})
hsbg = load(os.path.join(META, 'hsbg-37.2.json'), {})
changed = load(os.path.join(META, 'changed-cards-37.2.json'), {})

hs_by_id = {c['id']: c for c in (hsbg.get('cards') or [])}
v1_by_id = {c['id']: c for c in v1}
v2_by_id = {c['id']: c for c in v2}
rem_by_id = {r['dbfId']: r for r in removed if r.get('dbfId')}
tw_by_id = {r['dbfId']: r for r in (pool.get('timewarp') or [])}
buddy_by_id = {b['dbfId']: b for b in (pool.get('buddy') or [])}

REL = {'新增': '新增', '回归': '回归', '改动': '改动', '移除': '移除', '保留': '保留',
       '新增/回归': '新增', '回归/改动': '回归', '改动（功能更新）': '改动'}

def rel_of_excel(s):
    s = str(s or '').strip()
    if s in REL:
        return REL[s]
    if s.startswith('页面未在四类'):
        return ''
    return ''

def status_of(cid):
    o = overrides.get(str(cid)) or {}
    st = o.get('status') or ''
    if st in ('新增',):
        return '新增'
    if st in ('回归', '回归/改动'):
        return '回归'
    if st in ('改动',):
        return '改动'
    return '保留'

print('Excel 名称行:')
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
rows = []
for row in wb['卡牌名称汇总'].iter_rows(min_row=2, values_only=True):
    if not row or not row[0]:
        continue
    rows.append({'name': row[0], 'rel': rel_of_excel(row[1]), 'raw': row[1], 'pool': row[2] or '', 'section': row[5] or ''})
print(' ', len(rows), '标准关系', sum(1 for r in rows if r['rel']))

# Excel 名称 -> 工具内 dbfId
name_to_cid = {}
for cid, c in hs_by_id.items():
    name_to_cid.setdefault(c['name'], cid)
for cid, c in v1_by_id.items():
    name_to_cid.setdefault(c['name'], cid)
for r in removed:
    name_to_cid.setdefault(r['name'], r.get('dbfId'))

print('\n=== 1. 时空扭曲克隆装置 各数据源状态 ===')
cid = 127423
print('dbfId', cid, '| Excel:', next((r['raw'] + ' / ' + str(r['pool']) + ' / ' + str(r['section']) for r in rows if r['name'] == '时空扭曲克隆装置'), '?') )
print('v1:', cid in v1_by_id, '| v2:', cid in v2_by_id)
print('removed-index:', json.dumps(rem_by_id.get(cid), ensure_ascii=False)[:200])
print('pool.timewarp:', json.dumps({k: tw_by_id[cid].get(k) for k in ('changeType', 'section', 'size')} if cid in tw_by_id else None, ensure_ascii=False))
print('overrides:', bool(overrides.get(str(cid))))

# 关系不一致（标准关系）
mismatch = []
for r in rows:
    if not r['rel']:
        continue
    cid = name_to_cid.get(r['name'])
    if cid is None:
        continue
    if cid in rem_by_id and r['rel'] != '移除':
        mismatch.append((r['name'], r['rel'], '移除(removed-index)'))
        continue
    if cid in tw_by_id:
        t = {'added': '新增', 'returning': '回归', 'removed': '移除'}.get(tw_by_id[cid].get('changeType'))
        if t and t != r['rel']:
            mismatch.append((r['name'], r['rel'], t + '(pool.timewarp)'))
        continue
    ours = status_of(cid)
    if r['rel'] in ('新增', '回归', '改动') and ours != r['rel']:
        # 改动 与 回归 并存时按 Excel 为准提示
        mismatch.append((r['name'], r['rel'], ours + '(override)'))
    if r['rel'] == '移除' and cid not in rem_by_id and cid in v1_by_id:
        mismatch.append((r['name'], r['rel'], '仍在 v1'))

print('\n=== 2. 更新关系不一致（标准关系）===')
for m in mismatch[:30]:
    print('  %-24s Excel=%-4s 工具=%s' % m)
print('  共', len(mismatch))

# S14 卡池成员检查
print('\n=== 3. S14（v2）里不该出现的卡 ===')
bad_added = []
bad_returning = []
bad_tw_removed = []
for c in v2:
    cid = c['id']
    r = next((x for x in rows if x['name'] == c['name']), None)
    if cid in tw_by_id and tw_by_id[cid].get('changeType') == 'removed':
        bad_tw_removed.append((cid, c['name']))
        continue
    if cid in v1_by_id:
        st = status_of(cid)
        if st == '回归':
            bad_returning.append((cid, c['name']))
        elif st == '新增':
            bad_added.append((cid, c['name']))
print('  37.2 移除的时空扭曲卡（不应在 S14）:', len(bad_tw_removed), [n for _, n in bad_tw_removed[:10]])
print('  37.2 回归卡（不应在 S14）:', len(bad_returning), [n for _, n in bad_returning[:10]])
print('  37.2 新增卡（不应在 S14）:', len(bad_added), [n for _, n in bad_added[:10]])
print('  v2 实际卡数:', len(v2), '| 正确 S14 应为:', len(v2) - len(bad_tw_removed) - len(bad_returning) - len(bad_added))

# Excel 四类关系与 v1 成员
print('\n=== 4. Excel 关系与 S15 当前池（v1）成员 ===')
on_v1 = []
for r in rows:
    if r['rel'] in ('新增', '回归') and name_to_cid.get(r['name']) not in v1_by_id:
        on_v1.append((r['name'], r['rel']))
    if r['rel'] == '移除' and name_to_cid.get(r['name']) in v1_by_id:
        on_v1.append((r['name'], r['rel'] + ' 但仍在 v1'))
print('  异常:', len(on_v1), on_v1[:10])
