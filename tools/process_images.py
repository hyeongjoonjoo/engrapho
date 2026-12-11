"""Crop original Figma image fills to their on-canvas slot and export WebP (q92)
at 1x / 2x / 3x of the slot width (capped at the source's native resolution:
never upscaled). Writes assets/img/<name>-<w>.webp and a manifest.json used to
build srcset attributes.

Usage: python3 -I tools/process_images.py <raw_dir> <out_dir>
"""
import json
import os
import sys

from PIL import Image

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

# name: (source, slot_w, slot_h, mode, params)
#  mode "cover": object-fit: cover, centred
#  mode "pos":   Figma positioned fill (left, top, w, h as fractions of slot)
#  mode "frame": image rect (x, y, w, h) inside a 1440x900 frame, cover-fitted
#                into that rect, then clipped to the frame
JOBS = {
    # Hero slides (visible 1440x900 area of each 01 · Hero frame)
    "hero-1": ("h1/a", 1440, 900, "frame", (-131, -57, 1602, 1068)),
    "hero-2": ("h2/a", 1440, 900, "frame", (0, 0, 1440, 960)),
    "hero-3": ("h3/a", 1440, 900, "frame", (-176, -233, 1792, 1195)),
    "hero-4": ("h4/a", 1440, 900, "frame", (-209, -204, 1857, 1238)),
    "hero-5": ("h5/a", 1440, 900, "frame", (-459, -494, 2258, 1505)),
    "hero-6": ("h6/a", 1440, 900, "frame", (-30, -40, 1470, 980)),
    "hero-7": ("h7n/a", 1440, 900, "frame", (-193, -251, 1726, 1151)),
    # Background
    "bg2-trend": ("n8_82/a", 386, 474, "pos", (0, 0, 1.5029, 1.0)),
    "bg2-summer": ("n8_83/a", 355, 474, "cover", None),
    "bg2-castle": ("n8_85/a", 371, 473, "pos", (-0.0206, -0.1598, 2.0558, 1.2036)),
    "bg3-paper": ("n8_109/a", 697, 580, "cover", None),
    "bg4-monalisa": ("n8_60/a", 308, 463, "cover", None),
    "bg4-daguerre": ("n8_63/a", 439, 463, "pos", (-0.2058, 0.0012, 1.5831, 1.0)),
    "bg4-monet": ("n8_62/a", 575, 463, "cover", None),
    "bg5-prompt-a": ("n8_83/a", 628, 192, "pos", (-0.0313, -3.4002, 1.0837, 4.7207)),
    "bg5-prompt-b": ("n8_136/a", 558, 165, "cover", None),
    "bg5-prompt-c": ("n8_137/a", 467, 212, "cover", None),
    "bg5-prompt-d": ("n8_138/a", 553, 93, "cover", None),
    # Concept
    "c2-recipe": ("n10_274/a", 361, 453, "cover", None),
    "c2-fuji": ("n10_277/a", 805, 453, "cover", None),
    "c3-mood": ("n10_301/a", 750, 520, "cover", None),
    "ortho-front": ("c_front/a", 1186, 742, "cover", None),
    "ortho-back": ("c_back/a", 1186, 742, "cover", None),
    "ortho-left": ("c_left/a", 1186, 742, "cover", None),
    "ortho-right": ("c_right/a", 1186, 742, "cover", None),
    # Feature still
    "f4-tilt": ("tilt/a", 964, 642, "cover", None),
    # Scenario 2 panels
    "scn-feel": ("s_feel/a", 439, 695, "pos", (-0.7743, -0.0734, 2.5487, 1.0734)),
    "scn-tune": ("g_105/a", 438, 695, "pos", (-0.7835, -0.0391, 2.5689, 1.0794)),
    "scn-capture": ("g_100/a", 439, 695, "cover", None),
    # Gallery (06 · Gallery masonry)
    "gal-5556": ("g_5556/a", 573, 859, "cover", None),
    "gal-5444": ("g_5444/a", 760, 506, "cover", None),
    "gal-190": ("g_190/a", 760, 1006, "pos", (-0.5014, 0, 2.0029, 1.0)),
    "gal-5449": ("g_5449/a", 573, 382, "cover", None),
    "gal-112": ("g_112/a", 573, 382, "cover", None),
    "gal-gem": ("g_gem/a", 760, 464, "cover", None),
    "gal-156": ("g_156/a", 572, 850, "pos", (-0.6547, 0, 2.2296, 1.0)),
    "gal-172": ("g_172/a", 760, 506, "cover", None),
    "gal-100": ("g_100/a", 572, 536, "pos", (-0.2039, 0, 1.4079, 1.0)),
    "gal-061": ("g_061/a", 760, 766, "pos", (-0.2893, -0.1863, 1.5785, 1.1871)),
    "gal-105": ("g_105/a", 572, 566, "pos", (-0.2147, 0, 1.482, 1.0)),
    "gal-152": ("g_152/a", 760, 856, "pos", (-0.3441, 0, 1.6881, 1.0)),
    # Video posters (first frame stills from Figma, shown until the video loads)
    "poster-concept": ("v_concept/a", 1440, 900, "cover", None),
    "poster-scenario": ("v_scenario/a", 1165, 656, "cover", None),
    "poster-lever": ("f1/a", 1020, 638, "cover", None),
    "poster-lens": ("v_lens/a", 1262, 710, "cover", None),
    "poster-dial": ("v_dial/a", 1262, 710, "cover", None),
}


