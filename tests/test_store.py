"""The data-access module: per-user isolation, idempotent setup, retries, imports; and identity rules."""

import uuid
from contextlib import contextmanager

import pandas as pd
import pytest
from conftest import postgres_url
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError

from identity import ALLOWED, LOCAL_EMAIL, NOT_ALLOWED, SIGN_IN, access, allowed_emails, mode, resolve_identity
from store import NotFound, Store


# The delete and undo tests also run on Postgres when a URL is configured (see conftest.postgres_url).
BOTH_BACKENDS = pytest.mark.parametrize("store", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)],
                                        indirect=True)


@pytest.fixture
def store(request):
    if getattr(request, "param", "sqlite") == "postgres":
        url = postgres_url()
        if not url:
            pytest.skip("no Postgres URL in .streamlit/secrets.toml [connections.sql_test] or FORAGE_TEST_DATABASE_URL")
        engine = create_engine(url, pool_pre_ping=True)
    else:
        engine = create_engine("sqlite://")
    s = Store(engine, retry_wait=0)
    s.create_tables()
    yield s
    engine.dispose()


@pytest.fixture
def two_users(store):
    """Two users with random emails, removed afterwards, so a shared Postgres database keeps nothing."""
    tag = uuid.uuid4().hex[:10]
    alice = store.user_id_for(f"alice-{tag}@example.invalid", "Alice")
    bob = store.user_id_for(f"bob-{tag}@example.invalid", "Bob")
    store.add_purchase(alice, "2026-03-01", "Milk", 2, "L", 120, category="Dairy", shelf_life_days=5)
    store.add_check(alice, "2026-03-04", "Milk", remaining=0.5, wasted=0.25)
    store.add_purchase(bob, "2026-03-01", "Rice", 5, "kg", 350)
    yield alice, bob
    store.delete_user(alice)
    store.delete_user(bob)


APP_DB = '[connections.sql]\nurl = "postgresql://u@app-db/x"\n'
TEST_DB = '[connections.sql_test]\nurl = "postgresql://u@test-db/x"\n'


def test_postgres_tests_read_only_the_test_database_key(tmp_path, monkeypatch):
    """The app's own database ([connections.sql], FORAGE_DATABASE_URL) is never a test target."""
    from conftest import postgres_url
    secrets = tmp_path / "secrets.toml"
    monkeypatch.delenv("FORAGE_TEST_DATABASE_URL", raising=False)
    monkeypatch.setenv("FORAGE_DATABASE_URL", "postgresql://u@app-db/x")
    secrets.write_text(APP_DB, encoding="utf-8")
    assert postgres_url(secrets) is None
    secrets.write_text(APP_DB + TEST_DB, encoding="utf-8")
    assert "@test-db/" in postgres_url(secrets)
    monkeypatch.setenv("FORAGE_TEST_DATABASE_URL", "postgres://u@env-db/x")
    assert "@env-db/" in postgres_url(secrets)


def test_a_production_url_stops_the_whole_run():
    from conftest import refuse_production
    with pytest.raises(pytest.exit.Exception, match="production"):
        refuse_production("postgresql://u:p@ep-still-pine-xxxxxxxx-pooler.neon.tech/db")
    refuse_production("postgresql://u:p@ep-other-branch-xxxxxxxx-pooler.neon.tech/db")
    refuse_production(None)


def test_create_tables_is_idempotent(store):
    store.create_tables()
    store.create_tables()
    assert store.foods(store.user_id_for("a@b.c")).empty


def test_user_ids_are_stable_and_case_insensitive(store):
    first = store.user_id_for("Alice@Example.com", "Alice")
    assert store.user_id_for("alice@example.com") == first
    assert store.user_id_for("bob@example.com") != first


@BOTH_BACKENDS
def test_find_user_id_reads_and_never_creates_a_user(store):
    email = f"carol-{uuid.uuid4().hex[:10]}@example.invalid"
    assert store.find_user_id(email) is None
    assert store.find_user_id(email) is None  # had the first lookup created the user, this would be an id
    assert store.find_user_id("  ") is None
    created = store.user_id_for(email, "Carol")
    try:
        assert store.find_user_id(email.upper()) == created
    finally:
        store.delete_user(created)


def test_users_only_read_their_own_rows(store, two_users):
    alice, bob = two_users
    assert store.purchases(alice)["food"].tolist() == ["Milk"]
    assert store.purchases(bob)["food"].tolist() == ["Rice"]
    assert store.checks(bob).empty and len(store.checks(alice)) == 1
    assert store.foods(bob)["name"].tolist() == ["Rice"]


