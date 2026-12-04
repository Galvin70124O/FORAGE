import os
import sys
import tomllib
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))


SECRETS = ROOT / ".streamlit" / "secrets.toml"
PRODUCTION_ENDPOINT = "ep-still-pine"  # the default (production) Neon branch: tests must never reach it


def pytest_configure(config):
    config.addinivalue_line("markers", "postgres: store test against [connections.sql_test] url in "
                                       ".streamlit/secrets.toml or FORAGE_TEST_DATABASE_URL (a Neon test branch); "
                                       "skipped when neither is set")
    refuse_production(postgres_url())


def postgres_url(secrets: Path = SECRETS) -> str | None:
    """FORAGE_TEST_DATABASE_URL or [connections.sql_test] url, when it is Postgres. Never the app's own
    database ([connections.sql], FORAGE_DATABASE_URL), so a production URL there cannot become a test target."""
    from store import normalise_database_url
    url = os.environ.get("FORAGE_TEST_DATABASE_URL")
    if not url and secrets.exists():
        url = tomllib.loads(secrets.read_text(encoding="utf-8")).get("connections", {}).get("sql_test", {}).get("url")
    url = normalise_database_url(url) if url else None
    return url if url and url.startswith("postgresql") else None


def refuse_production(url: str | None) -> None:
    """Stop the whole run, before any test connects, if the test database is the production branch."""
    if url and PRODUCTION_ENDPOINT in url:
        pytest.exit("The Postgres test URL points at the production Neon branch. Point [connections.sql_test] "
                    "(or FORAGE_TEST_DATABASE_URL) at the test branch.", returncode=2)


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
