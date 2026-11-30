# -*- coding: utf-8 -*-
"""按 37.2 补丁索引（Excel + hsbg 页面提取 + 本地图片 + 游戏 dbf）重建 TavernCas 数据库。

流程
 1. 读取 hsbg 37.2 页面数据（27 分区 516 张 + 保留 217 张）与 Excel 图片索引（942 行 / 959 图）
 2. 归一化每张卡：分区、变更类型、身材、文本、新旧图片
 3. 图片落盘：<id>-n.webp / <id>-g.webp（37.2 现版）、<id>-old-n.webp / <id>-old-g.webp（改动前）
 4. 文本定稿：页面（37.2）> 快照（37.2 预览，未缺数字时）> 社区 bg-db > 游戏 dbf（补占位符）
 5. 重写 pool-index / overrides / changed-cards / removed-index / community / staying / hsbg
 6. 修正快照 v1（文本 + 补 3 张漏卡）
 7. 输出 data/meta/build-37.2.report.json 供校验

用法: python tools/build-37-2-db.py [--dry]
"""
import json, os, re, sys, shutil, hashlib, collections
import openpyxl
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
META = os.path.join(DATA, 'meta')
IMG = os.path.join(DATA, 'images')
DESKTOP = os.path.join(os.path.expanduser('~'), 'Desktop')
EXCEL = os.path.join(DESKTOP, '炉石酒馆战棋37.2_卡牌中文名与图片文件名索引.xlsx')
FOLDER = os.path.join(ROOT, '网页数据', 'hsbg', '37.2 第15赛季：扭曲帝国 — 第15赛季 — 炉石传说酒馆战棋_files')
DRY = '--dry' in sys.argv

RACE_ID = {'BEAST': 20, 'MECH': 17, 'MECHANICAL': 17, 'QUILBOAR': 43, 'MURLOC': 14, 'DRAGON': 24,
           'ELEMENTAL': 18, 'PIRATE': 23, 'DEMON': 15, 'UNDEAD': 11, 'NAGA': 92,
           'ABERRATION': 126, 'ALL': 26}

# 不在卡池里的补录卡（用户确认删除）
V1_SKIP = {120397}

# 关键词：英文关键词 -> 官方 keyword_id；正文扫描 -> 关键词（补齐接口没给的标签）
KW_BY_EN = {'Divine Shield': 3, 'Taunt': 1, 'Windfury': 11, 'Deathrattle': 12, 'Battlecry': 8,
            'Reborn': 78, 'Magnetic': 66, 'Spellcraft': 234, 'Avenge': 198, 'Venomous': 261,
            'Stealth': 6, 'Discover': 21, 'Rally': 360, 'Pass': 300, 'Refresh': 196,
            'Activate': 434, 'Poisonous': 32}
KW_BY_TEXT = [('神明', 427), ('坚韧', 442), ('使命', 443), ('元素祈咒', 444), ('额外关键词', 334),
              ('复生', 78), ('嘲讽', 1), ('圣盾', 3), ('风怒', 11), ('亡语', 12), ('战吼', 8),
              ('磁力', 66), ('烈毒', 261), ('剧毒', 32), ('潜行', 6), ('复仇（', 198),
              ('鲜血宝石', 109), ('塑造法术', 234), ('传递', 300), ('刷新', 196), ('进击', 360)]
KW_CANON = {253: 31, 259: 78}  # 任务 / 复生：合并到字典里已有的 id
NEW_KEYWORDS = [
    {'id': 334, 'name': '额外关键词', 'name_en': 'extra-keyword'},
    {'id': 427, 'name': '神明', 'name_en': 'old-god'},
    {'id': 434, 'name': '发动', 'name_en': 'activate'},
    {'id': 442, 'name': '坚韧', 'name_en': 'tenacity'},
    {'id': 443, 'name': '使命', 'name_en': 'mission'},
    {'id': 444, 'name': '元素祈咒', 'name_en': 'elemental-invocation'},
]


def race_ids(minion_types, fallback_race='', existing_primary=None):
    """把页面/接口的种族名换成 id 数组（支持双种族）。"""
    races = list(minion_types or [])
    if not races and fallback_race:
        races = [fallback_race]
    out = []
    for r in races:
        rid = RACE_ID.get(str(r or '').upper())
        if rid is not None and rid not in out:
            out.append(rid)
    if not out and existing_primary is not None:
        out = [int(existing_primary)]
    return out or [0]


def hs_races(h):
    """hsjson 的种族：随从用 races（支持双种族），其他类型只看 race。"""
    if not h:
        return []
    if h.get('type') == 'MINION':
        return h.get('races') or ([h['race']] if h.get('race') else [])
    return [h['race']] if h.get('race') else []


def keyword_ids_for(rec, existing=None):
    ids = []
    for raw in existing or []:
        i = KW_CANON.get(int(raw), int(raw))
        if i and i not in ids:
            ids.append(i)
    for en in (rec.get('keywords') or []) if rec else []:
        i = KW_BY_EN.get(en)
        if i and i not in ids:
            ids.append(i)
    text = strip_tags((rec or {}).get('text') or '')
    for kw, i in KW_BY_TEXT:
        if kw in text and i not in ids:
            ids.append(i)
    return ids


def load(p, fallback=None):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return fallback


def md5(p):
    h = hashlib.md5()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def strip_tags(t):
    return re.sub(r'<[^>]+>', '', t or '').replace('&nbsp;', ' ').strip()


