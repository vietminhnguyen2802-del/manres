"""Builds every menu photo in the "Than & Đá" concept: download source, crop 4:3 on the dish, one shared grade, recompress.
Dev tool (needs Pillow + numpy + curl). Usage: python scripts/fetch_images.py [slug ...|hero]   (no args = all).
Sources and licences are listed in docs/IMAGE_CREDITS.md."""
import io, os, subprocess, sys, tempfile, time
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("IMG_OUT") or os.path.join(ROOT, "public", "images")  # IMG_OUT = stage elsewhere for review
CACHE = os.path.join(tempfile.gettempdir(), "hotpot-px")
C = "https://upload.wikimedia.org/wikipedia/commons/"
FP = "https://commons.wikimedia.org/wiki/Special:FilePath/"  # full-resolution original, for sources only slightly above 1920px that need a tight crop
# slug -> (source, centre x, centre y, zoom)  source: int = Pexels id, str = Wikimedia Commons or direct URL.
# zoom > 1 crops tighter so the dish fills 60–80% of the frame.
MAP = {
 # Lẩu (45°)
 "lau-bo": (C + "2/2f/Tajima_Beef_Shabu-Shabu_Hot_Pot_%2825519259666%29.jpg", .55, .5, 1.0), "lau-hai-san": (C + "d/d2/Haemul-jeongol.jpg", .45, .55, 1.15),
 "lau-nam": (8954065, .5, .5, 1.1), "lau-cay": (C + "1/11/Chongqing_hotpot.1.jpg", .55, .45, 1.1),
 "lau-kim-chi": (C + "5/5e/Kimchi_jjigae_-_San_Francisco%2C_CA.jpg", .5, .5, 1.05), "lau-tom-yum": (10398943, .53, .5, 1.22),
 # Thịt nướng / hải sản nướng (top-down or near)
 "ba-chi-bo-my": (C + "b/ba/Sliced_Matsusaka_wagyu_beef.jpg", .5, .5, 1.1), "bo-bulgogi": (C + "e/e4/Bulgogi_in_Seoul.jpg", .5, .5, 1.15),
 "ba-chi-heo": (C + "b/b4/Samgyeopsal_%28pork_belly%29.jpg", .5, .5, 1.0), "suon-bo": (C + "e/ee/Korean_BBQ-LA_Galbi-01.jpg", .5, .45, 1.1),
 "nam-bo": (20036092, .5, .5, 1.0), "dui-ga": ("https://pd.w.org/2026/05/1636a16e7225a2607.34147097-2048x1703.jpg", .58, .3, 1.7),
 "tom-nuong": (1998920, .5, .78, 1.0), "muc-nuong": (C + "8/82/Tong-ojingeo-gui.jpg", .5, .5, 1.1), "bach-tuoc": (14885388, .5, .5, 1.0),
 # Món ăn kèm
 "kimchi": (C + "1/1c/Baechu-gimchi_and_kkaldugi.jpg", .5, .48, 1.15), "khoai-tay-chien": (1583884, .5, .55, 1.15),
 "com-chien-kim-chi": (C + "6/6a/Kimchi_fried_rice.jpg", .55, .5, 1.0), "com-nam": (C + "7/70/Jumeok-bap_1.jpg", .5, .55, 1.15),
 "salad": (6428245, .5, .5, 1.0), "bap-pho-mai": (C + "f/f1/Corn_cheese_2.jpg", .47, .52, 1.45),
 "trung-hap": (C + "c/c1/Korean.cuisine-Gyeran.jjim-01.jpg", .5, .6, 1.3), "rau-nam": (C + "f/fd/Ingredients_for_Japanese_Hot_Pot_%284105049775%29.jpg", .52, .48, 1.5),
 # Đồ uống (eye level, dark backdrop)
 "coca": (8879617, .5, .45, 1.0), "sprite": (5668200, .5, .36, 1.0), "nuoc-cam": (8228297, .62, .6, 1.2),
 "tra-dao": (1484678, .5, .62, 1.0), "tra-hoa-cuc": (8330323, .5, .62, 1.0), "bia-tiger": (6223373, .5, .5, 1.0), "bia-heineken": (19106394, .5, .6, 1.0),
 # Tráng miệng
 "kem-dua": (28735376, .5, .5, 1.15), "banh-flan": (14064616, .5, .5, 1.05),
 # Combo (table, top-down)
 "combo-cap-doi": (C + "e/e1/Korean.cuisine-Samgyeopsal-01.jpg", .5, .5, 1.0), "combo-ban-be": (20036084, .5, .6, 1.1),
 "combo-gia-dinh": (C + "f/fe/Samgyeopsal_table.jpg", .5, .5, 1.0), "combo-chay": (FP + "Vegetarian_hot_pot_of_The_Veggie_House_-_panoramio.jpg", .28, .42, 2.05),
 "combo-bbq-party": (8980224, .6, .65, 1.3),
}
HERO = (18426526, 2400, 1600)

