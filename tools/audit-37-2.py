# -*- coding: utf-8 -*-
"""TavernCas 全量自检：数据完整性 + 结构一致性 + 运行中接口契约。

用法:
  python tools/audit-37-2.py                # 数据检查 + 请求 http://127.0.0.1:5178
  python tools/audit-37-2.py --no-api       # 只查数据
输出: data/meta/audit-37.2.json（退出码 1 = 有错误）
"""
import json, os, sys, re, collections, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
META = os.path.join(DATA, 'meta')
IMG = os.path.join(DATA, 'images')
BASE = os.environ.get('TAVERNCAS_AUDIT_URL', 'http://127.0.0.1:5178')
NO_API = '--no-api' in sys.argv

errors, warnings = [], []
info = {}


def E(msg):
    errors.append(msg)


def W(msg):
    warnings.append(msg)


def load(p, fb=None):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception as e:
        E('JSON 读取失败 %s: %s' % (os.path.basename(p), e))
        return fb


def norm(t):
    return re.sub(r'\s+', '', re.sub(r'<[^>]+>', '', t or ''))


def api(path, method='GET', body=None):
    url = BASE + path
    data = None
    headers = {'User-Agent': 'TavernCas-audit'}
    if body is not None:
        data = json.dumps(body).encode('utf-8')
        headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        ctype = r.headers.get('Content-Type', '')
        if 'json' in ctype:
            return r.status, json.loads(raw.decode('utf-8'))
        return r.status, raw


# ============================================================ 1. 文件 / JSON
print('== 1. 文件完整性 ==')
files = {
    'v1': os.path.join(DATA, 'snapshots', 'v1', 'cards.json'),
    'v2': os.path.join(DATA, 'snapshots', 'v2', 'cards.json'),
    'pool': os.path.join(META, 'pool-index.json'),
    'overrides': os.path.join(META, 'overrides.json'),
    'changed': os.path.join(META, 'changed-cards-37.2.json'),
    'removed': os.path.join(META, 'removed-index.json'),
    'community': os.path.join(META, 'community-37.2.json'),
    'hsbg': os.path.join(META, 'hsbg-37.2.json'),
    'staying': os.path.join(META, 'staying-37.2.json'),
    'dicts': os.path.join(META, 'dictionaries.json'),
    'trinket_extras': os.path.join(META, 'trinket-extras.json'),
    'mechanics': os.path.join(META, 'mechanics.json'),
    'heroes': os.path.join(META, 'hero-extras.json'),
    'changes': os.path.join(META, 'changes-37.2.json'),
}
for k, p in files.items():
    if not os.path.exists(p):
        E('缺少文件 %s（%s）' % (p, k))
v = {k: load(p) for k, p in files.items()}
for name in ('v1', 'v2'):
    man = load(os.path.join(DATA, 'snapshots', name, 'manifest.json'), {})
    if not man:
        E('缺少 %s manifest.json' % name)
    else:
        cards = v[name] or []
        if man.get('cardCount') != len(cards):
            E('%s manifest cardCount=%s 与 cards=%d 不一致' % (name, man.get('cardCount'), len(cards)))

v1 = v['v1'] or []
v2 = v['v2'] or []
pool = v['pool'] or {}
overrides = v['overrides'] or {}
changed = v['changed'] or {'cards': []}
removed = v['removed'] or []
community = v['community'] or {}
hsbg = v['hsbg'] or {}
staying = v['staying'] or {}
dicts = v['dicts'] or {}
mech = v['mechanics'] or []
heroes = v['heroes'] or {}
info['files'] = {k: os.path.getsize(p) for k, p in files.items() if os.path.exists(p)}