def test_users_cannot_change_or_delete_each_others_rows(store, two_users):
    alice, bob = two_users
    alice_purchase = int(store.purchases(alice)["id"].iloc[0])
    alice_check = int(store.checks(alice)["id"].iloc[0])
    with pytest.raises(NotFound):
        store.update_purchase(bob, alice_purchase, quantity=99)
    with pytest.raises(NotFound):
        store.delete_purchase(bob, alice_purchase)
    with pytest.raises(NotFound):
        store.update_check(bob, alice_check, remaining=9)
    with pytest.raises(NotFound):
        store.delete_check(bob, alice_check)
    alice_food = int(store.foods(alice)["id"].iloc[0])
    with pytest.raises(NotFound):
        store.update_food(bob, alice_food, category="Hacked")
    assert store.purchases(alice)["quantity"].tolist() == [2]
    assert store.foods(alice)["category"].tolist() == ["Dairy"]


def test_same_food_name_is_separate_per_user(store, two_users):
    alice, bob = two_users
    store.add_purchase(bob, "2026-03-02", "milk", 1, "L", 60, category="Bob's dairy")
    assert store.foods(alice).set_index("name").loc["Milk", "category"] == "Dairy"
    assert store.foods(bob).set_index("name").loc["milk", "category"] == "Bob's dairy"


def test_food_names_match_regardless_of_case_and_spacing(store):
    user = store.user_id_for("c@d.e")
    store.add_purchase(user, "2026-03-01", "Brown  Bread", 1, "loaf", 45)
    store.add_purchase(user, "2026-03-03", " brown bread ", 1, "loaf", 45)
    assert len(store.foods(user)) == 1 and len(store.purchases(user)) == 2


def test_validation_rejects_impossible_values(store):
    user = store.user_id_for("v@x.y")
    with pytest.raises(ValueError):
        store.add_purchase(user, "2026-03-01", "Milk", 0)
    with pytest.raises(ValueError):
        store.add_check(user, "2026-03-01", "Milk", remaining=-1)
    with pytest.raises(ValueError):
        store.add_purchase(user, "2026-03-01", "  ", 1)


def test_one_check_per_food_per_day_is_updated_not_duplicated(store):
    user = store.user_id_for("p@q.r")
    store.add_check(user, "2026-03-01", "Milk", 1.0, 0)
    store.add_check(user, "2026-03-01", "milk", 0.5, 0.2)
    checks = store.checks(user)
    assert len(checks) == 1 and checks.iloc[0]["remaining"] == 0.5


def test_imports_skip_rows_already_present(store):
    user = store.user_id_for("i@j.k")
    rows = pd.DataFrame({"date": ["2026-03-01", "2026-03-02"], "food": ["Milk", "Eggs"],
                         "quantity": [2, 12], "unit": ["L", "piece"], "total_price": [120, 84]})
    assert store.import_purchases(user, rows) == (2, 0)
    assert store.import_purchases(user, rows) == (0, 2)
    checks = pd.DataFrame({"date": ["2026-03-05"], "food": ["milk"], "remaining": [0.5], "wasted": [0.0]})
    assert store.import_checks(user, checks) == (1, 0)
    assert store.import_checks(user, checks) == (0, 1)


def test_settings_are_per_user(store, two_users):
    alice, bob = two_users
    store.set_setting(alice, "week_start", "Monday")
    store.set_setting(alice, "week_start", "Sunday")
    assert store.get_setting(alice, "week_start") == "Sunday"
    assert store.get_setting(bob, "week_start", "unset") == "unset"


def test_a_dropped_connection_is_retried_once(store, monkeypatch):
    user = store.user_id_for("r@s.t")
    calls = {"n": 0}
    real_connect = store.engine.connect

    def flaky_connect():
        calls["n"] += 1
        if calls["n"] == 1:
            raise OperationalError("SELECT 1", {}, Exception("server closed the connection"))
        return real_connect()

    monkeypatch.setattr(store.engine, "connect", flaky_connect)
    assert store.foods(user).empty and calls["n"] == 2


AUTH = {"auth": {"redirect_uri": "z", "cookie_secret": "c",
                 "google": {"client_id": "x", "client_secret": "y", "server_metadata_url": "m"}},
        "ALLOWED_EMAILS": ["a@b.com", "Team.Mate@gmail.com"]}
SQL = {"connections": {"sql": {"url": "postgresql+psycopg://example"}}}