def norm_text(t):
    return re.sub(r'\s+', '', strip_tags(t))


SUS = [
    re.compile(r'\+\s*/(?!\d)'), re.compile(r'(?<!\d)\s*/\s*\+\s*(?!\d)'),
    re.compile(r'\+\s*[。，；]'), re.compile(r'（\s*）'),
    re.compile(r'[+＋]\s+(攻击力|生命值)'),
    re.compile(r'(?<![0-9])\s+(枚|张|次|个|点)'), re.compile(r'还剩\s'),
    re.compile(r'获得\s*[。，]'), re.compile(r'[：:]\s*[。，]'),
    re.compile(r'下一个\s'), re.compile(r'\{|\}|@'),
]


def suspicious(t):
    t = t or ''
    if not t.strip():
        return True
    return any(rx.search(t) for rx in SUS)


report = {'images': {}, 'texts': {}, 'counts': {}, 'notes': []}

# ---------------------------------------------------------------- 1. 读入
page = load(os.path.join(META, 'hsbg-37.2.page.json'))
if not page:
    sys.exit('缺少 data/meta/hsbg-37.2.page.json，先运行 node tools/extract-hsbg-37-2.mjs')
v1 = load(os.path.join(DATA, 'snapshots', 'v1', 'cards.json'), [])
# 社区基线用 bgdb-372.json（原始抓取），避免在已改写的 community-37.2.json 上反复叠加
bgdb = load(os.path.join(META, 'bgdb-372.json'), {})
community = dict(bgdb) if bgdb.get('sections') else load(os.path.join(META, 'community-37.2.json'), {})
hsjson = load(os.path.join(META, 'hsjson-latest.json'), [])
game = load(os.path.join(META, 'game-carddb.json'), {})
gtags = load(os.path.join(META, 'game-cardtags.json'), {})
old_pool = load(os.path.join(META, 'pool-index.json'), {})
old_overrides = load(os.path.join(META, 'overrides.json'), {})
old_removed = load(os.path.join(META, 'removed-index.json'), [])
dicts = load(os.path.join(META, 'dictionaries.json'), {})
# 词典里没有的关键词 id 是接口的「引用标签」（多彩幼龙 / 恶魔饲料 / 悬赏令等），不进关键词筛选
KW_ALLOWED = {int(k['id']) for k in (dicts.get('filter', {}).get('keyword_list') or [])}
KW_ALLOWED |= {nk['id'] for nk in NEW_KEYWORDS}
tips = page.get('tips') or {}

v1map = {c['id']: c for c in v1}
# bgdb 的 cards 是列表（按 id 索引），community-37.2 的是字典，这里统一成字典
_raw_cards = community.get('cards') or {}
if isinstance(_raw_cards, list):
    comm_cards = {str(c['id']): c for c in _raw_cards if c.get('id') is not None}
else:
    comm_cards = dict(_raw_cards)
hsmap = {}
for c in hsjson:
    if c.get('dbfId'):
        hsmap.setdefault(c['dbfId'], c)

print('页面分区卡', sum(len(s.get('cards') or []) for s in page['sections']), '保留', len(page['staying']))
print('快照 v1', len(v1), '社区卡', len(comm_cards), '游戏 dbf', len(game))

# ---------------------------------------------------------------- 2. Excel 图片索引
wb = openpyxl.load_workbook(EXCEL, data_only=True)
ws = wb['卡图文件明细']
rows = list(ws.iter_rows(values_only=True))
hdr = rows[0]
idx = {h: i for i, h in enumerate(hdr)}
excel_rows = []
for r in rows[1:]:
    if not r or all(c is None for c in r):
        continue
    fn = (r[idx['图片文件名']] or '').strip()
    m = re.match(r'^(added|new|old)-(\d+)-(.+?)(_golden)?\.webp$', fn)
    if m:
        pref, cid, slug, gold = m.group(1), int(m.group(2)), m.group(3), bool(m.group(4))
    else:
        m = re.match(r'^(\d+)-(.+?)(_golden)?\.webp$', fn)
        if m:
            pref, cid, slug, gold = '', int(m.group(1)), m.group(2), bool(m.group(3))
        else:
            m = re.match(r'^(\d+)(_golden)?\.webp$', fn)
            if not m:
                continue
            pref, cid, slug, gold = '', int(m.group(1)), '', bool(m.group(2))
    excel_rows.append({
        'file': fn, 'prefix': pref, 'id': cid, 'slug': slug, 'golden': gold,
        'name': r[idx['中文卡牌/游戏对象名称']], 'relation': r[idx['更新关系']],
        'pool': r[idx['所属卡池/章节']], 'note': r[idx['备注']],
        'section': r[idx['对应网页章节']],
        'exists': os.path.exists(os.path.join(FOLDER, fn)),
    })
print('Excel 行', len(excel_rows), '· 文件存在', sum(1 for x in excel_rows if x['exists']))

bucket = collections.defaultdict(lambda: {'norm': [], 'gold': [], 'old': [], 'oldgold': []})
for x in excel_rows:
    b = bucket[x['id']]
    if x['prefix'] == 'old':
        (b['oldgold'] if x['golden'] else b['old']).append(x['file'])
    else:
        (b['gold'] if x['golden'] else b['norm']).append(x['file'])


