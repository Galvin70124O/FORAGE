"""The pantry check (BUILD_PLAN 2.7): what should be on hand, and one food's level or exact amounts. The logic is
src/pantry.py's and src/kitchen.py's, the same code the Streamlit page runs, on the signed-in person's rows only."""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Literal

import pandas as pd
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, model_validator

from api.bought import Lang
from api.home import plain
from api.kitchen import Amount, Db, Name, Strict, User, check_day
from kitchen import LEVELS, WASTE_LEVELS, amount_text, food_category, pantry_amounts
from pantry import TOLERANCE, expected_stock, stock_after_purchase, stock_batches
from store import name_key

router = APIRouter(prefix="/api/pantry")

Level = Literal["full", "half", "almost_empty", "finished"]
Waste = Literal["nothing", "a_little", "about_half"]
assert set(Level.__args__) == set(LEVELS) and set(Waste.__args__) == set(WASTE_LEVELS)  # the words kitchen.py defines


class PantryFood(BaseModel):
    food: str
    category: str | None
    unit: str | None
    expected: float  # what should still be on hand
    expected_text: str
    available: float  # "full": what was left at the last check plus what was bought since
    full_text: str
    days_left: float | None  # until the soonest batch goes off; None when nothing is left or no date is known
    after_purchase: float | None  # on hand right after the last purchase, for drawing the level; None: not known
    last_check: str | None  # the day of the last pantry check; None: never checked


class PantryScreen(BaseModel):
    empty: bool
    foods: list[PantryFood]


class PantryCheck(Strict):
    date: dt.date
    food: Name
    level: Level | None = None
    waste: Waste = "nothing"
    left: Amount | None = None
    wasted: Amount = 0.0

    @model_validator(mode="after")
    def one_way_to_say_how_much(self):
        if (self.level is None) == (self.left is None):
            raise ValueError("send a level, or the exact amount left, not both and not neither")
        return self


def available_for(buys: pd.DataFrame, checks: pd.DataFrame, food: str, day: pd.Timestamp) -> float:
    """Left at the last check before this day, plus what was bought since then (up to this day)."""
    earlier = checks[(checks["food"] == food) & (checks["date"] < day)] if not checks.empty else checks
    base = float(earlier.sort_values("date")["remaining"].iloc[-1]) if not earlier.empty else 0.0
    since = earlier["date"].max() if not earlier.empty else pd.Timestamp.min
    bought = buys[(buys["food"] == food) & (buys["date"] > since) & (buys["date"] <= day)]["quantity"].sum()
    return base + float(bought)


def text(row_unit, quantity: float, food: str, lang: str) -> str:
    return amount_text(quantity, None if pd.isna(row_unit) else row_unit, food, lang)


@router.get("")
def pantry_screen(user: User, store: Db, day: Annotated[dt.date | None, Query()] = None,
                  lang: Annotated[Lang, Query()] = "en") -> PantryScreen:
    when = pd.Timestamp(check_day(day))
    buys, checks = store.purchases(user.user_id), store.checks(user.user_id)
    stock = expected_stock(buys, checks, when)
    if stock.empty:
        return PantryScreen(empty=True, foods=[])
    batches, full = stock_batches(buys, stock), stock_after_purchase(buys, checks, stock, when)
    expiry = batches.groupby("Food")["Expiry"].min() if not batches.empty else pd.Series(dtype="datetime64[ns]")
    units = stock.set_index("Food")["Unit"].to_dict()
    recent = buys.sort_values(["date", "id"], ascending=False)["food"].drop_duplicates().tolist() if not buys.empty else []
    ordered = [food for food in recent if food in units] + sorted(set(units) - set(recent))
    by_food = stock.set_index("Food")
    foods = []
    for food in ordered:
        expected, available, soonest = float(by_food.at[food, "Expected"]), available_for(buys, checks, food, when), expiry.get(food, pd.NaT)
        foods.append(PantryFood(
            food=food, category=food_category(food, by_food.at[food, "Category"]), unit=plain(units[food]) if pd.notna(units[food]) else None,
            expected=expected, expected_text=text(units[food], expected, food, lang), available=available,
            full_text=text(units[food], available, food, lang),
            days_left=float((soonest - when).days) if expected > 0 and pd.notna(soonest) else None,
            after_purchase=None if pd.isna(full[food]) else float(full[food]),
            last_check=None if pd.isna(by_food.at[food, "Last_Check"]) else by_food.at[food, "Last_Check"].strftime("%Y-%m-%d")))
    return PantryScreen(empty=False, foods=foods)


@router.post("/check", status_code=201)
def save_check(body: PantryCheck, user: User, store: Db, lang: Annotated[Lang, Query()] = "en") -> dict:
    when = pd.Timestamp(check_day(body.date))
    buys, checks = store.purchases(user.user_id), store.checks(user.user_id)
    stock = expected_stock(buys, checks, when)
    match = stock[stock["Food"].map(name_key) == name_key(body.food)]
    if match.empty:
        raise HTTPException(status_code=404, detail="unknown_food")
    food, unit = match.iloc[0]["Food"], match.iloc[0]["Unit"]
    available = available_for(buys, checks, food, when)
    left, wasted = pantry_amounts(available, body.level, body.waste) if body.level else (body.left, body.wasted)
    if left + wasted > available + TOLERANCE:
        raise HTTPException(status_code=422, detail="too_much")
    return {"id": store.add_check(user.user_id, when, food, float(left), float(wasted)), "left_text": text(unit, left, food, lang)}
