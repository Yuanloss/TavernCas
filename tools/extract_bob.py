import os, sys
import UnityPy
UnityPy.config.FALLBACK_UNITY_VERSION = "6000.3.11f1"

BUNDLE = "initial_adventure_global-4bbced1c-texture-0.unity3d"
ROOT = r"G:\Sofeware\Hearthstone"
found = None
for base, dirs, files in os.walk(ROOT):
    if BUNDLE in files:
        found = os.path.join(base, BUNDLE)
        break
print("bundle", found)
env = UnityPy.load(found)
out = r"S:\TavernCas\dist\probe"
os.makedirs(out, exist_ok=True)
n = 0
for obj in env.objects:
    if obj.type.name != "Texture2D":
        continue
    data = obj.read()
    name = getattr(data, "m_Name", "") or ""
    if "keeper" not in name.lower() and "bob" not in name.lower():
        continue
    try:
        img = data.image
    except Exception as e:
        print("decode fail", name, e)
        continue
    path = os.path.join(out, "tex_" + str(n) + ".png")
    img.save(path)
    print("saved", name, img.size, path)
    n += 1
print("total", n)