def file_rank(fn):
    if fn.startswith('added-'):
        return 0
    if fn.startswith('new-'):
        return 1
    if re.match(r'^\d+-[a-z]', fn):
        return 2
    return 3


def pick_file(files):
    files = [f for f in files if os.path.exists(os.path.join(FOLDER, f))]
    files.sort(key=file_rank)
    return files[0] if files else None


# ---------------------------------------------------------------- 3. 归一化页面卡
SECTION_META = {s['id']: s for s in page['sections']}


def current_of(c):
    return c.get('newCard') or c.get('oldCard') or c


cards = collections.OrderedDict()


def add_card(cid, rec):
    if cid in cards:
        cards[cid]['sections'].append(rec['section'])
        return
    cards[cid] = rec


for sec in page['sections']:
    for pc in sec.get('cards') or []:
        old, new = pc.get('oldCard'), pc.get('newCard')
        cur = new or old
        add_card(pc['id'], {
            'id': pc['id'], 'name': pc['name'], 'slug': pc.get('slug') or '',
            'cardType': pc.get('cardType') or cur.get('cardType'),
            'changeType': pc.get('changeType'), 'section': sec['label'], 'sectionId': sec['id'],
            'sections': [sec['label']],
            'tier': cur.get('tier'), 'attack': cur.get('attack'), 'health': cur.get('health'),
            'minionTypes': cur.get('minionTypes') or [], 'manaCost': cur.get('manaCost'),
            'text': cur.get('text') or '', 'textGold': cur.get('textGold') or '',
            'oldText': (old or {}).get('text') or '', 'oldTextGold': (old or {}).get('textGold') or '',
            'oldTier': (old or {}).get('tier'), 'oldAttack': (old or {}).get('attack'),
            'oldHealth': (old or {}).get('health'),
            'changes': pc.get('changes') or [], 'textChange': pc.get('textChange') or '',
            'hasOldNew': bool(old and new), 'keywords': cur.get('keywords') or [],
            'heroPower': cur.get('heroPower') or None,
            'removedIn': pc.get('removedIn') or '', 'tip': tips.get('card:%d' % pc['id'], ''),
            'staying': False,
        })

for c in page['staying']:
    add_card(c['id'], {
        'id': c['id'], 'name': c['name'], 'slug': '',
        'cardType': c.get('cardType'), 'changeType': 'staying', 'section': '保留', 'sectionId': 'staying',
        'sections': ['保留'], 'tier': c.get('tier'), 'attack': None, 'health': None,
        'minionTypes': c.get('minionTypes') or [], 'manaCost': None,
        'text': c.get('text') or '', 'textGold': '', 'oldText': '', 'oldTextGold': '',
        'oldTier': None, 'oldAttack': None, 'oldHealth': None, 'changes': [],
        'textChange': '', 'hasOldNew': False, 'keywords': c.get('keywords') or [],
        'removedIn': '', 'tip': tips.get('card:%d' % c['id'], ''), 'staying': True,
    })

print('页面卡合计', len(cards),
      '· 分区', collections.Counter(c['changeType'] for c in cards.values()))

# 用户确认剔除的非卡池卡：从页面归一化数据里也去掉（补丁页不再展示）
for _drop in V1_SKIP:
    cards.pop(_drop, None)

# ---------------------------------------------------------------- 4. 文本定稿


def fill_game(text, cid):
    """用游戏 CARD_TAG 值填充 {0}/{1}... 占位符。"""
    if not text:
        return ''
    tags = gtags.get(str(cid)) or {}

    def repl(m):
        n = int(m.group(1))
        v = tags.get(str(n + 2))
        return str(v) if v is not None else ''
    out = re.sub(r'\{(\d+)\}', repl, text)
    if '@' in out:
        # 剩余 @：进度值占位（取 SCRIPT_DATA_NUM_0）
        v = tags.get('2')
        out = out.replace('@', str(v) if v is not None else '')
    return out


def clean_hsjson(t):
    """去掉 HearthstoneJSON 里把「升级后」变体拼在后面的尾巴（如 `</i>3每3个回合…`）。"""
    if not t:
        return ''
    for m in re.finditer(r'(?<=[。！>])(\d{1,2})(?=[\u4e00-\u9fa5<])', t):
        tail = t[m.end():]
        k = 0
        while k < min(len(tail), len(t)) and tail[k] == t[k]:
            k += 1
        if k >= 8:
            return t[:m.start()].rstrip()
    return t


def resolve(cid, page_text, v1_text, comm_text, game_text, hs_text=''):
    if page_text:
        return page_text, 'page'
    if v1_text and not suspicious(v1_text):
        return v1_text, 'snapshot'
    if comm_text and not suspicious(comm_text):
        return comm_text, 'community'
    hs = clean_hsjson(hs_text)
    if hs and not suspicious(hs):
        return hs, 'hearthstonejson'
    if game_text:
        out = fill_game(game_text, cid)
        if out.strip():
            return out, 'game'
    if comm_text:
        return comm_text, 'community?'
    return v1_text or '', 'snapshot?'


