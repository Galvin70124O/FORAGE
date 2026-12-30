"""bill_date: the day a bill was printed, from its text. Day first, as in India; anything unclear is None, never a guess."""

import datetime as dt
import subprocess
import sys
import time
from pathlib import Path

import pytest

from bill_date import bill_date

TODAY = dt.date(2026, 12, 15)
DAY = dt.date(2026, 12, 12)


@pytest.mark.parametrize("written", [
    "12/12/2026", "12-12-2026", "12.12.2026", "12/12/26", "12-12-26", "12.12.26",
    "12 Dec 2026", "12-Dec-26", "12-Dec-2026", "12/Dec/2026", "12.Dec.2026", "12DEC2026", "12DEC26", "12 dec 26",
    "12 December 2026", "12th Dec, 2026", "12th December 2026", "12 Dec'26",
    "Dec 12, 2026", "Dec 12 2026", "December 12, 2026", "DEC-12-2026", "December 12th, 2026",
    "2026-12-12", "2026/12/12", "2026.12.12"])
@pytest.mark.parametrize("line", ["{}", "Date: {}", "DATE:{}", "Dt. {}", "Dt.{}", "Date-{}", "Dated {}", "{} 18:42", "{}, 6:42 PM",
                                  "Date : {}  Time : 18:42", "Bill No: 4512 Date: {}", "Sat, {}"])
def test_a_date_is_read_however_a_bill_prints_it(written, line):
    assert bill_date(f"SAMPLE KIRANA STORE\n{line.format(written)}\nMilk 2 L 120.00", TODAY) == DAY


@pytest.mark.parametrize("written, day", [
    ("03/12/2026", dt.date(2026, 12, 3)), ("3/4/2026", dt.date(2026, 4, 3)), ("1.2.26", dt.date(2026, 2, 1)),
    ("2026-04-03", dt.date(2026, 4, 3)), ("1 May 2026", dt.date(2026, 5, 1)), ("9 Sept 2026", dt.date(2026, 9, 9)),
    ("29/02/2024", dt.date(2024, 2, 29)), ("01/01/2000", dt.date(2000, 1, 1))])
def test_the_day_comes_first_never_the_month(written, day):
    assert bill_date(f"Date: {written}", TODAY) == day


@pytest.mark.parametrize("text", [
    "2026-12-12T18:42:10", "12/12/2026T18:42", "12-12-2026-18:42", "12/12/202618:42", "12/12/2026.", "(12/12/2026)", "12/12/26|18:42"])
def test_a_time_or_a_mark_right_after_the_date_is_no_problem(text):
    assert bill_date(text, TODAY) == DAY


# --- which date ----------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("text", [
    "Bill Date: 12/12/2026\nPrint date: 14/12/2026", "Date: 14/12/2026\nInvoice Dt: 12/12/2026", "InvoiceDate:12/12/2026\nOrder Date: 10/12/2026",
    "10/12/2026\nDate: 12/12/2026", "Date: 12/12/2026\nPaid by card 14/12/2026", "Date: 12/12/2026 Ref 10/11/2026",
    "Bill Date\n12/12/2026\n14/12/2026", "Date\n\n12/12/2026\nOrder 10/12/2026", "Bill No  Date  Time\n4512  12/12/26  18:42\n01/12/26"])
def test_a_labelled_date_wins_and_a_bill_or_invoice_date_wins_over_any_other(text):
    assert bill_date(text, TODAY) == DAY


def test_the_same_date_printed_twice_is_clear():
    assert bill_date("12/12/2026\nMilk 2 L 120\n12-Dec-26 18:42", TODAY) == DAY


@pytest.mark.parametrize("text", [
    "12/12/2026\n10/12/2026", "Date: 12/12/2026\nDate: 10/12/2026", "Bill Date: 12/12/2026\nInvoice Date: 11/12/2026",
    "12/12/2026 to 14/12/2026"])
def test_two_different_dates_equally_likely_are_none(text):
    assert bill_date(text, TODAY) is None


@pytest.mark.parametrize("label", [
    "Exp", "EXP:", "Exp.", "Expiry", "Expiry Date:", "Expires on", "ExpDate", "Best before", "BEST BEFORE:", "Use by", "MFG", "Mfg Date:", "Mfd.",
    "PKD", "PKD:", "Packed on", "Pkg Date", "Due Date:", "Due", "DueDate", "Payment due by", "Delivery slot:", "Delivery Date:", "Delivered on",
    "Slot", "Valid till", "Valid upto", "Offer ends", "Exchange before", "Return by"])
def test_a_line_about_another_day_is_never_used(label):
    assert bill_date(f"{label} 12/12/2026", TODAY) is None
    assert bill_date(f"{label}\n12/12/2026", TODAY) is None  # the value on its own line, as OCR often gives it
    assert bill_date(f"{label} 01/12/2026\nDate: 12/12/2026", TODAY) == DAY


@pytest.mark.parametrize("text", [
    "Bill Date: 12/12/2026 Due Date: 13/12/2026",  # a line about a due date is never used
    "Invoice Date  Due Date\n12/12/2026\n13/12/2026", "Item  Pkd  Rate\nMilk  10/12/26  60\nBread 45",
    "Item  Exp  Rate\nBread 45\nMilk  14/12/26  60"])
def test_a_column_of_other_days_is_not_the_bills_date(text):
    assert bill_date(text, TODAY) is None