def src_url(src, w):
    if isinstance(src, int): return f"https://images.pexels.com/photos/{src}/pexels-photo-{src}.jpeg?auto=compress&cs=tinysrgb&w={w}"
    if src.startswith(C):  # Commons: standard 1920px thumbnail (other widths are rejected)
        head, name = src.rsplit("/", 1)
        return head.replace("/commons/", "/commons/thumb/") + f"/{name}/1920px-{name}"
    return src

def get(src, w):
    os.makedirs(CACHE, exist_ok=True)
    key = str(src) if isinstance(src, int) else src.rsplit("/", 1)[1].replace("%", "_")
    p = f"{CACHE}/{key}-{w}.jpg"
    if not os.path.exists(p) or os.path.getsize(p) < 10000:
        subprocess.run(["curl", "-s", "-L", "-m", "120", "-A", "HotpotBbqImageResearch/1.0 (local dev script)", "-o", p, src_url(src, w)], check=True)
        if not isinstance(src, int): time.sleep(2)  # stay under Wikimedia rate limits
    return Image.open(p).convert("RGB")

def crop(im, ratio, cx, cy, zoom=1.0):
    w, h = im.size
    nw, nh = (h * ratio, h) if w / h > ratio else (w, w / ratio)
    nw, nh = nw / zoom, nh / zoom
    x = min(max(cx * w - nw / 2, 0), w - nw); y = min(max(cy * h - nh / 2, 0), h - nh)
    return im.crop((int(x), int(y), int(x + nw), int(y + nh)))

def grade(im, vignette=.38, target=.36):
    """The shared "Than & Đá" grade: exposure pulled to one low-key level, warm balance, calmer greens, gentle S-curve, edge falloff."""
    a = np.asarray(im).astype(np.float32) / 255
    lum = (a @ np.array([.2126, .7152, .0722], np.float32)).mean()
    a = a ** float(np.clip(np.log(target) / np.log(max(lum, 1e-3)), .85, 1.7))   # same mean brightness for every photo
    m = a.reshape(-1, 3).mean(0); a = a * (1 + .2 * (m.mean() / m - 1))           # light grey-world: tames strong casts only
    a = a * np.array([1.05, 1.0, .92], np.float32)                                  # one warm white point
    a = a.clip(0, 1)
    a = np.where(a < .5, 2 * a * a * .5 + a * .5, 1 - (2 * (1 - a) ** 2 * .5 + (1 - a) * .5))  # mild S-curve
    im = Image.fromarray((a.clip(0, 1) * 255).astype(np.uint8))
    hsv = np.asarray(im.convert("HSV")).astype(np.float32)
    green = (hsv[..., 0] > 40) & (hsv[..., 0] < 120)
    hsv[..., 1] = np.where(green, hsv[..., 1] * .85, hsv[..., 1] * 1.05).clip(0, 255)
    im = Image.fromarray(hsv.astype(np.uint8), "HSV").convert("RGB")
    w, h = im.size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    r = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2) / np.sqrt(2)
    a = np.asarray(im).astype(np.float32) * (1 - vignette * r ** 2.0)[..., None]
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))

def save(im, path, limit):
    # Busy, noisy sources: soften sensor noise a touch rather than dropping JPEG quality below 62
    for blur in (0, .5, .8, 1.1):
        src = im.filter(ImageFilter.GaussianBlur(blur)) if blur else im
        for q in (84, 82, 78, 74, 70, 66, 62):
            b = io.BytesIO(); src.save(b, "JPEG", quality=q, optimize=True, progressive=True, subsampling="4:2:0")
            if b.tell() <= limit: break
        if b.tell() <= limit: break
    open(path, "wb").write(b.getvalue()); return b.tell(), q

if __name__ == "__main__":
    only = set(sys.argv[1:])
    os.makedirs(f"{OUT}/products", exist_ok=True)
    for slug, (src, cx, cy, zoom) in MAP.items():
        if only and slug not in only: continue
        im = crop(get(src, 2400), 4 / 3, cx, cy, zoom).resize((1200, 900), Image.LANCZOS)
        im = grade(im).filter(ImageFilter.UnsharpMask(1.2, 60, 3))
        print(slug, *save(im, f"{OUT}/products/{slug}.jpg", 180_000))
    if not only or "hero" in only:
        src, w, h = HERO
        im = crop(get(src, 2600), w / h, .5, .5).resize((w, h), Image.LANCZOS)
        im = grade(im, vignette=.30, target=.30).filter(ImageFilter.UnsharpMask(1.4, 70, 3))
        print("hero", *save(im, f"{OUT}/hero.jpg", 350_000))
