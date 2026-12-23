"""Pantry calculations as they were before 23 Dec 2026, one filter over every row for every food.

Kept for the tests only: src/pantry.py now splits the rows by food once, and test_pantry_same_figures.py checks that its
answers are the same to the last digit.
"""

import numpy as np
import pandas as pd

from pantry import PERIOD_COLUMNS, TOLERANCE, _food_info, consumption_rates


def periods(purchases: pd.DataFrame, checks: pd.DataFrame) -> pd.DataFrame:
    """One row per food per period ending at a pantry check, with derived consumption."""
    rows = []
    info = _food_info(purchases, checks)
    for food in sorted(set(checks["food"]) if not checks.empty else set()):
        food_checks = checks[checks["food"] == food].sort_values("date")
        food_buys = purchases[purchases["food"] == food] if not purchases.empty else purchases
        first_buy = food_buys["date"].min() if not food_buys.empty else pd.NaT
        previous_date, previous_remaining = None, None
        for check in food_checks.itertuples():
            if previous_date is None:
                if pd.isna(first_buy) or first_buy > check.date:
                    previous_date, previous_remaining = check.date, check.remaining  # baseline check
                    continue
                start, opening = first_buy - pd.Timedelta(days=1), 0.0
            else:
                start, opening = previous_date, previous_remaining
            bought = food_buys[(food_buys["date"] > start) & (food_buys["date"] <= check.date)]
            purchased = float(bought["quantity"].sum())
            consumed = opening + purchased - check.wasted - check.remaining
            rows.append({
                "Food": food, "Category": info.at[food, "category"], "Unit": info.at[food, "unit"],
                "Period_Start": start + pd.Timedelta(days=1), "Date": check.date,
                "Days": max(int((check.date - start).days), 1), "Opening_Stock": opening, "Purchased": purchased,
                "Spent": float(bought["total_price"].sum(min_count=1)) if not bought.empty else np.nan,
                "Wasted": float(check.wasted), "Remaining": float(check.remaining),
                "Consumed": round(max(consumed, 0.0), 4), "Shelf_Life_Days": info.at[food, "shelf_life_days"],
                "Impossible": consumed < -TOLERANCE,
            })
            previous_date, previous_remaining = check.date, check.remaining
    frame = pd.DataFrame(rows, columns=PERIOD_COLUMNS)
    if not frame.empty:
        available = frame["Opening_Stock"] + frame["Purchased"]
        frame["Waste_Percentage"] = frame["Wasted"] / available.where(available > 0) * 100
        frame["Daily_Consumption"] = frame["Consumed"] / frame["Days"]
    return frame


def expected_stock(purchases: pd.DataFrame, checks: pd.DataFrame, as_of) -> pd.DataFrame:
    """What should still be on hand: last check + purchases since - estimated use since.

    Used to prefill the pantry check. Foods never checked start from 0 at their
    first purchase. Estimated use = recent daily rate x days since the last check
    (0 when no rate is known yet).
    """
    as_of = pd.Timestamp(as_of).normalize()
    rates = consumption_rates(periods(purchases, checks))
    info = _food_info(purchases, checks)
    rows = []
    for food in info.index:
        food_checks = checks[(checks["food"] == food) & (checks["date"] <= as_of)] if not checks.empty else checks
        if not food_checks.empty:
            last = food_checks.sort_values("date").iloc[-1]
            base_date, base = last["date"], float(last["remaining"])
        else:
            base_date, base = None, 0.0
        buys = purchases[(purchases["food"] == food) & (purchases["date"] <= as_of)] if not purchases.empty else purchases
        if base_date is not None:
            buys = buys[buys["date"] > base_date]
        bought = float(buys["quantity"].sum())
        since = base_date if base_date is not None else (buys["date"].min() if not buys.empty else as_of)
        days = max(int((as_of - since).days), 0) if pd.notna(since) else 0
        rate = float(rates.get(food, np.nan))
        used = rate * days if not np.isnan(rate) else 0.0
        rows.append({"Food": food, "Category": info.at[food, "category"], "Unit": info.at[food, "unit"],
                     "Last_Check": base_date, "Bought_Since": bought,
                     "Expected": round(max(base + bought - used, 0.0), 2), "Daily_Rate": rate,
                     "Shelf_Life_Days": info.at[food, "shelf_life_days"]})
    return pd.DataFrame(rows, columns=["Food", "Category", "Unit", "Last_Check", "Bought_Since", "Expected",
                                       "Daily_Rate", "Shelf_Life_Days"])


def stock_after_purchase(purchases: pd.DataFrame, checks: pd.DataFrame, stock: pd.DataFrame, as_of) -> pd.Series:
    """How much of each food there was right after its last purchase: what a full picture of it stands for.

    `stock` is expected_stock's table for the same day. Worked out the same way, but on the purchase day: what was left
    at the check before it, plus what was bought since, less the estimated use. NaN when that can't be known: never
    bought, no daily rate yet, purchases in different units, or more on hand now than this says there was.
    """
    as_of = pd.Timestamp(as_of).normalize()
    full = {food: np.nan for food in stock["Food"]}
    if purchases.empty or checks.empty:  # no check, no daily rate
        return pd.Series(full, dtype=float)
    # Split by food once: a filter over every row for every food took most of the time.
    bought = dict(list(purchases[purchases["date"] <= as_of].groupby("food")))
    checked = dict(list(checks.groupby("food")))
    for item in stock.itertuples():
        buys = bought.get(item.Food)
        if buys is None or pd.isna(item.Daily_Rate) or buys["unit"].nunique(dropna=False) > 1:
            continue
        day = buys["date"].max()
        # A check on the purchase day already counted that purchase, so only an earlier one can be the start.
        before = checked[item.Food]  # a rate means there was a check
        before = before[before["date"] < day].sort_values("date")
        since = before["date"].iloc[-1] if not before.empty else buys["date"].min()
        left = float(before["remaining"].iloc[-1]) if not before.empty else 0.0
        earlier = buys[(buys["date"] < day) & ((buys["date"] > since) | before.empty)]["quantity"].sum()
        kept = max(left + float(earlier) - item.Daily_Rate * (day - since).days, 0.0)
        after = round(kept + float(buys[buys["date"] == day]["quantity"].sum()), 2)
        if item.Expected <= after + TOLERANCE:
            full[item.Food] = after
    return pd.Series(full, dtype=float)


def available_for(buys: pd.DataFrame, checks: pd.DataFrame, food: str, day: pd.Timestamp) -> float:
    """Left at the last check before this day, plus what was bought since then (up to this day)."""
    earlier = checks[(checks["food"] == food) & (checks["date"] < day)] if not checks.empty else checks
    base = float(earlier.sort_values("date")["remaining"].iloc[-1]) if not earlier.empty else 0.0
    since = earlier["date"].max() if not earlier.empty else pd.Timestamp.min
    bought = buys[(buys["food"] == food) & (buys["date"] > since) & (buys["date"] <= day)]["quantity"].sum()
    return base + float(bought)
