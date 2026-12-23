"""BUILD_PLAN 2.7: the pantry check's routes. GET /api/pantry lists what should be on hand; POST /api/pantry/check
saves one food's level (or exact amounts) the way the Streamlit page does. Every person checks only their own foods."""

import datetime as dt

import pytest
from api_support import WRITE, api_client, memory_store, sign_in

TODAY = dt.date(2026, 12, 15)
ANA, BEN = "ana@example.invalid", "ben@example.invalid"


@pytest.fixture(autouse=True)
def fixed_day(monkeypatch):
    monkeypatch.setattr("api.kitchen.server_today", lambda: TODAY)


@pytest.fixture
def ana_and_ben():
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, ANA, "Ana")
    sign_in(ben, BEN, "Ben")
    return store, ana, ben


def buy(store, email, day, food, quantity, unit, price=None, **extra):
    store.add_purchase(store.find_user_id(email), day, food, quantity, unit, price, **extra)


def seed(store):
    buy(store, ANA, "2026-12-01", "Rice", 5, "kg", 300, category="Grains", shelf_life_days=180)
    buy(store, ANA, "2026-12-10", "Milk", 2, "L", 120, category="Dairy", shelf_life_days=5)


def pantry(client, **params):
    return client.get("/api/pantry", params=params)


def check(client, food="Milk", day="2026-12-15", **fields):
    return client.post("/api/pantry/check", json={"date": day, "food": food, **fields}, headers=WRITE)


def saved(client):
    return [(row["food"], row["remaining"], row["wasted"]) for row in client.get("/api/checks").json()]


def test_an_account_with_no_purchases_has_nothing_to_check(ana_and_ben):
    _, ana, _ = ana_and_ben
    assert pantry(ana).json() == {"empty": True, "foods": []}


def test_foods_come_most_recently_bought_first_with_what_is_expected_and_how_full_is_full(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    body = pantry(ana).json()
    assert body["empty"] is False
    assert [food["food"] for food in body["foods"]] == ["Milk", "Rice"]
    milk = body["foods"][0]
    assert (milk["category"], milk["unit"], milk["available"], milk["full_text"]) == ("Dairy", "L", 2.0, "2 L")
    assert milk["expected"] == 2.0 and milk["expected_text"] == "2 L"
    assert milk["days_left"] == pytest.approx(0.0)  # 5 days after 10 Dec is 15 Dec


def test_full_means_what_was_left_at_the_last_check_plus_what_was_bought_since(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    assert check(ana, "Milk", "2026-12-12", level="half").status_code == 201  # 1 L left
    buy(store, ANA, "2026-12-14", "Milk", 1, "L", 60)
    milk = next(food for food in pantry(ana).json()["foods"] if food["food"] == "Milk")
    assert milk["available"] == 2.0  # 1 L left + 1 L bought since


def test_each_food_says_when_it_was_last_checked_and_how_much_there_was_after_the_last_purchase(ana_and_ben):
    store, ana, ben = ana_and_ben
    seed(store)
    buy(store, BEN, "2026-12-10", "Milk", 9, "L", 500)
    assert check(ben, "Milk", "2026-12-14", left=3).status_code == 201  # Ben's check is not Ana's
    milk = next(food for food in pantry(ana).json()["foods"] if food["food"] == "Milk")
    assert milk["last_check"] is None and milk["after_purchase"] is None  # never checked: unknown, not full
    assert check(ana, "Milk", "2026-12-14", left=1).status_code == 201
    milk = next(food for food in pantry(ana, day="2026-12-14").json()["foods"] if food["food"] == "Milk")
    assert (milk["last_check"], milk["after_purchase"], milk["expected"]) == ("2026-12-14", 2.0, 1.0)


@pytest.mark.parametrize("level, left", [("full", 2.0), ("half", 1.0), ("almost_empty", 0.2), ("finished", 0.0)])
def test_a_level_saves_that_share_of_what_was_available(ana_and_ben, level, left):
    store, ana, _ = ana_and_ben
    seed(store)
    response = check(ana, level=level)
    assert response.status_code == 201
    assert saved(ana) == [("Milk", pytest.approx(left), 0.0)]
    assert response.json()["left_text"]


def test_what_was_thrown_away_is_taken_first_and_the_level_applies_to_the_rest(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    check(ana, level="half", waste="about_half")  # 2 L: 1 L thrown, half of the other litre left
    assert saved(ana) == [("Milk", pytest.approx(0.5), pytest.approx(1.0))]


def test_exact_amounts_are_saved_as_typed(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    assert check(ana, left=0.75, wasted=0.25).status_code == 201
    assert saved(ana) == [("Milk", 0.75, 0.25)]


def test_more_left_and_thrown_than_was_available_is_refused_and_saves_nothing(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    response = check(ana, left=1.5, wasted=1.0)
    assert (response.status_code, response.json()["detail"]) == (422, "too_much")
    assert saved(ana) == []


@pytest.mark.parametrize("fields", [{}, {"level": "half", "left": 1}, {"level": "lots"}, {"left": -1}, {"left": 1, "wasted": -1},
                                    {"level": "half", "waste": "everything"}])
def test_a_check_needs_a_level_or_exact_amounts_and_nothing_odd(ana_and_ben, fields):
    store, ana, _ = ana_and_ben
    seed(store)
    assert check(ana, **fields).status_code == 422
    assert saved(ana) == []


def test_a_food_that_was_never_bought_cannot_be_checked(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    buy(store, BEN, "2026-12-10", "Quinoa", 1, "kg")
    for food in ("Quinoa", "Dragon fruit"):
        response = check(ana, food, level="full")
        assert (response.status_code, response.json()["detail"]) == (404, "unknown_food")
    assert saved(ana) == []


def test_each_person_sees_and_checks_only_their_own_foods(ana_and_ben):
    store, ana, ben = ana_and_ben
    seed(store)
    buy(store, BEN, "2026-12-10", "Quinoa", 1, "kg")
    assert [food["food"] for food in pantry(ben).json()["foods"]] == ["Quinoa"]
    assert check(ben, "Quinoa", level="half").status_code == 201
    assert saved(ana) == []
    assert [row[0] for row in saved(ben)] == ["Quinoa"]


def test_a_food_name_is_matched_whatever_its_case_or_spacing(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    assert check(ana, "  milk ", level="full").status_code == 201
    assert [row[0] for row in saved(ana)] == ["Milk"]


def test_a_check_can_be_dated_in_the_past_but_not_after_tomorrow(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    assert check(ana, day="2026-12-11", level="half").status_code == 201
    assert check(ana, day="2026-12-16", level="half").status_code == 201  # India is ahead of the server's date
    late = check(ana, day="2026-12-17", level="half")
    assert (late.status_code, late.json()["detail"]) == (422, "future_date")
    assert pantry(ana, day="2026-12-17").status_code == 422
    assert pantry(ana, day="2026-12-11").status_code == 200


def test_the_amounts_come_back_in_the_language_asked_for(ana_and_ben):
    store, ana, _ = ana_and_ben
    buy(store, ANA, "2026-12-10", "Soap", 3, "unit")
    english = pantry(ana, lang="en").json()["foods"][0]["expected_text"]
    assert english != pantry(ana, lang="hi").json()["foods"][0]["expected_text"]
    assert pantry(ana, lang="fr").status_code == 422


def test_a_check_needs_the_write_header(ana_and_ben):
    store, ana, _ = ana_and_ben
    seed(store)
    assert ana.post("/api/pantry/check", json={"date": "2026-12-15", "food": "Milk", "level": "full"}).status_code == 403
