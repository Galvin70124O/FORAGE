"""Turn a user's purchases and pantry checks into analysable periods.

The user records two kinds of event:
    purchase      on a date, bought Q of a food for a total price
    pantry check  on a date, R of the food is left and W was thrown away

Consumption is never typed; it is derived for each period between two checks:

    consumed = previous remaining + purchased in the period - wasted - remaining now

A purchase dated on a check day counts towards that check (checks are taken at
the end of the day). A food's first period starts at its first purchase with an
opening stock of 0 (we assume none was on hand before logging began); if the
first event is a check, that check is only a baseline. A negative derived
consumption is impossible and is flagged, never silently corrected.

All functions are pure: DataFrames in, DataFrames out.
"""

from __future__ import annotations

import re

import numpy as np
import pandas as pd

from kitchen import guess

TOLERANCE = 0.011
PERIOD_COLUMNS = ["Food", "Category", "Unit", "Period_Start", "Date", "Days", "Opening_Stock", "Purchased",
                  "Spent", "Wasted", "Remaining", "Consumed", "Shelf_Life_Days", "Impossible"]

# What each personal analysis needs before it is shown (B6), and when it becomes reliable.
UNLOCK = {
    "spending": {"needs": ("purchases", 1), "reliable": ("purchases", 1)},
    "waste": {"needs": ("periods", 1), "reliable": ("periods", 8)},
    "expiry": {"needs": ("purchases", 1), "reliable": ("purchases", 1)},
    "buy_list": {"needs": ("periods", 1), "reliable": ("weeks", 3)},
    "forecast": {"needs": ("weeks", 3), "reliable": ("periods", 20)},
    "tests": {"needs": ("periods", 12), "reliable": ("periods", 30)},
    "backtest": {"needs": ("weeks", 3), "reliable": ("weeks", 6)},
    "classifier": {"needs": ("purchases", 30), "reliable": ("purchases", 100)},
}


def _food_info(purchases: pd.DataFrame, checks: pd.DataFrame) -> pd.DataFrame:
    frames = [f[["food", "category", "unit", "shelf_life_days"]] for f in (purchases, checks) if not f.empty]
    if not frames:
        return pd.DataFrame(columns=["category", "unit", "shelf_life_days"])
    return pd.concat(frames).groupby("food").agg(
        category=("category", "first"), unit=("unit", "first"), shelf_life_days=("shelf_life_days", "first"))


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


def unit_prices(purchases: pd.DataFrame) -> pd.Series:
    """Median price per unit for each food: total price paid / quantity bought."""
    priced = purchases.dropna(subset=["total_price"])
    priced = priced[priced["quantity"] > 0]
    return (priced["total_price"] / priced["quantity"]).groupby(priced["food"]).median()


def analysis_frame(purchases: pd.DataFrame, checks: pd.DataFrame) -> pd.DataFrame:
    """Periods in the column names the Insights pages use (one row per food per period)."""
    table = periods(purchases, checks)
    if table.empty:
        return pd.DataFrame()
    prices = unit_prices(purchases)
    out = pd.DataFrame({
        "Date": table["Date"], "Period_Start": table["Period_Start"], "Days": table["Days"],
        "Food": table["Food"], "Category": table["Category"].fillna("Uncategorized"),
        "Quantity_Unit": table["Unit"].fillna("unit"), "Opening_Stock": table["Opening_Stock"],
        "Quantity_Purchased": table["Purchased"], "Quantity_Consumed": table["Consumed"],
        "Quantity_Wasted": table["Wasted"], "Remaining_Quantity": table["Remaining"], "Price": table["Spent"],
        "Expiry_Days": table["Shelf_Life_Days"], "Waste_Percentage": table["Waste_Percentage"],
        "Daily_Consumption": table["Daily_Consumption"], "Impossible": table["Impossible"],
        "Unit_Price": table["Food"].map(prices),
    })
    out["Consumption_Rate"] = out["Quantity_Consumed"] / (out["Opening_Stock"] + out["Quantity_Purchased"]).where(
        lambda s: s > 0)
    out["Day_of_Week"] = out["Date"].dt.day_name()
    out["Month"] = out["Date"].dt.month
    out["Is_Weekend"] = (out["Date"].dt.dayofweek >= 5).astype(int)
    return out.sort_values(["Date", "Food"]).reset_index(drop=True)


