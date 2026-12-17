"""BUILD_PLAN 2.4: the front end's strings are src/i18n.py, exported to JSON. The files are committed (Vercel builds
from web/ and cannot see src/), so this test fails when they drift from i18n.py: run `python scripts/export_i18n.py`."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from export_i18n import OUT, build  # noqa: E402

from i18n import LANGUAGES, STRINGS  # noqa: E402


def test_the_committed_json_is_what_i18n_py_says():
    for lang in LANGUAGES:
        committed = json.loads((OUT / f"{lang}.json").read_text(encoding="utf-8"))
        assert committed == build(lang), f"{lang}.json is out of date: run python scripts/export_i18n.py"


def test_every_language_file_has_every_key_and_nothing_is_blank():
    for lang in LANGUAGES:
        strings = json.loads((OUT / f"{lang}.json").read_text(encoding="utf-8"))
        assert set(strings) == set(STRINGS)
        assert all(text.strip() for text in strings.values())


def test_a_missing_translation_falls_back_to_english_like_translate_does():
    assert build("hi")["nav_home"] == STRINGS["nav_home"]["hi"]
    assert all(text for text in build("ta").values())