def cover_box(sw, sh, tw, th):
    """Centred crop box of the source matching aspect tw:th."""
    s = max(tw / sw, th / sh)
    cw, ch = tw / s, th / s
    x0, y0 = (sw - cw) / 2, (sh - ch) / 2
    return x0, y0, x0 + cw, y0 + ch


def crop_box(im, slot_w, slot_h, mode, p):
    sw, sh = im.size
    if mode == "cover":
        return cover_box(sw, sh, slot_w, slot_h)
    if mode == "pos":
        left, top, w, h = p
        return (-left / w * sw, -top / h * sh, (1 - left) / w * sw, (1 - top) / h * sh)
    if mode == "frame":
        rx, ry, rw, rh = p
        bx0, by0, bx1, by1 = cover_box(sw, sh, rw, rh)
        k = (bx1 - bx0) / rw  # source px per canvas px
        return (bx0 + (0 - rx) * k, by0 + (0 - ry) * k,
                bx0 + (slot_w - rx) * k, by0 + (slot_h - ry) * k)
    raise ValueError(mode)


manifest = {}
for name, (src, slot_w, slot_h, mode, p) in JOBS.items():
    im = Image.open(os.path.join(RAW, src))
    im.load()
    has_alpha = im.mode in ("RGBA", "LA") and im.getextrema()[-1][0] < 255
    im = im.convert("RGBA" if has_alpha else "RGB")
    x0, y0, x1, y1 = crop_box(im, slot_w, slot_h, mode, p)
    x0, y0 = max(0, round(x0)), max(0, round(y0))
    x1, y1 = min(im.width, round(x1)), min(im.height, round(y1))
    crop = im.crop((x0, y0, x1, y1))
    native_w = crop.width
    widths = sorted({min(native_w, round(slot_w * m)) for m in (1, 2, 3)})
    files = []
    for w in widths:
        h = round(w * slot_h / slot_w)
        out = crop if (w, h) == crop.size else crop.resize((w, h), Image.LANCZOS)
        fn = f"{name}-{w}.webp"
        out.save(os.path.join(OUT, fn), "WEBP", quality=92, method=6,
                 alpha_quality=100)
        files.append({"w": w, "file": fn})
    manifest[name] = {
        "slot": [slot_w, slot_h],
        "native": native_w,
        "density": round(native_w / slot_w, 2),
        "alpha": has_alpha,
        "files": files,
    }
    print(f"{name:16s} slot {slot_w}x{slot_h}  native crop {native_w}px "
          f"({native_w / slot_w:.2f}x)  -> {[f['w'] for f in files]}")

with open(os.path.join(OUT, "manifest.json"), "w") as f:
    json.dump(manifest, f, indent=1)
