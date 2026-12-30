"""Bill photos -> text: clean_ocr_text rules, read_bill_image on receipts drawn here with Pillow, and refusals."""

import datetime as dt
import io
import os
import re
import shutil
import subprocess
import zlib
from pathlib import Path

import pytest
from PIL import Image, ImageDraw, ImageFont

import ocr
from ocr import (MAX_BYTES, MAX_PIXELS, MAX_PIXELS_UNSCALED, MAX_SIDE, MAX_WORK_SIDE, READ_TIMEOUT_S, TARGET_SIDE,
                 clean_ocr_text, image_format, read_bill_image)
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


def test_clean_fixes_a_pack_size_read_without_any_digit_but_keeps_oil():
    assert clean_ocr_text("AMUL MILK SOOML 2 28.00 56.00\nSUNFLOWER OIL 1L 160\nMAGGI lOOG 14") == \
        "AMUL MILK 500ML 2 28.00 56.00\nSUNFLOWER OIL 1L 160\nMAGGI 100G 14"


@pytest.mark.parametrize("footer", ["UPI 301.00", "UP] 301.00", "UPl 301.00", "UP1 301.00"])
def test_clean_drops_upi_lines_as_ocr_misreads_them(footer):
    assert clean_ocr_text(f"Tomato 1kg 40\n{footer}") == "Tomato 1kg 40"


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


def encoded(image: Image.Image, kind: str) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, kind)
    return buffer.getvalue()


@pytest.mark.parametrize("kind, expected", [("JPEG", "JPEG"), ("PNG", "PNG"), ("WEBP", "WEBP"), ("GIF", None),
                                            ("BMP", None), ("TIFF", None)])
def test_the_type_comes_from_the_bytes_and_only_jpeg_png_and_webp_pass(kind, expected):
    assert image_format(encoded(Image.new("RGB", (40, 30), "white"), kind)) == expected
    assert image_format(b"") is None and image_format(b"RIFF\0\0\0\0WAVE") is None


def broken_photos() -> dict[str, bytes]:
    """Photos that open, then break in Pillow with something other than an OSError or a ValueError."""
    def saved(image: Image.Image, kind: str, **options) -> bytes:
        buffer = io.BytesIO()
        image.save(buffer, kind, **options)
        return buffer.getvalue()
    small, bad_exif = Image.new("RGB", (60, 80), "white"), b"Exif\0\0not a tiff header"
    chunk = b"zTXtk\0\x05zzz"  # a compression method that does not exist, after the pixels
    text = (len(chunk) - 4).to_bytes(4, "big") + chunk + zlib.crc32(chunk).to_bytes(4, "big")
    plain = saved(small, "PNG")
    return {"JPEG with broken EXIF": saved(small, "JPEG", dpi=(72, 72), exif=bad_exif),
            "PNG with broken EXIF": saved(small, "PNG", exif=bad_exif),
            "PNG with a broken text chunk": plain[:-12] + text + plain[-12:],
            "JPEG one pixel high": saved(Image.new("RGB", (6000, 1)), "JPEG")}


@pytest.mark.parametrize("data", broken_photos().values(), ids=broken_photos().keys())
def test_a_photo_that_breaks_half_way_is_unreadable_not_an_exception(data, monkeypatch):
    monkeypatch.setattr(ocr, "_tesseract", lambda *args, **kwargs: "")
    assert read_bill_image(data).warnings == ["image_unreadable"]


@pytest.mark.parametrize("data", broken_photos().values(), ids=broken_photos().keys())
def test_the_streamlit_preview_of_a_broken_photo_says_so_and_does_not_crash(data, monkeypatch):
    from views import bought
    said = []
    monkeypatch.setattr(bought.st, "error", said.append)
    monkeypatch.setattr(bought.st, "image", lambda *args, **kwargs: None)
    bought.preview(io.BytesIO(data))  # some still show a picture; none may raise


@pytest.mark.parametrize("kind", ["GIF", "BMP", "TIFF"])
def test_other_picture_types_are_never_decoded(kind, monkeypatch):
    # Pillow can open dozens of formats (EPS hands the file to Ghostscript): the reader opens these three only
    monkeypatch.setattr(ocr, "_tesseract", lambda *args, **kwargs: pytest.fail("a refused type reached Tesseract"))
    result = read_bill_image(encoded(receipt().convert("RGB"), kind))
    assert result.text == "" and result.warnings == ["image_unreadable"]


