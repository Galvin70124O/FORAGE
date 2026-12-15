"""The API's database store, built from DATABASE_URL (BUILD_PLAN 1.3)."""

from api_support import settings
from fastapi.testclient import TestClient
from sqlalchemy import inspect

from api.db import CONNECT_TIMEOUT_SECONDS, POOL_SIZE
from api.main import create_app

UNREACHABLE_NEON = "postgresql://user:pw@127.0.0.1:9/neondb?sslmode=require"  # port 9 (discard): nothing answers


def test_a_local_sqlite_url_gets_the_kitchen_tables_so_the_api_runs_without_neon(tmp_path):
    app = create_app(settings(DATABASE_URL=f"sqlite:///{(tmp_path / 'forage.db').as_posix()}",
                              PUBLIC_ORIGIN="http://localhost:8000"))  # local only: deployed refuses SQLite
    engine = app.state.store.engine
    try:
        assert {"users", "foods", "purchases", "pantry_checks", "settings"} <= set(inspect(engine).get_table_names())
    finally:
        engine.dispose()


def test_a_neon_url_uses_psycopg_and_a_small_pool_and_start_up_never_connects():
    app = create_app(settings(DATABASE_URL=UNREACHABLE_NEON))  # a connection attempt here would raise
    assert TestClient(app, base_url="https://testserver").get("/api/health").status_code == 200
    engine = app.state.store.engine
    assert engine.dialect.driver == "psycopg"
    assert engine.pool.size() == POOL_SIZE
    assert engine.pool.checkedin() + engine.pool.checkedout() == 0  # no connection was ever opened


def test_a_neon_connection_gives_up_well_inside_vercels_120_s_proxy_limit():
    engine = create_app(settings(DATABASE_URL=UNREACHABLE_NEON)).state.store.engine
    assert engine.url.query["connect_timeout"] == str(CONNECT_TIMEOUT_SECONDS)
    assert 2 * CONNECT_TIMEOUT_SECONDS + 2 < 120  # the store retries once after 1.5 s
    kept = create_app(settings(DATABASE_URL=UNREACHABLE_NEON + "&connect_timeout=5")).state.store.engine
    assert kept.url.query["connect_timeout"] == "5"  # a timeout already in DATABASE_URL wins
