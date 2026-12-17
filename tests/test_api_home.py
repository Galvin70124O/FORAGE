"""BUILD_PLAN 2.5: GET /api/home runs src/home.py on the signed-in person's rows and returns its figures as JSON.
The fixture is the one tests/test_home.py proved against the Streamlit page, so the API changes no figure."""

import pandas as pd
import pytest
from api_support import api_client, memory_store, sign_in

from home import WASTE_SHOWN_FROM, at_a_glance, basis, check_due_days, use_first
from kitchen import amount_text, round_rupees

TODAY = pd.Timestamp("2026-12-15")
EMAIL = "ana@example.invalid"


def seed(store, email: str, history: bool) -> None:
    uid = store.find_user_id(email)
    store.add_purchase(uid, "2026-11-20", "Milk", 1, "litre", 60, category="Dairy", shelf_life_days=5)
    store.add_purchase(uid, "2026-12-02", "Rice", 5, "kg", 300, category="Grains", shelf_life_days=180)
    store.add_purchase(uid, "2026-12-13", "Spinach", 0.5, "kg", 40, category="Vegetables", shelf_life_days=3)
    if history:
        for week in range(6):
            day = TODAY - pd.Timedelta(days=7 * week + 3)
            checked = day + pd.Timedelta(days=2)
            store.add_purchase(uid, day, "Bread", 1, "packet", 45, category="Bakery", shelf_life_days=4)
            store.add_purchase(uid, day, "Curd", 1, "kg", 55, category="Dairy", shelf_life_days=5)
            store.add_purchase(uid, day, "Paneer", 0.25, "kg", 80, category="Dairy", shelf_life_days=6)
            store.add_check(uid, checked, "Bread", 0.5, 0.2)
            store.add_check(uid, checked, "Curd", 0.6, 0.1)
            store.add_check(uid, checked, "Paneer", 0.05, 0.0)
        store.add_purchase(uid, TODAY, "Paneer", 2, "kg", 400, category="Dairy", shelf_life_days=6)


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


def home(client, today: str = "2026-12-15"):
    return client.get("/api/home", params={"today": today})


def test_an_account_with_nothing_logged_is_empty(ana_and_ben):
    _, ana, _ = ana_and_ben
    body = home(ana).json()
    assert body["empty"] is True
    assert body["use_first"] == []
    assert body["check_due_days"] is None


def test_a_new_cook_sees_what_expires_and_no_list_yet(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=False)
    body = home(ana).json()
    assert body["empty"] is False
    assert body["check_due_days"] is None
    assert body["use_first"] == [{"food": "Spinach", "quantity": 0.5, "unit": "kg", "amount": "500 g", "days_left": 1.0,
                                  "category": "Vegetables", "risk_value": None}]
    assert body["glance"] == {"spent": 340.0, "wasted": 0.0, "show_waste": False, "list_shown": False, "to_buy": None,
                              "last_check": None, "notes": [{"key": "no_check_yet", "values": {}}]}


def test_the_figures_are_exactly_what_src_home_computes(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=True)
    uid = store.find_user_id(EMAIL)
    buys, checks = store.purchases(uid), store.checks(uid)
    base = basis(buys, checks, TODAY)
    expected = at_a_glance(buys, checks, base, TODAY)

    body = home(ana).json()
    assert body["use_first"] == [{**card, "amount": amount_text(card["quantity"], card["unit"], card["food"])}
                                 for card in use_first(base, TODAY)]
    assert body["check_due_days"] == check_due_days(checks, TODAY)
    glance = body["glance"]
    wasted = round_rupees(expected["wasted"]) if expected["wasted"] >= WASTE_SHOWN_FROM else 0  # as the page words it
    assert (glance["spent"], glance["wasted"], glance["show_waste"], glance["list_shown"], glance["to_buy"]) == (
        round(expected["spent"]), wasted, expected["show_waste"], expected["list_shown"], expected["to_buy"])
    assert wasted > 0 and glance["wasted"] == wasted  # the fixture really throws food away: not a vacuous zero
    assert glance["last_check"] == expected["last_check"].strftime("%Y-%m-%d")
    assert [(note["key"], note["values"]) for note in glance["notes"]] == expected["notes"]
    assert glance["list_shown"] is True  # six weeks of checks unlock the list: the figures above are not all "unknown"


def test_a_person_sees_only_their_own_kitchen(ana_and_ben):
    store, ana, ben = ana_and_ben
    seed(store, EMAIL, history=True)
    assert home(ana).json()["empty"] is False
    assert home(ben).json()["empty"] is True


def test_the_day_comes_from_the_phone_and_must_be_a_real_nearby_date(ana_and_ben):
    _, ana, _ = ana_and_ben
    today = TODAY
    assert ana.get("/api/home").status_code == 200  # no day sent: the server's
    assert ana.get("/api/home", params={"today": today.strftime("%Y-%m-%d")}).status_code == 200
    assert ana.get("/api/home", params={"today": (today + pd.Timedelta(days=1)).strftime("%Y-%m-%d")}).status_code == 200
    for bad in ("tomorrow", "2026-13-45", "1999-01-01", (today + pd.Timedelta(days=30)).strftime("%Y-%m-%d")):
        assert ana.get("/api/home", params={"today": bad}).status_code == 422, bad


def test_a_food_with_no_category_gets_the_one_its_name_implies(ana_and_ben):
    store, ana, _ = ana_and_ben
    uid = store.find_user_id(EMAIL)
    store.add_purchase(uid, "2026-12-14", "Tomatoes", 1, "kg", 40, shelf_life_days=3)  # no category stored
    assert home(ana).json()["use_first"][0]["category"] == "Vegetables"


def test_the_amount_is_worded_in_the_language_asked_for(ana_and_ben):
    store, ana, _ = ana_and_ben
    uid = store.find_user_id(EMAIL)
    store.add_purchase(uid, "2026-12-14", "Biscuits", 2, None, 40, shelf_life_days=3)  # counted in "items"
    items = {lang: ana.get("/api/home", params={"today": "2026-12-15", "lang": lang}).json()["use_first"][0]["amount"]
             for lang in ("en", "hi", "ta")}
    assert items["en"] == "2 items"
    assert len({items["en"], items["hi"], items["ta"]}) == 3  # each in its own words
    assert ana.get("/api/home", params={"today": "2026-12-15", "lang": "fr"}).status_code == 422