@pytest.mark.parametrize("kind, limit", [("JPEG", MAX_PIXELS), ("PNG", MAX_PIXELS_UNSCALED), ("WEBP", MAX_PIXELS_UNSCALED)])
def test_more_pixels_than_the_limit_are_refused_before_decoding(kind, limit, monkeypatch):
    # only a JPEG can be decoded at a reduced size: a 97 KB WebP of 24 MP took 439 MB, and Render has 512
    monkeypatch.setattr(ocr, "_prepare", lambda image: pytest.fail("decoded a photo over the limit"))
    side = int(limit ** 0.5) + 1  # a square just over the pixel limit, each side under MAX_SIDE
    assert side <= MAX_SIDE
    result = read_bill_image(encoded(Image.new("L", (side, side), 255), kind))
    assert result.text == "" and result.warnings == ["image_too_large"]


def tesseract_sees(monkeypatch) -> list[tuple[int, int]]:
    """Replace Tesseract with a stub that keeps the size of every image it is given."""
    sizes = []

    def fake(png_bytes, *args, **kwargs):
        sizes.append(Image.open(io.BytesIO(png_bytes)).size)
        return ""
    monkeypatch.setattr(ocr, "_tesseract", fake)
    return sizes


@pytest.mark.parametrize("kind, size", [("JPEG", (4000, 6000)), ("PNG", (2400, 3300))])  # about the most each may have
def test_a_large_photo_is_scaled_down_before_anything_else(kind, size, monkeypatch):
    # Render has 512 MB: a full-size 24 MP photo through every filter and three Tesseract runs needed 338 MB more
    sizes = tesseract_sees(monkeypatch)
    photo = Image.new("L", size, 255)
    photo.paste(receipt(), (1000, 1000))
    read_bill_image(encoded(photo, kind))
    assert sizes and all(max(size) <= MAX_WORK_SIDE for size in sizes)


def test_a_small_photo_is_still_scaled_up_for_tesseract(monkeypatch):
    sizes = tesseract_sees(monkeypatch)
    read_bill_image(png(receipt()))
    assert sizes and all(max(size) >= TARGET_SIDE for size in sizes)


def test_the_three_tesseract_runs_share_one_deadline(monkeypatch):
    # each run took 40 s: the second gets what is left of READ_TIMEOUT_S, and the third is cut off at the deadline
    now, timeouts = [0.0], []

    def slow_run(command, timeout, **kwargs):
        timeouts.append(timeout)
        now[0] += 40
        if now[0] > READ_TIMEOUT_S:
            raise subprocess.TimeoutExpired(command, timeout)
        return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")
    monkeypatch.setattr(ocr.subprocess, "run", slow_run)
    monkeypatch.setattr(ocr.time, "monotonic", lambda: now[0])
    result = read_bill_image(png(receipt()))
    assert timeouts == [READ_TIMEOUT_S, READ_TIMEOUT_S - 40, READ_TIMEOUT_S - 80]
    assert result.text == "" and result.warnings == ["ocr_too_slow"]


# --- the bill's date: read from the raw text, because clean_ocr_text drops that line ----


@pytest.mark.parametrize("block, column, date", [
    ("Date: 03/12/2026\nMilk 2L 60", "Milk 2L 60", dt.date(2026, 12, 3)),  # the reading that is kept has it
    ("Milk 2L 60\nBread 45", "Date: 03/12/2026\nMilk 2L 60", dt.date(2026, 12, 3)),  # only the other one has it
    ("Date: 03/12/2026\nMilk 2L 60", "Date: 03-Dec-26\nMilk 2L 60", dt.date(2026, 12, 3)),
    ("Date: 03/12/2026\nMilk 2L 60", "Date: 08/12/2026\nMilk 2L 60", None),  # they disagree: not clear
    ("Milk 2L 60", "Milk 2L 60", None)])
def test_the_date_comes_from_either_reading_and_only_if_they_agree(block, column, date, monkeypatch):
    readings = {"6": block, "4": column}
    monkeypatch.setattr(ocr, "_upright", lambda image, deadline: image)
    monkeypatch.setattr(ocr, "_read", lambda png_bytes, psm, deadline: (readings.pop(psm), 90.0))  # each is read once
    monkeypatch.setattr(ocr, "bill_date", lambda text, today: ocr_date(text))
    result = read_bill_image(png(receipt()))
    assert result.date == date and "03" not in result.text and readings == {}