# ============================================================ 2. 快照
print('== 2. 快照 v1 ==')
v1map = {}
types = collections.Counter()
for c in v1:
    cid = c.get('id')
    if not isinstance(cid, int) or cid <= 0:
        E('v1 非法 id: %r' % cid)
        continue
    if cid in v1map:
        E('v1 id 重复: %s' % cid)
    v1map[cid] = c
    types[c.get('type')] += 1
    if not c.get('name'):
        E('v1 缺卡名 %s' % cid)
    if not (0 <= (c.get('tier') or 0) <= 7):
        W('v1 星级异常 %s %s' % (cid, c.get('tier')))
    if not c.get('text') and c.get('type') not in ('英雄',):
        W('v1 缺描述 %s %s' % (cid, c.get('name')))
    if c.get('type') == '随从':
        if not (c.get('attack') is not None and c.get('health') is not None):
            W('v1 随从缺身材 %s %s' % (cid, c.get('name')))
        ids = c.get('minionTypeIds') or ([c.get('minionTypeId')] if c.get('minionTypeId') is not None else [])
        if not ids:
            E('v1 随从缺种族 %s' % cid)
info['v1'] = {'count': len(v1), 'types': dict(types)}
print('  卡牌', len(v1), '· 类型', dict(types))
dual = [c for c in v1 if len(c.get('minionTypeIds') or []) > 1]
info['dualRace'] = len(dual)
if len(v1) != 881:
    W('v1 卡牌数为 %d（期望 881）' % len(v1))

# 种族 / 关键词取值域
race_ids = {int(m['id']) for m in (dicts.get('minionTypes') or []) if m.get('id') not in (None, -1)}
kw_ids = {int(k['id']) for k in (dicts.get('filter', {}).get('keyword_list') or [])}
for c in v1:
    if c.get('type') != '随从':
        continue
    for rid in c.get('minionTypeIds') or []:
        if int(rid) not in race_ids:
            E('v1 种族 id 不在词典: %s %s -> %s' % (c['id'], c['name'], rid))
    for kid in c.get('keywordIds') or []:
        if int(kid) not in kw_ids:
            E('v1 关键词 id 不在词典: %s %s -> %s' % (c['id'], c['name'], kid))
need_kw = {334, 427, 434, 442, 443, 444}
if not need_kw <= kw_ids:
    E('词典缺 37.2 新关键词: %s' % sorted(need_kw - kw_ids))
kw_used = collections.Counter()
for c in v1:
    for kid in c.get('keywordIds') or []:
        kw_used[int(kid)] += 1
for kid in sorted(need_kw):
    if not kw_used.get(kid):
        W('新关键词 %s 没有卡牌使用' % kid)
info['keywordDict'] = len(kw_ids)
info['keywordNewUsage'] = {str(k): kw_used.get(k, 0) for k in need_kw}

# ---- v2 历史基线（第14赛季 / 37.0）----
v2_types = collections.Counter(c.get('type') for c in v2)
v2_minions = [c for c in v2 if c.get('type') == '随从']
if len(v2) != 894:
    W('v2 卡牌数为 %d（期望 894）' % len(v2))
if not v2_minions:
    E('v2 没有随从数据')
for c in v2_minions:
    ids = c.get('minionTypeIds') or []
    if not ids:
        E('v2 随从缺种族: %s %s' % (c.get('id'), c.get('name')))
    for rid in ids:
        if int(rid) not in race_ids:
            E('v2 种族 id 不在词典: %s -> %s' % (c.get('name'), rid))
    if not c.get('tier'):
        E('v2 随从缺星级: %s %s' % (c.get('id'), c.get('name')))
for c in v2:
    for kid in c.get('keywordIds') or []:
        if int(kid) not in kw_ids:
            E('v2 关键词 id 不在词典: %s -> %s' % (c.get('name'), kid))
    if c.get('type') == '英雄' and not (c.get('text') or '').strip():
        W('v2 英雄缺描述: %s' % c.get('name'))
info['v2'] = {'count': len(v2), 'types': dict(v2_types), 'minions': len(v2_minions)}

# ============================================================ 3. 池
print('== 3. 时空扭曲 / 伙伴池 ==')
tw = pool.get('timewarp') or []
buddy = pool.get('buddy') or []
if len(tw) != 230:
    E('时空扭曲数量 %d（期望 230）' % len(tw))
