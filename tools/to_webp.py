import os, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image

SRC = r"S:\TavernCas\data\images"
MAXW = 1000
Q = 80

def job(name):
    src = os.path.join(SRC, name)
    dst = os.path.join(SRC, os.path.splitext(name)[0] + ".webp")
    if os.path.exists(dst):
        return 0, 0, 0
    try:
        with Image.open(src) as im:
            has_alpha = im.mode in ("RGBA", "LA", "P")
            im = im.convert("RGBA" if has_alpha else "RGB")
            if im.width > MAXW:
                im.thumbnail((MAXW, MAXW * 4), Image.BILINEAR)
            im.save(dst, "WEBP", quality=Q, method=2)
        return os.path.getsize(src), os.path.getsize(dst), 1
    except Exception as e:
        print("FAIL", name, e, file=sys.stderr)
        return 0, 0, 0

if __name__ == "__main__":
    names = [n for n in os.listdir(SRC) if n.lower().endswith(".png")]
    tin = tout = n = 0
    with ProcessPoolExecutor(max_workers=6) as ex:
        for a, b, c in ex.map(job, names, chunksize=8):
            tin += a; tout += b; n += c
    print("converted", n, "in MB", round(tin/1048576,1), "out MB", round(tout/1048576,1))
