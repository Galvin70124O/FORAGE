"""BUILD_PLAN 2.8: GET /api/shopping runs the Streamlit page's own functions (src/pantry.buy_list, src/kitchen.shopping_items)
on the signed-in person's rows. The fixture is the one tests/test_api_home.py uses."""

import pandas as pd
import pytest
from api_support import api_client, memory_store, sign_in
from test_api_home import EMAIL, TODAY, seed

from kitchen import food_category, shopping_items
from pantry import buy_list, coverage, expected_stock, stock_batches, unlocked, weeks_to_go


@pytest.fixture(autouse=True)
def fixed_day(monkeypatch):
    monkeypatch.setattr("api.kitchen.server_today", lambda: TODAY.date())


@pytest.fixture
def ana_and_ben():
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, EMAIL, "Ana")
    sign_in(ben, "ben@example.invalid", "Ben")
    return store, ana, ben


def shopping(client, **params):
    return client.get("/api/shopping", params={"today": "2026-12-15", **params})


def test_an_account_with_nothing_logged_is_empty(ana_and_ben):
    _, ana, _ = ana_and_ben
    assert shopping(ana).json() == {"empty": True, "shown": False, "reliable": False, "items": [], "enough": [], "weeks_to_go": None,
                                    "own": []}


def test_purchases_without_a_pantry_check_show_no_list_yet(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=False)
    body = shopping(ana).json()
    assert (body["empty"], body["shown"], body["items"], body["enough"]) == (False, False, [], [])


def test_the_list_is_exactly_what_the_streamlit_page_would_show(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=True)
    uid = store.find_user_id(EMAIL)
    buys, checks = store.purchases(uid), store.checks(uid)
    cover = coverage(buys, checks)
    shown, reliable, _ = unlocked("buy_list", cover)
    stock = expected_stock(buys, checks, TODAY)
    items, enough = shopping_items(buy_list(stock, stock_batches(buys, stock), TODAY, 7))
    assert shown and items  # the fixture must give something to compare

    body = shopping(ana).json()
    assert (body["shown"], body["reliable"]) == (shown, reliable)
    assert [(item["food"], item["amount"]) for item in body["items"]] == items
    assert [item["food"] for item in body["enough"]] == enough
    categories = stock.set_index("Food")["Category"].to_dict()
    assert all(item["category"] == food_category(item["food"], categories[item["food"]]) for item in body["items"])
    expected_weeks = None if reliable else weeks_to_go("weeks", 3 - cover.get("weeks", 0), cover) or None
    assert body["weeks_to_go"] == expected_weeks


def test_each_person_gets_a_list_from_their_own_rows_only(ana_and_ben):
    store, ana, ben = ana_and_ben
    seed(store, EMAIL, history=True)
    assert shopping(ana).json()["items"]
    body = shopping(ben).json()
    assert (body["empty"], body["items"], body["enough"]) == (True, [], [])


def test_amounts_follow_the_language_asked_for(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=True)
    english = [item["amount"] for item in shopping(ana, lang="en").json()["items"]]
    assert english and all(isinstance(amount, str) and amount for amount in english)
    assert shopping(ana, lang="fr").status_code == 422


def test_the_day_must_be_close_to_the_servers(ana_and_ben):
    _, ana, _ = ana_and_ben
    assert shopping(ana, today="2026-12-16").status_code == 200
    assert shopping(ana, today="2026-12-30").status_code == 422
    assert shopping(ana, today="tomorrow").status_code == 422


def test_the_server_day_is_used_when_the_phone_sends_none(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=True)
    assert ana.get("/api/shopping").json() == shopping(ana).json()
