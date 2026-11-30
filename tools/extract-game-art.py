# -*- coding: utf-8 -*-
"""从本机炉石客户端补齐 data/images 里缺失的卡图（HTML/ZIP 没有引用的那些）。

思路：dbf 里的 CARD 表给出 cardId -> hsId；carddef_* 包里的 prefab 给出 hsId -> 立绘贴图名；
cardtexture_* 包里按贴图名取 Texture2D。图片落到 data/meta/game-art/<dbfId>-n.png，
再由 build-37-2-db.py 转 webp 进 data/images。

用法: python tools/extract-game-art.py [--force] [id ...]
依赖: UnityPy（本机 Python311 已装 1.25.4）
"""
import UnityPy, os, sys, json, re

UnityPy.config.FALLBACK_UNITY_VERSION = "6000.3.11f1"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAME = os.environ.get('TAVERNCAS_GAME', r'G:\Sofeware\Hearthstone')
WIN = os.path.join(GAME, 'Data', 'Win')
OUT = os.path.join(ROOT, 'data', 'meta', 'game-art')
META = os.path.join(ROOT, 'data', 'meta')
IMG = os.path.join(ROOT, 'data', 'images')
os.makedirs(OUT, exist_ok=True)

force = '--force' in sys.argv
want_ids = [int(x) for x in sys.argv[1:] if x.isdigit()]

carddb = json.load(open(os.path.join(META, 'game-carddb.json'), encoding='utf-8'))

if not want_ids:
    have = set()
    for f in os.listdir(IMG):
        m = re.match(r'^(\d+)-n\.webp$', f)
        if m:
            have.add(int(m.group(1)))
    # 需要补图的目标：hsbg 页面 + 时空扭曲池 + 移除清单里缺 -n.webp 的卡
    targets = set()
    for name in ('hsbg-37.2.page.json',):
        p = os.path.join(META, name)
        if not os.path.exists(p):
            continue
        d = json.load(open(p, encoding='utf-8'))
        for s in d.get('sections') or []:
            for c in s.get('cards') or []:
                targets.add(c['id'])
        for c in d.get('staying') or []:
            targets.add(c['id'])
    want_ids = sorted(i for i in targets if i not in have)
    # 快照里存在但图片缺失/损坏的卡
    snap = os.path.join(ROOT, 'data', 'snapshots', 'v1', 'cards.json')
    if os.path.exists(snap):
        for c in json.load(open(snap, encoding='utf-8')):
            p = os.path.join(IMG, '%d-n.webp' % c['id'])
            if not os.path.exists(p) or os.path.getsize(p) <= 1000:
                want_ids.append(c['id'])
        want_ids = sorted(set(want_ids))
print('待补图', len(want_ids), want_ids)

# 1. carddef: hsId -> 贴图路径
defmap_path = os.path.join(META, 'game-carddef-map.json')
defmap = json.load(open(defmap_path, encoding='utf-8')) if os.path.exists(defmap_path) else {}
need_defs = [i for i in want_ids if (carddb.get(str(i)) or {}).get('hsId') not in defmap]
if need_defs:
    files = [f for f in os.listdir(WIN) if f.startswith('carddef_base_global') and f.endswith('.unity3d')]
    print('扫描 carddef 包', len(files), '…')
    for f in files:
        try:
            env = UnityPy.load(os.path.join(WIN, f))
        except Exception:
            continue
        gos = {}
        for obj in env.objects:
            if obj.type.name == 'GameObject':
                try:
                    gos[obj.path_id] = getattr(obj.read(), 'm_Name', '')
                except Exception:
                    pass
        for obj in env.objects:
            if obj.type.name != 'MonoBehaviour':
                continue
            try:
                tt = obj.read_typetree()
            except Exception:
                continue
            gid = (tt.get('m_GameObject') or {}).get('m_PathID') if isinstance(tt.get('m_GameObject'), dict) else None
            nm = gos.get(gid)
            portrait = tt.get('m_PortraitTexturePath') or ''
            if nm and portrait:
                defmap.setdefault(nm, {'portrait': portrait, 'golden': tt.get('m_GoldenPortraitTexturePath') or ''})
    json.dump(defmap, open(defmap_path, 'w', encoding='utf-8'), ensure_ascii=False)
    print('carddef 映射', len(defmap))

# 2. cardtexture: 贴图名 -> 包
texmap_path = os.path.join(META, 'game-texture-map.json')
texmap = json.load(open(texmap_path, encoding='utf-8')) if os.path.exists(texmap_path) else {}
need_tex = set()
for i in want_ids:
    hs = (carddb.get(str(i)) or {}).get('hsId')
    info = defmap.get(hs) if hs else None
    if info:
        need_tex.add(info['portrait'].split(':')[0].rsplit('.', 1)[0])
missing_tex = [t for t in need_tex if t not in texmap]
if missing_tex:
    files = [f for f in os.listdir(WIN) if f.startswith('cardtexture') and f.endswith('.unity3d')]
    print('扫描 cardtexture 包', len(files), '…')
    for f in files:
        try:
            env = UnityPy.load(os.path.join(WIN, f))
        except Exception:
            continue
        for obj in env.objects:
            if obj.type.name != 'Texture2D':
                continue
            try:
                nm = getattr(obj.read(), 'm_Name', '')
            except Exception:
                continue
            if nm:
                texmap.setdefault(nm, f)
    json.dump(texmap, open(texmap_path, 'w', encoding='utf-8'), ensure_ascii=False)
    print('贴图索引', len(texmap))

# 3. 提取
groups = {}
for i in want_ids:
    hs = (carddb.get(str(i)) or {}).get('hsId')
    info = defmap.get(hs) if hs else None
    if not info:
        print('  跳过（游戏无此卡）', i, hs)
        continue
    tex = info['portrait'].split(':')[0].rsplit('.', 1)[0]
    b = texmap.get(tex)
    if not b:
        print('  跳过（无贴图）', i, tex)
        continue
    groups.setdefault(b, []).append((i, tex))
ok = 0
for b, items in groups.items():
    env = UnityPy.load(os.path.join(WIN, b))
    byname = {t: i for i, t in items}
    for obj in env.objects:
        if obj.type.name != 'Texture2D':
            continue
        try:
            d = obj.read()
            nm = getattr(d, 'm_Name', '')
        except Exception:
            continue
        cid = byname.get(nm)
        if not cid:
            continue
        dst = os.path.join(OUT, '%d-n.png' % cid)
        if os.path.exists(dst) and not force:
            ok += 1
            continue
        d.image.save(dst)
        ok += 1
        print('  提取', cid, nm, d.image.size)
print('完成', ok, '/', len(want_ids), '->', OUT)