def ocr_date(text: str) -> dt.date | None:
    """bill_date on a fixed day, so these bills don't become future or past ones with the calendar."""
    from bill_date import bill_date
    return bill_date(text, dt.date(2026, 12, 31))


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
@pytest.mark.parametrize("name, date", [("plain.jpg", dt.date(2026, 12, 3)), ("sideways.jpg", dt.date(2026, 12, 3)),
                                        ("low_contrast.png", dt.date(2026, 12, 3)), ("columns.jpg", dt.date(2026, 12, 4))])
def test_the_date_on_a_bill_photo_is_read(name, date, monkeypatch):
    monkeypatch.setattr(ocr, "bill_date", lambda text, today: ocr_date(text))
    photo = Path(__file__).resolve().parent / "fixtures" / "bills" / name
    assert read_bill_image(photo.read_bytes()).date == date


COLUMN_ITEMS = [("TOOR DAL 1KG", "1", "165.00", "165.00"), ("ONION", "1.250", "40.00", "50.00"),
                ("AMUL MILK 500ML", "2", "28.00", "56.00"), ("PARLE G", "3", "10.00", "30.00")]
COLUMN_EXPECTED = [("Toor Dal", 1.0, "kg", 165.0), ("Onion", 1.25, "kg", 50.0), ("Amul Milk", 1000.0, "ml", 56.0),
                   ("Parle G", 3.0, "unit", 30.0)]


def column_receipt() -> Image.Image:
    """A made-up supermarket-style bill with Item / Qty / Rate / Amount columns. No real shop or person."""
    rows = [("ITEM", "QTY", "RATE", "AMOUNT"), *COLUMN_ITEMS]
    font = ImageFont.load_default(size=28)
    image = Image.new("L", (820, 420 + 44 * len(rows)), 255)
    draw = ImageDraw.Draw(image)
    for i, line in enumerate(["SAMPLE SUPERMART", "GSTIN: 29ABCDE1234F1Z5", "BILL NO: 7781  DATE: 04/12/2026"]):
        draw.text((40, 30 + 44 * i), line, fill=0, font=font)
    for i, row in enumerate(rows):
        y = 190 + 44 * i
        draw.text((40, y), row[0], fill=0, font=font)
        for text, right in zip(row[1:], (500, 640, 780)):  # numbers right-aligned in their columns
            draw.text((right, y), text, fill=0, font=font, anchor="ra")
    for i, line in enumerate(["TOTAL 301.00", "UPI 301.00", "THANK YOU"]):
        draw.text((40, 230 + 44 * len(rows) + 44 * i), line, fill=0, font=font)
    return image


@needs_tesseract
def test_read_bill_image_reads_a_quantity_rate_amount_bill():
    result = read_bill_image(png(column_receipt().convert("RGB")))
    rows, _ = parse_bill(result.text)
    assert list(rows.itertuples(index=False, name=None)) == COLUMN_EXPECTED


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


def test_first_reading_redraws_so_read_the_bill_is_secondary_at_once():
    reading = VIEW[VIEW.index('st.session_state["ocr_text"] = result.text'):VIEW.index("warnings = st.session_state")]
    assert "st.rerun()" in reading and 'read_type = "secondary" if "ocr_text" in st.session_state' in VIEW


def test_the_preview_opens_the_same_three_types_under_the_same_pixel_limit():
    preview = VIEW[VIEW.index("def preview"):VIEW.index("def scan_tab")]
    assert "formats=ALLOWED_FORMATS" in preview and "if too_many_pixels(image):" in preview


def test_a_reading_that_was_too_slow_leaves_no_half_reading_behind():
    assert '("image_too_large", "image_unreadable", "ocr_too_slow", "ocr_unavailable")' in VIEW


@pytest.mark.parametrize("warning", ["image_too_large", "image_unreadable", "ocr_too_slow", "ocr_unavailable",
                                     "ocr_low_confidence"])
def test_every_reader_warning_has_words_in_every_language(warning):
    from i18n import LANGUAGES, STRINGS
    assert all(STRINGS[warning].get(lang) for lang in LANGUAGES)
