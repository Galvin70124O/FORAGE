"""The "I bought" screen (BUILD_PLAN 2.6): the foods to tap, what "repeat" would add, and one food's unit and
everyday amounts. The logic is src/kitchen.py's, the same code the Streamlit page runs; saving a purchase is
POST /api/purchases. Every route reads the signed-in person's rows only."""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Literal

import pandas as pd
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from api.home import plain
from api.kitchen import Db, Name, Strict, User, resolve_day
from kitchen import amount_text, food_category, frequent_foods, guess, last_purchase, last_week, preset_for, presets
from store import clean_name, name_key

RECENT_SHOWN = 5

Lang = Literal["en", "hi", "ta"]
router = APIRouter(prefix="/api/bought")


class Repeatable(BaseModel):
    food: str
    amount: str


class Recent(Repeatable):
    id: int
    date: str
    price: float | None


class Preset(BaseModel):
    label: str
    value: float


class BoughtScreen(BaseModel):
    tiles: list[str]  # the usual foods, or common ones for a new account
    names: list[str]  # every other food she has bought: the search list
    categories: dict[str, str | None]  # the type of every food named here, for its picture; None: not known
    repeat_last: Repeatable | None
    repeat_week: list[Repeatable]
    recent: list[Recent]


class FoodChoice(BaseModel):
    food: str
    known: bool  # bought or stored before; a new food also asks for its type and shelf life
    unit: str
    category: str
    shelf_life_days: int
    presets: list[Preset]
    default_value: float | None  # the everyday amount that matches the last purchase, if any
    last_price: float | None


class Repeat(Strict):
    which: Literal["last", "week"]
    date: dt.date


def is_count(unit) -> bool:
    return not isinstance(unit, str) or unit in ("", "unit")  # a bare count reads "3 items", not "3"


def describe(row, lang: str) -> str:
    """A stored amount in everyday words: the matching everyday label first, else kitchen.amount_text."""
    unit = None if is_count(row["unit"]) else row["unit"]
    return (None if unit is None else preset_for(unit, row["quantity"], lang)) or amount_text(row["quantity"], unit, row["food"], lang)


def text_or(value, default: str) -> str:
    return value if isinstance(value, str) and value else default


def price_of(value) -> float | None:
    return None if pd.isna(value) else float(plain(value))


def repeatable(row, lang: str) -> Repeatable:
    return Repeatable(food=row["food"], amount=describe(row, lang))


def categories_of(names, stored: pd.DataFrame) -> dict[str, str | None]:
    """Each food's type: the one this person stored, else the one kitchen.py knows for that word."""
    own = {name_key(name): category for name, category in zip(stored["name"], stored["category"])}
    return {name: food_category(name, own.get(name_key(name))) for name in names}


@router.get("")
def bought_screen(user: User, store: Db, today: Annotated[dt.date | None, Query()] = None,
                  lang: Annotated[Lang, Query()] = "en") -> BoughtScreen:
    day = pd.Timestamp(resolve_day(today))
    buys = store.purchases(user.user_id)
    tiles = frequent_foods(buys)
    shown = {name_key(food) for food in tiles}
    stored = store.foods(user.user_id)
    names = [name for name in stored["name"] if name_key(name) not in shown]
    last, week = last_purchase(buys), last_week(buys, day)
    newest = buys.sort_values(["date", "id"], ascending=False).head(RECENT_SHOWN)
    return BoughtScreen(
        tiles=tiles, names=sorted(names), categories=categories_of([*tiles, *names, *newest["food"]], stored),
        repeat_last=None if last is None else repeatable(last, lang),
        repeat_week=[repeatable(row, lang) for _, row in week.iterrows()],
        recent=[Recent(id=int(row["id"]), date=row["date"].strftime("%Y-%m-%d"), price=price_of(row["total_price"]),
                       **repeatable(row, lang).model_dump()) for _, row in newest.iterrows()])


@router.get("/food")
def food_choice(user: User, store: Db, name: Annotated[Name, Query()], lang: Annotated[Lang, Query()] = "en") -> FoodChoice:
    food = clean_name(name)
    key = name_key(food)
    stored = store.foods(user.user_id)
    stored = stored[stored["name"].map(name_key) == key]
    buys = store.purchases(user.user_id)
    previous = buys[buys["food"].map(name_key) == key].sort_values(["date", "id"])
    last = None if previous.empty else previous.iloc[-1]
    unit_guess, category_guess, shelf_guess = guess(food)

    row = None if stored.empty else stored.iloc[0]
    unit = text_or(None if last is None else last["unit"], text_or(None if row is None else row["unit"], unit_guess))
    shelf = None if row is None else row["shelf_life_days"]
    return FoodChoice(
        food=food if row is None else row["name"], known=row is not None, unit=unit,
        category=text_or(None if row is None else row["category"], category_guess),
        shelf_life_days=shelf_guess if shelf is None or pd.isna(shelf) else int(shelf),
        presets=[Preset(label=label, value=value) for label, value in presets(unit, lang)],
        default_value=None if last is None else next((v for label, v in presets(unit) if label == preset_for(unit, last["quantity"])), None),
        last_price=None if last is None else price_of(last["total_price"]))


@router.post("/repeat")
def repeat(body: Repeat, user: User, store: Db) -> dict:
    day = resolve_day(body.date)
    buys = store.purchases(user.user_id)
    rows = last_purchase(buys) if body.which == "last" else last_week(buys, pd.Timestamp(day))
    rows = [] if rows is None else [rows] if isinstance(rows, pd.Series) else [row for _, row in rows.iterrows()]
    if not rows:
        raise HTTPException(status_code=404, detail="nothing_to_repeat")
    for row in rows:
        store.add_purchase(user.user_id, day, row["food"], float(row["quantity"]),
                           None if pd.isna(row["unit"]) else row["unit"], price_of(row["total_price"]))
    return {"added": len(rows)}
