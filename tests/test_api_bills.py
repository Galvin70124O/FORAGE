"""The bill reader's API (BUILD_PLAN 3.1): every upload is hostile. Sign-in comes before a byte is read, the type
comes from the bytes, the size and pixels are capped, one read runs at a time, each person has a budget, and nothing
is written to disk or to the logs. Nothing is saved here: the person reviews the rows first."""

import asyncio
import base64
import builtins
import io
import json
import logging
import os
import random
import shutil
import tempfile
import time
from pathlib import Path

import httpx
import pytest
from api_support import ORIGIN, WRITE, api_client, memory_store, sign_in
from PIL import Image

import api.bills as bills
from ocr import MAX_BYTES, MAX_PIXELS, OcrResult, read_bill_image

FIXTURES = sorted((Path(__file__).resolve().parent / "fixtures" / "bills").iterdir())
PLAIN = next(path for path in FIXTURES if path.name == "plain.jpg")
needs_tesseract = pytest.mark.skipif(shutil.which("tesseract") is None and not os.environ.get("TESSERACT_CMD"),
                                     reason="Tesseract is not installed")


def encoded(image: Image.Image, kind: str, **options) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, kind, **options)
    return buffer.getvalue()


def photo_body(data: bytes) -> dict:
    return {"image": base64.b64encode(data).decode()}


@pytest.fixture
def ana():
    client = api_client()
    sign_in(client, "ana@example.invalid", "Ana")
    return client


@pytest.fixture
def stub_reader(monkeypatch):
    """Tesseract replaced by a fixed reading, for tests about the route rather than the OCR."""
    def read(data: bytes) -> OcrResult:
        return OcrResult("Milk 2 L 120\nClub 7 45", 91.0, [])
    monkeypatch.setattr(bills, "read_bill_image", read)


TINY_JPEG = encoded(Image.new("RGB", (60, 80), "white"), "JPEG")


# --- who may call it ------------------------------------------------------------------

def test_signed_out_is_401_before_the_body_is_read():
    client = api_client()
    huge = {"image": "A" * (20 * 2**20)}  # far over the cap: a 413 here would mean the body was read first
    response = client.post("/api/bills/read", json=huge, headers=WRITE)
    assert response.status_code == 401


@pytest.mark.parametrize("path, body", [("/api/bills/read", photo_body(TINY_JPEG)), ("/api/bills/parse", {"text": "Milk 2 L 120"})])
def test_without_the_x_forage_header_it_is_refused(ana, path, body):
    response = ana.post(path, json=body)
    assert response.status_code == 403 and response.json() == {"detail": "missing_x_forage"}


# --- what it accepts -----------------------------------------------------------------

def test_the_route_and_the_reader_have_the_same_byte_limit():
    assert bills.MAX_PHOTO_BYTES == MAX_BYTES


def test_a_photo_over_the_byte_limit_is_413(ana, stub_reader):
    response = ana.post("/api/bills/read", json=photo_body(b"\xff\xd8\xff" + b"\0" * (MAX_BYTES + 1)), headers=WRITE)
    assert response.status_code == 413 and response.json() == {"detail": "image_too_large"}


def test_an_eleven_mb_photo_is_413(ana, stub_reader):
    response = ana.post("/api/bills/read", json=photo_body(b"\xff\xd8\xff" + os.urandom(11 * 2**20)), headers=WRITE)
    assert response.status_code == 413 and response.json() == {"detail": "image_too_large"}


def test_a_streamed_body_with_no_length_is_cut_off_at_the_cap(ana, stub_reader):
    def chunks():
        for _ in range(20):
            yield b"A" * 2**20  # 20 MB in all, more than any photo the reader takes
    response = ana.post("/api/bills/read", content=chunks(), headers={**WRITE, "Content-Type": "application/json"})
    assert response.status_code == 413 and response.json() == {"detail": "image_too_large"}


@pytest.mark.parametrize("kind", ["GIF", "BMP", "TIFF", "WEBP"])
def test_another_picture_type_is_415_whatever_it_claims_to_be(ana, stub_reader, kind):
    response = ana.post("/api/bills/read", json=photo_body(encoded(Image.new("RGB", (60, 80)), kind)), headers=WRITE)
    assert response.status_code == 415 and response.json() == {"detail": "unsupported_image"}