def test_local_user_is_impossible_when_auth_is_configured():
    assert resolve_identity(AUTH, None) is None
    assert resolve_identity(AUTH, {"is_logged_in": False}) is None
    assert resolve_identity({**AUTH, **SQL}, {"is_logged_in": True}) is None  # logged in but no email
    signed_in = resolve_identity(AUTH, {"is_logged_in": True, "email": "A@B.com", "name": "A"})
    assert signed_in.email == "a@b.com" and not signed_in.local and signed_in.email != LOCAL_EMAIL


def test_local_user_only_without_auth_and_modes():
    assert resolve_identity({}, None).local
    assert resolve_identity(SQL, None).local
    assert mode({}) == "single_user" and mode(SQL) == "single_user"
    assert mode({**AUTH, **SQL}) == "online" and mode(AUTH) == "misconfigured"


def test_database_urls_get_the_psycopg_driver():
    from store import normalise_database_url
    assert normalise_database_url("postgresql://u:p@h/db?sslmode=require").startswith("postgresql+psycopg://u:p@h/db")
    assert normalise_database_url("postgres://u@h/db").startswith("postgresql+psycopg://")
    assert normalise_database_url("sqlite:///x.db") == "sqlite:///x.db"


@BOTH_BACKENDS
def test_deleting_a_user_removes_only_their_rows(store, two_users):
    alice, bob = two_users
    store.set_setting(alice, "k", "v")
    store.set_setting(bob, "k", "bob's")
    store.add_check(bob, "2026-03-04", "Rice", remaining=2)
    store.delete_user(alice)
    assert store.purchases(alice).empty and store.checks(alice).empty and store.foods(alice).empty
    assert store.get_setting(alice, "k") is None
    assert store.purchases(bob)["food"].tolist() == ["Rice"]
    assert store.checks(bob)["remaining"].tolist() == [2.0] and store.foods(bob)["name"].tolist() == ["Rice"]
    assert store.get_setting(bob, "k") == "bob's"


def test_allowlist_decides_access_after_sign_in():
    assert access(AUTH, {"is_logged_in": True, "email": "A@B.com"})[0] == ALLOWED
    assert access(AUTH, {"is_logged_in": True, "email": "team.mate@gmail.com"})[0] == ALLOWED
    status, person = access(AUTH, {"is_logged_in": True, "email": "stranger@gmail.com", "name": "S"})
    assert status == NOT_ALLOWED and person.email == "stranger@gmail.com"
    assert resolve_identity(AUTH, {"is_logged_in": True, "email": "stranger@gmail.com"}) is None
    assert access(AUTH, None) == (SIGN_IN, None)


def test_missing_allowlist_fails_closed_and_accepts_a_comma_string():
    no_list = {"auth": AUTH["auth"]}
    assert access(no_list, {"is_logged_in": True, "email": "a@b.com"})[0] == NOT_ALLOWED
    assert allowed_emails({"ALLOWED_EMAILS": "x@y.com, Z@w.com"}) == {"x@y.com", "z@w.com"}


def test_indexes_on_user_and_date_exist_after_setup(store):
    from sqlalchemy import inspect
    names = {ix["name"] for table in ("purchases", "pantry_checks") for ix in inspect(store.engine).get_indexes(table)}
    assert {"ix_purchases_user_date", "ix_pantry_checks_user_date"} <= names
    store.create_tables()  # still idempotent with indexes present


@BOTH_BACKENDS
def test_restore_puts_deleted_rows_back_for_that_user_only(store, two_users):
    alice, bob = two_users
    bought = store.purchases(alice).drop(columns="id").to_dict("records")
    checked = store.checks(alice).drop(columns="id").to_dict("records")
    for row in store.purchases(alice)["id"]:
        store.delete_purchase(alice, int(row))
    for row in store.checks(alice)["id"]:
        store.delete_check(alice, int(row))
    assert store.restore(alice, "purchases", bought) == 1 and store.restore(alice, "checks", checked) == 1
    assert store.purchases(alice)[["food", "quantity", "unit", "total_price"]].values.tolist() == [["Milk", 2.0, "L", 120.0]]
    assert store.checks(alice)[["food", "remaining", "wasted"]].values.tolist() == [["Milk", 0.5, 0.25]]
    assert store.purchases(bob)["food"].tolist() == ["Rice"] and store.checks(bob).empty
    assert store.restore(alice, "checks", checked) == 0  # that day's check is back already: not duplicated