if len(buddy) != 114:
    W('伙伴数量 %d（期望 114）' % len(buddy))
tw_ids = set()
for r in tw:
    if r.get('dbfId') in tw_ids:
        E('时空扭曲 dbfId 重复 %s' % r.get('dbfId'))
    tw_ids.add(r.get('dbfId'))
    if not isinstance(r.get('dbfId'), int) or r['dbfId'] >= 900000:
        E('时空扭曲假 id: %s %s' % (r.get('name'), r.get('dbfId')))
    if r.get('size') not in ('small', 'large'):
        E('时空扭曲 size 非法: %s %s' % (r.get('name'), r.get('size')))
    if r.get('type') not in ('MINION', 'BATTLEGROUND_SPELL'):
        E('时空扭曲 type 非法: %s %s' % (r.get('name'), r.get('type')))
    if not r.get('section'):
        E('时空扭曲缺分区: %s' % r.get('name'))
    if not r.get('text'):
        W('时空扭曲缺描述: %s' % r.get('name'))
    if r.get('type') == 'MINION' and not r.get('minionTypeIds'):
        E('时空扭曲随从缺种族: %s' % r.get('name'))
tw_cur = [r for r in tw if (r.get('changeType') or '') != 'removed']
tw_rem = [r for r in tw if (r.get('changeType') or '') == 'removed']
if len(tw_cur) != 206:
    W('时空扭曲当前池 %d（期望 206）' % len(tw_cur))
if len(tw_rem) != 24:
    W('时空扭曲移除 %d（期望 24）' % len(tw_rem))
info['pool'] = {'timewarp': len(tw), 'timewarpCurrent': len(tw_cur), 'timewarpRemoved': len(tw_rem),
                'buddy': len(buddy), 'sizes': dict(collections.Counter(r.get('size') for r in tw))}

# ============================================================ 4. overrides
print('== 4. overrides ==')
statuses = collections.Counter()
for k, o in overrides.items():
    if not str(k).isdigit():
        E('overrides 非法 id: %s' % k)
    if not isinstance(o, dict):
        E('overrides 条目非对象: %s' % k)
        continue
    st = o.get('status') or ''
    statuses[st] += 1
    if st not in ('新增', '回归', '改动', '移到', '回归/改动', '新增/回归', '移除'):
        W('overrides 未知状态 %s -> %s' % (k, st))
    for f in ('isNew', 'isReturning', 'isChanged'):
        if not isinstance(o.get(f), bool):
            E('overrides.%s.%s 非布尔' % (k, f))
    if not isinstance(o.get('sections'), list):
        E('overrides.%s.sections 非数组' % k)
info['overrides'] = len(overrides)
print('  条数', len(overrides), '· 状态', dict(statuses))

# ============================================================ 5. changed
print('== 5. changed-cards ==')
hcards = {c['id']: c for c in (hsbg.get('cards') or [])}
seen = set()
for c in changed.get('cards') or []:
    cid = c.get('id')
    if cid in seen:
        E('changed id 重复: %s' % cid)
    seen.add(cid)
    if cid not in hcards:
        E('changed 引用了不存在的卡: %s %s' % (cid, c.get('name')))
    if not c.get('before') or not c.get('after'):
        E('changed 缺前置/后置文本: %s %s' % (cid, c.get('name')))
    elif norm(c['before']) == norm(c['after']):
        # 纯属性 / 费用 / 种族变化不算异常（界面会显示对应行）
        other = [d for d in (c.get('changesDetail') or []) if d.get('field') not in (None, 'text')]
        if (c.get('oldStats') or []) == (c.get('newStats') or []) and not other:
            W('changed 没有任何可见差异: %s %s' % (cid, c.get('name')))
info['changed'] = len(seen)

