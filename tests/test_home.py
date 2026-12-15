"""src/home.py: the Kitchen Home figures without Streamlit.

The expected values were taken from the Streamlit Home page's own logic (views/home.py before the lift) on the
same fixture, so the lift is proven to change nothing.
"""

import pandas as pd
import pytest
from sqlalchemy import create_engine

from home import at_a_glance, basis, check_due_days, use_first
from store import Store

TODAY = pd.Timestamp("2026-12-15")


def frames(folder, history: bool, offset: int = 0) -> tuple[pd.DataFrame, pd.DataFrame]:
    """A cook's purchases and checks as the store returns them. `offset` moves the weekly history back in days."""
    store = Store(create_engine(f"sqlite:///{(folder / 'home.db').as_posix()}"))
    store.create_tables()
    uid = store.user_id_for("cook@example.invalid", "Cook")
    store.add_purchase(uid, "2026-11-20", "Milk", 1, "litre", 60, category="Dairy", shelf_life_days=5)
    store.add_purchase(uid, "2026-12-02", "Rice", 5, "kg", 300, category="Grains", shelf_life_days=180)
    store.add_purchase(uid, "2026-12-13", "Spinach", 0.5, "kg", 40, category="Vegetables", shelf_life_days=3)
    if history:
        for week in range(6):
            day = TODAY - pd.Timedelta(days=7 * week + 3 + offset)
            checked = day + pd.Timedelta(days=2)
            store.add_purchase(uid, day, "Bread", 1, "packet", 45, category="Bakery", shelf_life_days=4)
            store.add_purchase(uid, day, "Curd", 1, "kg", 55, category="Dairy", shelf_life_days=5)
            store.add_purchase(uid, day, "Paneer", 0.25, "kg", 80, category="Dairy", shelf_life_days=6)
            store.add_check(uid, checked, "Bread", 0.5, 0.2)
            store.add_check(uid, checked, "Curd", 0.6, 0.1)
            store.add_check(uid, checked, "Paneer", 0.05, 0.0)
        store.add_purchase(uid, TODAY - pd.Timedelta(days=offset), "Paneer", 2, "kg", 400, category="Dairy",
                           shelf_life_days=6)
    result = store.purchases(uid), store.checks(uid)
    store.engine.dispose()
    return result


def cards(items: list[dict]) -> list[tuple]:
    return [(c["food"], round(c["quantity"], 4), c["unit"], c["days_left"], c["category"], c["risk_value"])
            for c in items]


def test_new_cook_sees_only_what_expires_and_no_list_yet(tmp_path):
    buys, checks = frames(tmp_path, history=False)
    base = basis(buys, checks, TODAY)

    assert check_due_days(checks, TODAY) is None
    assert cards(use_first(base, TODAY)) == [("Spinach", 0.5, "kg", 1.0, "Vegetables", None)]
    assert at_a_glance(buys, checks, base, TODAY) == {
        "spent": 340.0, "wasted": 0.0, "show_waste": False, "list_shown": False, "to_buy": None,
        "last_check": None, "notes": [("no_check_yet", {})]}


def test_weekly_checks_unlock_waste_and_the_list(tmp_path):
    buys, checks = frames(tmp_path, history=True)
    base = basis(buys, checks, TODAY)

    assert check_due_days(checks, TODAY) is None
    assert cards(use_first(base, TODAY)) == [
        ("Bread", 0.39, "packet", 1.0, "Bakery", None), ("Spinach", 0.5, "kg", 1.0, "Vegetables", None),
        ("Curd", 0.47, "kg", 2.0, "Dairy", None), ("Paneer", 2.01, "kg", 3.0, "Dairy", None)]
    glance = at_a_glance(buys, checks, base, TODAY)
    assert glance["spent"] == 1100.0
    assert glance["wasted"] == pytest.approx(29.0)
    assert (glance["show_waste"], glance["list_shown"], glance["to_buy"]) == (True, True, 3)
    assert glance["last_check"] == pd.Timestamp("2026-12-14")
    assert glance["notes"] == []


def test_stale_check_is_due_and_unfinished_paneer_is_flagged_with_its_value(tmp_path):
    buys, checks = frames(tmp_path, history=True, offset=14)
    base = basis(buys, checks, TODAY)

    assert check_due_days(checks, TODAY) == 15
    assert cards(use_first(base, TODAY)) == [
        ("Spinach", 0.5, "kg", 1.0, "Vegetables", None), ("Paneer", 1.51, "kg", -8.0, "Dairy", 300)]
    glance = at_a_glance(buys, checks, base, TODAY)
    assert (glance["spent"], glance["wasted"], glance["to_buy"]) == (740.0, 0.0, 3)
    assert glance["last_check"] == pd.Timestamp("2026-11-30")
