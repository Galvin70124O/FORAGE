"""The shopping list (BUILD_PLAN 2.8): what to buy this week in everyday amounts, and what to skip. The logic is
src/pantry.py's buy_list and src/kitchen.py's shopping_items, the same code the Streamlit page runs. Ticking items off
and sharing the text happen on the phone. The list itself is worked out from the pantry; only the items a person adds
themselves (salt, soap) are stored, in their account."""

from __future__ import annotations

import datetime as dt
import unicodedata
from typing import Annotated

import pandas as pd
from fastapi import APIRouter, Query
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from api.bought import Lang
from api.kitchen import Db, Strict, User, resolve_day
from api.pantry import PantryScreen, screen_from
from home import Basis, basis
from kitchen import food_category, shopping_items
from pantry import unlocked, weeks_to_go
from store import MAX_SHOP_ITEMS, clean_name, name_key

RELIABLE_WEEKS = 3  # pantry.UNLOCK["buy_list"]: weeks of history before the amounts are called reliable

MAX_ITEM_NAME = 60

router = APIRouter(prefix="/api/shopping")


def one_line(name: str) -> str:
    """Spaces and line breaks become single spaces; control characters are refused (Postgres can't store some)."""
    name = clean_name(name)
    if any(unicodedata.category(letter) == "Cc" for letter in name):
        raise ValueError("control characters")
    return name


ItemName = Annotated[str, StringConstraints(max_length=MAX_ITEM_NAME), AfterValidator(one_line)]


class NewItem(Strict):
    food: ItemName


class GoneItems(Strict):
    foods: Annotated[list[ItemName], Field(min_length=1, max_length=MAX_SHOP_ITEMS)]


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
    own: list[Item]  # added by the person, oldest first; there even when `shown` is false. None that `items` has too


class OwnItems(BaseModel):
    own: list[Item]


class ShoppingScreen(BaseModel):
    shopping: ShoppingList
    pantry: PantryScreen


@router.get("")
def shopping_list(user: User, store: Db, today: Annotated[dt.date | None, Query()] = None,
                  lang: Annotated[Lang, Query()] = "en") -> ShoppingList:
    day = pd.Timestamp(resolve_day(today))
    buys, checks = store.purchases(user.user_id), store.checks(user.user_id)
    return list_from(buys, basis(buys, checks, day), lang, store.shop_items(user.user_id))


@router.get("/all")
def shopping_screen(user: User, store: Db, today: Annotated[dt.date | None, Query()] = None,
                    lang: Annotated[Lang, Query()] = "en") -> ShoppingScreen:
    """The list and how full each food is, in one answer: two requests worked out the same periods twice."""
    day = pd.Timestamp(resolve_day(today))
    buys, checks = store.purchases(user.user_id), store.checks(user.user_id)
    base = basis(buys, checks, day)
    return ShoppingScreen(shopping=list_from(buys, base, lang, store.shop_items(user.user_id)),
                          pantry=screen_from(buys, checks, base.stock, base.batches, day, lang))


@router.post("/items")
def add_item(body: NewItem, user: User, store: Db) -> OwnItems:
    store.add_shop_item(user.user_id, body.food)
    return OwnItems(own=own_items(store.shop_items(user.user_id)))


@router.delete("/items")
def remove_items(body: GoneItems, user: User, store: Db) -> OwnItems:
    store.remove_shop_items(user.user_id, body.foods)
    return OwnItems(own=own_items(store.shop_items(user.user_id)))


def own_items(names: list[str], listed=()) -> list[Item]:
    """The person's items as the screen shows them, without those already `listed`."""
    taken = {name_key(food) for food in listed}
    return [Item(food=name, category=food_category(name, None)) for name in names if name_key(name) not in taken]


def list_from(buys: pd.DataFrame, base: Basis, lang: str, own: list[str]) -> ShoppingList:
    if buys.empty:
        return ShoppingList(empty=True, shown=False, reliable=False, items=[], enough=[], weeks_to_go=None, own=own_items(own))
    shown, reliable, _ = unlocked("buy_list", base.cover)
    if not shown:
        return ShoppingList(empty=False, shown=False, reliable=False, items=[], enough=[], weeks_to_go=None, own=own_items(own))
    items, enough = shopping_items(base.plan, lang)
    categories = base.stock.set_index("Food")["Category"].to_dict()
    weeks = 0 if reliable else weeks_to_go("weeks", RELIABLE_WEEKS - base.cover.get("weeks", 0), base.cover)
    return ShoppingList(
        empty=False, shown=True, reliable=reliable, weeks_to_go=weeks or None, own=own_items(own, [food for food, _ in items]),
        items=[Buy(food=food, amount=amount, category=food_category(food, categories.get(food))) for food, amount in items],
        enough=[Item(food=food, category=food_category(food, categories.get(food))) for food in enough])
