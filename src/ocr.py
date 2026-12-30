"""Shopping-bill photo -> bill text for parse_bill. Tesseract run as a program; the image stays in memory.

The image goes to Tesseract on stdin and the text comes back on stdout, so neither touches the disk
(pytesseract writes both to temp files, which is why it is not used). Nothing here logs the text.
"""

from __future__ import annotations

import datetime as dt
import io
import os
import re
import shutil
import subprocess
import time
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageFilter, ImageOps

from bill_date import bill_date
from pantry import UNIT_ALIASES, parse_bill

MAX_BYTES = 10 * 1024 * 1024
MAX_SIDE = 6000
MAX_PIXELS = 6000 * 4000  # checked from the header, before a pixel is decoded
MAX_PIXELS_UNSCALED = 8_000_000  # PNG and WebP: no decoding at a reduced size, and up to 18 bytes a pixel while decoding
ALLOWED_FORMATS = ("JPEG", "PNG", "WEBP")  # Pillow tries no other decoder (EPS, for one, hands the file to Ghostscript)
TARGET_SIDE = 1800  # small photos are upscaled to about this on the long side
MAX_WORK_SIDE = 3000  # larger photos are scaled down first: Tesseract's time and memory grow with the pixels
LOW_CONFIDENCE = 60  # mean Tesseract word confidence (0-100) below which the user gets photo tips
READ_TIMEOUT_S = 90  # one deadline for all three Tesseract runs: under Vercel's 120 s, with time for the upload
WINDOWS_DEFAULT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")


@dataclass(frozen=True)
class OcrResult:
    text: str
    confidence: float = 0.0
    warnings: list[str] = field(default_factory=list)  # i18n keys: image_too_large, image_unreadable, ...
    date: dt.date | None = None  # the bill's own date, read before clean_ocr_text drops that line; None: not clear


def tesseract_command() -> str:
    """TESSERACT_CMD if set, else tesseract on PATH, else the Windows installer's default folder."""
    if os.environ.get("TESSERACT_CMD"):
        return os.environ["TESSERACT_CMD"]
    return shutil.which("tesseract") or (str(WINDOWS_DEFAULT) if WINDOWS_DEFAULT.exists() else "tesseract")


@lru_cache(maxsize=1)
def available() -> bool:
    try:
        return subprocess.run([tesseract_command(), "--version"], capture_output=True, timeout=10, check=False).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


# --- text clean-up ------------------------------------------------------------------
_NOISE = re.compile(
    r"\bgstin\b|\bgst\s*no\b|\b(?:invoice|bill)\s*(?:no|number|#)|\bdate\b|\btime\b"
    r"|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d{1,2}:\d{2}\b"
    r"|\bsub\s*total\b|\btotal\b|\b[cs]gst\b|\bround\s*off\b|\bcash\b|\bchange\b|\bup[il1|\]!](?![a-z])|\bthank\s*you\b"
    r"|\b(?:ph|phone|tel|mob|mobile)\b|(?:\+91[\s-]?)?\b\d{5}\s?\d{5}\b", re.IGNORECASE)
_RUPEES = re.compile(r"(?:\b(?:rs\.?|inr)|₹)\s*(?=\d)", re.IGNORECASE)
_UNITS = "|".join(sorted(UNIT_ALIASES, key=len, reverse=True))
# a whole word that is a number with OCR letter swaps, optionally ₹ before and a unit after: '4O.OO', 'S00g', '₹l20'
_NUMBER_WORD = re.compile(r"(?<!\S)(₹?)([\dOoIlS.]*\d[\dOoIlS.]*?)(" + _UNITS + r")?(?!\S)", re.IGNORECASE)
_SWAPS = str.maketrans("OoIlS", "00115")
# a pack size read with no digit left in it: 'SOOML' (500ML), 'lOOG' (100G); 3+ letters so 'OIL' stays
_LETTER_PACK = re.compile(r"(?<!\S)([OoIlS]{3,})((?i:ml|g|gm|gms|kg))(?!\S)")
_BARE_PRICE = re.compile(r"^₹?\d+(?:\.\d{1,2})?$")
_ENDS_IN_NUMBER = re.compile(r"\d+(?:\.\d{1,2})?$")


def _fix_number(match: re.Match) -> str:
    return match.group(1) + match.group(2).translate(_SWAPS) + (match.group(3) or "")


def clean_ocr_text(text: str) -> str:
    """Bill text as OCR reads it -> one item per line for parse_bill.

    Drops header/footer lines (GSTIN, bill number, date, totals, taxes, payment, thanks, phone numbers) and
    lines with no letters or digits; writes Rs / Rs. / INR / ₹ as ₹; fixes O/l/I/S read for 0/1/5 inside
    numbers only; joins a price that wrapped onto its own line back onto the item above.
    """
    lines: list[str] = []
    for raw in str(text).splitlines():
        line = re.sub(r"\s+", " ", raw).strip()
        if not re.search(r"[^\W_]", line) or _NOISE.search(line):
            continue
        line = _NUMBER_WORD.sub(_fix_number, _RUPEES.sub("₹", line))
        line = _LETTER_PACK.sub(lambda m: m.group(1).translate(_SWAPS) + m.group(2), line)
        if lines and _BARE_PRICE.match(line) and not _ENDS_IN_NUMBER.search(lines[-1]):
            lines[-1] = f"{lines[-1]} {line}"
        else:
            lines.append(line)
    return "\n".join(lines)


# --- image -> text ------------------------------------------------------------------
def image_format(data: bytes) -> str | None:
    """JPEG, PNG or WEBP from the file's first bytes (never its name or the type the browser claims); else None."""
    if data.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WEBP"
    return None


