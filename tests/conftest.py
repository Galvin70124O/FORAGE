import os
import sys
import tomllib
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))


def pytest_configure(config):
    config.addinivalue_line("markers", "postgres: store test against the Postgres URL in .streamlit/secrets.toml "
                                       "(a Neon test branch, never production); skipped when there is none")


def postgres_url() -> str | None:
    """FORAGE_DATABASE_URL or [connections.sql] url, as the scripts read it, but only when it is Postgres."""
    from store import normalise_database_url
    url = os.environ.get("FORAGE_DATABASE_URL")
    secrets = ROOT / ".streamlit" / "secrets.toml"
    if not url and secrets.exists():
        url = tomllib.loads(secrets.read_text(encoding="utf-8")).get("connections", {}).get("sql", {}).get("url")
    url = normalise_database_url(url) if url else None
    return url if url and url.startswith("postgresql") else None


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
