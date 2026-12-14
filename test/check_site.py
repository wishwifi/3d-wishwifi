#!/usr/bin/env python3
"""Static checks for the Fold3D static site.

Run:  python test/check_site.py
Exit code 0 = every check passed.
"""
from __future__ import annotations

import html.parser
import json
import pathlib
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
HTML_FILES = ["index.html", "print.html", "privacy.html", "404.html"]

results: list[tuple[bool, str, str]] = []


def check(cond: bool, name: str, detail: str = "") -> None:
    results.append((bool(cond), name, detail))


class IdCollector(html.parser.HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.ids: dict[str, int] = {}
        self.refs: list[tuple[str, str]] = []   # (tag, url)
        self.ins: list[dict[str, str]] = []
        self.metas: list[dict[str, str]] = []
        self.titles: list[str] = []
        self.h1s: list[str] = []
        self._stack: list[str] = []
        self._in_title = False
        self._in_h1 = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "id" in a:
            self.ids[a["id"]] = self.ids.get(a["id"], 0) + 1
        for key in ("href", "src"):
            if key in a and a[key]:
                self.refs.append((tag, a[key]))
        if tag == "ins":
            self.ins.append(a)
        if tag == "meta":
            self.metas.append(a)
        if tag == "title":
            self._in_title = True
            self.titles.append("")
        if tag == "h1":
            self._in_h1 = True
            self.h1s.append("")

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag == "h1":
            self._in_h1 = False

    def handle_data(self, data):
        if self._in_title and self.titles:
            self.titles[-1] += data
        if self._in_h1 and self.h1s:
            self.h1s[-1] += data


pages: dict[str, IdCollector] = {}
for name in HTML_FILES:
    p = ROOT / name
    if not p.exists():
        check(False, f"{name} exists")
        continue
    src = p.read_text(encoding="utf-8")
    c = IdCollector()
    c.feed(src)
    pages[name] = c

# 1. duplicate ids
for name, c in pages.items():
    dupes = {k: v for k, v in c.ids.items() if v > 1}
    check(not dupes, f"{name}: no duplicate element ids", json.dumps(dupes))

# 2. ids used by app.js exist in index.html
app_src = (ROOT / "assets" / "app.js").read_text(encoding="utf-8")
used_ids = set(re.findall(r"\$\('([A-Za-z0-9_-]+)'\)", app_src))
used_ids |= set(re.findall(r"getElementById\('([A-Za-z0-9_-]+)'\)", app_src))
used_ids -= {"studioBuild"}  # created at runtime by app.js itself
missing = sorted(i for i in used_ids if i not in pages.get("index.html", IdCollector()).ids)
check(not missing, "index.html defines every id app.js asks for", ", ".join(missing))

# 3. local links / assets resolve
for name, c in pages.items():
    broken = []
    for tag, url in c.refs:
        if re.match(r"^(https?:|mailto:|tel:|data:|#)", url):
            continue
        path = url.split("?")[0].split("#")[0].lstrip("/")
        if not path:
            continue
        if not (ROOT / path).exists():
            broken.append(url)
    check(not broken, f"{name}: local asset/link targets exist", ", ".join(sorted(set(broken))))

# 4. ad units and ads.txt
for name, c in pages.items():
    if name in ("404.html", "privacy.html"):
        continue
    units = [i for i in c.ins if "adsbygoogle" in i.get("class", "")]
    ok_units = units and all(i.get("data-ad-client") == "ca-pub-8530756154544319" and i.get("data-ad-slot") for i in units)
    check(bool(ok_units), f"{name}: AdSense responsive units wired to ca-pub-8530756154544319", f"{len(units)} units")
ads = (ROOT / "ads.txt").read_text().strip()
check(ads == "google.com, pub-8530756154544319, DIRECT, f08c47fec0942fa0", "ads.txt authorises the publisher")
for name in ("index.html", "print.html"):
    src = (ROOT / name).read_text(encoding="utf-8")
    check("pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8530756154544319" in src,
          f"{name}: loads the AdSense library")

# 5. SEO / mobile basics
for name, c in pages.items():
    if name == "404.html":
        continue
    viewport = [m for m in c.metas if m.get("name") == "viewport"]
    check(viewport and "width=device-width" in viewport[0].get("content", ""), f"{name}: mobile viewport meta")
    desc = [m for m in c.metas if m.get("name") == "description"]
    check(desc and 40 <= len(desc[0].get("content", "")) <= 320, f"{name}: meta description length", str(len(desc[0].get('content', '')) if desc else 0))
    canon = [m for m in c.refs if m[0] == "link"] and any(
        'rel="canonical"' in (ROOT / name).read_text(encoding="utf-8") or "rel='canonical'" in (ROOT / name).read_text(encoding="utf-8")
        for _ in [0])
    check(canon, f"{name}: canonical link")
    check(c.h1s and len(c.h1s) == 1, f"{name}: exactly one h1", str(len(c.h1s)))
    title = c.titles[0].strip() if c.titles else ""
    check(20 <= len(title) <= 75, f"{name}: title length 20-75", f"{len(title)}: {title[:70]}")

# 6. JavaScript syntax (compile only) for every script
scripts = {"assets/app.js": (ROOT / "assets" / "app.js").read_text(encoding="utf-8"),
           "assets/core.js": (ROOT / "assets" / "core.js").read_text(encoding="utf-8")}
for name in ("print.html", "index.html"):
    src = (ROOT / name).read_text(encoding="utf-8")
    inline = re.findall(r"<script>(.*?)</script>", src, flags=re.S)
    for i, block in enumerate(inline):
        if "adsbygoogle" in block:
            continue
        scripts[f"{name} inline #{i}"] = block
    jsonld = re.findall(r'<script type="application/ld\+json">(.*?)</script>', src, flags=re.S)
    for i, block in enumerate(jsonld):
        try:
            json.loads(block)
            ok = True
        except Exception as exc:  # noqa: BLE001
            ok = False
        check(ok, f"{name}: JSON-LD block #{i} parses")

js_probe = """
(function(){
  var out = [];
  var files = __FILES__;
  for (var k in files) {
    try { new Function(files[k]); out.push(k + ':ok'); }
    catch (e) { out.push(k + ':ERROR ' + e.message); }
  }
  return out.join('\\n');
})()
"""
import quickjs  # noqa: E402

ctx = quickjs.Context()
ctx.set("__FILES__", ctx.eval("(" + json.dumps(scripts) + ")"))
probe = ctx.eval(js_probe)
for line in probe.splitlines():
    name, _, status = line.partition(":")
    check(status == "ok", f"JS parses: {name}", status)

# 7. CSS sanity: nothing forces the page wider than a 360px phone
css = (ROOT / "assets" / "style.css").read_text(encoding="utf-8")
wide = []
for m in re.finditer(r"(?<![-\w])(min-width|width)\s*:\s*(\d{3,4})px", css):
    if int(m.group(2)) > 340:
        wide.append(m.group(0))
check(not wide, "style.css has no fixed width above 340px", ", ".join(wide))
check("overflow-x: hidden" in css, "style.css guards against horizontal overflow")
check("@media (max-width: 640px)" in css, "style.css has a phone breakpoint")

# 8. net SVG validity for every preset + a big custom shape
svg_probe = """
(function(){
  var F = Fold3D, out = [];
  var specs = F.PRESETS.map(function(p){ return F.specFromPreset(p.id); });
  specs.push(F.normalize({kind:'prism', n:12, radius:2.4, height:3.6}));
  specs.push(F.normalize({kind:'pyramid', n:12, radius:2.4, height:3.6}));
  specs.forEach(function(s){ out.push({name: s.name, svg: F.netSVG(s)}); });
  return JSON.stringify(out);
})()
"""
ctx2 = quickjs.Context()
ctx2.eval((ROOT / "assets" / "core.js").read_text(encoding="utf-8"))
nets = json.loads(ctx2.eval(svg_probe))
bad = []
for item in nets:
    try:
        root = ET.fromstring(item["svg"])
        if root.tag != "{http://www.w3.org/2000/svg}svg":
            bad.append(item["name"] + " root")
        if not root.get("viewBox"):
            bad.append(item["name"] + " viewBox")
    except Exception as exc:  # noqa: BLE001
        bad.append(f"{item['name']}: {exc}")
check(not bad, "every printable net is valid SVG", "; ".join(bad))
check(all("NaN" not in i["svg"] and "undefined" not in i["svg"] for i in nets), "no NaN/undefined in any net")

# 9. share links stay short enough for messengers
lengths = []
for pid in ["cube", "hexpyramid", "octahedron"]:
    url = ctx2.eval(f"Fold3D.shareUrl(Fold3D.specFromPreset('{pid}'), 'https://3d.wishwifi.com/')")
    lengths.append(len(url))
check(max(lengths) < 400, "share URLs stay short", f"longest={max(lengths)} chars")

# 10. deploy files present
for f in ("index.html", "print.html", "privacy.html", "404.html", "ads.txt", "robots.txt", "sitemap.xml", "_headers",
          "assets/style.css", "assets/app.js", "assets/core.js", "assets/three.min.js"):
    check((ROOT / f).exists(), f"deploy file present: {f}")

try:
    ET.fromstring((ROOT / "sitemap.xml").read_text(encoding="utf-8"))
    check(True, "sitemap.xml is valid XML")
except Exception as exc:  # noqa: BLE001
    check(False, "sitemap.xml is valid XML", str(exc))

# report
passed = sum(1 for ok, _, _ in results if ok)
for ok, name, detail in results:
    if not ok:
        print(f"FAIL  {name}" + (f"   [{detail}]" if detail else ""))
print(f"\n{passed}/{len(results)} site checks passed")
sys.exit(0 if passed == len(results) else 1)
