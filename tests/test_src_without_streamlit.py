"""Every src/ module imports with Streamlit unavailable, so the API can call it (ARCHITECTURE.md §4)."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = {"generate_data"}  # runs and writes data/raw_food_data.csv when imported: a script, not a module
MODULES = sorted(p.stem for p in (ROOT / "src").glob("*.py") if p.stem not in SCRIPTS)

HARNESS = """
import importlib, sys
sys.path[:0] = [{src!r}, {root!r}]
sys.modules["streamlit"] = None  # any `import streamlit` now raises ImportError
failed = []
for name in sys.argv[1:]:
    try:
        importlib.import_module(name)
    except ImportError as error:
        failed.append(f"{{name}}: {{error}}")
print("\\n".join(failed))
"""


def import_without_streamlit(*modules: str) -> list[str]:
    code = HARNESS.format(src=str(ROOT / "src"), root=str(ROOT))
    result = subprocess.run([sys.executable, "-c", code, *modules], capture_output=True, text=True, cwd=ROOT,
                            timeout=300, check=False)  # the assert below shows the child's error
    assert result.returncode == 0, result.stderr[-2000:]
    return [line for line in result.stdout.splitlines() if line]


def test_the_harness_catches_a_module_that_needs_streamlit():
    assert import_without_streamlit("ui.kitchen")  # positive control: this one does import streamlit


def test_every_src_module_imports_without_streamlit():
    assert len(MODULES) > 25
    assert import_without_streamlit(*MODULES) == []
