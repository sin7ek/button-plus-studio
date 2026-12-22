"""Generate human-readable notes from the packaged version history."""
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components" / "button_plus_studio"

def entries():
    releases = json.loads((COMPONENT / "www/changelog.json").read_text())
    versions = [entry["version"] for entry in releases]
    if not versions or any(not re.fullmatch(r"\d+\.\d+\.\d+", v) for v in versions):
        raise ValueError("Invalid changelog version")
    if len(set(versions)) != len(versions) or versions != sorted(versions, key=lambda v:tuple(map(int,v.split("."))), reverse=True):
        raise ValueError("Changelog must contain unique versions in descending order")
    manifest = json.loads((COMPONENT / "manifest.json").read_text())
    if versions[0] != manifest["version"]:
        raise ValueError("Latest changelog entry must match manifest version")
    if f'VERSION = "{versions[0]}"' not in (COMPONENT / "const.py").read_text():
        raise ValueError("Backend version mismatch")
    if f'VERSION = "{versions[0]}"' not in (COMPONENT / "www/studio.js").read_text():
        raise ValueError("Frontend version mismatch")
    if any(not entry.get("changes") for entry in releases):
        raise ValueError("Each version requires changes")
    return releases

def section(entry):
    heading = "## " + entry["version"] + (" — " + entry["date"] if entry.get("date") else "")
    return "\n".join([heading, "", *("- " + change for change in entry["changes"]),
                       *("\n> " + note for note in entry.get("notes", [])), ""])

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--latest", action="store_true")
    args = parser.parse_args()
    releases = entries()
    if args.latest:
        print("Development preview.\n\n" + section(releases[0]))
        return
    content = "# Changelog\n\nAll notable changes to Button+ Studio.\n\n" + "\n".join(map(section,releases))
    path = ROOT / "CHANGELOG.md"
    if args.check:
        if path.read_text() != content:
            raise SystemExit("CHANGELOG.md is out of sync; run python scripts/changelog.py")
    else:
        path.write_text(content)

if __name__ == "__main__":
    main()