# ============================================================ 6. removed
print('== 6. removed-index ==')
names = collections.Counter()
for r in removed:
    if not isinstance(r.get('dbfId'), int):
        W('removed 缺 dbfId: %s' % r.get('name'))
    if not r.get('section'):
        E('removed 缺分区: %s' % r.get('name'))
    if not r.get('name'):
        E('removed 缺卡名')
    names[r.get('name')] += 1
    if r.get('type') not in ('MINION', 'BATTLEGROUND_SPELL', 'BATTLEGROUND_TRINKET'):
        W('removed type 异常: %s %s' % (r.get('name'), r.get('type')))
info['removed'] = len(removed)
print('  条数', len(removed))

# 展示用文本不应带 HTML 标签（界面按纯文本渲染）
for label, arr in (('v1', v1), ('removed', removed), ('pool.timewarp', tw), ('pool.buddy', buddy)):
    bad = [x.get('name') for x in arr if '<' in (x.get('text') or '')]
    if bad:
        W('%s 有 %d 条文本含 HTML 标签: %s' % (label, len(bad), bad[:5]))

# 移除卡的种族与 hsjson 对照
hsraw2 = load(os.path.join(META, 'hsjson-latest.json'), [])
hsm2 = {c['dbfId']: c for c in hsraw2 if c.get('dbfId')}
RACE_ID2 = {'BEAST': 20, 'MECH': 17, 'MECHANICAL': 17, 'QUILBOAR': 43, 'MURLOC': 14,
            'DRAGON': 24, 'ELEMENTAL': 18, 'PIRATE': 23, 'DEMON': 15, 'UNDEAD': 11,
            'NAGA': 92, 'ABERRATION': 126, 'ALL': 26}
rm_bad = []
for r in removed:
    h = hsm2.get(r.get('dbfId')) or {}
    if h.get('type') != 'MINION':
        continue
    want = sorted({RACE_ID2[str(x).upper()] for x in (h.get('races') or ([h.get('race')] if h.get('race') else [])) if str(x).upper() in RACE_ID2})
    got = sorted({int(x) for x in (r.get('minionTypeIds') or [r.get('minionTypeId') or 0])})
    if want and got != want:
        rm_bad.append((r.get('name'), want, got))
if rm_bad:
    W('移除卡种族与 hsjson 不一致 %d: %s' % (len(rm_bad), rm_bad[:5]))

# ============================================================ 7. hsbg / staying
print('== 7. 补丁页数据 ==')
if len(hcards) != 732:
    E('hsbg 卡牌数 %d（期望 732）' % len(hcards))
sec_ids = set()
for s in hsbg.get('sections') or []:
    sec_ids.add(s.get('id'))
    for cid in s.get('cards') or []:
        if cid not in hcards:
            E('分区 %s 引用不存在的卡 %s' % (s.get('label'), cid))
    if s.get('count') != len(s.get('cards') or []):
        E('分区 %s count 不一致' % s.get('label'))
for h in hsbg.get('highlights') or []:
    for cid in h.get('cards') or []:
        if cid not in hcards:
            E('highlight %s 引用不存在卡 %s' % (h.get('id'), cid))
stay_ids = [c['id'] for c in (staying.get('cards') or [])]
if len(stay_ids) != 217:
    E('保留卡数量 %d（期望 217）' % len(stay_ids))
for cid in stay_ids:
    if cid not in v1map:
        E('保留卡不在快照: %s' % cid)
if any(c['id'] == 120397 for c in v1) or 120397 in hcards:
    E('利牙鲷鱼（120397）未被剔除')
info['hsbg'] = {'cards': len(hcards), 'sections': len(sec_ids), 'staying': len(stay_ids),
                'highlights': [h.get('id') for h in hsbg.get('highlights') or []]}

# ============================================================ 8. community / dicts / mechanics
print('== 8. 社区分区 / 词典 / 机制 ==')
csecs = community.get('sections') or []
if len(csecs) < 30:
    W('社区分区数偏少: %d' % len(csecs))
removed_names = {r.get('name') for r in removed}
for s in csecs:
    if '移除' not in (s.get('title') or ''):
        continue
    for n in s.get('names') or []:
        if n not in removed_names:
            W('移除分区「%s」的卡不在 removed-index: %s' % (s.get('title'), n))
