# -*- coding: utf-8 -*-
"""37.2 数据库交叉校验：Excel 索引 × hsbg 页面 × 官方公告 × 工具数据库 × 图片文件。

用法: python tools/validate-37-2.py
输出: data/meta/validation-37.2.json + 控制台摘要
"""
import json, os, re, collections, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
META = os.path.join(DATA, 'meta')
IMG = os.path.join(DATA, 'images')


def load(p, fb=None):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return fb


def strip(t):
    return re.sub(r'\s+', '', re.sub(r'<[^>]+>', '', t or ''))


page = load(os.path.join(META, 'hsbg-37.2.page.json'), {})
hsbg = load(os.path.join(META, 'hsbg-37.2.json'), {})
staying = load(os.path.join(META, 'staying-37.2.json'), {})
pool = load(os.path.join(META, 'pool-index.json'), {})
overrides = load(os.path.join(META, 'overrides.json'), {})
changed = load(os.path.join(META, 'changed-cards-37.2.json'), {'cards': []})
removed = load(os.path.join(META, 'removed-index.json'), [])
community = load(os.path.join(META, 'community-37.2.json'), {})
v1 = load(os.path.join(DATA, 'snapshots', 'v1', 'cards.json'), [])
report = load(os.path.join(META, 'build-37.2.report.json'), {})
game = load(os.path.join(META, 'game-carddb.json'), {})

out = {'generatedAt': None, 'errors': [], 'warnings': [], 'info': {}}
err = out['errors'].append
warn = out['warnings'].append

# 用户确认剔除的卡（不在卡池里）
SKIP = {120397}


def img_exists(cid, suffix='-n'):
    return os.path.exists(os.path.join(IMG, '%s%s.webp' % (cid, suffix)))


# ---------- 1. 页面 ↔ hsbg 归一化 ----------
print('== 1. 页面提取 ↔ 归一化数据 ==')
pcards = {}
for s in page['sections']:
    for c in s.get('cards') or []:
        if c['id'] in SKIP:
            continue
        pcards[c['id']] = dict(c, _sid=s['id'], _label=s['label'])
for c in page['staying']:
    if c['id'] in SKIP:
        continue
    pcards.setdefault(c['id'], dict(c, _sid='staying', _label='保留'))
hcards = {c['id']: c for c in hsbg.get('cards') or []}
out['info']['pageCards'] = len(pcards)
out['info']['hsbgCards'] = len(hcards)
if set(pcards) != set(hcards):
    err('页面与归一化卡集合不一致: 缺 %s 多 %s' % (sorted(set(pcards) - set(hcards))[:5], sorted(set(hcards) - set(pcards))[:5]))
if any(c['id'] in SKIP for c in v1):
    err('快照里仍有关键剔除卡: %s' % sorted(c['id'] for c in v1 if c['id'] in SKIP))

names_bad = []
for cid, c in pcards.items():
    h = hcards.get(cid)
    if not h:
        continue
    if c['name'] != h['name']:
        names_bad.append((cid, c['name'], h['name']))
if names_bad:
    err('卡名不一致 %d: %s' % (len(names_bad), names_bad[:5]))

# 分区数量
sec_counts = {s['label']: len(s.get('cards') or []) for s in page['sections']}
out['info']['sectionCounts'] = sec_counts
print('  分区', len(sec_counts), '· 卡', len(pcards), '· 保留', len(staying.get('cards') or []))

# ---------- 2. 图片完整性 ----------
print('== 2. 图片完整性 ==')
miss_page = [i for i in pcards if not img_exists(i)]
if miss_page:
    err('页面卡缺 -n.webp: %s' % miss_page[:10])
miss_v1 = [c['id'] for c in v1 if not img_exists(c['id'])]
if miss_v1:
    err('快照卡缺 -n.webp: %s' % miss_v1[:10])
tw = pool.get('timewarp') or []
miss_tw = [r['dbfId'] for r in tw if not img_exists(r['dbfId'])]
if miss_tw:
    err('时空扭曲缺图: %s' % miss_tw[:10])
tw_noimg_flag = [r['name'] for r in tw if not r.get('hasImage')]
if tw_noimg_flag:
    warn('时空扭曲 hasImage=false: %s' % tw_noimg_flag[:5])
