"""Kitchen Home figures from one person's purchases and checks: no Streamlit and no wording.

Lifted from views/home.py so the Streamlit page and the API run the same code. Callers translate the note keys
(src/i18n.py) and format the amounts for their own language.
"""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd

from kitchen import round_rupees, shopping_items
from pantry import (
    analysis_frame,
    buy_list,
    coverage,
    expected_stock,
    expiring_soon,
    likely_wasted,
    periods,
    stock_batches,
    unlocked,
    wasted_value,
    weeks_to_go,
)

CHECK_DUE_DAYS = 8  # a weekly check plus a day's grace
SOON_DAYS = 3  # "use first" when it expires within this many days
LIST_DAYS = 7  # the shopping list covers a week
WASTE_SHOWN_FROM = 5  # rupees: below this the month's waste reads as zero


@dataclass(frozen=True)
class Basis:
    """What every Home block is computed from, each worked out once: periods, unlock counts, expected stock, its
    purchase batches and the week's shopping list. Made for one request and handed along, never kept."""
    table: pd.DataFrame
    cover: dict
    stock: pd.DataFrame
    batches: pd.DataFrame
    plan: pd.DataFrame


def basis(buys: pd.DataFrame, checks: pd.DataFrame, today: pd.Timestamp) -> Basis:
    table = periods(buys, checks)
    stock = expected_stock(buys, checks, today, table)
    batches = stock_batches(buys, stock)
    return Basis(table, coverage(buys, checks, table), stock, batches, buy_list(stock, batches, today, LIST_DAYS))


def check_due_days(checks: pd.DataFrame, today: pd.Timestamp) -> int | None:
    """Days since the last pantry check when a check is due, else None (also None before the first check)."""
    if checks.empty:
        return None
    days = int((today - checks["date"].max()).days)
    return days if days >= CHECK_DUE_DAYS else None


def use_first(base: Basis, today: pd.Timestamp) -> list[dict]:
    """Foods to use first: what expires within SOON_DAYS (soonest first), then stock that will not be finished in
    time at the usual pace (once the list is unlocked), each with its rupee value (`risk_value`, rounded)."""
    batches, stock = base.batches, base.stock
    on_hand = batches.groupby("Food").agg(Quantity=("Quantity", "sum"), Unit=("Unit", "first")) \
        if not batches.empty else pd.DataFrame()
    categories = stock.set_index("Food")["Category"].to_dict() if not stock.empty else {}

    def card(food: str, days: float | None, risk_value: int | None = None) -> dict:
        held = food in on_hand.index
        return {"food": food, "quantity": float(on_hand.at[food, "Quantity"]) if held else None,
                "unit": on_hand.at[food, "Unit"] if held else None, "days_left": days,
                "category": categories.get(food), "risk_value": risk_value}

    items: list[dict] = []
    soon = expiring_soon(batches, today, SOON_DAYS)
    if not soon.empty:
        soon = soon.groupby("Food", as_index=False)["Days_Left"].min().sort_values("Days_Left")
        items += [card(row.Food, float(row.Days_Left)) for row in soon.itertuples()]
    if unlocked("buy_list", base.cover)[0]:
        risk = likely_wasted(batches, today)
        if not risk.empty:
            already = set(soon["Food"]) if not soon.empty else set()
            risk = risk.groupby("Food", as_index=False).agg(Value=("Value", "sum"), Expiry=("Expiry", "min"))
            for row in risk[~risk["Food"].isin(already)].itertuples():
                value = round_rupees(row.Value) if pd.notna(row.Value) and row.Value > 0 else 0
                days = float((row.Expiry - today).days) if pd.notna(row.Expiry) else None
                items.append(card(row.Food, days, value))
    return items


def at_a_glance(buys: pd.DataFrame, checks: pd.DataFrame, base: Basis, today: pd.Timestamp) -> dict:
    """This month's spend and waste, this week's list size and the last check, plus the note keys that explain
    them. A figure that cannot be worked out yet is None (or `show_waste` False), never a misleading zero."""
    shown, reliable, _ = unlocked("buy_list", base.cover)
    items = shopping_items(base.plan)[0] if shown else []
    show_waste = unlocked("waste", base.cover)[0]
    month_start = today.replace(day=1)
    frame = analysis_frame(buys, checks, base.table)
    month = frame[frame["Date"] >= month_start] if not frame.empty else frame
    spent = float(buys.loc[buys["date"] >= month_start, "total_price"].sum())
    wasted = float(wasted_value(month).sum(min_count=1)) if show_waste and not month.empty else 0.0
    wasted = 0.0 if pd.isna(wasted) else wasted

    notes: list[tuple[str, dict]] = [("month_quiet", {})] if spent <= 0 and wasted < WASTE_SHOWN_FROM else []
    if checks.empty:
        notes.append(("no_check_yet", {}))
    elif not shown:
        notes.append(("list_after_check", {}))
    elif not reliable and (weeks := weeks_to_go("weeks", 3 - base.cover.get("weeks", 0), base.cover)) > 0:
        notes.append(("smarter_after", {"weeks": weeks}))
    return {"spent": spent, "wasted": wasted, "show_waste": show_waste, "list_shown": shown,
            "to_buy": len(items) if shown else None,
            "last_check": checks["date"].max() if not checks.empty else None, "notes": notes}