@BOTH_BACKENDS
def test_delete_all_for_one_user_leaves_other_users_and_other_tables(store, two_users):
    alice, bob = two_users
    store.add_check(bob, "2026-03-04", "Rice", remaining=2)
    assert store.delete_all_purchases(alice) == 1
    assert store.purchases(alice).empty
    assert len(store.checks(alice)) == 1 and store.foods(alice)["name"].tolist() == ["Milk"]  # checks and foods stay
    assert store.purchases(bob)["food"].tolist() == ["Rice"] and len(store.checks(bob)) == 1
    assert store.delete_all_checks(alice) == 1 and store.checks(alice).empty
    assert len(store.checks(bob)) == 1 and store.purchases(bob)["food"].tolist() == ["Rice"]
    assert store.delete_all_checks(alice) == 0  # nothing left: no error


@BOTH_BACKENDS
def test_delete_rows_returns_only_what_it_deleted_and_never_touches_another_user(store, two_users):
    """A double tap on "Delete selected" must not crash, and Undo must not put back rows this tap did not delete."""
    alice, bob = two_users
    mine = int(store.purchases(alice)["id"].iloc[0])
    theirs = int(store.purchases(bob)["id"].iloc[0])
    assert store.delete_rows(alice, "purchases", [mine, theirs]) == [mine]
    assert store.delete_rows(alice, "purchases", [mine]) == []  # second tap: already gone
    assert store.purchases(bob)["id"].tolist() == [theirs]
    check = int(store.checks(alice)["id"].iloc[0])
    assert store.delete_rows(alice, "checks", [check]) == [check] and store.checks(alice).empty


# Phase 4.1: Reset my account clears kitchen data only; the login row and settings stay (decision 16).
def user_exists(store, user_id: int) -> bool:
    from sqlalchemy import select

    from store import users
    with store.engine.connect() as conn:
        return conn.execute(select(users.c.id).where(users.c.id == user_id)).scalar() is not None


@BOTH_BACKENDS
def test_reset_removes_only_this_users_kitchen_rows_and_keeps_the_login_and_settings(store, two_users):
    alice, bob = two_users
    store.set_setting(alice, "lang", "hi")
    store.set_setting(bob, "lang", "ta")
    store.add_check(bob, "2026-03-04", "Rice", remaining=2)
    counts = store.reset_user(alice)
    assert counts == {"purchases": 1, "checks": 1, "foods": 1}
    assert store.purchases(alice).empty and store.checks(alice).empty and store.foods(alice).empty
    assert user_exists(store, alice) and store.get_setting(alice, "lang") == "hi"
    assert store.purchases(bob)["food"].tolist() == ["Rice"] and store.checks(bob)["remaining"].tolist() == [2.0]
    assert store.foods(bob)["name"].tolist() == ["Rice"] and store.get_setting(bob, "lang") == "ta"
    assert store.reset_user(alice) == {"purchases": 0, "checks": 0, "foods": 0}  # a second reset finds nothing


@BOTH_BACKENDS
def test_a_deleted_accounts_id_is_never_given_to_another_account(store):
    email = f"{uuid.uuid4().hex}@test.invalid"  # the session cookie names the account by its id (api/auth.py)
    old = store.user_id_for(email)
    store.delete_user(old)
    new = store.user_id_for(email)
    store.delete_user(new)
    assert new != old


@contextmanager
def deletes_refused_on(store, table: str):
    """SQLite refuses any delete from this table while inside: the last step of the transaction fails."""
    with store.engine.begin() as conn:
        conn.exec_driver_sql("PRAGMA foreign_keys=ON")
        conn.exec_driver_sql(f"CREATE TRIGGER stop_{table} BEFORE DELETE ON {table} BEGIN SELECT RAISE(ABORT, 'stopped'); END")
    try:
        yield
    finally:
        with store.engine.begin() as conn:
            conn.exec_driver_sql(f"DROP TRIGGER stop_{table}")


def test_a_reset_that_fails_at_the_last_step_deletes_nothing(store, two_users):
    alice, _ = two_users
    with deletes_refused_on(store, "foods"), pytest.raises(Exception, match="stopped"):
        store.reset_user(alice)
    assert len(store.purchases(alice)) == 1 and len(store.checks(alice)) == 1 and len(store.foods(alice)) == 1


def test_a_delete_that_fails_at_the_last_step_deletes_nothing(store, two_users):
    alice, _ = two_users
    store.set_setting(alice, "lang", "hi")
    with deletes_refused_on(store, "users"), pytest.raises(Exception, match="stopped"):
        store.delete_user(alice)
    assert len(store.purchases(alice)) == 1 and len(store.checks(alice)) == 1 and len(store.foods(alice)) == 1
    assert user_exists(store, alice) and store.get_setting(alice, "lang") == "hi"
