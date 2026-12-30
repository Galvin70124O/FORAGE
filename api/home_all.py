"""Everything the Home screen shows, in one answer. Three requests worked out the same periods six times between them;
this one works them out once and hands them along. Nothing is kept after the answer, so no one's rows can reach anyone
else. GET /api/home, /api/pantry and /api/shopping stay for the other screens and for installed copies of the app."""

from __future__ import annotations

import datetime as dt
from typing import Annotated

import pandas as pd
from fastapi import APIRouter, Query
from pydantic import BaseModel

from api.bought import Lang
from api.home import HomeFigures, figures_from
from api.kitchen import Db, User, resolve_day
from api.pantry import PantryScreen, screen_from
from api.shopping import ShoppingList, list_from
from home import basis

router = APIRouter(prefix="/api/home")


class HomeScreen(BaseModel):
    figures: HomeFigures
    pantry: PantryScreen
    shopping: ShoppingList


@router.get("/all")
def home_screen(user: User, store: Db, today: Annotated[dt.date | None, Query()] = None,
                lang: Annotated[Lang, Query()] = "en") -> HomeScreen:
    day = pd.Timestamp(resolve_day(today))
    buys, checks = store.purchases(user.user_id), store.checks(user.user_id)
    base = basis(buys, checks, day)
    return HomeScreen(figures=figures_from(buys, checks, base, day, lang),
                      pantry=screen_from(buys, checks, base.stock, base.batches, day, lang),
                      shopping=list_from(buys, base, lang, store.shop_items(user.user_id)))