miss_old = [c['id'] for c in changed['cards'] if not img_exists(c['id'], '-old-n')]
if miss_old:
    warn('改动卡缺「改动前」图 %d 张: %s' % (len(miss_old), miss_old[:8]))
miss_removed = [r['dbfId'] for r in removed if r.get('dbfId') and not img_exists(r['dbfId'])]
if miss_removed:
    err('移除卡缺图: %s' % miss_removed[:10])
# 占位图残留
junk = [f for f in os.listdir(IMG) if re.match(r'^(9\d{5,}|8\d{5,})-(n|g)\.webp$', f) or f.endswith('-37.2.webp')]
if junk:
    err('仍有占位/旧命名图 %d 个: %s' % (len(junk), junk[:5]))
# 每张图能否打开
try:
    from PIL import Image
    bad_img = []
    for f in os.listdir(IMG):
        if not f.endswith('.webp'):
            continue
        try:
            im = Image.open(os.path.join(IMG, f))
            im.verify()
        except Exception:
            bad_img.append(f)
    if bad_img:
        err('损坏图片 %d: %s' % (len(bad_img), bad_img[:5]))
    out['info']['imageFiles'] = len([f for f in os.listdir(IMG) if f.endswith('.webp')])
    print('  图片总数', out['info']['imageFiles'])
except ImportError:
    pass

# ---------- 3. 文本质量 ----------
print('== 3. 文本质量 ==')
SUS = [re.compile(r'\+\s*/(?!\d)'), re.compile(r'(?<!\d)\s*/\s*\+\s*(?!\d)'),
       re.compile(r'（\s*）'), re.compile(r'(?<![0-9])\s+(枚|张|次|个|点)'),
       re.compile(r'还剩\s'), re.compile(r'\{|\}'), re.compile(r'@')]
sus = []
for c in v1:
    t = c.get('text') or ''
    if any(rx.search(t) for rx in SUS):
        sus.append((c['id'], c['name'], t[:60]))
if sus:
    warn('快照中仍有可疑/缺数字文本 %d 张: %s' % (len(sus), sus[:8]))
out['info']['suspectTexts'] = len(sus)
# 页面卡文本与页面一致
text_bad = []
for cid, c in pcards.items():
    h = hcards.get(cid) or {}
    cur = c.get('newCard') or c.get('oldCard') or c
    if (c.get('cardType') == 'hero'):
        continue  # 英雄本体无文本，技能在 heroPower
    if strip(cur.get('text')) != strip(h.get('text')):
        text_bad.append(cid)
if text_bad:
    err('归一化文本与页面不一致 %d: %s' % (len(text_bad), text_bad[:8]))
# 保留卡文本：页面 vs 游戏 dbf（游戏文本先用 CARD_TAG 填占位符）
gtags = load(os.path.join(META, 'game-cardtags.json'), {})


def fill_game(text, cid):
    tags = gtags.get(str(cid)) or {}
    out = re.sub(r'\{(\d+)\}', lambda m: str(tags.get(str(int(m.group(1)) + 2), '')), text or '')
    return out.replace('@', str(tags.get('2', '')))


stay_diff = []
for c in staying.get('cards') or []:
    g = (game.get(str(c['id'])) or {}).get('text', '')
    if g and strip(fill_game(g, c['id'])) != strip(c.get('text')):
        stay_diff.append((c['id'], c['name']))
out['info']['stayingGameDiff'] = len(stay_diff)
# 说明性指标：游戏文本的 {n} 有 15 张无法用 CARD_TAG 还原（任务进度/抉择数值），仅作参考
print('  快照可疑文本', len(sus), '· 保留卡与游戏文本差异（参考值）', len(stay_diff))

