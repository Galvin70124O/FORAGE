"""BUILD_PLAN 2.6: the "I bought" screen's routes. GET /api/bought (usual foods, repeat choices, recent rows),
GET /api/bought/food (unit, everyday amounts and last price for one food), POST /api/bought/repeat, and the
rule that a purchase cannot be dated after tomorrow. Every person sees and repeats only their own rows."""

import datetime as dt
import time
from concurrent.futures import ThreadPoolExecutor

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


def screen(client, **params):
    return client.get("/api/bought", params={"today": "2026-12-15", **params})


def test_a_new_account_gets_starter_foods_and_nothing_to_repeat(ana_and_ben):
    _, ana, _ = ana_and_ben
    body = screen(ana).json()
    assert body["tiles"][:3] == ["Milk", "Bread", "Eggs"]
    assert body["names"] == []
    assert body["repeat_last"] is None
    assert body["repeat_week"] == []
    assert body["recent"] == []


def test_usual_foods_repeat_choices_and_recent_rows_come_from_the_person_own_purchases(ana_and_ben):
    store, ana, ben = ana_and_ben
    buy(store, ANA, "2026-12-01", "Milk", 1, "L", 60, category="Dairy")
    buy(store, ANA, "2026-12-10", "Milk", 1, "L", 62)
    buy(store, ANA, "2026-12-12", "Paneer", 0.25, "kg", 80, category="Dairy")
    buy(store, BEN, "2026-12-14", "Quinoa", 5, "kg", 300)

    body = screen(ana).json()
    assert body["tiles"][:2] == ["Milk", "Paneer"]
    assert body["names"] == []  # every food she has bought is already a tile
    assert body["repeat_last"] == {"food": "Paneer", "amount": "250 g"}
    assert body["repeat_week"] == [{"food": "Milk", "amount": "1 litre"}, {"food": "Paneer", "amount": "250 g"}]
    assert [row["food"] for row in body["recent"]] == ["Paneer", "Milk", "Milk"]
    assert body["recent"][0] == {"id": body["recent"][0]["id"], "date": "2026-12-12", "food": "Paneer",
                                 "amount": "250 g", "price": 80.0}
    assert "Quinoa" not in str(body)  # nothing of Ben's reaches Ana
    assert screen(ben).json()["repeat_last"] == {"food": "Quinoa", "amount": "5 kg"}


def test_foods_outside_the_usual_tiles_are_offered_for_search(ana_and_ben):
    store, ana, _ = ana_and_ben
    for number in range(10):
        buy(store, ANA, "2026-12-01", f"Food {number}", 1, "kg")
    buy(store, ANA, "2026-12-02", "Zucchini", 1, "kg")
    body = screen(ana).json()
    assert len(body["tiles"]) == 9
    assert set(body["names"]) | set(body["tiles"]) >= {"Zucchini"}
    assert not set(body["names"]) & set(body["tiles"])


def test_every_food_on_the_screen_has_its_type_the_persons_own_first(ana_and_ben):
    store, ana, ben = ana_and_ben
    buy(store, ANA, "2026-12-02", "Murukku", 1, "pack", category="Snacks")
    buy(store, ANA, "2026-12-03", "Zorbo", 1, "pack")
    buy(store, BEN, "2026-12-03", "Murukku", 1, "pack", category="Bakery")
    body = screen(ana).json()
    kinds = body["categories"]
    assert set(kinds) == {*body["tiles"], *body["names"], *(row["food"] for row in body["recent"])}
    assert (kinds["Murukku"], kinds["Milk"], kinds["Zorbo"]) == ("Snacks", "Dairy", None)
    assert screen(ben).json()["categories"]["Murukku"] == "Bakery"


def test_the_day_must_be_close_to_the_servers(ana_and_ben):
    _, ana, _ = ana_and_ben
    assert screen(ana, today="2026-12-16").status_code == 200
    assert screen(ana, today="2026-12-30").status_code == 422
    assert screen(ana, lang="fr").status_code == 422


def test_amounts_follow_the_language_asked_for(ana_and_ben):
    store, ana, _ = ana_and_ben
    buy(store, ANA, "2026-12-10", "Soap", 3, "unit")
    english = screen(ana).json()["repeat_last"]["amount"]
    hindi = screen(ana, lang="hi").json()["repeat_last"]["amount"]
    assert english != hindi


