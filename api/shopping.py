"""The shopping list (BUILD_PLAN 2.8): what to buy this week in everyday amounts, and what to skip. The logic is
src/pantry.py's buy_list and src/kitchen.py's shopping_items, the same code the Streamlit page runs. Ticking items off
and sharing the text happen on the phone: the list is worked out from the pantry, so nothing about it is stored."""

from __future__ import annotations

import datetime as dt
from typing import Annotated

import pandas as pd
from fastapi import APIRouter, Query
from pydantic import BaseModel

from api.bought import Lang
from api.kitchen import Db, User, resolve_day
from kitchen import food_category, shopping_items
from pantry import buy_list, coverage, expected_stock, stock_batches, unlocked, weeks_to_go

HORIZON_DAYS = 7  # the list covers a week
RELIABLE_WEEKS = 3  # pantry.UNLOCK["buy_list"]: weeks of history before the amounts are called reliable

router = APIRouter(prefix="/api/shopping")


class Item(BaseModel):
    food: str
    category: str | None


class Buy(Item):
    amount: str  # in everyday words, rounded up to what can be bought


class ShoppingList(BaseModel):
    empty: bool  # nothing logged yet
    shown: bool  # false until the first pantry check: no list before then
    reliable: bool
    items: list[Buy]
    enough: list[Item]  # foods there is enough of, to skip this week
    weeks_to_go: int | None  # until the amounts are reliable, when they are not yet


@router.get("")
def shopping_list(user: User, store: Db, today: Annotated[dt.date | None, Query()] = None,
                  lang: Annotated[Lang, Query()] = "en") -> ShoppingList:
    day = pd.Timestamp(resolve_day(today))
    buys, checks = store.purchases(user.user_id), store.checks(user.user_id)
    if buys.empty:
        return ShoppingList(empty=True, shown=False, reliable=False, items=[], enough=[], weeks_to_go=None)
    cover = coverage(buys, checks)
    shown, reliable, _ = unlocked("buy_list", cover)
    if not shown:
        return ShoppingList(empty=False, shown=False, reliable=False, items=[], enough=[], weeks_to_go=None)
    stock = expected_stock(buys, checks, day)
    items, enough = shopping_items(buy_list(stock, stock_batches(buys, stock), day, HORIZON_DAYS), lang)
    categories = stock.set_index("Food")["Category"].to_dict()
    weeks = 0 if reliable else weeks_to_go("weeks", RELIABLE_WEEKS - cover.get("weeks", 0), cover)
    return ShoppingList(
        empty=False, shown=True, reliable=reliable, weeks_to_go=weeks or None,
        items=[Buy(food=food, amount=amount, category=food_category(food, categories.get(food))) for food, amount in items],
        enough=[Item(food=food, category=food_category(food, categories.get(food))) for food in enough])