text_used = collections.Counter()
for cid, rec in cards.items():
    v1c = v1map.get(cid) or {}
    cc = comm_cards.get(str(cid)) or comm_cards.get(cid) or {}
    gm = (game.get(str(cid)) or {}).get('text', '')
    if rec['cardType'] == 'hero':
        # 英雄本体文本为空，技能写在 heroPower / overrides.heroText
        rec['text'], src = rec['text'], 'page'
    else:
        rec['text'], src = resolve(cid, rec['text'], v1c.get('text'), cc.get('text'), gm,
                                   (hsmap.get(cid) or {}).get('text', ''))
    rec['textSource'] = src
    text_used[src] += 1
    if rec['oldText']:
        rec['oldText'], _ = resolve(cid, rec['oldText'], None, None, gm)
    # 星级/身材缺失时用游戏/快照补
    if rec['tier'] is None and v1c.get('tier') is not None:
        rec['tier'] = v1c['tier']
    if rec['attack'] is None and v1c.get('attack') is not None and rec['changeType'] != 'staying':
        rec['attack'] = v1c['attack']
        rec['health'] = rec['health'] if rec['health'] is not None else v1c.get('health')

print('文本来源', dict(text_used))

# ---------------------------------------------------------------- 5. 图片落盘
img_report = {'copied': 0, 'skipped': 0, 'old': 0, 'missing': [], 'game': []}


def save_webp(src, dst):
    if DRY:
        return
    im = Image.open(src).convert('RGBA')
    if im.width > 700 or im.height > 1000:
        im.thumbnail((700, 1000), Image.LANCZOS)
    im.save(dst, 'WEBP', quality=82, method=2)


def ensure(target, src_file, overwrite):
    """把图片写到 target；overwrite=False 时只在缺失时写。返回 True 表示 target 已有有效图。"""
    dst = os.path.join(IMG, target)
    src = os.path.join(FOLDER, src_file) if src_file else None
    if not src or not os.path.exists(src):
        return os.path.exists(dst) and os.path.getsize(dst) > 1000
    broken = os.path.exists(dst) and os.path.getsize(dst) <= 1000
    if broken and not DRY:
        os.remove(dst)
        broken = True
    if os.path.exists(dst) and not overwrite:
        img_report['skipped'] += 1
        return True
    if os.path.exists(dst) and md5(dst) == md5(src):
        img_report['skipped'] += 1
        return True
    save_webp(src, dst)
    img_report['copied'] += 1
    return True


for cid, rec in cards.items():
    b = bucket.get(cid) or {'norm': [], 'gold': [], 'old': [], 'oldgold': []}
    cur_n = pick_file(b['norm'])
    cur_g = pick_file(b['gold'])
    old_n = pick_file(b['old'])
    old_g = pick_file(b['oldgold'])
    ct = rec['changeType']
    overwrite = ct in ('added', 'changed', 'returning')

    # 改动前图片：优先 Excel 的 old-*，其次把现有 -n 图另存
    if old_n:
        ensure('%d-old-n.webp' % cid, old_n, True)
        img_report['old'] += 1
    elif ct in ('changed', 'returning') and os.path.exists(os.path.join(IMG, '%d-n.webp' % cid)) and cur_n:
        cur_md5 = md5(os.path.join(FOLDER, cur_n))
        if md5(os.path.join(IMG, '%d-n.webp' % cid)) != cur_md5:
            dst = os.path.join(IMG, '%d-old-n.webp' % cid)
            if not os.path.exists(dst) and not DRY:
                shutil.copyfile(os.path.join(IMG, '%d-n.webp' % cid), dst)
            img_report['old'] += 1
    if old_g:
        ensure('%d-old-g.webp' % cid, old_g, True)

    ok_n = ensure('%d-n.webp' % cid, cur_n, overwrite)
    ok_g = ensure('%d-g.webp' % cid, cur_g, overwrite)
    # 立绘没变的改动卡（多为功能更新）：用现版图充当「改动前」，保证对比视图可用
    if ct in ('changed', 'returning'):
        oldp = os.path.join(IMG, '%d-old-n.webp' % cid)
        newp = os.path.join(IMG, '%d-n.webp' % cid)
        if not os.path.exists(oldp) and os.path.exists(newp) and not DRY:
            shutil.copyfile(newp, oldp)
    if not ok_n:
        img_report['missing'].append([cid, rec['name'], cur_n or ''])

print('图片：拷贝', img_report['copied'], '跳过', img_report['skipped'], 'old', img_report['old'],
      '仍缺', len(img_report['missing']))

# 清理历史占位图与旧命名
JUNK = re.compile(r'^(9\d{5,}|8\d{5,})-(n|g)\.webp$|^(\d+)-37\.2\.webp$')
removed_files = []
if not DRY:
    for f in os.listdir(IMG):
        if JUNK.match(f):
            os.remove(os.path.join(IMG, f))
            removed_files.append(f)
print('清理占位/旧文件', len(removed_files))

# 游戏本地图片补齐（11 张 HTML/ZIP 里没有的图，从本机客户端 cardtexture 提取）
GAME_ART = os.path.join(META, 'game-art')
if os.path.isdir(GAME_ART):
    for f in os.listdir(GAME_ART):
        m = re.match(r'^(\d+)-n\.(png|webp)$', f)
        if not m:
            continue
        cid = int(m.group(1))
        dst = os.path.join(IMG, '%d-n.webp' % cid)
        srcz = os.path.join(GAME_ART, f)
        # 本地 ZIP 有正式卡图时，游戏立绘只用来补「改动前」图；否则用它补现版图
        if os.path.exists(dst) and os.path.getsize(dst) > 8000:
            oldp = os.path.join(IMG, '%d-old-n.webp' % cid)
            if not os.path.exists(oldp) and not DRY:
                save_webp(srcz, oldp)
            continue
        if not DRY:
            save_webp(srcz, dst)
        img_report['game'].append(cid)
    print('游戏补图', len(img_report['game']))