def test_units_are_translated_on_screen_and_never_in_what_is_saved(ana_and_ben):
    store, ana, _ = ana_and_ben
    buy(store, ANA, "2026-12-10", "Coriander", 1, "bunch")
    choice = ana.get("/api/bought/food", params={"name": "Coriander", "lang": "hi"}).json()
    assert choice["presets"][0] == {"label": "1 गुच्छा", "value": 1.0}
    assert (choice["unit"], choice["default_value"]) == ("bunch", 1.0)  # what the form sends back to be saved
    assert screen(ana, lang="ta").json()["repeat_last"]["amount"] == "1 கட்டு"
    assert ana.post("/api/bought/repeat", json={"which": "last", "date": "2026-12-15"}, headers=WRITE).status_code == 200
    assert [row["unit"] for row in ana.get("/api/purchases").json()] == ["bunch", "bunch"]


def test_a_known_food_returns_its_own_unit_last_price_and_everyday_amounts(ana_and_ben):
    store, ana, _ = ana_and_ben
    buy(store, ANA, "2026-12-10", "Milk", 2, "L", 120, category="Dairy", shelf_life_days=4)
    body = ana.get("/api/bought/food", params={"name": "  milk "}).json()
    assert body["food"] == "Milk"
    assert body["known"] is True
    assert (body["unit"], body["category"], body["shelf_life_days"]) == ("L", "Dairy", 4)
    assert body["last_price"] == 120.0
    assert body["presets"][0] == {"label": "½ litre", "value": 0.5}
    assert body["default_value"] == 2.0  # what was bought last time is already chosen


def test_a_new_food_gets_a_guess_and_is_not_known(ana_and_ben):
    _, ana, _ = ana_and_ben
    body = ana.get("/api/bought/food", params={"name": "Paneer"}).json()
    assert (body["known"], body["unit"], body["category"], body["shelf_life_days"]) == (False, "g", "Dairy", 5)
    assert body["last_price"] is None
    assert body["default_value"] is None
    unknown = ana.get("/api/bought/food", params={"name": "Dragon fruit"}).json()
    assert (unknown["unit"], unknown["category"]) == ("unit", "Other")


def test_another_persons_food_is_not_known_to_me(ana_and_ben):
    store, ana, _ = ana_and_ben
    buy(store, BEN, "2026-12-10", "Quinoa", 1, "kg", 400)
    body = ana.get("/api/bought/food", params={"name": "Quinoa"}).json()
    assert body["known"] is False
    assert body["last_price"] is None


@pytest.mark.parametrize("name", ["", "   ", "x" * 121])
def test_a_food_name_must_be_one_to_120_characters(ana_and_ben, name):
    _, ana, _ = ana_and_ben
    assert ana.get("/api/bought/food", params={"name": name}).status_code == 422


def repeat(client, which, day="2026-12-15"):
    return client.post("/api/bought/repeat", json={"which": which, "date": day}, headers=WRITE)


def test_repeat_last_adds_the_last_purchase_dated_today(ana_and_ben):
    store, ana, ben = ana_and_ben
    buy(store, ANA, "2026-12-10", "Milk", 2, "L", 120)
    buy(store, BEN, "2026-12-11", "Rice", 5, "kg", 300)
    assert repeat(ana, "last").json() == {"added": 1}
    rows = ana.get("/api/purchases").json()
    assert [(row["date"], row["food"], row["quantity"], row["unit"], row["total_price"]) for row in rows] == [
        ("2026-12-10", "Milk", 2.0, "L", 120.0), ("2026-12-15", "Milk", 2.0, "L", 120.0)]
    assert len(ben.get("/api/purchases").json()) == 1


def test_repeat_week_adds_every_row_from_the_last_seven_days_and_none_from_anyone_else(ana_and_ben):
    store, ana, ben = ana_and_ben
    buy(store, ANA, "2026-12-09", "Milk", 1, "L", 60)
    buy(store, ANA, "2026-12-12", "Bread", 1, "loaf", 45)
    buy(store, ANA, "2026-11-01", "Old", 1, "kg", 10)  # outside the week
    buy(store, BEN, "2026-12-12", "Rice", 5, "kg", 300)
    assert repeat(ana, "week").json() == {"added": 2}
    today_rows = [row["food"] for row in ana.get("/api/purchases").json() if row["date"] == "2026-12-15"]
    assert sorted(today_rows) == ["Bread", "Milk"]
    assert len(ben.get("/api/purchases").json()) == 1


