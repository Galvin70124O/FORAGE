"""FORAGE API: the Kitchen app's HTTP layer over src/ (see docs/ARCHITECTURE.md)."""

import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
if str(SRC) not in sys.path:  # src/ modules import each other by bare name (store, pantry, ...), as in app.py
    sys.path.insert(0, str(SRC))