def consumption_rates(table: pd.DataFrame, last_n: int = 4) -> pd.Series:
    """Mean daily consumption per food over its last `last_n` periods (weighted by days)."""
    if table.empty:
        return pd.Series(dtype=float)
    recent = table[~table["Impossible"]].sort_values("Date").groupby("Food").tail(last_n)
    return recent.groupby("Food")["Consumed"].sum() / recent.groupby("Food")["Days"].sum()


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


def stock_batches(purchases: pd.DataFrame, stock: pd.DataFrame) -> pd.DataFrame:
    """Split each food's expected stock into purchase batches, newest first (FIFO use leaves the newest).

    Each batch expires `shelf_life_days` after it was bought (the food's usual shelf
    life from `kitchen.guess` when none is stored). Stock not covered by logged
    purchases has no known expiry and is left out.
    """
    rows = []
    for item in stock.itertuples():
        left = float(item.Expected)
        if left <= 0 or purchases.empty:
            continue
        buys = purchases[purchases["food"] == item.Food].sort_values("date", ascending=False)
        for buy in buys.itertuples():
            take = min(left, float(buy.quantity))
            shelf = buy.shelf_life_days if pd.notna(buy.shelf_life_days) else item.Shelf_Life_Days
            shelf = shelf if pd.notna(shelf) else guess(item.Food)[2]
            expiry = buy.date + pd.Timedelta(days=int(shelf))
            rows.append({"Food": item.Food, "Unit": item.Unit, "Quantity": take, "Bought": buy.date,
                         "Expiry": expiry, "Daily_Rate": item.Daily_Rate,
                         "Unit_Price": buy.total_price / buy.quantity if pd.notna(buy.total_price) else np.nan})
            left -= take
            if left <= 1e-9:
                break
    return pd.DataFrame(rows, columns=["Food", "Unit", "Quantity", "Bought", "Expiry", "Daily_Rate", "Unit_Price"])


def expiring_soon(batches: pd.DataFrame, as_of, within_days: int = 3) -> pd.DataFrame:
    as_of = pd.Timestamp(as_of).normalize()
    batches = batches.dropna(subset=["Expiry"])  # a blank expiry broke the filter below (all-NaN rows)
    days_left = (pd.to_datetime(batches["Expiry"]) - as_of).dt.days  # no batches left: the column is object dtype
    # assign before filtering: assigning a Series onto an empty frame adopts its index and resurrects NaN rows
    soon = batches.assign(Days_Left=days_left)[days_left.between(0, within_days)]
    return soon.sort_values(["Days_Left", "Quantity"], ascending=[True, False]).reset_index(drop=True)


def likely_wasted(batches: pd.DataFrame, as_of) -> pd.DataFrame:
    """Stock that will expire before it is eaten at the food's recent daily rate (FIFO).

    Batches are eaten oldest first at `Daily_Rate`; whatever is left of a batch on
    its expiry date is predicted waste. Foods without a known rate are skipped.
    """
    as_of = pd.Timestamp(as_of).normalize()
    rows = []
    for food, group in batches.dropna(subset=["Expiry"]).groupby("Food"):
        rate = group["Daily_Rate"].iloc[0]
        if pd.isna(rate):
            continue
        day_cursor = 0.0  # days of eating already used by older batches
        for batch in group.sort_values("Expiry").itertuples():
            days_until_expiry = max((batch.Expiry - as_of).days, 0)
            can_eat = max(rate * (days_until_expiry - day_cursor), 0.0)
            eaten = min(batch.Quantity, can_eat)
            day_cursor += eaten / rate if rate > 0 else 0.0
            lost = batch.Quantity - eaten
            if lost > 1e-6:
                rows.append({"Food": food, "Unit": batch.Unit, "At_Risk": round(lost, 2), "Expiry": batch.Expiry,
                             "Value": lost * batch.Unit_Price if pd.notna(batch.Unit_Price) else np.nan})
    return pd.DataFrame(rows, columns=["Food", "Unit", "At_Risk", "Expiry", "Value"]).sort_values(
        "Expiry").reset_index(drop=True)