if not mech:
    E('mechanics.json 为空')
for m in mech:
    if not m.get('id') or not m.get('name'):
        E('机制条目缺 id/name: %r' % (m.get('id') or m.get('name')))
info['mechanics'] = len(mech)

# ============================================================ 9. 图片
print('== 9. 图片 ==')
try:
    from PIL import Image
    broken, zero = [], []
    for f in os.listdir(IMG):
        if not f.endswith('.webp'):
            continue
        p = os.path.join(IMG, f)
        if os.path.getsize(p) == 0:
            zero.append(f)
            continue
        try:
            with Image.open(p) as im:
                im.verify()
        except Exception:
            broken.append(f)
    if zero:
        E('0 字节图片: %s' % zero[:5])
    if broken:
        E('损坏图片 %d: %s' % (len(broken), broken[:5]))
except ImportError:
    W('缺少 Pillow，跳过图片格式校验')


def has_img(cid, suf='-n'):
    return os.path.exists(os.path.join(IMG, '%s%s.webp' % (cid, suf)))


miss = [c['id'] for c in v1 if not has_img(c['id'])]
if miss:
    E('快照缺图 %d: %s' % (len(miss), miss[:5]))
miss_v2 = [c['id'] for c in v2 if not has_img(c['id'])]
if miss_v2:
    E('v2 快照缺图 %d: %s' % (len(miss_v2), miss_v2[:5]))
miss_tw = [r['dbfId'] for r in tw if not has_img(r['dbfId'])]
if miss_tw:
    E('时空扭曲缺图: %s' % miss_tw[:5])
miss_rm = [r.get('dbfId') for r in removed if r.get('dbfId') and not has_img(r.get('dbfId'))]
if miss_rm:
    E('移除卡缺图: %s' % miss_rm[:5])
miss_ch = [c['id'] for c in changed.get('cards') or [] if not has_img(c['id'], '-old-n')]
if miss_ch:
    W('改动卡缺旧图 %d: %s' % (len(miss_ch), miss_ch[:5]))
img_count = len([f for f in os.listdir(IMG) if f.endswith('.webp')])
info['images'] = img_count
print('  图片', img_count)