# ---------- 4. Excel 交叉 ----------
print('== 4. Excel 索引交叉 ==')
report_rows = report.get('counts', {})
out['info']['excelRows'] = report_rows.get('excelRows')
# 名称集合
xl_names = set()
try:
    import openpyxl
    wb = openpyxl.load_workbook(os.path.join(os.path.expanduser('~'), 'Desktop', '炉石酒馆战棋37.2_卡牌中文名与图片文件名索引.xlsx'), data_only=True)
    ws = wb['卡图文件明细']
    rows = list(ws.iter_rows(values_only=True))
    hdr = {h: i for i, h in enumerate(rows[0])}
    xl = collections.defaultdict(list)
    for r in rows[1:]:
        if not r or all(x is None for x in r):
            continue
        xl[r[hdr['中文卡牌/游戏对象名称']]].append({
            'file': r[hdr['图片文件名']], 'id': int(r[hdr['卡牌ID']]) if r[hdr['卡牌ID']] else None,
            'relation': r[hdr['更新关系']], 'pool': r[hdr['所属卡池/章节']],
        })
    xl_names = set(xl)
    page_names = set(c['name'] for c in pcards.values())
    only_xl = xl_names - page_names
    only_page = page_names - xl_names
    out['info']['excelNames'] = len(xl_names)
    out['info']['pageNames'] = len(page_names)
    out['info']['pageOnlyNames'] = sorted(only_page)
    if only_xl:
        warn('Excel 有、页面无的名称 %d: %s' % (len(only_xl), sorted(only_xl)[:8]))
    if only_page:
        # 这些卡在「功能更新」章节只有文字/链接、没有图片引用（Excel 的「功能更新缺图」已说明）
        out['info']['pageOnlyNote'] = '页面有、Excel 无：功能更新章节无图卡，卡图改由本机客户端补齐'
    print('  Excel 名称', len(xl_names), '· 页面独有（无图卡）', len(only_page))
    # 关系冲突：Excel 的 更新关系 vs 页面 changeType
    REL = {'新增': 'added', '回归': 'returning', '改动': 'changed', '移除': 'removed',
           '页面未在四类关系章节中列明': 'staying', '新英雄/英雄技能': 'added', '英雄更新': 'changed'}
    conflict = []
    for name, items in xl.items():
        h = next((v for v in pcards.values() if v['name'] == name), None)
        if not h:
            continue
        want = REL.get(items[0]['relation'])
        got = h.get('changeType')
        if want and got and want != got:
            conflict.append((name, items[0]['relation'], got))
    out['info']['relationConflicts'] = len(conflict)
    if conflict:
        warn('Excel 关系与页面分区冲突 %d: %s' % (len(conflict), conflict[:6]))
    print('  关系冲突', len(conflict))
except ImportError:
    warn('未安装 openpyxl，跳过 Excel 交叉')

# ---------- 5. 官方公告交叉 ----------
print('== 5. 官方公告交叉 ==')
cs = {s['title']: s for s in community.get('sections') or []}
page_sec = {s['label']: len(s.get('cards') or []) for s in page['sections']}
official_pairs = [
    ('被移除的随从', '被移除的随从'),
    ('回归的随从', '回归的随从'),
    ('改动的随从', '改动的随从'),
    ('被移除的法术', '被移除的法术'),
    ('回归的法术', '回归的法术'),
    ('被移除的小型时空扭曲卡牌', '从小的时空扭曲中移除'),
]
# 只报告差异，不当作错误（官方公告与 hsbg 口径不同）
for title, _ in official_pairs:
    c = cs.get(title)
    if not c:
        continue
    p = page_sec.get(title)
    if p is not None and p != len(c.get('names') or []):
        warn('口径差异「%s」: hsbg %d / 官方公告 %d' % (title, p, len(c.get('names') or [])))
out['info']['communitySections'] = len(community.get('sections') or [])

# 汇总数字对照
out['info']['summary'] = {
    'page': page.get('summary'),
    'hsbgSections': {s['label']: len(s.get('cards') or []) for s in page['sections']},
    'pool': collections.Counter(r['section'] for r in tw),
    'overrides': collections.Counter(v.get('status') for v in overrides.values()),
    'changedCards': len(changed['cards']),
    'removed': len(removed),
    'snapshotCards': len(v1),
    'staying': len(staying.get('cards') or []),
}

# ---------- 6. 结构检查 ----------
print('== 6. 数据一致性 ==')
fake = [r['dbfId'] for r in tw if isinstance(r.get('dbfId'), int) and r['dbfId'] >= 900000]
if fake:
    err('时空扭曲仍含占位 dbfId: %s' % fake[:5])
# 时空扭曲 id 唯一
dup = [k for k, v in collections.Counter(r['dbfId'] for r in tw).items() if v > 1]
if dup:
    err('时空扭曲 dbfId 重复: %s' % dup)