# ---------------------------------------------------------------- 6. 输出：hsbg / staying
def slim(rec):
    keys = ('id', 'name', 'slug', 'cardType', 'changeType', 'section', 'sections', 'tier', 'attack',
            'health', 'minionTypes', 'manaCost', 'text', 'textGold', 'oldText', 'oldTextGold',
            'oldTier', 'oldAttack', 'oldHealth', 'changes', 'textChange', 'hasOldNew', 'keywords',
            'removedIn', 'tip', 'textSource')
    return {k: rec.get(k) for k in keys}


# 官方公告要点（新关键词 / 神明），文案取自 hs.blizzard.cn 37.2 公告
HIGHLIGHTS = [
    {'id': 'keywords', 'title': '全新关键词', 'items': [
        {'name': '坚韧', 'text': '全新的「坚韧」关键词会让你的随从在被攻击时受到的伤害减半（向上取整）。由于坚韧会被加入到额外关键词池中，潜行将被暂时轮换移除。',
         'cards': [134521, 134523, 134527]},
        {'name': '使命', 'text': '全新的「使命」关键词会给你的随从一个目标，完成该目标即可获得一次性奖励。',
         'cards': [134513, 136112, 132987]},
        {'name': '元素祈咒', 'text': '使用四种全新的元素祈咒酒馆法术，召唤元素的力量！每种元素祈咒会使随从获得属性值，若该随从是元素，则还会获得额外关键词，直到下回合。',
         'cards': [135223, 135224, 135225, 135222, 135226, 134543]},
    ]},
    {'id': 'gods', 'title': '神明更新',
     'text': '神明不再共用同一个召唤规则。现在，每场战斗中召唤不同神明所需的友方畸变怪死亡数量 X 各不相同。克苏恩和亚煞极依然需要 4 个，但最新的神明恩佐斯只需要 3 个。此外，神明现在会在最近死亡的畸变怪处被召唤生成。',
     'cards': [130610, 132532, 132510]},
]

hsbg_out = {
    'patch': page['patch'], 'previousPatch': page['previousPatch'], 'season': page['season'],
    'generatedAt': page['generatedAt'], 'summary': page.get('summary') or {},
    'intro': page.get('intro') or '', 'source': page['source'],
    'highlights': HIGHLIGHTS,
    'sections': [{
        'id': s['id'], 'label': s['label'], 'changeType': s.get('changeType'),
        'count': len([c for c in s.get('cards') or [] if c['id'] in cards]),
        'cards': [c['id'] for c in s.get('cards') or [] if c['id'] in cards],
        'items': [i.get('text') for i in (s.get('items') or [])],
    } for s in page['sections']],
    'stayingIds': [c['id'] for c in page['staying']],
    'cards': [slim(cards[i]) for i in cards],
}
staying_out = {
    'patch': page['patch'], 'count': len(page['staying']), 'source': page['source'],
    'cards': [{
        'id': c['id'], 'name': c['name'], 'cardType': c.get('cardType'), 'tier': c.get('tier'),
        'text': strip_tags(cards[c['id']]['text']), 'textHtml': cards[c['id']]['text'],
        'keywords': c.get('keywords') or [],
        'minionTypes': c.get('minionTypes') or [],
        'inSnapshot': c['id'] in v1map,
    } for c in page['staying']],
}

# ---------------------------------------------------------------- 7. pool-index（时空扭曲 230 + 伙伴 114）
TW_SECTIONS = {
    'removed-minor-timewarp': ('small', '被移除的小型时空扭曲卡牌'),
    'returning-minor-timewarp': ('small', '回归的小型时空扭曲卡牌'),
    'new-minor-timewarp': ('small', '新的小型时空扭曲卡牌'),
    'removed-major-timewarp': ('big', '被移除的大型时空扭曲卡牌'),
    'returning-major-timewarp': ('big', '回归的大型时空扭曲卡牌'),
    'new-major-timewarp': ('big', '新的大型时空扭曲卡牌'),
}
tw_rows = []
for sid, (size, label) in TW_SECTIONS.items():
    s = SECTION_META.get(sid)
    if not s:
        continue
    for c in s['cards']:
        rec = cards[c['id']]
        is_minion = (rec['cardType'] == 'minion')
        row = {
            'pool': 'timewarp', 'name': rec['name'], 'hsId': (game.get(str(c['id'])) or {}).get('hsId', ''),
            'dbfId': c['id'], 'type': 'MINION' if is_minion else 'BATTLEGROUND_SPELL',
            'tier': rec['tier'], 'attack': rec['attack'], 'health': rec['health'],
            'text': strip_tags(rec['text']), 'textHtml': rec['text'],
            'size': 'large' if size == 'big' else 'small',
            'cost': '', 'section': label, 'changeType': rec['changeType'],
            'before': strip_tags(rec['oldText']), 'after': strip_tags(rec['text']) if rec['oldText'] else '',
            'hasImage': os.path.exists(os.path.join(IMG, '%d-n.webp' % c['id'])),
            'minionTypeId': race_ids(rec['minionTypes'])[0],
            'minionTypeIds': race_ids(rec['minionTypes']),
            'slug': rec['slug'], 'source': 'hsbg.cards 37.2 + Excel 索引',
        }
        tw_rows.append(row)

