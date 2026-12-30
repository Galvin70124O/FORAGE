"""The kitchen's rows: purchases, pantry checks and foods (docs/ARCHITECTURE.md §4).

Every route works on the signed-in person's rows only: user_id comes from current_user (the signed session) and
the Store filters every query by it, so another person's id gives 404. No route accepts a user id from the client.
"""

from __future__ import annotations

import datetime as dt
import threading
from typing import Annotated

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from api.auth import CurrentUser, current_user
from api.db import get_store
from store import NotFound, Store

MAX_ROW_ID = 2_147_483_647  # Postgres integer: a larger id cannot exist, and would make the query fail
MAX_AMOUNT = 100_000  # kg, L or pieces in one row
MAX_PRICE = 10_000_000  # rupees in one row
MAX_SHELF_LIFE_DAYS = 3650
MAX_ROW_NAMES = 1000  # named rows remembered, everyone's together: a repeat comes minutes after the first, not days
TODAY_SLACK_DAYS = 2  # the phone's date may differ from the server's (India is ahead of UTC) but not by more
EARLIEST_DAY = dt.date(2000, 1, 1)  # before this a date is a typing slip, and pandas can't hold the oldest ones
FUTURE_SLACK_DAYS = 1  # a purchase may be dated up to tomorrow: India is up to a day ahead of the server's UTC date

User = Annotated[CurrentUser, Depends(current_user)]
Db = Annotated[Store, Depends(get_store)]
RowId = Annotated[int, Path(ge=1, le=MAX_ROW_ID)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
Unit = Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)]
Amount = Annotated[float, Field(ge=0, le=MAX_AMOUNT)]
Bought = Annotated[float, Field(gt=0, le=MAX_AMOUNT)]
Price = Annotated[float, Field(ge=0, le=MAX_PRICE)]
ShelfLife = Annotated[int, Field(ge=0, le=MAX_SHELF_LIFE_DAYS)]

router = APIRouter(prefix="/api")


class Strict(BaseModel):
    """Unknown fields (a user_id, say) are refused, not ignored; NaN and infinity are refused."""
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class NewPurchase(Strict):
    date: dt.date
    food: Name
    quantity: Bought
    unit: Unit | None = None
    total_price: Price | None = None
    category: Label | None = None
    shelf_life_days: ShelfLife | None = None
    key: Annotated[str, StringConstraints(min_length=1, max_length=36)] | None = None  # the sender's own name for the row


# In the Change models a field left out stays as it is; one typed without "| None" refuses an explicit null.
class PurchaseChange(Strict):
    date: dt.date = None
    food: Name = None
    quantity: Bought = None
    unit: Unit | None = None
    total_price: Price | None = None


class NewCheck(Strict):
    date: dt.date
    food: Name
    remaining: Amount
    wasted: Amount = 0.0


class CheckChange(Strict):
    date: dt.date = None
    remaining: Amount = None
    wasted: Amount = None


class FoodChange(Strict):
    name: Name = None
    category: Label | None = None
    unit: Unit | None = None
    shelf_life_days: ShelfLife | None = None


def server_today() -> dt.date:
    return dt.date.today()  # a function so a test can fix the day


def resolve_day(today: dt.date | None) -> dt.date:
    """The day the phone says it is, if it is close to the server's; else 422 bad_day."""
    if today is None:
        return server_today()
    if abs((today - server_today()).days) > TODAY_SLACK_DAYS:
        raise HTTPException(status_code=422, detail="bad_day")
    return today


def check_day(day: dt.date | None) -> dt.date:
    """The day a check is for: today by default, any past day, but not after tomorrow (India is ahead of the server)."""
    if day is None:
        return server_today()
    if day > server_today() + dt.timedelta(days=FUTURE_SLACK_DAYS):
        raise HTTPException(status_code=422, detail="future_date")
    return day


def purchase_day_problem(day: dt.date) -> str | None:
    """Why a purchase can't have this day (an error code), or None."""
    if day > server_today() + dt.timedelta(days=FUTURE_SLACK_DAYS):
        return "future_date"
    return "too_old" if day < EARLIEST_DAY else None