def test_a_webp_is_refused_before_pillow_opens_it(ana, monkeypatch):
    # 200 bytes that claim a 12000 x 12000 canvas: opening it alone set aside 1.1 GB, before its size could be checked
    small = [Image.new("RGB", (64, 64), colour) for colour in ("white", "red")]
    data = bytearray(encoded(small[0], "WEBP", save_all=True, append_images=small[1:]))
    assert data[12:16] == b"VP8X"
    data[24:30] = (12000 - 1).to_bytes(3, "little") * 2  # the canvas width and height in the header
    monkeypatch.setattr(Image, "open", lambda *args, **kwargs: pytest.fail("Pillow opened a WebP"))
    response = ana.post("/api/bills/read", json=photo_body(bytes(data)), headers=WRITE)
    assert response.status_code == 415 and response.json() == {"detail": "unsupported_image"}


@pytest.mark.parametrize("data", [b"<script>alert(1)</script>", b"%PDF-1.7 not a photo", b"%!PS-Adobe-3.0 EPSF-3.0", b""])
def test_bytes_that_are_not_a_photo_are_415(ana, stub_reader, data):
    response = ana.post("/api/bills/read", json=photo_body(data), headers=WRITE)
    assert response.status_code == 415 and response.json() == {"detail": "unsupported_image"}


@pytest.mark.parametrize("body", [{"image": "not base64!"}, {"image": "data:image/jpeg;base64," + base64.b64encode(TINY_JPEG).decode()},
                                  {"image": 12}, {}, {"image": base64.b64encode(TINY_JPEG).decode(), "name": "bill.jpg"}])
def test_a_body_that_is_not_one_base64_photo_is_422(ana, stub_reader, body):
    response = ana.post("/api/bills/read", json=body, headers=WRITE)
    assert response.status_code == 422 and response.json() == {"detail": "bad_image"}


def test_a_body_that_is_not_json_is_422(ana, stub_reader):
    response = ana.post("/api/bills/read", content=b"{not json", headers={**WRITE, "Content-Type": "application/json"})
    assert response.status_code == 422 and response.json() == {"detail": "bad_image"}


def test_a_corrupt_jpeg_is_422_unreadable(ana):
    response = ana.post("/api/bills/read", json=photo_body(b"\xff\xd8\xff\xe0" + b"garbage" * 100), headers=WRITE)
    assert response.status_code == 422 and response.json() == {"detail": "image_unreadable"}


def test_more_pixels_than_the_limit_is_413_before_decoding(ana):
    side = int(MAX_PIXELS ** 0.5) + 1
    response = ana.post("/api/bills/read", json=photo_body(encoded(Image.new("1", (side, side)), "PNG")), headers=WRITE)
    assert response.status_code == 413 and response.json() == {"detail": "image_too_large"}


def progressive_with(scans: int) -> bytes:
    """A small progressive JPEG whose last scan is repeated until it has this many."""
    data = encoded(Image.effect_noise((60, 80), 60), "JPEG", progressive=True)
    last = data[data.rindex(b"\xff\xda"):-2]
    return data[:-2] + last * (scans - data.count(b"\xff\xda")) + data[-2:]


@pytest.mark.parametrize("data", [TINY_JPEG[:2] + b"\xff\xef\x00\x02" * 100_000 + TINY_JPEG[2:], progressive_with(300)],
                         ids=["100,000 empty segments", "300 scans"])
def test_a_jpeg_padded_to_cost_memory_or_time_is_422_before_pillow_opens_it(ana, monkeypatch, data):
    # a 10 MB file of empty segments took 490 MB; a 158 KB one of 400 scans held the only reading for 15 s
    monkeypatch.setattr(Image, "open", lambda *args, **kwargs: pytest.fail("Pillow opened it"))
    response = ana.post("/api/bills/read", json=photo_body(data), headers=WRITE)
    assert response.status_code == 422 and response.json() == {"detail": "image_unreadable"}


@pytest.mark.parametrize("options", [{"quality": 95}, {"quality": 92, "progressive": True}])
def test_a_real_large_jpeg_is_not_taken_for_a_padded_one(ana, stub_reader, options):
    photo = Image.effect_noise((3000, 2000), 60).convert("CMYK")  # four colours: the most scans an encoder writes
    assert ana.post("/api/bills/read", json=photo_body(encoded(photo, "JPEG", **options)), headers=WRITE).status_code == 200


@pytest.mark.parametrize("warning, status", [("ocr_too_slow", 422), ("ocr_unavailable", 503)])
def test_a_reading_that_failed_says_why(ana, monkeypatch, warning, status):
    monkeypatch.setattr(bills, "read_bill_image", lambda data: OcrResult("", warnings=[warning]))
    response = ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE)
    assert response.status_code == status and response.json() == {"detail": warning}


# --- what it gives back -----------------------------------------------------------------

