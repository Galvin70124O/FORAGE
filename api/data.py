"""My data's files (BUILD_PLAN 2.9): CSV export, CSV import that skips what is already there, and the restore behind
the Undo bar. Editing and deleting single rows use the routes in api/kitchen.py.

Every route works on the signed-in person's rows only; no route takes a user id from the client."""

from __future__ import annotations

import datetime as dt
import io
from typing import Annotated, Literal

import pandas as pd
from fastapi import APIRouter, HTTPException, Response
from pydantic import Field

from api.kitchen import Amount, Bought, Db, Label, Name, Price, ShelfLife, Strict, Unit, User
from pantry import read_import

MAX_CSV_CHARS = 2_000_000
MAX_IMPORT_ROWS = 5000
MAX_RESTORE_ROWS = 500  # one Undo is a few rows: a delete of every purchase is refused (and answers 422)
SAMPLE_ROWS = 8

router = APIRouter(prefix="/api/data")


class ImportBody(Strict):
    csv: Annotated[str, Field(max_length=MAX_CSV_CHARS)]
    commit: bool = False  # false: only report what the file holds


class ImportReport(Strict):
    kind: Literal["purchases", "checks"]
    valid: int
    duplicates: int
    missing: int
    invalid: int
    unified: int
    sample: list[dict]
    added: int | None = None
    skipped: int | None = None


class RestoreRow(Strict):
    """A row as GET /api/purchases or /api/checks gave it (id and category are accepted and not needed)."""
    id: int | None = None
    date: dt.date
    food: Name
    category: Label | None = None
    unit: Unit | None = None
    shelf_life_days: ShelfLife | None = None
    quantity: Bought | None = None
    total_price: Price | None = None
    remaining: Amount | None = None
    wasted: Amount | None = None


class RestoreBody(Strict):
    kind: Literal["purchases", "checks"]
    rows: Annotated[list[RestoreRow], Field(max_length=MAX_RESTORE_ROWS)]


FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")  # what makes a spreadsheet read a cell as a formula


def defused(value):
    """A text cell a spreadsheet would run as a formula gets a leading quote, so a food named =HYPERLINK(...) is shown, not run."""
    return "'" + value if isinstance(value, str) and value.startswith(FORMULA_STARTS) else value


def csv_download(frame: pd.DataFrame, name: str) -> Response:
    frame = frame.assign(date=frame["date"].dt.strftime("%Y-%m-%d")).map(defused)
    return Response(frame.to_csv(index=False), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/purchases.csv")
def export_purchases(user: User, store: Db) -> Response:
    return csv_download(store.purchases(user.user_id).drop(columns="id"), "forage_purchases.csv")


@router.get("/checks.csv")
def export_checks(user: User, store: Db) -> Response:
    return csv_download(store.checks(user.user_id)[["date", "food", "remaining", "wasted"]], "forage_pantry_checks.csv")


def read_csv(text: str) -> pd.DataFrame:
    try:
        raw = pd.read_csv(io.StringIO(text), nrows=MAX_IMPORT_ROWS + 1)
    except Exception:  # pandas raises several types for an empty or ragged file; the person only needs to know it failed
        raise HTTPException(status_code=422, detail="unreadable_file") from None
    if len(raw) > MAX_IMPORT_ROWS:
        raise HTTPException(status_code=422, detail="too_many_rows")
    return raw


@router.post("/import")
def import_file(body: ImportBody, user: User, store: Db) -> ImportReport:
    kind, rows, report = read_import(read_csv(body.csv))
    if kind is None:
        raise HTTPException(status_code=422, detail="unrecognised_file")
    sample = rows.head(SAMPLE_ROWS).assign(date=rows["date"].head(SAMPLE_ROWS).dt.strftime("%Y-%m-%d"))
    result = ImportReport(kind=kind, valid=len(rows), duplicates=report["duplicates"],
                          missing=report["missing_date_or_food"], invalid=report["invalid_numbers"],
                          unified=report["names_unified"],
                          sample=sample.astype(object).where(sample.notna(), None).to_dict("records"))
    if body.commit:
        add = store.import_checks if kind == "checks" else store.import_purchases
        result.added, result.skipped = add(user.user_id, rows)
    return result


@router.post("/restore")
def restore(body: RestoreBody, user: User, store: Db) -> dict:
    """Put back rows the person just deleted. A purchase needs a quantity and a check needs a remaining amount."""
    needed = "quantity" if body.kind == "purchases" else "remaining"
    rows = [row.model_dump(mode="json") for row in body.rows]
    if any(row[needed] is None for row in rows):
        raise HTTPException(status_code=422, detail="bad_rows")
    return {"restored": store.restore(user.user_id, body.kind, rows)}
