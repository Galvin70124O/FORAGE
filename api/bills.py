"""The bill reader (BUILD_PLAN 3.1): a bill photo, or its corrected text, in; rows for the person to review out.
Nothing is saved here: the person corrects the rows and saves them through POST /api/purchases.

Every upload is treated as hostile. The photo comes as base64 in a JSON body that the route reads itself, after
sign-in and the person's hourly budget are checked, with a byte cap that also stops a body sent without a length.
Its type comes from its bytes, src/ocr.py refuses too many pixels before decoding, and one reading runs at a time.
Each person has one upload in memory at a time. No WebP: Pillow sets aside its whole canvas just to open one, so
200 bytes could take 1 GB; the web app turns every photo into a small JPEG first.
The photo lives in memory only: Tesseract gets it on stdin, and neither it nor the text is written or logged.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import datetime as dt
import re
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from itertools import islice
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from api import kitchen
from api.bought import categories_of
from api.kitchen import Db, Strict, User
from bill_date import bill_date
from pantry import parse_bill

MAX_PHOTO_BYTES = 10 * 1024 * 1024  # ocr.MAX_BYTES: ocr loads Pillow, so it is imported on the first reading only
MAX_BODY_BYTES = (MAX_PHOTO_BYTES + 2) // 3 * 4 + 1024  # the largest photo in base64, and the JSON around it
MAX_TEXT_CHARS = 10_000  # a long bill is about 4000; parse_bill skips lines too long to be an item, so no text is slow
READS_PER_HOUR = 20  # per person, refused attempts included: each reading is up to 90 s of Render's 0.1 CPU
HOUR_S = 3600
UPLOAD_TIMEOUT_S = 60  # for the photo to arrive; the web app's is under 1 MB
PHOTO_TYPES = ("JPEG", "PNG")
MAX_JPEG_SCANS = 40  # real photos have 1 to 18, and each is worked out over the whole picture
MAX_JPEG_MARKERS = 2000  # real photos have under 40, and Pillow keeps what every one of them holds
JPEG_MARKER = re.compile(rb"\xff[\xc0-\xcf\xda-\xfe]")
FAILED = {"image_too_large": 413, "image_unreadable": 422, "ocr_too_slow": 422, "ocr_unavailable": 503}

router = APIRouter(prefix="/api/bills")


class BillImage(Strict):
    image: str  # base64 of the photo's bytes, nothing around it


class BillText(Strict):
    text: Annotated[str, Field(max_length=MAX_TEXT_CHARS)]


class BillRow(BaseModel):
    food: str
    quantity: float
    unit: str
    total_price: float
    category: str | None  # for the food's picture; None: not known


class BillRows(BaseModel):
    rows: list[BillRow]
    skipped: list[str]  # lines that are not an item with a price, shown so the person can add what is missing
    date: dt.date | None  # the bill's own date, for the person to check; None: no clear one, so the app offers today


class BillReading(BillRows):
    text: str  # the cleaned reading, for the person to correct and send to /parse
    warnings: list[str]  # ocr_low_confidence, with photo tips


@dataclass
class BillReader:
    """One per app (the API runs one worker): who has read how many bills lately, who is uploading, and whether a
    reading is running."""
    busy: threading.Lock = field(default_factory=threading.Lock)
    attempts: dict[int, deque] = field(default_factory=dict)
    uploading: set[int] = field(default_factory=set)

    def allow(self, user_id: int) -> bool:
        now = time.monotonic()
        recent = self.attempts.setdefault(user_id, deque())
        while recent and now - recent[0] > HOUR_S:
            recent.popleft()
        if len(recent) >= READS_PER_HOUR:
            return False
        recent.append(now)
        return True


def bill_reader(app) -> BillReader:
    if getattr(app.state, "bill_reader", None) is None:
        app.state.bill_reader = BillReader()
    return app.state.bill_reader


def read_bill_image(photo: bytes):
    from ocr import read_bill_image as read  # Pillow stays out of the API's start-up (cold start at 0.1 CPU)
    return read(photo)


def refuse(status: int, code: str) -> HTTPException:
    return HTTPException(status_code=status, detail=code)


def padded_jpeg(data: bytes) -> bool:
    """More scans or markers than any real photo has. The size and pixel limits don't see them, yet 10 MB of empty
    segments took 490 MB to open, and 400 scans in 158 KB held the reader for 15 s."""
    if not data.startswith(b"\xff\xd8"):
        return False  # in a PNG these bytes mean nothing
    markers = sum(1 for _ in islice(JPEG_MARKER.finditer(data), MAX_JPEG_MARKERS + 1))
    return data.count(b"\xff\xda") > MAX_JPEG_SCANS or markers > MAX_JPEG_MARKERS


async def uploaded_photo(request: Request) -> bytes:
    """The photo's bytes, read here rather than by FastAPI so nothing is read before sign-in, and never past the cap."""
    from ocr import image_format
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY_BYTES:
        raise refuse(413, "image_too_large")
    body = bytearray()
    try:
        async with asyncio.timeout(UPLOAD_TIMEOUT_S):  # a stalled upload would keep the person's one slot
            async for chunk in request.stream():
                body += chunk
                if len(body) > MAX_BODY_BYTES:
                    raise refuse(413, "image_too_large")
    except TimeoutError:
        raise refuse(408, "upload_too_slow") from None
    try:
        data = base64.b64decode(BillImage.model_validate_json(body).image, validate=True)
    except (ValidationError, binascii.Error, ValueError):
        raise refuse(422, "bad_image") from None
    if len(data) > MAX_PHOTO_BYTES:
        raise refuse(413, "image_too_large")
    if image_format(data) not in PHOTO_TYPES:
        raise refuse(415, "unsupported_image")
    if padded_jpeg(data):
        raise refuse(422, "image_unreadable")
    return data


def rows_for(text: str, stored, date: dt.date | None) -> BillRows:
    if date and kitchen.purchase_day_problem(date):
        date = None  # misread: a purchase could not be saved with it
    rows, skipped = parse_bill(text, list(stored["name"]))
    kinds = categories_of(rows["food"], stored)
    return BillRows(rows=[{**row, "category": kinds[row["food"]]} for row in rows.to_dict("records")],
                    skipped=[line.strip() for line in skipped], date=date)


@router.post("/read")
async def read_bill(request: Request, user: User, store: Db) -> BillReading:
    reader = bill_reader(request.app)
    if not reader.allow(user.user_id):
        raise refuse(429, "too_many_reads")
    if user.user_id in reader.uploading:  # each body waiting in memory is up to 14 MB
        raise refuse(429, "busy")
    reader.uploading.add(user.user_id)
    try:
        photo = await uploaded_photo(request)
        if not reader.busy.acquire(blocking=False):  # two readings at once would double the memory on a 512 MB server
            raise refuse(429, "busy")
        try:  # the thread is never abandoned: the lock is held until Tesseract has really finished
            result = await run_in_threadpool(read_bill_image, photo)
        finally:
            reader.busy.release()
        del photo
    finally:
        reader.uploading.discard(user.user_id)
    failed = next((warning for warning in result.warnings if warning in FAILED), None)
    if failed:
        raise refuse(FAILED[failed], failed)
    stored = await run_in_threadpool(store.foods, user.user_id)
    return BillReading(text=result.text, warnings=result.warnings, **rows_for(result.text, stored, result.date).model_dump())


@router.post("/parse")
def parse(body: BillText, user: User, store: Db) -> BillRows:
    return rows_for(body.text, store.foods(user.user_id), bill_date(body.text, kitchen.server_today()))