def test_a_reading_comes_back_as_text_and_rows_to_review_and_nothing_is_saved(ana, stub_reader):
    response = ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE)
    assert response.status_code == 200
    assert response.json() == {
        "text": "Milk 2 L 120\nClub 7 45", "warnings": [], "skipped": [], "date": None,
        "rows": [{"food": "Milk", "quantity": 2.0, "unit": "L", "total_price": 120.0, "category": "Dairy"},
                 {"food": "Club", "quantity": 7.0, "unit": "unit", "total_price": 45.0, "category": None}]}
    assert ana.get("/api/purchases").json() == [] and ana.get("/api/foods").json() == []


def test_low_confidence_still_gives_the_reading_with_its_warning(ana, monkeypatch):
    monkeypatch.setattr(bills, "read_bill_image", lambda data: OcrResult("Milk 2 L 120", 40.0, ["ocr_low_confidence"]))
    response = ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE)
    assert response.status_code == 200 and response.json()["warnings"] == ["ocr_low_confidence"]


def test_parse_turns_corrected_text_into_rows_and_lists_the_lines_it_could_not_read(ana):
    response = ana.post("/api/bills/parse", json={"text": "Milk 2 L 120\nThank you\n\nEggs x12 84"}, headers=WRITE)
    assert response.status_code == 200
    assert response.json() == {"skipped": ["Thank you"], "date": None, "rows": [
        {"food": "Milk", "quantity": 2.0, "unit": "L", "total_price": 120.0, "category": "Dairy"},
        {"food": "Eggs", "quantity": 12.0, "unit": "piece", "total_price": 84.0, "category": "Eggs"}]}


def test_a_bill_row_carries_the_type_the_person_stored_for_that_food(ana):
    bought = {"date": time.strftime("%Y-%m-%d"), "food": "Murukku", "quantity": 1, "unit": "pack", "category": "Snacks"}
    assert ana.post("/api/purchases", json=bought, headers=WRITE).status_code == 201
    rows = ana.post("/api/bills/parse", json={"text": "Murukku 1 pack 40"}, headers=WRITE).json()["rows"]
    assert [(row["food"], row["category"]) for row in rows] == [("Murukku", "Snacks")]


@pytest.mark.parametrize("body", [{"text": "x" * (bills.MAX_TEXT_CHARS + 1)}, {"text": None}, {"text": "a", "user_id": 2}])
def test_parse_refuses_text_it_should_not_take(ana, body):
    assert ana.post("/api/bills/parse", json=body, headers=WRITE).status_code == 422


@needs_tesseract
@pytest.mark.parametrize("fixture", FIXTURES, ids=[path.name for path in FIXTURES])
def test_the_fixtures_read_through_the_api_exactly_as_read_bill_image_reads_them(ana, fixture):
    data = fixture.read_bytes()
    response = ana.post("/api/bills/read", json=photo_body(data), headers=WRITE)
    assert response.status_code == 200 and response.json()["text"] == read_bill_image(data).text


# --- each person's own foods -------------------------------------------------------------

def test_the_rows_use_the_readers_own_foods_and_nobody_elses(stub_reader):
    # 'Club 7' is one of Ana's foods, so 'Club 7 45' is one Club 7 for her; Ben has no such food: Club x 7
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, "ana@example.invalid", "Ana")
    sign_in(ben, "ben@example.invalid", "Ben")
    assert ana.post("/api/purchases", json={"date": "2026-12-01", "food": "Club 7", "quantity": 1}, headers=WRITE).status_code == 201
    for path, body in (("/api/bills/parse", {"text": "Club 7 45"}), ("/api/bills/read", photo_body(TINY_JPEG))):
        anas = [row for row in ana.post(path, json=body, headers=WRITE).json()["rows"] if row["total_price"] == 45]
        bens = [row for row in ben.post(path, json=body, headers=WRITE).json()["rows"] if row["total_price"] == 45]
        assert (anas[0]["food"], anas[0]["quantity"]) == ("Club 7", 1.0), path
        assert (bens[0]["food"], bens[0]["quantity"]) == ("Club", 7.0), path
    assert ben.get("/api/foods").json() == [] and len(ana.get("/api/purchases").json()) == 1


# --- limits ------------------------------------------------------------------------------

def test_each_person_has_an_hourly_budget_that_counts_refused_attempts_too(stub_reader, monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(bills.time, "monotonic", lambda: now[0])
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, "ana@example.invalid", "Ana")
    sign_in(ben, "ben@example.invalid", "Ben")
    for _ in range(bills.READS_PER_HOUR):
        assert ana.post("/api/bills/read", json={"image": "?"}, headers=WRITE).status_code == 422
    response = ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE)
    assert response.status_code == 429 and response.json() == {"detail": "too_many_reads"}
    assert ben.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE).status_code == 200  # Ana's budget only
    now[0] += 3601  # an hour later the budget is back
    assert ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE).status_code == 200