buddy_rows = old_pool.get('buddy') or []
for b in buddy_rows:
    if b.get('text'):
        b['text'] = strip_tags(b['text'])
    h = hsmap.get(b.get('dbfId')) or {}
    rr = race_ids(hs_races(h))
    if rr and rr != [0]:
        b['minionTypeId'] = rr[0]
        b['minionTypeIds'] = rr
    elif not b.get('minionTypeIds'):
        b['minionTypeIds'] = [b.get('minionTypeId') or 0]
pool_out = {'timewarp': tw_rows, 'buddy': buddy_rows, 'generatedAt': page['generatedAt']}
print('时空扭曲', len(tw_rows), collections.Counter(r['section'] for r in tw_rows))

# ---------------------------------------------------------------- 8. overrides
NEW_STATUS = {'added': '新增', 'returning': '回归', 'changed': '改动', 'removed': '移除'}
TEXTCHANGE_ZH = {'reworded': '描述重写', 'mechanic': '机制调整', 'numbers': '数值调整'}


def status_of(rec):
    ct = rec['changeType']
    has_delta = bool(rec['changes']) or (rec['oldText'] and rec['text'] and norm_text(rec['oldText']) != norm_text(rec['text']))
    if ct == 'added':
        return '新增', True, False, False
    if ct == 'returning':
        if has_delta:
            return '回归/改动', False, True, True
        return '回归', False, True, False
    if ct == 'changed':
        return '改动', False, False, True
    return '', False, False, False


overrides = {}
for cid, rec in cards.items():
    st, isnew, isret, ischg = status_of(rec)
    if not st:
        continue
    prev = old_overrides.get(str(cid)) or {}
    overrides[str(cid)] = {
        'status': st, 'isNew': isnew, 'isReturning': isret, 'isChanged': ischg,
        'sections': rec['sections'], 'section': rec['section'],
        'source': 'hsbg.cards 37.2 + Excel 索引',
    }
    if prev.get('heroText'):
        overrides[str(cid)]['heroText'] = prev['heroText']
# 保留不在页面中的旧条目（bg-db 补充）
for k, v in old_overrides.items():
    if k not in overrides:
        overrides[k] = v
for k in V1_SKIP:
    overrides.pop(str(k), None)

# 英雄技能文案（新英雄 / 英雄更新）
for cid, rec in cards.items():
    if rec['cardType'] not in ('hero', 'hero_power'):
        continue
    hp = rec.get('heroPower') or {}
    txt = hp.get('text') or rec['text']
    nm = hp.get('name') or rec['name']
    if txt:
        overrides.setdefault(str(cid), {})
        overrides[str(cid)]['heroText'] = (nm + '：' + strip_tags(txt))[:300]

print('overrides', len(overrides), collections.Counter(v.get('status') for v in overrides.values()))

# ---------------------------------------------------------------- 9. changed-cards
changed_cards = []
for cid, rec in cards.items():
    delta = rec['changes'] or (rec['oldText'] and rec['text'] and norm_text(rec['oldText']) != norm_text(rec['text']))
    if not delta:
        continue
    changed_cards.append({
        'id': cid, 'name': rec['name'], 'section': rec['section'], 'changeType': rec['changeType'],
        'before': strip_tags(rec['oldText']), 'after': strip_tags(rec['text']),
        'beforeHtml': rec['oldText'], 'afterHtml': rec['text'],
        'beforeGold': strip_tags(rec['oldTextGold']), 'afterGold': strip_tags(rec['textGold']),
        'beforeImageId': str(cid), 'afterImageId': str(cid),
        'beforeImage': str(cid) + '-old-n.webp', 'afterImage': str(cid) + '-n.webp',
        'oldStats': [rec['oldTier'], rec['oldAttack'], rec['oldHealth']],
        'newStats': [rec['tier'], rec['attack'], rec['health']],
        'fields': [c.get('field') for c in (rec['changes'] or [])],
        'changesDetail': rec['changes'] or [],
        'note': (rec['tip'] or TEXTCHANGE_ZH.get(rec['textChange'], rec['textChange']) or rec['section'])[:120],
        'source': 'hsbg.cards 37.2 + Excel 索引',
    })
print('changed-cards', len(changed_cards))

# ---------------------------------------------------------------- 10. removed-index
removed_out = []
for cid, rec in cards.items():
    if rec['changeType'] != 'removed':
        continue
    g = game.get(str(cid)) or {}
    hh = hsmap.get(cid) or {}
    removed_out.append({
        'name': rec['name'], 'section': rec['section'], 'hsId': g.get('hsId', ''),
        'dbfId': cid, 'type': 'MINION' if rec['cardType'] == 'minion' else 'BATTLEGROUND_SPELL',
        'tier': rec['tier'], 'attack': rec['attack'], 'health': rec['health'],
        'minionTypeId': race_ids(rec['minionTypes'] or hs_races(hh), None)[0],
        'minionTypeIds': race_ids(rec['minionTypes'] or hs_races(hh), None),
        'text': strip_tags(rec['text']), 'source': 'hsbg.cards 37.2',
    })
