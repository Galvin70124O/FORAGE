"""GET /api/home/all: everything the Home screen shows in one answer, with the slow figures worked out once.

It must say exactly what the three older routes say: other screens, and installed copies of the app, still use those."""

import sys

import pytest
from api_support import api_client, memory_store, sign_in
from test_api_home import EMAIL, TODAY, seed

BEN = "ben@example.invalid"
DAY = "2026-12-15"


@pytest.fixture(autouse=True)
def fixed_day(monkeypatch):
    monkeypatch.setattr("api.kitchen.server_today", lambda: TODAY.date())


@pytest.fixture
def ana_and_ben():
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, EMAIL, "Ana")
    sign_in(ben, BEN, "Ben")
    return store, ana, ben


def everything(client, lang="en", today=DAY):
    return client.get("/api/home/all", params={"today": today, "lang": lang})


def older_routes(client, lang="en"):
    return {"figures": client.get("/api/home", params={"today": DAY, "lang": lang}).json(),
            "pantry": client.get("/api/pantry", params={"day": DAY, "lang": lang}).json(),
            "shopping": client.get("/api/shopping", params={"today": DAY, "lang": lang}).json()}


@pytest.fixture
def calls(monkeypatch):
    """How often periods and expected_stock run, whichever module calls them."""
    counted = {"periods": 0, "expected_stock": 0}

    def counting(name, real):
        def wrapper(*args, **kwargs):
            counted[name] += 1
            return real(*args, **kwargs)
        return wrapper
    for name in counted:
        real = getattr(sys.modules["pantry"], name)
        wrapped = counting(name, real)
        for module in list(sys.modules.values()):
            if getattr(module, "__dict__", {}).get(name) is real:
                monkeypatch.setattr(module, name, wrapped)
    return counted


@pytest.mark.parametrize("history", [False, True])
@pytest.mark.parametrize("lang", ["en", "hi", "ta"])
def test_it_says_what_the_three_older_routes_say(ana_and_ben, history, lang):
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=history)
    body = everything(ana, lang).json()
    assert body == older_routes(ana, lang)
    assert body["pantry"]["foods"] and body["shopping"]["shown"] is history  # the fixture gives something to compare


def test_an_account_with_nothing_logged_is_empty(ana_and_ben):
    _, ana, _ = ana_and_ben
    body = everything(ana).json()
    assert body == older_routes(ana)
    assert body["figures"]["empty"] and body["pantry"]["empty"] and body["shopping"]["empty"]


def test_checks_without_any_purchase_still_give_a_pantry(ana_and_ben):
    store, ana, _ = ana_and_ben
    uid = store.find_user_id(EMAIL)
    row = store.add_purchase(uid, "2026-12-10", "Milk", 1, "L", 60)
    store.add_check(uid, "2026-12-12", "Milk", 0.5, 0)
    store.delete_purchase(uid, row)
    body = everything(ana).json()
    assert body == older_routes(ana)
    assert [food["food"] for food in body["pantry"]["foods"]] == ["Milk"]


@pytest.mark.parametrize("path", ["/api/home/all", "/api/home", "/api/pantry", "/api/shopping"])
def test_the_slow_figures_are_worked_out_once_per_request(ana_and_ben, calls, path):
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=True)
    assert ana.get(path).status_code == 200
    assert calls == {"periods": 1, "expected_stock": 1}
    assert ana.get(path).status_code == 200
    assert calls == {"periods": 2, "expected_stock": 2}  # worked out again: nothing is kept between requests


def test_each_person_gets_their_own_kitchen_whoever_asked_before(ana_and_ben):
    store, ana, ben = ana_and_ben
    seed(store, EMAIL, history=True)
    store.add_purchase(store.find_user_id(BEN), "2026-12-14", "Fish", 1, "kg", 400, shelf_life_days=2)
    first = everything(ana).json()
    assert [food["food"] for food in everything(ben).json()["pantry"]["foods"]] == ["Fish"]
    assert everything(ana).json() == first
    assert "Fish" not in str(first)


def test_it_needs_a_sign_in_and_a_real_nearby_day(ana_and_ben):
    store, ana, _ = ana_and_ben
    assert everything(api_client(store=store)).status_code == 401
    for bad in ("tomorrow", "1999-01-01", "2027-01-30"):
        assert everything(ana, today=bad).status_code == 422, bad
    assert everything(ana, lang="fr").status_code == 422
