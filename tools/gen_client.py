#!/usr/bin/env python3
"""Write src/browser_script.yx from src/client.js (Yerux has no raw or multi-line strings)."""
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parent.parent
lines = ["// Generated from client.js by tools/gen_client.py; do not edit.",
         "pub fn script() -> String {", "  var out = String.new()"]
for line in (root / "src/client.js").read_text(encoding="utf-8").splitlines():
    text = line.strip()
    if not text or text.startswith("//"):
        continue
    for old, new in (("\\", "\\\\"), ('"', '\\"'), ("{", "{{"), ("}", "}}")):
        text = text.replace(old, new)
    lines.append(f'  out.push_str("{text}\\n")')
lines += ["  return move out", "}", ""]
made = "\n".join(lines)
target = root / "src/browser_script.yx"
if "--check" in sys.argv:
    if target.read_text(encoding="utf-8") != made:
        sys.exit("src/browser_script.yx is out of date: run python3 tools/gen_client.py")
else:
    target.write_text(made, encoding="utf-8")