def _otsu(image: Image.Image) -> Image.Image:
    """Black text on white at the threshold that best separates the two grey levels (Otsu's method)."""
    histogram, total = image.histogram(), image.width * image.height
    weighted_sum = sum(i * count for i, count in enumerate(histogram))
    best, threshold, below, below_sum = -1.0, 128, 0, 0.0
    for level, count in enumerate(histogram):
        below, below_sum = below + count, below_sum + level * count
        above = total - below
        if not below or not above:
            continue
        spread = below * above * (below_sum / below - (weighted_sum - below_sum) / above) ** 2
        if spread > best:
            best, threshold = spread, level
    return image.point(lambda p: 255 if p > threshold else 0)


def too_many_pixels(image: Image.Image) -> bool:
    """From the header alone: is this picture bigger than the reader has memory for?"""
    limit = MAX_PIXELS_UNSCALED if image.format in ("PNG", "WEBP") else MAX_PIXELS  # an iPhone JPEG can open as "MPO"
    return max(image.size) > MAX_SIDE or image.width * image.height > limit


def _prepare(image: Image.Image) -> Image.Image:
    scale = min(1.0, MAX_WORK_SIDE / max(image.size))
    image.draft("L", (round(image.width * scale), round(image.height * scale)))  # JPEG: grey only, at 1/2 to 1/8 size
    image.thumbnail((MAX_WORK_SIDE, MAX_WORK_SIDE))  # in place, and only ever shrinks
    ImageOps.exif_transpose(image, in_place=True)
    image = image.convert("L")
    long_side = max(image.size)
    if long_side < TARGET_SIDE:
        scale = TARGET_SIDE / long_side
        image = image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.LANCZOS)
    image = ImageOps.autocontrast(image, cutoff=1).filter(ImageFilter.UnsharpMask(radius=2, percent=80))
    return _otsu(image)


def _tesseract(png: bytes, *args: str, deadline: float) -> str:
    done = subprocess.run([tesseract_command(), "stdin", "stdout", *args], input=png,
                          capture_output=True, timeout=max(0.1, deadline - time.monotonic()), check=True)
    return done.stdout.decode("utf-8", errors="replace")


def _png(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


def _upright(image: Image.Image, deadline: float) -> Image.Image:
    """Turn a sideways or upside-down photo upright with Tesseract's orientation check; unchanged if it can't tell."""
    try:
        osd = _tesseract(_png(image), "-l", "osd", "--psm", "0", "-c", "min_characters_to_try=5", deadline=deadline)
    except (OSError, subprocess.SubprocessError):
        return image
    found = re.search(r"Rotate:\s*(\d+)", osd)
    angle = int(found.group(1)) if found else 0
    return image.rotate(-angle, expand=True, fillcolor=255) if angle else image


def _read(png: bytes, psm: str, deadline: float) -> tuple[str, float]:
    """Text (one OCR line per line) and mean word confidence from Tesseract's TSV output."""
    lines: dict[tuple[str, str, str], list[str]] = {}
    confidences = []
    for row in _tesseract(png, "-l", "eng", "--psm", psm, "tsv", deadline=deadline).splitlines()[1:]:
        cells = row.split("\t")
        if len(cells) < 12 or cells[0] != "5" or not cells[11].strip() or float(cells[10]) < 0:
            continue
        lines.setdefault((cells[2], cells[3], cells[4]), []).append(cells[11].strip())
        confidences.append(float(cells[10]))
    text = "\n".join(" ".join(words) for words in lines.values())
    return text, sum(confidences) / len(confidences) if confidences else 0.0


def read_bill_image(image_bytes: bytes) -> OcrResult:
    """A bill photo -> cleaned bill text, never an exception.

    At most 10 MB and 6000 px a side; 24 MP for a JPG, 8 MP for a PNG or WebP, which can't be decoded smaller.

    Runs Tesseract with --psm 6 (one block) and --psm 4 (one column) and keeps the reading with more lines
    parse_bill accepts. The bill's date may come from either; if they disagree there is none.
    Warnings: image_too_large, image_unreadable, ocr_too_slow, ocr_unavailable, ocr_low_confidence.
    """
    if len(image_bytes) > MAX_BYTES:
        return OcrResult("", warnings=["image_too_large"])
    deadline = time.monotonic() + READ_TIMEOUT_S
    try:
        image = Image.open(io.BytesIO(image_bytes), formats=ALLOWED_FORMATS)  # reads the header only
        if too_many_pixels(image):
            return OcrResult("", warnings=["image_too_large"])
        image = _upright(_prepare(image), deadline)
    except Exception:  # a broken photo makes Pillow raise many types: SyntaxError and ZeroDivisionError among them
        return OcrResult("", warnings=["image_unreadable"])
    png = _png(image)
    best = ("", 0.0, -1)
    dates = set()
    try:
        for psm in ("6", "4"):
            raw, confidence = _read(png, psm, deadline)
            dates.add(bill_date(raw, dt.date.today()))  # from the raw text: the clean-up drops the date line
            text = clean_ocr_text(raw)
            found = len(parse_bill(text)[0])
            if found > best[2]:
                best = (text, confidence, found)
    except subprocess.TimeoutExpired:
        return OcrResult("", warnings=["ocr_too_slow"])
    except (OSError, ValueError, subprocess.SubprocessError):  # ValueError: TSV Tesseract did not write as expected
        return OcrResult("", warnings=["ocr_unavailable"])
    text, confidence, _ = best
    dates.discard(None)
    return OcrResult(text, round(confidence, 1), [] if confidence >= LOW_CONFIDENCE else ["ocr_low_confidence"],
                     date=dates.pop() if len(dates) == 1 else None)
