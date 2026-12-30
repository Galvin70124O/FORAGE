import os
import sys
from pathlib import Path

import db_guard  # first: it hides secrets.toml before any of the app's code loads
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))


def pytest_configure(config):
    config.addinivalue_line("markers", "postgres: store test against FORAGE_TEST_DATABASE_URL, a Postgres on this PC; "
                                       "skipped when it is not set")
    problem = db_guard.problem_in_settings()
    if problem:
        pytest.exit(problem, returncode=2)


def stop_if_refused() -> None:
    if db_guard.refused:
        pytest.exit(db_guard.refused[0], returncode=2)


def pytest_collection_finish():
    stop_if_refused()


@pytest.hookimpl(wrapper=True)
def pytest_runtest_protocol(item):
    result = yield
    stop_if_refused()
    return result


def postgres_url() -> str | None:
    """FORAGE_TEST_DATABASE_URL, when it is Postgres; pytest_configure has already checked that it is on this PC."""
    from store import normalise_database_url
    url = normalise_database_url(os.environ.get("FORAGE_TEST_DATABASE_URL", ""))
    return url if url.startswith("postgresql") else None


def make_raw_row(**overrides):
    """One valid raw demo record; override fields to make it invalid."""
    row = {
        "Date": "2025-03-01", "Food": "Milk", "Category": "Dairy", "Input_Method": "Manual Entry",
        "Source_Reference": "MAN-1", "Quantity_Unit": "L", "Quantity_Purchased": 2.0,
        "Quantity_Consumed": 1.2, "Quantity_Wasted": 0.3, "Quantity_Remaining": 0.5,
        "Price": 60.0, "Expiry_Days": 7, "Estimated_Expiry_Date": "2025-03-08",
        "Storage_Type": "Refrigerator", "Is_Festival": 0,
    }
    row.update(overrides)
    return row


@pytest.fixture
def daily_series():
    """Two foods, 60 days each, with distinct deterministic consumption patterns."""
    dates = pd.date_range("2025-01-01", periods=60, freq="D")
    rows = []
    for food, category, base in (("Milk", "Dairy", 2.0), ("Rice", "Grains", 5.0)):
        for i, date in enumerate(dates):
            rows.append({"Date": date, "Food": food, "Category": category, "Quantity_Unit": "kg",
                         "Quantity_Consumed": base + (i % 7) * 0.1 + i * 0.01, "Is_Festival": 0})
    return pd.DataFrame(rows)