def buy_list(stock: pd.DataFrame, batches: pd.DataFrame, as_of, horizon_days: int = 7) -> pd.DataFrame:
    """What to buy for the next `horizon_days`: forecast use minus stock that will still be good.

    Forecast use = recent daily rate x horizon (the 4-period average baseline).
    Stock that expires before the end of the horizon only counts up to its expiry.
    """
    as_of = pd.Timestamp(as_of).normalize()
    rows = []
    for item in stock.dropna(subset=["Daily_Rate"]).itertuples():
        need = item.Daily_Rate * horizon_days
        usable = 0.0
        for batch in batches[batches["Food"] == item.Food].itertuples():
            days_good = horizon_days if pd.isna(batch.Expiry) else max(min((batch.Expiry - as_of).days, horizon_days), 0)
            usable += min(batch.Quantity, item.Daily_Rate * days_good)
        untracked = max(item.Expected - batches.loc[batches["Food"] == item.Food, "Quantity"].sum(), 0.0)
        usable = min(usable + untracked, item.Expected)
        rows.append({"Food": item.Food, "Unit": item.Unit, "Need": round(need, 2), "Usable_Stock": round(usable, 2),
                     "Buy": round(max(need - usable, 0.0), 2)})
    return pd.DataFrame(rows, columns=["Food", "Unit", "Need", "Usable_Stock", "Buy"]).sort_values(
        "Buy", ascending=False).reset_index(drop=True)


def wasted_value(table: pd.DataFrame) -> pd.Series:
    """₹ wasted per period: wasted quantity x the food's median price per unit."""
    return table["Quantity_Wasted"] * table["Unit_Price"]


