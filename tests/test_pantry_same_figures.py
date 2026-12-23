"""The faster pantry calculations give exactly the figures of the ones they replaced (pantry_reference.py)."""

from unittest import mock

import numpy as np
import pandas as pd
import pantry_reference as before
import pytest

from pantry import analysis_frame, available_amounts, coverage, expected_stock, periods, stock_after_purchase

TODAY = pd.Timestamp("2026-12-23")
KITCHENS = 750
PARTS = 5  # so a failure names a smaller group


def buys(rows=()):
    """(days ago, food, quantity, price) rows as store.purchases returns them."""
    return pd.DataFrame({"id": range(len(rows)), "date": pd.to_datetime([TODAY - pd.Timedelta(days=r[0]) for r in rows]),
                         "food": [r[1] for r in rows], "category": "Dairy", "quantity": [float(r[2]) for r in rows], "unit": "L",
                         "total_price": pd.array([r[3] for r in rows], dtype=float), "shelf_life_days": 5.0})


def checks(rows=()):
    """(days ago, food, left, thrown away) rows as store.checks returns them."""
    return pd.DataFrame({"id": range(len(rows)), "date": pd.to_datetime([TODAY - pd.Timedelta(days=r[0]) for r in rows]),
                         "food": [r[1] for r in rows], "category": "Dairy", "unit": "L", "remaining": [float(r[2]) for r in rows],
                         "wasted": [float(r[3]) for r in rows], "shelf_life_days": 5.0})


def same(bought: pd.DataFrame, checked: pd.DataFrame, day: pd.Timestamp = TODAY) -> pd.DataFrame:
    table, old_table = periods(bought, checked), before.periods(bought, checked)
    pd.testing.assert_frame_equal(table, old_table, check_exact=True)
    with mock.patch.object(before, "periods", return_value=old_table):  # its own answer again: working it out twice is slow
        old = before.expected_stock(bought, checked, day)
    pd.testing.assert_frame_equal(expected_stock(bought, checked, day, table), old, check_exact=True)
    pd.testing.assert_series_equal(stock_after_purchase(bought, checked, old, day), before.stock_after_purchase(bought, checked, old, day),
                                   check_exact=True)
    assert available_amounts(bought, checked, day) == {food: before.available_for(bought, checked, food, day) for food in old["Food"]}
    return table


def random_kitchen(rng: np.random.Generator) -> tuple[pd.DataFrame, pd.DataFrame]:
    foods = [f"food {i}" for i in range(rng.integers(1, 9))]
    n, m = rng.integers(0, 40, 2)

    def days(k):  # up to 3 days in the future, and few enough days that some repeat
        return TODAY - pd.to_timedelta(rng.integers(-3, 60, k), unit="D")
    bought = pd.DataFrame({
        "id": range(n), "date": days(n), "food": rng.choice(foods, n), "quantity": rng.choice([.1, .25, .333, 1, 2.7, 12], n),
        "unit": rng.choice(["kg", "L", None], n), "total_price": rng.choice([np.nan, 0, 19.99, 45.5, 120], n),
        "category": rng.choice(["Dairy", None], n), "shelf_life_days": rng.choice([np.nan, 3, 30], n)})
    checked = pd.DataFrame({
        "id": range(m), "date": days(m), "food": rng.choice([*foods, "only checked"], m), "remaining": rng.choice([0, .1, .37, 1, 5], m),
        "wasted": rng.choice([0, 0, .2], m), "category": rng.choice(["Dairy", None], m), "unit": rng.choice(["kg", None], m),
        "shelf_life_days": rng.choice([np.nan, 5], m)})
    return bought, checked


@pytest.mark.parametrize("part", range(PARTS))
def test_random_kitchens_give_the_same_figures(part):
    rng = np.random.default_rng(part)
    for _ in range(KITCHENS // PARTS):
        same(*random_kitchen(rng))


MILK = [(10, "Milk", 2, 120), (6, "Milk", 1.5, 95.5), (6, "Rice", 5, 300)]


@pytest.mark.parametrize("bought, checked", [
    pytest.param([], [], id="nothing at all"),
    pytest.param([], [(9, "Milk", 1, 0), (2, "Milk", 0.5, 0.1)], id="no purchases"),
    pytest.param(MILK, [], id="no checks"),
    pytest.param(MILK, [(12, "Milk", 0.4, 0), (5, "Milk", 1, 0.2), (1, "Milk", 0.3, 0)], id="first event is a check"),
    pytest.param(MILK, [(5, "Milk", 1, 0), (5, "Milk", 0.7, 0.1), (1, "Milk", 0.2, 0)], id="two checks on one day"),
    pytest.param([(10, "Milk", 2, None), (6, "Milk", 1, None), (4, "Milk", 1, 0)], [(7, "Milk", 1, 0), (3, "Milk", 1, 0)], id="blank prices"),
    pytest.param([(10, "Milk", 2, 120), (-2, "Milk", 3, 150), (-1, "Rice", 1, 60)], [(5, "Milk", 1, 0), (-1, "Milk", 0.5, 0)], id="future dates"),
    pytest.param(MILK, [(8, "Milk", 9, 0), (3, "Milk", 4, 2)], id="impossible checks"),
])
def test_edge_cases_give_the_same_figures(bought, checked):
    same(buys(bought), checks(checked))


def test_the_edge_cases_are_what_they_say():
    impossible = same(buys(MILK), checks([(8, "Milk", 9, 0), (3, "Milk", 4, 2)]))
    assert impossible["Impossible"].tolist() == [True, False]
    blank = same(buys([(10, "Milk", 2, None)]), checks([(7, "Milk", 1, 0)]))
    assert blank["Spent"].isna().all()  # not known, never ₹0


def test_the_rows_handed_in_are_not_changed():
    bought, checked = random_kitchen(np.random.default_rng(99))
    copies = bought.copy(deep=True), checked.copy(deep=True)
    expected_stock(bought, checked, TODAY, periods(bought, checked))
    pd.testing.assert_frame_equal(bought, copies[0])
    pd.testing.assert_frame_equal(checked, copies[1])


def test_periods_worked_out_earlier_can_be_passed_along():
    bought, checked = random_kitchen(np.random.default_rng(7))
    table = periods(bought, checked)
    pd.testing.assert_frame_equal(analysis_frame(bought, checked, table), analysis_frame(bought, checked), check_exact=True)
    pd.testing.assert_frame_equal(expected_stock(bought, checked, TODAY, table), expected_stock(bought, checked, TODAY), check_exact=True)
    assert coverage(bought, checked, table) == coverage(bought, checked)
