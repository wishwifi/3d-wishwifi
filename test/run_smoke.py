#!/usr/bin/env python3
"""Boot the real app against a DOM/THREE stub in QuickJS (no browser needed)."""
import pathlib
import re
import sys

import quickjs

ROOT = pathlib.Path(__file__).resolve().parent.parent
ctx = quickjs.Context()
ctx.set("__CORE_SRC__", (ROOT / "assets" / "core.js").read_text(encoding="utf-8"))
app = (ROOT / "assets" / "app.js").read_text(encoding="utf-8")
# app.js is an IIFE over window/document; drop the trailing 'use strict' module wrapper concerns
ctx.set("__APP_SRC__", app)
ctx.eval((ROOT / "test" / "dom_smoke.js").read_text(encoding="utf-8"))
report = ctx.get("__SMOKE__")
print(report)
if not report:
    sys.exit(1)
last = report.strip().splitlines()[-1]
m = re.match(r"(\d+)/(\d+) smoke checks passed", last)
sys.exit(0 if m and m.group(1) == m.group(2) else 1)
