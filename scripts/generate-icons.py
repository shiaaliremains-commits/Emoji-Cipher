#!/usr/bin/env python3
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path.cwd()
RES = ROOT / "android" / "app" / "src" / "main" / "res"
CANDIDATES = [
    ROOT / "resources" / "emoji-cipher-icon.png",
    ROOT / "resources" / "emoji-cipher-icon.jpg",
    ROOT / "resources" / "icon.png",
    ROOT / "resources" / "icon.jpg",
]

src_path = next((p for p in CANDIDATES if p.is_file()), None)
if not src_path:
    print("No custom icon found in resources/. Skipping icon generation.")
    sys.exit(0)

base = Image.open(src_path).convert("RGB")
print(f"Loaded source icon: {src_path} ({base.size[0]}x{base.size[1]})")

def fit_square(img, size):
    w, h = img.size
    side = min(w, h)
    x0 = (w - side) // 2
    y0 = (h - side) // 2
    return img.crop((x0, y0, x0 + side, y0 + side)).resize((size, size), Image.Resampling.LANCZOS)

def round_mask(size):
    big = size * 4
    m = Image.new("L", (big, big), 0)
    ImageDraw.Draw(m).ellipse((0, 0, big - 1, big - 1), fill=255)
    return m.resize((size, size), Image.Resampling.LANCZOS)

def rounded_mask(size, radius, feather=0.0):
    big = size * 4
    m = Image.new("L", (big, big), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, big - 1, big - 1), radius=radius * 4, fill=255)
    out = m.resize((size, size), Image.Resampling.LANCZOS)
    if feather > 0:
        out = out.filter(ImageFilter.GaussianBlur(radius=feather))
    return out

def radial_bg(w, h, inner=(24, 126, 218), outer=(5, 36, 86)):
    gw = 96 if h >= w else max(96, int(96 * w / h))
    gh = 96 if w >= h else max(96, int(96 * h / w))
    g = Image.new("RGB", (gw, gh))
    px = g.load()
    cx, cy = gw / 2.0, gh / 2.0
    md = (cx * cx + cy * cy) ** 0.5
    for y in range(gh):
        for x in range(gw):
            d = min(1.0, (((x - cx) ** 2 + (y - cy) ** 2) ** 0.5) / md) ** 1.15
            px[x, y] = (
                int(inner[0] + (outer[0] - inner[0]) * d),
                int(inner[1] + (outer[1] - inner[1]) * d),
                int(inner[2] + (outer[2] - inner[2]) * d),
            )
    return g.resize((w, h), Image.Resampling.BILINEAR)

def verify_icon(path):
    im = Image.open(path).convert("RGBA")
    r, g, b, a = im.split()
    n = im.width * im.height
    a_mean = sum(a.getdata()) / n
    rgb_mean = (sum(r.getdata()) + sum(g.getdata()) + sum(b.getdata())) / (3 * n)
    if a_mean < 40 or rgb_mean < 25:
        raise RuntimeError(f"Invalid/dark icon generated: {path} (rgb={rgb_mean:.1f}, a={a_mean:.1f})")
    print(f"OK {path.relative_to(ROOT)} ({im.width}x{im.height}, rgb={rgb_mean:.1f}, a={a_mean:.1f})")

for density, icon_sz, fg_sz, inner_sz in [
    ("mdpi", 48, 108, 88),
    ("hdpi", 72, 162, 132),
    ("xhdpi", 96, 216, 176),
    ("xxhdpi", 144, 324, 264),
    ("xxxhdpi", 192, 432, 352),
]:
    out = RES / f"mipmap-{density}"
    out.mkdir(parents=True, exist_ok=True)

    sq = fit_square(base, icon_sz).convert("RGBA")
    sq.save(out / "ic_launcher.png", "PNG")
    verify_icon(out / "ic_launcher.png")

    rnd = fit_square(base, icon_sz).convert("RGBA")
    rnd.putalpha(round_mask(icon_sz))
    rnd.save(out / "ic_launcher_round.png", "PNG")
    verify_icon(out / "ic_launcher_round.png")

    bg = fit_square(base, fg_sz).filter(ImageFilter.GaussianBlur(radius=max(6, fg_sz // 10))).convert("RGBA")
    bg.save(out / "ic_launcher_background.png", "PNG")
    verify_icon(out / "ic_launcher_background.png")

    fg = Image.new("RGBA", (fg_sz, fg_sz), (0, 0, 0, 0))
    inner = fit_square(base, inner_sz).convert("RGBA")
    inner.putalpha(rounded_mask(inner_sz, radius=inner_sz // 4, feather=max(1.0, inner_sz * 0.015)))
    off = (fg_sz - inner_sz) // 2
    fg.paste(inner, (off, off), inner)
    fg.save(out / "ic_launcher_foreground.png", "PNG")
    verify_icon(out / "ic_launcher_foreground.png")

def write_splash(path, w, h):
    canvas = radial_bg(w, h).convert("RGBA")
    sz = int(min(w, h) * 0.28)
    ic = fit_square(base, sz).convert("RGBA")
    ic.putalpha(rounded_mask(sz, radius=sz // 4))
    canvas.paste(ic, ((w - sz) // 2, (h - sz) // 2), ic)
    path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(path, "PNG")

write_splash(RES / "drawable" / "splash.png", 1080, 1920)
for spl in sorted(RES.glob("drawable-*/splash.png")):
    with Image.open(spl) as ex:
        sw, sh = ex.size
    write_splash(spl, sw, sh)
    print(f"OK {spl.relative_to(ROOT)} ({sw}x{sh})")