def test_repeating_with_nothing_to_repeat_says_so(ana_and_ben):
    _, ana, _ = ana_and_ben
    for which in ("last", "week"):
        response = repeat(ana, which)
        assert (response.status_code, response.json()["detail"]) == (404, "nothing_to_repeat")


def test_repeat_needs_the_write_header_a_known_choice_and_a_close_day(ana_and_ben):
    store, ana, _ = ana_and_ben
    buy(store, ANA, "2026-12-10", "Milk", 1, "L", 60)
    assert ana.post("/api/bought/repeat", json={"which": "last", "date": "2026-12-15"}).status_code == 403
    assert repeat(ana, "everything").status_code == 422
    assert repeat(ana, "last", "2027-02-01").status_code == 422
    assert len(ana.get("/api/purchases").json()) == 1


# --- a row sent again after a lost reply (the bill reader names each row it sends) ---------

def send_row(client, key=None, **changes):
    row = {"date": "2026-12-15", "food": "Milk", "quantity": 2, "unit": "L", "total_price": 120, **changes}
    response = client.post("/api/purchases", json=row if key is None else {**row, "key": key}, headers=WRITE)
    assert response.status_code == 201
    return response.json()["id"]


def rows(client):
    return [(row["food"], row["quantity"], row["total_price"]) for row in client.get("/api/purchases").json()]


def test_a_row_sent_twice_under_one_name_is_saved_once_with_what_was_sent_last(ana_and_ben):
    _, ana, _ = ana_and_ben
    first = send_row(ana, "row-1")
    assert send_row(ana, "row-1") == first
    assert send_row(ana, "row-1", quantity=3, food="Curd") == first  # corrected before Save was tapped again
    assert rows(ana) == [("Curd", 3, 120)]


def test_rows_with_other_names_or_none_are_all_saved(ana_and_ben):
    _, ana, _ = ana_and_ben
    for key in ("row-1", "row-2", None, None):  # two packets of the same milk are two purchases
        send_row(ana, key)
    assert len(rows(ana)) == 4


def test_a_row_name_is_the_persons_own(ana_and_ben):
    _, ana, ben = ana_and_ben
    send_row(ana, "row-1")
    send_row(ben, "row-1", food="Rice")
    assert rows(ana) == [("Milk", 2, 120)] and rows(ben) == [("Rice", 2, 120)]


def test_a_named_row_deleted_since_is_saved_again(ana_and_ben):
    _, ana, _ = ana_and_ben
    assert ana.delete(f"/api/purchases/{send_row(ana, 'row-1')}", headers=WRITE).status_code == 204
    send_row(ana, "row-1")
    assert rows(ana) == [("Milk", 2, 120)]


def test_a_row_sent_again_while_the_first_is_still_being_saved_is_saved_once(ana_and_ben, monkeypatch):
    store, ana, _ = ana_and_ben
    save = store.add_purchase

    def slowly(*args, **kwargs):
        time.sleep(0.3)
        return save(*args, **kwargs)
    monkeypatch.setattr(store, "add_purchase", slowly)
    with ThreadPoolExecutor(2) as pool:
        ids = list(pool.map(lambda _: send_row(ana, "row-1"), range(2)))
    assert ids[0] == ids[1] and len(rows(ana)) == 1


def test_only_the_latest_row_names_are_remembered(ana_and_ben, monkeypatch):
    monkeypatch.setattr("api.kitchen.MAX_ROW_NAMES", 2)
    _, ana, _ = ana_and_ben
    for key in ("a", "b", "c"):
        send_row(ana, key)
    assert [key for _, key in ana.app.state.named_rows.ids] == ["b", "c"]


def test_a_purchase_cannot_be_dated_after_tomorrow(ana_and_ben):
    _, ana, _ = ana_and_ben
    body = {"food": "Milk", "quantity": 1, "unit": "L"}
    assert ana.post("/api/purchases", json={**body, "date": "2026-12-16"}, headers=WRITE).status_code == 201  # IST is ahead
    late = ana.post("/api/purchases", json={**body, "date": "2026-12-17"}, headers=WRITE)
    assert (late.status_code, late.json()["detail"]) == (422, "future_date")
    assert len(ana.get("/api/purchases").json()) == 1
