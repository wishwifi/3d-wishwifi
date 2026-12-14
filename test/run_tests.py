#!/usr/bin/env python3
"""Run the Fold3D core test suite in QuickJS (no Node needed)."""
import pathlib
import sys

import quickjs

ROOT = pathlib.Path(__file__).resolve().parent.parent
ctx = quickjs.Context()
ctx.eval((ROOT / "assets" / "core.js").read_text(encoding="utf-8"))
ctx.eval((ROOT / "test" / "test_core.js").read_text(encoding="utf-8"))
report = ctx.get("__REPORT__")
print(report)
sys.exit(0 if "/" in report and report.splitlines()[-1].split("/")[0].strip() == report.splitlines()[-1].split("/")[1].split(" ")[0].strip() else 1)
