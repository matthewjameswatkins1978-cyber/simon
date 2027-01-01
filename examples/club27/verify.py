"""Independent comparison with the published Toolglass workshop, never imported by SIMON."""
import argparse
import json
import math
import os
from pathlib import Path
from urllib.parse import unquote
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("workshop", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
out = args.output.resolve()
with ZipFile(args.workshop) as workshop:
    segments = json.loads(workshop.read("segments.json"))
    original = ET.fromstring(workshop.read("Twenty-Seven-SIMON.svg"))

def marks(tree):
    # Contour traversal can reorder equal-ink strokes. Compare with multiplicity, ignoring element indices.
    return sorted((node.tag, tuple(sorted((k,v) for k,v in node.attrib.items() if k != "data-el")), node.text or "")
                  for node in tree.iter() if node.tag.split("}")[-1] in
                  ("line", "text", "circle", "polyline", "rect", "polygon"))

plate = ET.parse(out / "plate/artwork.svg")
assert marks(plate) == marks(original), "Plate mark mismatch"
assert len(segments) == 27
assert len({tuple(sorted((tuple(s["a"]), tuple(s["b"])))) for s in segments}) == 27
print("All plate marks match", len(marks(plate)))
error = 0
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
    page = browser.new_page(offline=True)
    page.goto((out / "figure/figure.html").as_uri())
    page.wait_for_function("window.simonFigure")
    for tilt in (-30, 0, 30):
        for angle in range(0, 360, 15):
            uri = page.evaluate("""([angle,tilt]) => {
                simonFigure.set({angle,tilt})
                return document.querySelector('#drawing').src
            }""", [angle, tilt])
            svg = ET.fromstring(unquote(uri.split(",", 1)[1]))
            layer = next(g for g in svg.iter() if g.get("data-layer") == "27 projective lines")
            lines = layer.findall("{*}line")
            assert len(lines) == 27
            a, b = map(math.radians, (angle, tilt))
            def project(p):
                x, y, z = p
                X = x * math.cos(a) + z * math.sin(a)
                Z = z * math.cos(a) - x * math.sin(a)
                return 340 + 280 * X, 340 - 280 * (y * math.cos(b) - Z * math.sin(b))
            for s, line in zip(segments, lines):
                want = project(s["a"]) + project(s["b"])
                got = [float(line.get(k)) for k in ("x1", "y1", "x2", "y2")]
                assert line.get("stroke") == ["#2b3538", "#224e94", "#a94d33"][s["family"]]
                assert all(math.isfinite(x) for x in got)
                error = max(error, *(abs(x-y) for x, y in zip(want, got)))
    browser.close()
assert error < 0.00051, error
print("72 views, 1944 lines, 7776 coordinates, max error", error)
