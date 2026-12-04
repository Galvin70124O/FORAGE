"""Bill photos -> text: clean_ocr_text rules, read_bill_image on receipts drawn here with Pillow, and refusals."""

import io
import os
import re
import shutil
from pathlib import Path

import pytest
from PIL import Image, ImageDraw, ImageFont

from ocr import MAX_BYTES, MAX_SIDE, clean_ocr_text, read_bill_image
from pantry import parse_bill

# --- clean_ocr_text --------------------------------------------------------------


def test_clean_drops_header_and_footer_lines():
    text = """SAMPLE KIRANA STORE
GSTIN: 29ABCDE1234F1Z5
Invoice No: 4512
Bill No. 88
Date: 03/12/2026 Time: 18:42
Ph: 98450 12345
Tomato 1kg 40.00
SUBTOTAL 40.00
Sub Total 40.00
CGST 2.5% 1.00
SGST 2.5% 1.00
ROUND OFF 0.00
TOTAL 42.00
CASH 50.00
CHANGE 8.00
UPI 42.00
THANK YOU, VISIT AGAIN"""
    assert clean_ocr_text(text).splitlines() == ["SAMPLE KIRANA STORE", "Tomato 1kg 40.00"]


def test_clean_matches_footer_words_whole_so_cashew_and_dates_stay():
    assert clean_ocr_text("Cashew 200g 180\nDates 250g 120\n-------") == "Cashew 200g 180\nDates 250g 120"


def test_clean_joins_a_price_that_wrapped_onto_the_next_line():
    assert clean_ocr_text("Tomato 1kg\n40.00\nMilk 2L\nRs. 60") == "Tomato 1kg 40.00\nMilk 2L ₹60"


def test_clean_does_not_join_a_bare_price_onto_a_line_that_has_one():
    assert clean_ocr_text("Bread 45\n7") == "Bread 45\n7"


def test_clean_fixes_letter_digit_swaps_only_inside_numbers():
    text = "Tomato lkg 4O.OO\nMilk 1l 6O\nOnion S00g 3S\nBread 1O0g l20\nSOIL 5"
    assert clean_ocr_text(text).splitlines() == [
        "Tomato lkg 40.00", "Milk 1l 60", "Onion 500g 35", "Bread 100g 120", "SOIL 5"]


def test_clean_leaves_words_that_only_touch_digits_alone():
    assert clean_ocr_text("TOMATOES12 40") == "TOMATOES12 40"


@pytest.mark.parametrize("price", ["₹40", "₹ 40", "Rs40", "Rs 40", "Rs.40", "Rs. 40", "RS. 40", "INR 40", "inr40"])
def test_clean_normalises_rupee_variants(price):
    assert clean_ocr_text(f"Tomato 1kg {price}") == "Tomato 1kg ₹40"


def test_cleaned_text_parses_to_the_right_rows():
    rows, _ = parse_bill(clean_ocr_text("GSTIN 29ABCDE1234F1Z5\nTOMATO 1KG Rs. 4O.OO\nMILK 2L\n6O.OO\nTOTAL 100.00"))
    assert rows.to_dict("records") == [
        {"food": "Tomato", "quantity": 1.0, "unit": "kg", "total_price": 40.0},
        {"food": "Milk", "quantity": 2.0, "unit": "L", "total_price": 60.0},
    ]


# --- read_bill_image: refusals (no Tesseract needed) ------------------------------


def png(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


def test_oversized_bytes_are_refused_with_a_message():
    result = read_bill_image(b"\0" * (MAX_BYTES + 1))
    assert result.text == "" and result.warnings == ["image_too_large"]


def test_too_many_pixels_are_refused_with_a_message():
    result = read_bill_image(png(Image.new("1", (MAX_SIDE + 1, 10))))
    assert result.text == "" and result.warnings == ["image_too_large"]


@pytest.mark.parametrize("data", [b"", b"not an image at all", b"<script>alert(1)</script>"])
def test_non_image_bytes_are_refused_with_a_message(data):
    result = read_bill_image(data)
    assert result.text == "" and result.warnings == ["image_unreadable"]


# --- read_bill_image on generated receipts (needs Tesseract) ------------------------

ITEMS = ["TOMATO 1KG 40.00", "MILK 2L 60.00", "EGGS X12 84.00", "BREAD 45.00", "CARROT 500G 35.00"]
EXPECTED = [("Tomato", 1.0, "kg", 40.0), ("Milk", 2.0, "L", 60.0), ("Eggs", 12.0, "piece", 84.0),
            ("Bread", 1.0, "unit", 45.0), ("Carrot", 500.0, "g", 35.0)]


def receipt(ink: int = 0, paper: int = 255) -> Image.Image:
    """A made-up shop bill: header, five items, taxes and footer. No real shop or person."""
    lines = ["SAMPLE KIRANA STORE", "GSTIN: 29ABCDE1234F1Z5", "BILL NO: 4512", "DATE: 03/12/2026 18:42",
             "------------------------------", *ITEMS, "------------------------------",
             "SUBTOTAL 264.00", "CGST 2.5% 6.60", "SGST 2.5% 6.60", "TOTAL 277.20", "CASH 300.00",
             "THANK YOU, VISIT AGAIN"]
    font = ImageFont.load_default(size=30)
    image = Image.new("L", (720, 60 + 44 * len(lines)), paper)
    draw = ImageDraw.Draw(image)
    for i, line in enumerate(lines):
        draw.text((40, 30 + 44 * i), line, fill=ink, font=font)
    return image


needs_tesseract = pytest.mark.skipif(shutil.which("tesseract") is None and not os.environ.get("TESSERACT_CMD"),
                                     reason="Tesseract is not installed")


@needs_tesseract
@pytest.mark.parametrize("image", [receipt(), receipt().rotate(90, expand=True), receipt(ink=110, paper=165)],
                         ids=["plain", "rotated", "low-contrast"])
def test_read_bill_image_gives_rows_parse_bill_reads(image):
    result = read_bill_image(png(image.convert("RGB")))
    rows, _ = parse_bill(result.text)
    assert list(rows.itertuples(index=False, name=None)) == EXPECTED
    assert result.confidence > 60 and result.warnings == []


@needs_tesseract
def test_blank_image_reads_nothing_and_warns_low_confidence():
    result = read_bill_image(png(Image.new("RGB", (600, 800), "white")))
    assert result.text.strip() == "" and result.warnings == ["ocr_low_confidence"]


# --- views/bought.py wiring (source checks: the page needs a database to run) ------------
VIEW = (Path(__file__).resolve().parent.parent / "views" / "bought.py").read_text(encoding="utf-8")


def test_bill_expander_is_keyed_so_it_stays_open_after_a_save():
    # unkeyed, the expander closed on the next upload once the success message above it went away
    assert re.search(r'st\.expander\(t\("bill_area"\), key="bill_area"', VIEW)


def test_heic_is_offered_only_when_pillow_can_open_it():
    assert '"webp", "heic"' not in VIEW and '"heic"] if ".heic" in Image.registered_extensions()' in VIEW