# ============================================================ 10. 接口
if not NO_API:
    print('== 10. 运行中接口 ==')
    try:
        _, snaps = api('/api/snapshots')
        if len(snaps) != 2:
            E('API snapshots 数量 %d' % len(snaps))
        _, c1 = api('/api/cards/1')
        if len(c1) != len(v1):
            E('API cards/1=%d 与文件 %d 不一致' % (len(c1), len(v1)))
        _, c2 = api('/api/cards/2')
        if len(c2) != len(v2):
            E('API cards/2=%d 与文件 %d 不一致' % (len(c2), len(v2)))
        _, p = api('/api/pool')
        if len(p.get('timewarp') or []) != len(tw):
            E('API pool.timewarp 数量不一致')
        _, h = api('/api/hsbg')
        if len(h.get('cards') or []) != len(hcards):
            E('API hsbg 数量不一致')
        _, ov = api('/api/overrides')
        if len(ov) != len(overrides):
            E('API overrides 数量不一致')
        _, hx = api('/api/heroes')
        if len(hx) != len(heroes):
            E('API heroes 数量不一致')
        _, pt = api('/api/patch')
        if not pt.get('sections'):
            E('API patch 无分区')
        _, dc = api('/api/dicts')
        if not dc.get('filter', {}).get('keyword_list'):
            E('API dicts 缺关键词')
        _, te = api('/api/trinket-extras')
        if not isinstance(te, dict) or len(te) < 100:
            W('饰品种族侧车条目偏少: %d' % (len(te) if isinstance(te, dict) else -1))
        _, ab = api('/api/about')
        st = ab.get('stats') or {}
        if st.get('cards') != len(v1):
            W('API about 卡牌数 %s ≠ %d' % (st.get('cards'), len(v1)))
        if ab.get('dataVersion') is None:
            E('API about 缺 dataVersion')
        _, ls = api('/api/lists')
        for k in ('added', 'adjusted', 'removed', 'returning'):
            if k not in (ls.get('counts') or {}):
                E('API lists.counts 缺 %s' % k)
        code, md = api('/api/export?kind=added&format=md')
        md_text = md.decode('utf-8', 'ignore')
        _, ls0 = api('/api/lists')
        sample = (ls0.get('added') or [])[:2]
        if code != 200 or len(md_text) < 100:
            E('/api/export md 异常 (%s, %d bytes)' % (code, len(md_text)))
        elif sample and sample[0]['name'] not in md_text:
            W('/api/export md 未包含示例卡名 %s' % sample[0]['name'])
        ids = ','.join(str(c['id']) for c in sample)
        code, z = api('/api/export?kind=added&format=zip&ids=' + ids)
        if code != 200 or not isinstance(z, bytes) or len(z) < 1000 or z[:2] != b'PK':
            E('/api/export zip 异常 (%s, %d bytes)' % (code, len(z) if isinstance(z, bytes) else -1))
        # 导入接口：非法 payload 应被忽略（merged=0）或明确拒绝
        try:
            code, imp0 = api('/api/import', 'POST', {'mode': 'overrides', 'payload': 'bad'})
            if code != 200 or imp0.get('merged') not in (0, None):
                E('/api/import 处理非法 payload 异常: %s %s' % (code, imp0))
        except urllib.error.HTTPError as ex:
            if ex.code not in (400, 422):
                W('/api/import 非法 payload 返回 %s' % ex.code)
        _, chg = api('/api/changes')
        if not chg.get('entries'):
            E('/api/changes 无条目')
        _, mc = api('/api/mechanics')
        if not mc.get('mechanics'):
            E('/api/mechanics 无分组')
        _, lg = api('/api/logs?tail=5')
        if 'text' not in lg:
            E('/api/logs 结构异常')
        code, uc = api('/api/update/config')
        if 'baseUrl' not in uc:
            E('/api/update/config 结构异常')
        _, gold = api('/api/panel/toggle-gold', 'POST', {})
        if 'gold' not in gold:
            E('/api/panel/toggle-gold 结构异常')
        code, phtml = api('/panel')
        if code != 200 or len(phtml) < 200:
            E('/panel 页面异常')
        _, pn = api('/api/panel/state')
        if 'index' not in pn:
            E('/api/panel/state 结构异常')
        _, pn2 = api('/api/panel/ids', 'POST', {'ids': [v1[0]['id'], v1[1]['id']], 'index': 0})
        if pn2.get('total') != 2:
            E('/api/panel/ids 未生效')
        _, pn3 = api('/api/panel/step', 'POST', {'delta': 1})
        if pn3.get('index') != 1:
            E('/api/panel/step 未生效')
        _, imp = api('/api/import')
        if 'overrides' not in imp:
            E('/api/import GET 结构异常')
        for page, marker in (('/patch', 'pn-nav'), ('/lists', '清'), ('/mechanics', '机制')):
            code, html = api(page)
            if code != 200 or marker not in html.decode('utf-8', 'ignore'):
                E('页面 %s 异常或缺少标记 %s' % (page, marker))
        print('  接口检查完成')
    except (urllib.error.URLError, ConnectionError) as e:
        W('接口检查跳过（服务未启动）: %s' % e)

# ============================================================ 输出
out = {'errors': errors, 'warnings': warnings, 'info': info}
os.makedirs(META, exist_ok=True)
json.dump(out, open(os.path.join(META, 'audit-37.2.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n== 结果 ==')
print('错误', len(errors), '· 警告', len(warnings))
for e in errors:
    print('  [E]', e)
for w in warnings:
    print('  [W]', w)
print('报告 -> data/meta/audit-37.2.json')
sys.exit(1 if errors else 0)