# 官方公告独有的饰品移除（hsbg 页面没有饰品分区）
_seen = {(r['name'], r['section']) for r in removed_out}
for r in old_removed:
    if '饰品' not in (r.get('section') or ''):
        continue
    if (r.get('name'), r.get('section')) in _seen:
        continue
    _seen.add((r.get('name'), r.get('section')))
    rr = dict(r)
    rr['source'] = '官方公告 37.2'
    removed_out.append(rr)
print('removed-index', len(removed_out), collections.Counter(r['section'] for r in removed_out))

# ---------------------------------------------------------------- 11. community-37.2
sections_out = []
page_ids = set(cards)
for s in page['sections']:
    sections_out.append({
        'id': s['id'], 'title': s['label'], 'changeType': s.get('changeType'),
        'count': len(s.get('cards') or []),
        'names': [c['name'] for c in s.get('cards') or []],
        'source': 'hsbg.cards 37.2',
    })
page_section_ids = set(s['id'] for s in page['sections'])
# 官方公告独有、hsbg 页面没有的分区（饰品轮换、英雄皮肤、错误修正等）
OFFICIAL_ONLY = {'Removed-Lesser-Trinkets', 'Removed-Greater-Trinkets', 'Returning-Lesser-Trinkets',
                 'Affected-Cards', 'Diamond-Hero-Skins', 'Full-Hero-Skins', 'Lite-Hero-Skins',
                 'Hearthstone-Bugs', 'BG-Bugs', 'General-Bugs'}
for s in community.get('sections') or []:
    sid = s.get('id') or ''
    if sid not in OFFICIAL_ONLY:
        continue
    names = s.get('names') or [i.get('name') for i in (s.get('items') or []) if i.get('name')] or []
    sections_out.append({
        'id': sid, 'title': s.get('title'), 'count': len(names),
        'names': names, 'source': '官方公告 37.2',
    })

comm_out = dict(community)
comm_out['sections'] = sections_out
comm_out['cards'] = comm_cards
comm_out['source'] = 'https://hs.blizzard.cn/news/24316976/index.html + https://hsbg.cards/zh-cn/patch-notes/37.2'
comm_out['hsbgSections'] = len(page['sections'])
comm_out['stayingCount'] = len(page['staying'])
for cid, rec in cards.items():
    key = str(cid)
    st, _, _, _ = status_of(rec)
    cc = comm_cards.get(key)
    if cc is None:
        comm_cards[key] = {
            'name': rec['name'], 'kind': rec['cardType'], 'tier': rec['tier'],
            'attack': rec['attack'], 'health': rec['health'], 'cost': rec['manaCost'],
            'text': rec['text'], 'status': st or '保留', 'sections': rec['sections'],
            'duosOnly': False, 'imageSource': '', 'goldenImageSource': '',
        }
    else:
        cc['status'] = st or '保留'
        if rec['text']:
            cc['text'] = rec['text']
        cc['sections'] = rec['sections']
        if rec['tier'] is not None:
            cc['tier'] = rec['tier']

# ---------------------------------------------------------------- 12. 快照 v1 修正
v1_new = json.loads(json.dumps(v1))
v1_new = [c for c in v1_new if not (c['id'] in V1_SKIP and c.get('addedBy'))]
v1map = {c['id']: c for c in v1_new}
fix_count = 0
off_page_fix = 0
for c in v1_new:
    rec = cards.get(c['id'])
    hh = hsmap.get(c['id']) or {}
    if rec:
        if rec['text'] and norm_text(rec['text']) != norm_text(c.get('text')):
            c['text'] = strip_tags(rec['text'])
            c['textRaw'] = rec['text']
            fix_count += 1
        elif rec['text']:
            c['textRaw'] = rec['text']
        # 由本工具补录的卡：每次重建都按页面数据刷新身材/种族/星级
        if c.get('addedBy'):
            if rec['tier'] is not None:
                c['tier'] = rec['tier']
            if rec['attack'] is not None:
                c['attack'] = rec['attack']
            if rec['health'] is not None:
                c['health'] = rec['health']
            c['name'] = rec['name']
    else:
        # 不在补丁页的卡：按 快照(未缺数字) > 社区 > 游戏 dbf 解析占位符 的顺序补正
        cc = comm_cards.get(str(c['id'])) or {}
        gm = (game.get(str(c['id'])) or {}).get('text', '')
        text, src = resolve(c['id'], None, c.get('text'), cc.get('text'), gm,
                            hh.get('text', ''))
        if text and norm_text(text) != norm_text(c.get('text')):
            c['text'] = strip_tags(text)
            c['textRaw'] = text
            off_page_fix += 1
        elif text:
            c['textRaw'] = text
    # 种族：页面优先，其次 hsjson 的 races，最后沿用接口的 minionTypeId
    races = race_ids((rec or {}).get('minionTypes') or hs_races(hh), None, c.get('minionTypeId'))
    c['minionTypeIds'] = races
    c['minionTypeId'] = races[0]
    # 关键词：合并接口 id、页面英文关键词、正文扫描（补齐新关键词），过滤掉词典外的引用标签
    c['keywordIds'] = [i for i in keyword_ids_for(rec or {'text': c.get('text')}, c.get('keywordIds')) if i in KW_ALLOWED]