def coverage(purchases: pd.DataFrame, checks: pd.DataFrame) -> dict:
    """Sample sizes used to unlock personal analyses (B6)."""
    table = periods(purchases, checks)
    dates = pd.concat([purchases["date"], checks["date"]]) if not (purchases.empty and checks.empty) else pd.Series(dtype="datetime64[ns]")
    span = int((dates.max() - dates.min()).days) + 1 if not dates.empty else 0
    return {"purchases": len(purchases), "checks": len(checks), "periods": len(table),
            "foods": int(table["Food"].nunique()) if not table.empty else 0, "days": span, "weeks": span // 7}


def weeks_to_go(key: str, shortfall: int, cover: dict) -> int:
    """Shortfall in weeks, periods or purchases expressed as weeks at the user's own pace.

    Before there is a pace to measure, assume one pantry check a week covering 5 foods and 5 purchases a week.
    """
    if shortfall <= 0:
        return 0
    if key == "weeks":
        return shortfall
    weeks = max(cover.get("weeks", 0), 1)
    per_week = cover.get(key, 0) / weeks if cover.get(key, 0) else 5
    return max(1, -(-shortfall // max(int(per_week), 1)))


def unlocked(feature: str, cover: dict) -> tuple[bool, bool, str]:
    """(shown, reliable, note) for a personal analysis given the sample sizes (B6)."""
    rule = UNLOCK[feature]
    need_key, need = rule["needs"]
    good_key, good = rule["reliable"]
    have, have_good = cover.get(need_key, 0), cover.get(good_key, 0)
    if have < need:
        weeks = weeks_to_go(need_key, need - have, cover)
        return False, False, (f"Not enough data yet (need {weeks} more week{'s' if weeks != 1 else ''}): "
                              f"this needs {need} {need_key}, you have {have}.")
    reliable = have_good >= good
    note = f"Based on {cover.get('periods', 0)} periods, {cover.get('purchases', 0)} purchases, {cover.get('weeks', 0)} weeks"
    if reliable:
        return True, True, note
    weeks = weeks_to_go(good_key, good - have_good, cover)
    return True, False, f"{note}. Not reliable yet (need {weeks} more week{'s' if weeks != 1 else ''})."


# --- bill / grocery-order text ------------------------------------------------
UNIT_ALIASES = {
    "kg": "kg", "kgs": "kg", "kilo": "kg", "g": "g", "gm": "g", "gms": "g", "gram": "g", "grams": "g",
    "l": "L", "lt": "L", "ltr": "L", "litre": "L", "liter": "L", "ml": "ml", "pc": "piece", "pcs": "piece",
    "piece": "piece", "pieces": "piece", "nos": "piece", "dozen": "dozen", "dz": "dozen", "pack": "pack",
    "pkt": "pack", "packet": "pack", "loaf": "loaf",
}
_QTY_UNIT = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?)\s*(" + "|".join(sorted(UNIT_ALIASES, key=len, reverse=True)) + r")\b", re.I)
_TIMES = re.compile(r"(?:\bx\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*x\b)", re.I)
_PRICE = re.compile(r"(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)\s*$", re.I)
_COUNT = re.compile(r"\s(\d+(?:\.\d+)?)$")  # a bare number after the name: 'Bread 1 45'
MAX_COUNT = 20  # a bare number before the price above this is part of the name ('Eggs 30'), not a count
MAX_BILL_LINE = 200  # a longer line is no bill item, and a run of 10,000 digits takes the patterns seconds
_AMOUNT = r"(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)"
_COLUMNS = re.compile(r"\s(\d+(?:\.\d+)?)\s+" + _AMOUNT + r"\s+" + _AMOUNT + r"\s*$", re.IGNORECASE)  # Qty Rate Amount
_WEIGHT = re.compile(r"\d+\.\d{3}")  # shop scales print weight in kg with 3 decimals: 1.250


def _name_key(name: str) -> str:
    return re.sub(r"\s+", " ", name).strip().lower()


def _columns(line: str) -> tuple[str, float, str | None, float] | None:
    """'TOOR DAL 1KG 1 165.00 165.00' -> (name, quantity, unit, price) when qty x rate = amount (within ₹1 or 2%).

    A pack size in the name multiplies the quantity (2 x 500ML = 1000 ml); the rate is dropped.
    """
    found = _COLUMNS.search(line)
    if not found:
        return None
    count, rate, amount = (float(value) for value in found.groups())
    if count <= 0 or abs(count * rate - amount) > max(1.0, 0.02 * amount):
        return None
    rest = line[:found.start()].strip(" -:=@,")
    unit = "kg" if _WEIGHT.fullmatch(found.group(1)) else None
    pack = _QTY_UNIT.search(rest)
    if pack:
        count, unit = count * float(pack.group(1)), UNIT_ALIASES[pack.group(2).lower()]
        rest = (rest[:pack.start()] + rest[pack.end():]).strip()
    return rest, count, unit, amount


def _priced(line: str, known_names: set[str]) -> tuple[str, float, str | None, float] | None:
    """'Milk 2 L 120', 'Eggs x12 84', 'Bread 2 90' -> (name, quantity, unit, price); None without a final price."""
    price_match = _PRICE.search(line)
    if not price_match:
        return None
    rest = line[:price_match.start()].strip(" -:=@,")
    quantity, unit = 1.0, None
    unit_match = _QTY_UNIT.search(rest)
    if unit_match:
        quantity, unit = float(unit_match.group(1)), UNIT_ALIASES[unit_match.group(2).lower()]
        return (rest[:unit_match.start()] + rest[unit_match.end():]).strip(), quantity, unit, float(price_match.group(1))
    times = _TIMES.search(rest)
    count = _COUNT.search(rest)
    if times:
        quantity, unit = float(times.group(1) or times.group(2)), "piece"
        rest = (rest[:times.start()] + rest[times.end():]).strip()
    elif count and 0 < float(count.group(1)) <= MAX_COUNT and not (
            _name_key(rest) in known_names and _name_key(rest[:count.start()]) not in known_names):
        # a known 'Club 7' stays whole; 'Bread 1' is Bread × 1 when Bread is known too (an old mis-read)
        quantity, rest = float(count.group(1)), rest[:count.start()].strip()
        unit = "kg" if _WEIGHT.fullmatch(count.group(1)) else None
    return rest, quantity, unit, float(price_match.group(1))


def parse_bill(text: str, known: list[str] | tuple = ()) -> tuple[pd.DataFrame, list[str]]:
    """Parse lines like 'Milk 2 L 120', 'Eggs x12 84', 'Tomato 1kg - ₹40', 'Bread 2 90' into purchase rows.

    Rule-based, no guessing: a line needs a food name and a final price;
    quantity and unit are optional (default 1 unit). A bare number before the
    price is the quantity unless the whole name is one of the `known` foods
    (a name that ends in a number, such as 'Club 7'). Returns (rows, lines that
    could not be read). The user confirms the rows before anything is saved.
    """
    known_names = {_name_key(name) for name in known}
    rows, skipped = [], []
    for raw in str(text).splitlines():
        line = re.sub(r"\s+", " ", raw).strip().strip("-•*").strip()  # the patterns are slow on long runs of spaces
        if not line:
            continue
        parsed = None if len(line) > MAX_BILL_LINE else _columns(line) or _priced(line, known_names)
        if not parsed:
            skipped.append(raw)
            continue
        rest, quantity, unit, price = parsed
        food = re.sub(r"\s+", " ", re.sub(r"[^\w\s&'-]", " ", rest)).strip(" -")
        if not food or food.isdigit():
            skipped.append(raw)
            continue
        rows.append({"food": food.title() if food.islower() or food.isupper() else food,
                     "quantity": quantity, "unit": unit or "unit", "total_price": price})
    return pd.DataFrame(rows, columns=["food", "quantity", "unit", "total_price"]), skipped


# --- CSV import (in memory) ----------------------------------------------------
IMPORT_ALIASES = {
    "date": ["date", "purchase_date", "check_date", "day"],
    "food": ["food", "item", "item_name", "product", "name"],
    "category": ["category", "type"],
    "quantity": ["quantity", "qty", "purchased", "bought", "quantity_purchased"],
    "unit": ["unit", "units", "uom"],
    "total_price": ["total_price", "price", "amount", "cost", "total"],
    "shelf_life_days": ["shelf_life_days", "shelf_life", "expiry_days"],
    "remaining": ["remaining", "left", "remaining_quantity", "stock"],
    "wasted": ["wasted", "waste", "thrown_away", "quantity_wasted"],
}
PURCHASE_FIELDS = ["date", "food", "category", "quantity", "unit", "total_price", "shelf_life_days"]
CHECK_FIELDS = ["date", "food", "remaining", "wasted"]


FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")  # what makes a spreadsheet read a cell as a formula


def defused(value):
    """A text cell a spreadsheet would run as a formula gets a leading quote, so a food named =HYPERLINK(...) is shown, not run."""
    return "'" + value if isinstance(value, str) and value.startswith(FORMULA_STARTS) else value


def export_csv(frame: pd.DataFrame) -> str:
    return frame.map(defused).to_csv(index=False)


def read_import(raw: pd.DataFrame) -> tuple[str | None, pd.DataFrame, dict]:
    """Recognise a purchases or pantry-check CSV, clean it, and report what was removed.

    Returns (kind, rows, report). kind is "purchases", "checks" or None when the
    file has neither a quantity nor a remaining column. Rows with a missing or
    unreadable date or food, or an impossible number, are removed and counted;
    nothing is filled in. Food names are unified for case and spacing.
    """
    from data_quality import normalise_names

    lookup = {re.sub(r"[^a-z0-9]+", "_", str(c).strip().lower()).strip("_"): c for c in raw.columns}
    mapped = {}
    for field, aliases in IMPORT_ALIASES.items():
        for alias in aliases:
            if alias in lookup and lookup[alias] not in mapped.values():
                mapped[field] = lookup[alias]
                break
    kind = "checks" if "remaining" in mapped else "purchases" if "quantity" in mapped else None
    report = {"rows_in_file": len(raw), "mapped": mapped, "duplicates": 0, "missing_date_or_food": 0,
              "invalid_numbers": 0, "names_unified": 0}
    if kind is None or not {"date", "food"} <= set(mapped):
        return None, pd.DataFrame(), report
    fields = CHECK_FIELDS if kind == "checks" else PURCHASE_FIELDS
    rows = pd.DataFrame({f: raw[mapped[f]] if f in mapped else None for f in fields})
    before = len(rows)
    rows = rows.drop_duplicates()
    report["duplicates"] = before - len(rows)
    rows["date"] = pd.to_datetime(rows["date"], errors="coerce", dayfirst=False)
    rows["food"], changed = normalise_names(rows["food"].astype("string"))
    report["names_unified"] = int(changed.sum())
    missing = rows["date"].isna() | rows["food"].isna() | rows["food"].eq("")
    report["missing_date_or_food"] = int(missing.sum())
    rows = rows[~missing].copy()
    numeric = ["remaining", "wasted"] if kind == "checks" else ["quantity", "total_price", "shelf_life_days"]
    for column in numeric:
        rows[column] = pd.to_numeric(rows[column], errors="coerce")
    if kind == "checks":
        rows["wasted"] = rows["wasted"].fillna(0)
        bad = rows["remaining"].isna() | (rows["remaining"] < 0) | (rows["wasted"] < 0)
    else:
        bad = rows["quantity"].isna() | (rows["quantity"] <= 0) | (rows["total_price"] < 0)
    report["invalid_numbers"] = int(bad.sum())
    return kind, rows[~bad].reset_index(drop=True), report


def period_forecast_evaluation(table: pd.DataFrame, window: int = 4) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Score period-level forecasts of daily consumption on each food's later periods.

    For every period after a food's first, two baselines predict its daily
    consumption from earlier periods only: the previous period's rate, and the
    mean rate of up to `window` previous periods (weighted by days). Returns
    (predictions, comparison with MAE/RMSE/R2 and the number of periods scored).
    """
    from prediction import evaluate_predictions

    rows = []
    usable = table[~table["Impossible"]].sort_values("Date")
    for food, history in usable.groupby("Food"):
        history = history.reset_index(drop=True)
        for i in range(1, len(history)):
            past = history.iloc[max(0, i - window):i]
            rows.append({"Food": food, "Date": history.loc[i, "Date"], "Actual": history.loc[i, "Daily_Consumption"],
                         "Previous period": history.loc[i - 1, "Daily_Consumption"],
                         f"{window}-period average": past["Consumed"].sum() / past["Days"].sum()})
    predictions = pd.DataFrame(rows)
    if predictions.empty:
        return predictions, pd.DataFrame(columns=["Model", "Type", "MAE", "RMSE", "R2", "n"])
    comparison = pd.DataFrame([{"Model": name, "Type": "Baseline", "n": len(predictions),
                                **evaluate_predictions(predictions["Actual"], predictions[name])}
                               for name in ("Previous period", f"{window}-period average")])
    return predictions, comparison.sort_values(["MAE", "RMSE"]).reset_index(drop=True)


def purchase_outcomes(purchases: pd.DataFrame, checks: pd.DataFrame) -> pd.DataFrame:
    """What happened to each purchase, allocated first-in-first-out at each pantry check.

    At a check, the derived consumption is taken from the oldest batches first,
    then the waste (old stock is what expires). A purchase is "resolved" at the
    check where its last unit is accounted for; only resolved purchases have a
    known waste %. `Recent_Consumption` is the mean consumed share of up to 7
    earlier purchases of the same food that were resolved BEFORE this purchase
    was made, so it only uses information available at purchase time. Stock on
    hand before the first logged purchase is an unlabelled "opening" batch.
    """
    rows = []
    for food in sorted(set(purchases["food"]) if not purchases.empty else set()):
        buys = purchases[purchases["food"] == food].sort_values(["date", "id"])
        food_checks = checks[checks["food"] == food].sort_values("date") if not checks.empty else checks
        batches = []  # dicts: id, qty, left, consumed, wasted, resolved
        events = [(d, 0, row) for d, row in zip(buys["date"], buys.itertuples())] + \
                 [(d, 1, row) for d, row in zip(food_checks["date"], food_checks.itertuples())]
        first_check_seen = False
        for day, kind, row in sorted(events, key=lambda e: (e[0], e[1])):
            if kind == 0:
                batches.append({"row": row, "left": float(row.quantity), "consumed": 0.0, "wasted": 0.0,
                                "resolved": pd.NaT})
                continue
            if not first_check_seen and not batches:  # baseline check before any purchase
                batches.append({"row": None, "left": float(row.remaining), "consumed": 0.0, "wasted": 0.0,
                                "resolved": pd.NaT})
                first_check_seen = True
                continue
            first_check_seen = True
            available = sum(b["left"] for b in batches)
            consumed = available - row.wasted - row.remaining
            if consumed < -TOLERANCE:
                continue  # impossible check: flagged on Data Quality, not allocated
            for amount, field in ((max(consumed, 0.0), "consumed"), (float(row.wasted), "wasted")):
                for batch in batches:
                    take = min(batch["left"], amount)
                    batch["left"] -= take
                    batch[field] += take
                    amount -= take
                    if batch["left"] <= 1e-9 and pd.isna(batch["resolved"]):
                        batch["resolved"] = day
                    if amount <= 1e-9:
                        break
        for batch in batches:
            if batch["row"] is None:
                continue
            buy = batch["row"]
            rows.append({"Date": buy.date, "Food": food, "Category": buy.category, "Expiry_Days": buy.shelf_life_days,
                         "Quantity_Purchased": float(buy.quantity), "Quantity_Consumed": batch["consumed"],
                         "Quantity_Wasted": batch["wasted"], "Resolved": batch["resolved"]})
    out = pd.DataFrame(rows, columns=["Date", "Food", "Category", "Expiry_Days", "Quantity_Purchased",
                                      "Quantity_Consumed", "Quantity_Wasted", "Resolved"])
    out["Waste_Percentage"] = (out["Quantity_Wasted"] / out["Quantity_Purchased"] * 100).where(out["Resolved"].notna())
    shares = out["Quantity_Consumed"] / out["Quantity_Purchased"]
    recent = []
    for row in out.itertuples():
        earlier = out[(out["Food"] == row.Food) & (out["Resolved"] < row.Date)].sort_values("Resolved").tail(7)
        recent.append(shares[earlier.index].mean() if not earlier.empty else np.nan)
    out["Recent_Consumption"] = recent
    return out
