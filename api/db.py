"""The API's database: one Store per process, built from DATABASE_URL. Creating it never connects."""

from __future__ import annotations

from fastapi import Request
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url

from store import Store, normalise_database_url

POOL_SIZE = 2  # one worker on 0.1 CPU; Neon's free tier caps connections, and the Streamlit app shares them
POOL_OVERFLOW = 3
POOL_RECYCLE_SECONDS = 300  # same as the Streamlit app: drop connections before Neon closes idle ones
CONNECT_TIMEOUT_SECONDS = 10  # Neon wakes in about a second; without this an unreachable host hangs for minutes


def store_for(url: str) -> Store:
    """Neon (or any Postgres) URL: a small pre-pinged pool. SQLite URL: a local database with the tables made."""
    url = normalise_database_url(url)
    if url.startswith("sqlite"):
        store = Store(create_engine(url, pool_pre_ping=True, connect_args={"check_same_thread": False}))
        store.create_tables()  # local runs only: Neon's tables already exist (scripts/init_db.py) and stay as they are
        return store
    parsed = make_url(url)
    if "connect_timeout" not in parsed.query:
        parsed = parsed.update_query_dict({"connect_timeout": str(CONNECT_TIMEOUT_SECONDS)})
    return Store(create_engine(parsed, pool_pre_ping=True, pool_recycle=POOL_RECYCLE_SECONDS, pool_size=POOL_SIZE,
                               max_overflow=POOL_OVERFLOW))


def get_store(request: Request) -> Store:
    """FastAPI dependency: the app's Store (tests hand create_app their own)."""
    return request.app.state.store