@pytest.mark.parametrize("line", ["EXPRESS MART", "FREE HOME DELIVERY 98450 12345", "FREE HOME DELIVERY", "Balance due 0.00",
                                  "NO EXCHANGE, NO RETURN", "Dates 250g 120", "PACKING CHARGES 5.00", "Delivery charges 30", "Packed Atta 5kg 250", "Balance due Rs. 50/-"])
def test_shop_words_that_only_look_like_another_day_spoil_nothing(line):
    assert bill_date(f"{line}\n12/12/2026 18:42", TODAY) == DAY


@pytest.mark.parametrize("text", [
    "Home Delivery Date: 13/12/2026", "Door delivery on 13/12/2026", "FREE DELIVERY 13/12/2026", "Delivery slot 7 AM - 9 AM\n13/12/2026",
    "Delivery slot 07:00 - 09:00\n13/12/2026", "Delivery slot 7-9\n13/12/2026", "Delivery between 7 and 9\n13/12/2026", "Home delivery slot\n13/12/2026"])
def test_the_day_of_a_delivery_is_never_used_whatever_stands_beside_it(text):
    assert bill_date(text, TODAY) is None
    assert bill_date(f"12/12/2026 18:42\n{text}", TODAY) == DAY


# --- impossible days ----------------------------------------------------------------------------------------------
@pytest.mark.parametrize("written", [
    "32/12/2026", "00/12/2026", "12/13/2026", "31/02/2026", "29/02/2026", "31 Nov 2026", "2026-13-12",
    "17/12/2026", "12/12/2027", "12/12/99", "31/12/1999", "12/12/1926", "12 Dec 2062"])
def test_an_impossible_future_or_very_old_date_is_none_and_no_other_date_is_guessed(written):
    assert bill_date(f"Date: {written}", TODAY) is None
    assert bill_date(f"Date: {written}\n12/12/2026", TODAY) is None


def test_tomorrow_is_allowed_because_india_is_ahead_of_the_server():
    assert bill_date("Date: 16/12/2026", TODAY) == dt.date(2026, 12, 16)


# --- things that are not dates ------------------------------------------------------------------------------------
@pytest.mark.parametrize("text", [
    "", "   \n\n", "Milk 2 L 120", "Tomato 12.12", "Total 12.12 26", "Rs.12.12.", "12,12,2026", "1,12,122.00",
    "Ph: 98450 12345", "Ph: 080-12-122026", "+91-12-12-2026", "98-45-012345", "GSTIN: 29ABCDE1234F1Z5",
    "Bill No: 12-12-26", "Invoice No. 12/12/2026", "Bill # 12/12/26", "INV-12-12-2026", "INV/12/12/26/001", "A-12/12/26", "2026-12-12-001",
    "INV-2026-12-12", "2025-26/1234", "12/12/2026/45", "112/12/2026", "12/12/20267", "12/12/202", "192.168.12.12", "12:12:2026",
    "12 Dec", "Dec 12", "Dec 2026", "12/12", "12 Dec 18:42", "Dec 12 18:42", "Date: 12 Dec 10 AM", "12 Dec 10pm", "12 Dec 11 a.m.", "12 Dec 120.00", "12/12-2026", "12 Marks 26",
    "Oil/12/2026", "IS MAY 2026", "ll/Il/OOOO", "Dec 12, 26"])
def test_numbers_and_half_dates_are_not_dates(text):
    assert bill_date(text, TODAY) is None


def test_a_bill_number_beside_the_date_does_not_hide_it():
    assert bill_date("Bill No: 4512 12/12/2026", TODAY) == DAY
    assert bill_date("BILL NO: 05-11-26  DATE: 12/12/2026", TODAY) == DAY


# --- letters read for digits --------------------------------------------------------------------------------------
@pytest.mark.parametrize("written", ["l2/12/2026", "12/l2/2O26", "I2-Dec-26", "12 Dec 2O26", "Dec l2, 2026", "2O26-12-l2"])
def test_letters_read_for_digits_are_repaired_inside_a_date(written):
    assert bill_date(f"Date: {written}", TODAY) == DAY


def test_a_part_with_no_digit_left_in_it_is_not_repaired():
    assert bill_date("Date: ll/12/2026", TODAY) is None


# --- speed and weight ---------------------------------------------------------------------------------------------
@pytest.mark.parametrize("piece", [
    " ", "1", "1/", "1/1/", "12/12/", "12/12/2026 ", "Date: ", "date", "Bill Date", "12 Dec ", "Dec ", "l", "O", ".", "-", "#", "no ", "No: 1",
    "best ", "exp ", "exp 12/12/2026 ", "delivery ", "due 1  ", "due deliver 1", "free home ", "bill     ", "\n", "Date\n", "12/12/2026\n", "₹", "É", "१२/१२/२०२६ "])
def test_a_hostile_text_is_never_slow(piece):
    text = (piece * 10_000)[:10_000]
    started = time.perf_counter()
    bill_date(text, TODAY)
    assert time.perf_counter() - started < 0.5


def test_it_loads_nothing_heavy():
    # /api/bills/parse uses it on 0.1 CPU: Pillow, which src/ocr.py loads, must not come with it
    src = Path(__file__).resolve().parent.parent / "src"
    code = "import sys, bill_date; print([m for m in ('PIL', 'pandas', 'ocr', 'pantry') if m in sys.modules])"
    assert subprocess.run([sys.executable, "-c", code], cwd=src, capture_output=True, text=True, check=True).stdout.strip() == "[]"
