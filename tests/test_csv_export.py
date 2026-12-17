"""A CSV download must not carry spreadsheet formulas: a food named =HYPERLINK(...) is shown, not run."""

import csv
import io
from pathlib import Path

import pandas as pd

from pantry import export_csv

ROOT = Path(__file__).resolve().parent.parent


def test_formula_cells_get_a_leading_quote_and_ordinary_text_is_untouched():
    frame = pd.DataFrame({"food": ["=HYPERLINK(\"http://x\")", "+1", "-2", "@SUM(A1)", "Rice"], "quantity": [1, 2, 3, 4, 5]})
    rows = list(csv.reader(io.StringIO(export_csv(frame))))
    assert rows[0] == ["food", "quantity"]
    assert [row[0] for row in rows[1:]] == ["'=HYPERLINK(\"http://x\")", "'+1", "'-2", "'@SUM(A1)", "Rice"]
    assert rows[-1] == ["Rice", "5"]  # numbers and plain text unchanged


def test_streamlit_my_data_downloads_go_through_export_csv():
    source = (ROOT / "views" / "my_data.py").read_text(encoding="utf-8")
    assert ".to_csv(" not in source and source.count("export_csv(") >= 2
