"""Dependency-free structure checks for Phase 0 documents; not product tests."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = {
    "product": ["PRODUCT_BRIEF", "PRD", "INFORMATION_ARCHITECTURE", "USER_FLOW",
                "SCREEN_SPECIFICATION", "WIREFRAMES", "DEVELOPMENT_ROADMAP"],
    "data": ["DATA_FEASIBILITY"],
    "architecture": ["SYSTEM_ARCHITECTURE", "DOMAIN_MODEL", "RISK_REGISTER"],
    "algorithms": ["ENGINE_SPECIFICATION"],
    "testing": ["TEST_STRATEGY"],
}
errors = []
checked_links = 0


def check_local(origin, target):
    global checked_links
    url = urlsplit(target)
    if url.scheme or url.netloc or not url.path:
        return
    destination = (origin.parent / unquote(url.path)).resolve()
    checked_links += 1
    if not destination.is_relative_to(ROOT) or not destination.is_file():
        errors.append(f"Broken/outside local link: {origin.relative_to(ROOT)} -> {target}")


required_paths = [ROOT / "docs" / folder / f"{name}.md"
                  for folder, names in REQUIRED.items() for name in names]
for path in required_paths:
    if not path.is_file():
        errors.append(f"Missing: {path.relative_to(ROOT)}")

markdown = sorted([ROOT / "README.md", *(ROOT / "docs").rglob("*.md"), *(ROOT / "prototypes").rglob("*.md")])
for path in markdown:
    content = path.read_text(encoding="utf-8")
    if not content.startswith("# "):
        errors.append(f"Missing title: {path.relative_to(ROOT)}")
    if len(re.findall(r"^```", content, re.M)) % 2:
        errors.append(f"Unclosed fence: {path.relative_to(ROOT)}")
    for target in re.findall(r"\[[^\]\n]+\]\(([^)\n]+)\)", content):
        check_local(path, target)
    if "\ufffd" in content:
        errors.append(f"Invalid replacement character: {path.relative_to(ROOT)}")

for filename in ["INFORMATION_ARCHITECTURE", "SCREEN_SPECIFICATION", "WIREFRAMES"]:
    content = (ROOT / f"docs/product/{filename}.md").read_text()
    for number in range(1, 15):
        if not re.search(rf"\bS{number:02}\b", content):
            errors.append(f"{filename}: missing S{number:02}")

prd = (ROOT / "docs/product/PRD.md").read_text()
ids = re.findall(r"^\| (REQ-\d{2}) \|", prd, re.M)
if ids != [f"REQ-{n:02}" for n in range(1, 21)]:
    errors.append("PRD: requirements must have unique REQ-01..20 definition rows")
screen_spec = (ROOT / "docs/product/SCREEN_SPECIFICATION.md").read_text()
for status in ["Initial", "Empty", "Loading", "Success", "Partial Data", "Error",
               "Unsupported", "Offline", "Timeout"]:
    if f"| {status} |" not in screen_spec:
        errors.append(f"SCREEN_SPECIFICATION: missing common state {status}")


class References(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in {"href", "src"} and value:
                check_local(ROOT / "prototypes/phase-0/index.html", value)


References().feed((ROOT / "prototypes/phase-0/index.html").read_text())
js_path = ROOT / "prototypes/phase-0/wireframe.js"
js = js_path.read_text()
for target in re.findall(r'href="([^"\n]+)"', js):
    if "${" not in target:
        check_local(js_path, target)
if re.search(r"\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(", js):
    errors.append("Wireframe unexpectedly calls external services")

if errors:
    print("FAIL\n" + "\n".join(errors))
    sys.exit(1)
print(f"PASS: {len(required_paths)} required documents, {len(markdown)} Markdown files, "
      f"{checked_links} local references, S01–S14, REQ-01–20, 9 common states.")
print("Scope: structure/local links only; external URL availability and product behavior not tested.")