print('快照文本修正（页面卡）', fix_count, '（页面外卡）', off_page_fix)
# 补录快照缺失的池内卡：保留卡 + 新增/改动但官方接口漏掉的随从
missing_v1 = []
for cid, rec in cards.items():
    if cid in v1map or cid in V1_SKIP:
        continue
    ct = rec['changeType']
    sid = rec['sectionId'] or ''
    is_pool_new = ct == 'added' and sid.startswith('new-') and sid.endswith('-minions')
    is_pool_changed = ct == 'changed' and sid in ('changed-minions', 'functionality-update')
    if not (ct == 'staying' or (rec['cardType'] == 'minion' and 'timewarp' not in sid and (is_pool_new or is_pool_changed))):
        continue
    h = hsmap.get(cid) or {}
    if h.get('isBattlegroundsPoolMinion') is False:
        continue
    races = race_ids(rec['minionTypes'] or hs_races(h), None)
    item = {
        'id': cid, 'name': rec['name'], 'text': strip_tags(rec['text']), 'textRaw': rec['text'],
        'flavor': '', 'tier': rec['tier'] if rec['tier'] is not None else h.get('techLevel'),
        'type': '随从' if rec['cardType'] == 'minion' else '酒馆法术',
        'typeId': None,
        'minionTypeId': races[0], 'minionTypeIds': races,
        'attack': rec['attack'] if rec['attack'] is not None else h.get('attack'),
        'health': rec['health'] if rec['health'] is not None else h.get('health'),
        'keywordIds': [i for i in keyword_ids_for(rec) if i in KW_ALLOWED],
        'spellSchoolId': 0, 'hero': False, 'quest': False, 'reward': False,
        'duosOnly': False, 'solosOnly': False, 'childIds': [], 'upgradeId': None,
        'parentId': 0, 'image': 'cached', 'imageGold': 'cached', 'artist': '',
        'slug': (game.get(str(cid)) or {}).get('hsId') or h.get('id') or rec['slug'],
        'addedBy': 'build-37.2-db（补录：hsbg 索引 / 官方接口漏卡）',
        'addedSection': rec['section'],
    }
    v1_new.append(item)
    missing_v1.append([cid, rec['name'], rec['section']])
print('快照文本修正', fix_count, '· 补录卡', len(missing_v1), missing_v1)

# ---------------------------------------------------------------- 13. 写盘
# 词典补充新关键词（fetch 抓的官方词典不含 37.2 新关键词）
dicts_path = os.path.join(META, 'dictionaries.json')
dicts = load(dicts_path, {})
if dicts:
    kws = dicts.setdefault('filter', {}).setdefault('keyword_list', [])
    have = {int(k['id']) for k in kws}
    added_kw = 0
    for nk in NEW_KEYWORDS:
        if nk['id'] not in have:
            kws.append(dict(nk))
            added_kw += 1
    if added_kw and not DRY:
        json.dump(dicts, open(dicts_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('词典关键词补充', added_kw, '· 现有', len(kws))

def write_json(path, obj, indent=1):
    if DRY:
        print('  [dry] 写', path)
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(obj, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=indent)


write_json(os.path.join(META, 'hsbg-37.2.json'), hsbg_out)
write_json(os.path.join(META, 'staying-37.2.json'), staying_out)
write_json(os.path.join(META, 'pool-index.json'), pool_out)
write_json(os.path.join(META, 'overrides.json'), overrides)
write_json(os.path.join(META, 'changed-cards-37.2.json'),
           {'patch': page['patch'], 'version': 1, 'generatedAt': page['generatedAt'],
            'source': 'hsbg.cards 37.2 + Excel 索引', 'cards': changed_cards})
write_json(os.path.join(META, 'removed-index.json'), removed_out)
write_json(os.path.join(META, 'community-37.2.json'), comm_out)
if not DRY:
    bak = os.path.join(META, 'backup-v1-cards.json')
    if not os.path.exists(bak):
        shutil.copyfile(os.path.join(DATA, 'snapshots', 'v1', 'cards.json'), bak)
write_json(os.path.join(DATA, 'snapshots', 'v1', 'cards.json'), v1_new, indent=0)
man_path = os.path.join(DATA, 'snapshots', 'v1', 'manifest.json')
man = load(man_path, {})
man['cardCount'] = len(v1_new)
man['imageCount'] = len(v1_new)
man['note'] = '37.2 预览快照；已按 hsbg 索引 + 游戏 dbf 校正文本并补录漏卡'
man['correctedAt'] = page['generatedAt']
write_json(man_path, man, indent=2)

# 报告
report['images'] = {
    'copied': img_report['copied'], 'skipped': img_report['skipped'], 'old': img_report['old'],
    'missing': img_report['missing'], 'game': img_report['game'],
    'junkRemoved': len(removed_files),
}
report['texts'] = {'sources': dict(text_used), 'snapshotFix': fix_count, 'offPageFix': off_page_fix}
report['counts'] = {
    'pageCards': len(cards), 'staying': len(page['staying']), 'timewarp': len(tw_rows),
    'buddy': len(buddy_rows), 'overrides': len(overrides), 'changed': len(changed_cards),
    'removed': len(removed_out), 'snapshotCards': len(v1_new), 'missingV1': missing_v1,
    'excelRows': len(excel_rows), 'excelFilesOnDisk': sum(1 for x in excel_rows if x['exists']),
}
write_json(os.path.join(META, 'build-37.2.report.json'), report)
print('\n完成。')
print(json.dumps(report['counts'], ensure_ascii=False, indent=1))