def test_while_one_bill_is_being_read_another_is_turned_away_at_once(ana, stub_reader):
    reader = bills.bill_reader(ana.app)
    assert reader.busy.acquire(blocking=False)  # as if another reading were running
    try:
        response = ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE)
        assert response.status_code == 429 and response.json() == {"detail": "busy"}
    finally:
        reader.busy.release()
    assert ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE).status_code == 200


def test_a_person_uploads_one_photo_at_a_time_and_blocks_nobody_else(stub_reader):
    # a body waits in memory (14 MB) until it has all arrived: twenty slow uploads side by side would fill the server
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, "ana@example.invalid", "Ana")
    sign_in(ben, "ben@example.invalid", "Ben")
    body = json.dumps(photo_body(TINY_JPEG)).encode()
    headers = {**WRITE, "Content-Type": "application/json"}

    async def race() -> tuple[int, dict, int, int]:
        half_sent, rest = asyncio.Event(), asyncio.Event()

        async def slowly():
            yield body[:20]
            half_sent.set()
            await rest.wait()
            yield body[20:]

        async def read(person, content) -> httpx.Response:
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=ana.app), base_url=ORIGIN) as client:
                client.cookies.set("forage_session", person.cookies.get("forage_session"))
                return await client.post("/api/bills/read", content=content, headers=headers)
        first = asyncio.create_task(read(ana, slowly()))
        await half_sent.wait()
        second, bens = await read(ana, body), await read(ben, body)
        rest.set()
        return second.status_code, second.json(), bens.status_code, (await first).status_code
    assert asyncio.run(race()) == (429, {"detail": "busy"}, 200, 200)
    assert ana.post("/api/bills/read", json=photo_body(b"no photo"), headers=WRITE).status_code == 415
    assert ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE).status_code == 200  # free after a refusal


def test_an_upload_that_stops_arriving_is_408_and_frees_the_persons_slot(ana, stub_reader, monkeypatch):
    monkeypatch.setattr(bills, "UPLOAD_TIMEOUT_S", 0.2)

    async def stalled() -> httpx.Response:
        async def half():
            yield b'{"image": "'
            await asyncio.sleep(30)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=ana.app), base_url=ORIGIN) as client:
            client.cookies.set("forage_session", ana.cookies.get("forage_session"))
            sending = client.post("/api/bills/read", content=half(), headers={**WRITE, "Content-Type": "application/json"})
            return await asyncio.wait_for(sending, 5)
    response = asyncio.run(stalled())
    assert response.status_code == 408 and response.json() == {"detail": "upload_too_slow"}
    assert ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE).status_code == 200


def test_the_reader_is_free_again_after_a_reading_fails(ana, monkeypatch):
    def broken(data):
        raise RuntimeError("bug")
    monkeypatch.setattr(bills, "read_bill_image", broken)
    assert ana.post("/api/bills/read", json=photo_body(TINY_JPEG), headers=WRITE).status_code == 500
    assert bills.bill_reader(ana.app).busy.acquire(blocking=False)


# --- nothing kept ------------------------------------------------------------------------

@needs_tesseract
def test_nothing_is_written_to_disk_and_nothing_reaches_the_logs(ana, monkeypatch, caplog):
    # the same light grain every run: on heavy random grain Tesseract's orientation check is a guess (3 of 24 upside down)
    grain = random.Random(0).randbytes(2000 * 2700).translate(bytes(100 + level * 60 // 255 for level in range(256)))
    photo = Image.frombytes("L", (2000, 2700), grain).convert("RGB")
    photo.paste(Image.open(PLAIN).convert("RGB").resize((1440, 1616)), (280, 500))
    data = encoded(photo, "JPEG", quality=95)
    assert len(data) > 2**20  # over the size Starlette would spool a form upload to a temp file

    def refuse(*args, **kwargs):
        raise AssertionError("the bill reader tried to write a file")
    real_open = builtins.open

    def open_for_reading_only(file, mode="r", *args, **kwargs):
        if any(flag in mode for flag in "wax+"):
            raise AssertionError(f"the bill reader tried to write {file}")
        return real_open(file, mode, *args, **kwargs)
    for name in ("mkstemp", "mkdtemp", "TemporaryFile", "NamedTemporaryFile", "SpooledTemporaryFile"):
        monkeypatch.setattr(tempfile, name, refuse)
    monkeypatch.setattr(builtins, "open", open_for_reading_only)
    caplog.set_level(logging.DEBUG)
    response = ana.post("/api/bills/read", json=photo_body(data), headers=WRITE)
    assert response.status_code == 200 and "tomato" in response.json()["text"].lower()
    logged = caplog.text.lower()
    assert "tomato" not in logged and base64.b64encode(data[:300]).decode()[:40].lower() not in logged
