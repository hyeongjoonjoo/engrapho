"""Render tools/index.template.html -> index.html.

Expands
  {{IMG:name|class|alt|compact|eager}}  -> <img> with srcset (w descriptors) + sizes
  {{POSTER:name}}                       -> poster="..." (≈2x still)
  {{PRELOAD:name}}                      -> <link rel=preload as=image imagesrcset>
  {{NAVLOGO}}                           -> inline SVG logo (fill=currentColor)
  {{HEROLOGO}}                          -> inline hero wordmark (fill=currentColor)

The site itself has no build step: index.html is committed as plain HTML. This
script only saves typing srcset strings by hand.
Usage: python3 -I tools/build_html.py <navlogo.svg>
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = "assets/img"
manifest = json.load(open(os.path.join(ROOT, IMG_DIR, "manifest.json")))
tpl = open(os.path.join(ROOT, "tools", "index.template.html"), encoding="utf-8").read()
navlogo = open(sys.argv[1], encoding="utf-8").read().strip()
navlogo = navlogo.replace("<svg ", '<svg aria-hidden="true" focusable="false" ', 1)

COMPACT = "(max-aspect-ratio: 6/5) {c}, (max-width: 760px) {c}, "
COMPACT_W = {"c1": "92vw", "c1z": "184vw", "c3": "46vw", "c2a": "40vw", "c2b": "92vw"}


def srcset(name):
    return ", ".join(f"{IMG_DIR}/{f['file']} {f['w']}w" for f in manifest[name]["files"])


def sizes(name, compact):
    if compact == "full":  # covers the viewport (16:10 crop)
        return "max(100vw, 160vh)"
    w = manifest[name]["slot"][0]
    if compact == "gal":  # gallery columns scale with the page width
        return f"{w / 14.4:.2f}vw"
    desk = f"min({w / 14.4:.2f}vw, {w / 9:.2f}vh)"
    return COMPACT.format(c=COMPACT_W[compact]) + desk


def pick(name, factor):
    files = manifest[name]["files"]
    want = manifest[name]["slot"][0] * factor
    for f in files:
        if f["w"] >= want:
            return f
    return files[-1]


def img(m):
    parts = (m.group(1).split("|") + [""] * 5)[:5]
    name, cls, alt, compact, eager = parts
    sw, sh = manifest[name]["slot"]
    fallback = pick(name, 2)
    attrs = [
        f'src="{IMG_DIR}/{fallback["file"]}"',
        f'srcset="{srcset(name)}"',
        f'sizes="{sizes(name, compact or "c1")}"',
        f'width="{round(sw)}" height="{round(sh)}"',
        f'alt="{alt}"',
    ]
    if cls:
        attrs.insert(0, f'class="{cls}"')
    if eager:
        attrs += ['fetchpriority="high"', 'decoding="async"']
    else:
        attrs += ['loading="lazy"', 'decoding="async"']
    return "<img " + " ".join(attrs) + ">"


def poster(m):
    return f'poster="{IMG_DIR}/{pick(m.group(1), 2)["file"]}"'


def preload(m):
    name = m.group(1)
    return (f'<link rel="preload" as="image" href="{IMG_DIR}/{pick(name, 2)["file"]}" '
            f'imagesrcset="{srcset(name)}" imagesizes="{sizes(name, "full")}" fetchpriority="high">')


out = re.sub(r"\{\{IMG:([^}]*)\}\}", img, tpl)
out = re.sub(r"\{\{POSTER:([^}]*)\}\}", poster, out)
out = re.sub(r"\{\{PRELOAD:([^}]*)\}\}", preload, out)
out = out.replace("{{NAVLOGO}}", navlogo)
herologo = open(os.path.join(ROOT, IMG_DIR, "logo-engrapho.svg"), encoding="utf-8").read().strip()
herologo = re.sub(r'fill="(black|white|#000000|#ffffff)"', 'fill="currentColor"', herologo)
herologo = re.sub(r'\s+id="[^"]*"', "", herologo)
herologo = herologo.replace("<svg ", '<svg role="img" aria-label="Engraphō" ', 1)
out = out.replace("{{HEROLOGO}}", herologo)
assert "{{" not in out, re.findall(r"\{\{[^}]*\}\}", out)
open(os.path.join(ROOT, "index.html"), "w", encoding="utf-8").write(out)
print("index.html written", len(out), "bytes")
