"""The bill's date (src/bill_date.py, agent C) and how the API hands it on."""

import datetime as dt

import pytest
from api_support import WRITE, api_client, memory_store, sign_in

import api.bills as bills
from ocr import OcrResult
from test_api_bills import photo_body, encoded  # noqa: E402
from PIL import Image

TODAY = dt.date(2026, 12, 15)


@pytest.fixture
def ana(monkeypatch):
    monkeypatch.setattr("api.kitchen.server_today", lambda: TODAY)
    client = api_client(store=memory_store())
    sign_in(client, "ana@example.invalid", "Ana")
    return client


def test_pasted_text_gives_its_date(ana, monkeypatch):
    monkeypatch.setattr(bills, "bill_date", lambda text, today: dt.date(2026, 12, 12) if today == TODAY else None)
    assert ana.post("/api/bills/parse", json={"text": "Milk 2 L 120"}, headers=WRITE).json()["date"] == "2026-12-12"


def test_a_bill_with_no_date_says_so(ana):
    assert ana.post("/api/bills/parse", json={"text": "Milk 2 L 120"}, headers=WRITE).json()["date"] is None


@pytest.mark.parametrize("found, sent", [
    (dt.date(2026, 12, 12), "2026-12-12"), (None, None),
    (dt.date(2026, 12, 16), "2026-12-16"),  # India may already be in tomorrow
    (dt.date(2026, 12, 17), None), (dt.date(1999, 12, 31), None)])  # misread: a purchase could not be saved with it
def test_a_photo_gives_the_date_read_from_it_when_it_can_be_true(ana, monkeypatch, found, sent):
    monkeypatch.setattr(bills, "read_bill_image", lambda photo: OcrResult("Milk 2 L 120", 90.0, date=found))
    photo = encoded(Image.new("RGB", (60, 60), "white"), "JPEG")
    assert ana.post("/api/bills/read", json=photo_body(photo), headers=WRITE).json()["date"] == sent