# changed 卡 id 唯一（界面按 id 索引；同名不同 id 的卡分别显示）
dup_ids = [k for k, v in collections.Counter(c['id'] for c in changed['cards']).items() if v > 1]
if dup_ids:
    err('改动卡 id 重复: %s' % dup_ids)
# removed 列表 dbfId 缺失
nod = [r['name'] for r in removed if not r.get('dbfId')]
if nod:
    warn('移除清单缺 dbfId: %s' % nod[:8])
# overrides 的 id 都应是数字
badov = [k for k in overrides if not str(k).isdigit()]
if badov:
    err('overrides 非法 id: %s' % badov[:5])
# 快照新增卡有图
for c in v1:
    if c.get('addedBy') and not img_exists(c['id']):
        err('补录卡缺图 %s' % c['id'])

# ---------- 7. 种族 / 关键词一致性 ----------
print('== 7. 种族与关键词 ==')
RACE_ID = {'BEAST': 20, 'MECH': 17, 'MECHANICAL': 17, 'QUILBOAR': 43, 'MURLOC': 14,
           'DRAGON': 24, 'ELEMENTAL': 18, 'PIRATE': 23, 'DEMON': 15, 'UNDEAD': 11,
           'NAGA': 92, 'ABERRATION': 126, 'ALL': 26}
hsraw = load(os.path.join(META, 'hsjson-latest.json'), [])
hsmap = {c['dbfId']: c for c in hsraw if c.get('dbfId')}
race_bad = []
for c in v1:
    h = hsmap.get(c['id']) or {}
    if h.get('type') != 'MINION':
        continue  # 饰品/法术的 races 是关联种族，不是随从种族
    races = h.get('races') or ([h['race']] if h.get('race') else [])
    want = sorted({RACE_ID[str(r).upper()] for r in races if str(r).upper() in RACE_ID})
    got = sorted({int(x) for x in (c.get('minionTypeIds') or [c.get('minionTypeId') or 0])})
    if want and got != want:
        race_bad.append((c['id'], c['name'], want, got))
out['info']['raceMismatch'] = len(race_bad)
if race_bad:
    err('种族与 hsjson 不一致 %d: %s' % (len(race_bad), race_bad[:8]))
dual = [c for c in v1 if len(c.get('minionTypeIds') or []) > 1]
out['info']['dualRaceCards'] = len(dual)
print('  双种族卡', len(dual), '· 种族不一致', len(race_bad))

dicts = load(os.path.join(META, 'dictionaries.json'), {})
kw_ids = {int(k['id']) for k in (dicts.get('filter', {}).get('keyword_list') or [])}
need_kw = {334, 427, 434, 442, 443, 444}
miss_kw = need_kw - kw_ids
if miss_kw:
    err('词典缺少新关键词 id: %s' % sorted(miss_kw))
kw_cards = collections.Counter()
for c in v1:
    for i in c.get('keywordIds') or []:
        kw_cards[int(i)] += 1
for i in sorted(need_kw):
    if not kw_cards.get(i):
        warn('关键词 id %d 没有卡片使用' % i)
out['info']['keywordDictCount'] = len(kw_ids)
out['info']['keywordUsage'] = {str(k): kw_cards.get(k, 0) for k in sorted(need_kw)}
print('  词典关键词', len(kw_ids), '· 新关键词使用', {k: kw_cards.get(k, 0) for k in sorted(need_kw)})

# 时空扭曲：种族字段齐全、大小只允许 small/large
tw_bad_size = [r['name'] for r in tw if r.get('size') not in ('small', 'large')]
if tw_bad_size:
    err('时空扭曲 size 非法: %s' % tw_bad_size[:8])
tw_race_missing = [r['name'] for r in tw if r.get('type') == 'MINION' and not (r.get('minionTypeIds') or r.get('minionTypeId'))]
if tw_race_missing:
    warn('时空扭曲随从缺种族: %s' % tw_race_missing[:8])

out['generatedAt'] = page.get('generatedAt')
json.dump(out, open(os.path.join(META, 'validation-37.2.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n== 结果 ==')
print('错误', len(out['errors']), '· 警告', len(out['warnings']))
for e in out['errors']:
    print('  [E]', e)
for w in out['warnings']:
    print('  [W]', w)
print('报告 -> data/meta/validation-37.2.json')
sys.exit(1 if out['errors'] else 0)
