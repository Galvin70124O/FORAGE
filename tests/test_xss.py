"""User text (food names, categories, CSV and bill text) shown through raw HTML must render as text, never as markup."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "src"))

from ui import components, kitchen  # noqa: E402

FOOD = "<img src=x onerror=alert(1)>"


def assert_text_only(html: str) -> None:
    assert "<img" not in html and "&lt;img src=x onerror=alert(1)&gt;" in html


def capture(monkeypatch, module) -> list[str]:
    """Collect what `module` sends to st.html / st.markdown instead of rendering it."""
    sent = []
    monkeypatch.setattr(module.st, "html", lambda body, **_: sent.append(body))
    monkeypatch.setattr(module.st, "markdown", lambda body, **_: sent.append(body))
    return sent


def test_card_builders_escape_food_names():
    assert_text_only(components.jar(FOOD, FOOD, 2))
    assert_text_only(components.demand_card(FOOD, FOOD, FOOD, stamp="more", note=FOOD))
    assert_text_only(components.label_card(FOOD, FOOD, compare=FOOD, help=FOOD))


def test_shelf_and_label_row_escape_food_names(monkeypatch):
    sent = capture(monkeypatch, components)
    components.shelf(FOOD, [{"name": FOOD, "quantity": FOOD, "days_left": 1}], note=FOOD)
    components.kpi_row([(FOOD, FOOD, FOOD)])
    components.chips([(FOOD, FOOD)])
    assert len(sent) == 3
    for html in sent:
        assert_text_only(html)


def test_kitchen_food_cards_escape_food_names_amounts_and_notes(monkeypatch):
    sent = capture(monkeypatch, kitchen)
    kitchen.food_cards([kitchen.food_card(FOOD, FOOD, 2, category=FOOD, note=FOOD)])
    assert len(sent) == 1
    assert_text_only(sent[0])


def test_home_messages_escape_food_names(monkeypatch):
    sent = capture(monkeypatch, kitchen)
    kitchen.message_list([(f"Use {FOOD} first", FOOD, FOOD)])
    kitchen.message(FOOD)
    assert len(sent) == 2
    for html in sent:
        assert_text_only(html)


def test_bill_photo_text_with_markup_reaches_the_page_only_as_text():
    """OCR text goes to a text area, the parse_bill rows and a markdown caption; none may render it as HTML."""
    from ocr import clean_ocr_text
    from pantry import parse_bill

    rows, skipped = parse_bill(clean_ocr_text("<script>alert(1)</script> 40\n<img src=x onerror=alert(1)>"))
    assert not any("<" in food or ">" in food for food in rows["food"])
    assert skipped == ["<img src=x onerror=alert(1)>"]  # shown by st.caption, which escapes raw HTML
    source = (ROOT / "views" / "bought.py").read_text(encoding="utf-8")
    assert "unsafe_allow_html" not in source and "st.html" not in source
