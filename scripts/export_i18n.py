"""Write src/i18n.py's strings to web/src/i18n/<lang>.json, one file per language, for the front end.
Run after editing src/i18n.py:  python scripts/export_i18n.py   (tests/test_i18n_export.py fails if they drift)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))

from i18n import LANGUAGES, STRINGS  # noqa: E402

OUT = ROOT / "web" / "src" / "i18n"


def build(lang: str) -> dict[str, str]:
    """Every key in `lang`, English where a translation is missing (the same fallback as i18n.translate)."""
    return {key: entry.get(lang) or entry["en"] for key, entry in STRINGS.items()}


def text(lang: str) -> str:
    return json.dumps(build(lang), ensure_ascii=False, indent=1, sort_keys=True) + "\n"


if __name__ == "__main__":
    for language in LANGUAGES:
        (OUT / f"{language}.json").write_bytes(text(language).encode("utf-8"))
    print(f"wrote {len(LANGUAGES)} files to {OUT}")
