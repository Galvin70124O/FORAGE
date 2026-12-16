"""Home's figures: src/home.py run on the signed-in person's rows (the same code the Streamlit page runs).
The API returns numbers and note keys; the app words them in the person's language."""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Literal

import pandas as pd
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from api.kitchen import Db, User
from home import WASTE_SHOWN_FROM, at_a_glance, basis, check_due_days, use_first
from kitchen import amount_text, food_category, round_rupees

TODAY_SLACK_DAYS = 2  # the phone's date may differ from the server's (India is ahead of UTC) but not by more

router = APIRouter(prefix="/api")


class UseFirstItem(BaseModel):
    food: str
    quantity: float | None
    unit: str | None
    amount: str | None  # quantity and unit in everyday words, in the language asked for (kitchen.amount_text)
    days_left: float | None
    category: str | None
    risk_value: int | None


class Note(BaseModel):
    key: str
    values: dict[str, int | float | str]


class Glance(BaseModel):
    spent: int  # whole rupees this month
    wasted: int  # rupees thrown away this month, "about" rounded as the page words it; 0 below WASTE_SHOWN_FROM
    show_waste: bool
    list_shown: bool
    to_buy: int | None
    last_check: str | None
    notes: list[Note]


class HomeFigures(BaseModel):
    empty: bool  # nothing logged yet: the app shows its first-run state
    check_due_days: int | None
    use_first: list[UseFirstItem]
    glance: Glance | None


def server_today() -> dt.date:
    return dt.date.today()  # a function so a test can fix the day


def plain(value):
    """A numpy number as a plain Python one, so it serialises."""
    return value.item() if hasattr(value, "item") else value


def use_first_item(card: dict, lang: str) -> UseFirstItem:
    fields = {key: plain(value) for key, value in card.items()}
    quantity = fields["quantity"]
    fields["category"] = food_category(fields["food"], fields["category"])  # the one its name implies, if none stored
    fields["amount"] = None if quantity is None else amount_text(quantity, fields["unit"], fields["food"], lang)
    return UseFirstItem(**fields)


@router.get("/home")
def home_figures(user: User, store: Db, today: Annotated[dt.date | None, Query()] = None,
                 lang: Annotated[Literal["en", "hi", "ta"], Query()] = "en") -> HomeFigures:
    if today is None:
        today = server_today()
    elif abs((today - server_today()).days) > TODAY_SLACK_DAYS:
        raise HTTPException(status_code=422, detail="bad_day")
    buys, checks = store.purchases(user.user_id), store.checks(user.user_id)
    if buys.empty:
        return HomeFigures(empty=True, check_due_days=None, use_first=[], glance=None)

    day = pd.Timestamp(today)
    base = basis(buys, checks, day)
    figures = at_a_glance(buys, checks, base, day)
    last_check = figures["last_check"]
    return HomeFigures(
        empty=False,
        check_due_days=check_due_days(checks, day),
        use_first=[use_first_item(card, lang) for card in use_first(base, day)],
        glance=Glance(
            spent=round(figures["spent"]),
            wasted=round_rupees(figures["wasted"]) if figures["wasted"] >= WASTE_SHOWN_FROM else 0, show_waste=figures["show_waste"],
            list_shown=figures["list_shown"], to_buy=figures["to_buy"],
            last_check=None if last_check is None else last_check.strftime("%Y-%m-%d"),
            notes=[Note(key=key, values={name: plain(number) for name, number in values.items()})
                   for key, values in figures["notes"]]))