def refuse_impossible_day(day: dt.date | None) -> None:
    problem = day and purchase_day_problem(day)
    if problem:
        raise HTTPException(status_code=422, detail=problem)


def records(frame: pd.DataFrame) -> list[dict]:
    """Rows as JSON-ready dicts: dates as YYYY-MM-DD, missing values as null."""
    if "date" in frame:
        frame = frame.assign(date=frame["date"].dt.strftime("%Y-%m-%d"))
    return frame.astype(object).where(frame.notna(), None).to_dict("records")


def changes(body: BaseModel) -> dict:
    """The fields the client sent. An empty change is refused: there would be nothing to write."""
    sent = body.model_dump(exclude_unset=True)
    if not sent:
        raise HTTPException(status_code=400, detail="nothing_to_change")
    return sent


@router.get("/purchases")
def list_purchases(user: User, store: Db) -> list[dict]:
    return records(store.purchases(user.user_id))


class NamedRows:
    """Which purchase each named row became, so a row sent again after a lost reply is saved once.

    shortcut: held in memory, so a restart between the two sends saves the row twice; a unique column in purchases
    would not, once the schema may change. One lock for everyone: fine while a save takes milliseconds.
    """

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.ids: dict[tuple[int, str], int] = {}

    def save(self, store: Store, user_id: int, key: str, row: dict, extra: dict) -> int:
        with self.lock:  # a second send waits for the first, then finds its row
            saved = self.ids.get((user_id, key))
            if saved is not None:
                try:
                    store.update_purchase(user_id, saved, **row)  # it may have been corrected before it was sent again
                    return saved
                except NotFound:
                    pass  # deleted since: the person is saving it again
            self.ids[user_id, key] = new = store.add_purchase(user_id, **row, **extra)
            while len(self.ids) > MAX_ROW_NAMES:
                del self.ids[next(iter(self.ids))]
            return new


@router.post("/purchases", status_code=201)
def add_purchase(body: NewPurchase, user: User, store: Db, request: Request) -> dict:
    refuse_impossible_day(body.date)
    row = body.model_dump(include={"date", "food", "quantity", "unit", "total_price"})
    extra = body.model_dump(include={"category", "shelf_life_days"})
    if body.key is None:
        return {"id": store.add_purchase(user.user_id, **row, **extra)}
    return {"id": request.app.state.named_rows.save(store, user.user_id, body.key, row, extra)}


@router.patch("/purchases/{row_id}", status_code=204)
def change_purchase(row_id: RowId, body: PurchaseChange, user: User, store: Db) -> Response:
    refuse_impossible_day(body.date)
    store.update_purchase(user.user_id, row_id, **changes(body))
    return Response(status_code=204)


@router.delete("/purchases/{row_id}", status_code=204)
def delete_purchase(row_id: RowId, user: User, store: Db) -> Response:
    store.delete_purchase(user.user_id, row_id)
    return Response(status_code=204)


@router.get("/checks")
def list_checks(user: User, store: Db) -> list[dict]:
    return records(store.checks(user.user_id))


@router.post("/checks", status_code=201)
def add_check(body: NewCheck, user: User, store: Db) -> dict:
    return {"id": store.add_check(user.user_id, body.date, body.food, body.remaining, body.wasted)}


@router.patch("/checks/{row_id}", status_code=204)
def change_check(row_id: RowId, body: CheckChange, user: User, store: Db) -> Response:
    store.update_check(user.user_id, row_id, **changes(body))
    return Response(status_code=204)


@router.delete("/checks/{row_id}", status_code=204)
def delete_check(row_id: RowId, user: User, store: Db) -> Response:
    store.delete_check(user.user_id, row_id)
    return Response(status_code=204)


@router.get("/foods")
def list_foods(user: User, store: Db) -> list[dict]:
    return records(store.foods(user.user_id))


@router.patch("/foods/{row_id}", status_code=204)
def change_food(row_id: RowId, body: FoodChange, user: User, store: Db) -> Response:
    store.update_food(user.user_id, row_id, **changes(body))
    return Response(status_code=204)
