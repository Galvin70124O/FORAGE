"""Your own shopping items (salt, soap): kept in the account, one row each, so two devices can't wipe each other's."""

import threading
import time

import pytest
from api_support import WRITE, api_client, memory_store, sign_in
from sqlalchemy import event
from test_store import store, two_users  # noqa: F401  (fixtures)

from store import MAX_SHOP_ITEMS, NotFound, ShopFull

ON_BOTH = pytest.mark.parametrize("store", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)], indirect=True)
ANA, BEN = "ana@example.invalid", "ben@example.invalid"


def together(*jobs) -> list:
    """Run the jobs at the same moment, each on its own connection; what each raised, or None."""
    ready, outcomes = threading.Barrier(len(jobs)), [None] * len(jobs)

    def run(i, job):
        ready.wait()
        try:
            job()
        except Exception as error:  # noqa: BLE001  (kept, and checked by the test)
            outcomes[i] = error
    threads = [threading.Thread(target=run, args=(i, job)) for i, job in enumerate(jobs)]
    [thread.start() for thread in threads]
    [thread.join(30) for thread in threads]
    return outcomes


@pytest.fixture
def slow_adds(store):  # noqa: F811
    """A pause between counting the items and saving one: without the lock, devices adding at once all pass each other."""
    @event.listens_for(store.engine, "after_cursor_execute")
    def pause(conn, cursor, statement, *rest):
        if statement.startswith("SELECT settings.key"):
            time.sleep(0.15)


@ON_BOTH
def test_items_come_back_in_the_order_they_were_added_and_belong_to_one_person(store, two_users):  # noqa: F811
    alice, bob = two_users
    for name in ("Salt", "  dish   soap ", "नमक"):
        store.add_shop_item(alice, name)
    store.add_shop_item(bob, "Salt")
    assert store.shop_items(alice) == ["Salt", "dish soap", "नमक"]
    store.remove_shop_items(alice, ["SALT", "never added"])
    assert store.shop_items(alice) == ["dish soap", "नमक"]
    assert store.shop_items(bob) == ["Salt"]


@ON_BOTH
def test_adding_the_same_item_again_keeps_one(store, two_users):  # noqa: F811
    alice, _ = two_users
    store.add_shop_item(alice, "Salt")
    store.add_shop_item(alice, " salt ")
    assert store.shop_items(alice) == ["Salt"]


@ON_BOTH
def test_a_full_list_refuses_one_more_but_still_accepts_one_it_has(store, two_users):  # noqa: F811
    alice, bob = two_users
    for n in range(MAX_SHOP_ITEMS):
        store.add_shop_item(alice, f"Item {n}")
    with pytest.raises(ShopFull):
        store.add_shop_item(alice, "One more")
    store.add_shop_item(alice, "item 3")
    store.add_shop_item(bob, "Salt")  # the limit is per person
    assert len(store.shop_items(alice)) == MAX_SHOP_ITEMS


@ON_BOTH
def test_reset_removes_the_items_and_keeps_the_settings(store, two_users):  # noqa: F811
    alice, bob = two_users
    store.set_setting(alice, "lang", "ta")
    store.set_setting(alice, "shopping", "not an item")  # a setting whose name only looks alike
    store.add_shop_item(alice, "Salt")
    store.add_shop_item(bob, "Salt")
    store.reset_user(alice)
    assert store.shop_items(alice) == [] and store.shop_items(bob) == ["Salt"]
    assert store.get_setting(alice, "lang") == "ta" and store.get_setting(alice, "shopping") == "not an item"


def test_nothing_is_added_for_an_account_that_is_gone():
    db = memory_store()
    with pytest.raises(NotFound):
        db.add_shop_item(999, "Salt")


@pytest.mark.postgres
@pytest.mark.parametrize("store", ["postgres"], indirect=True)
def test_two_devices_saving_at_once_keep_every_item(store, two_users, slow_adds):  # noqa: F811
    alice, _ = two_users
    names = [f"Item {n}" for n in range(8)]
    store.add_shop_item(alice, "Old")
    adds = [lambda name=name: store.add_shop_item(alice, name) for name in names]
    assert together(*adds, lambda: store.remove_shop_items(alice, ["Old"])) == [None] * 9
    assert sorted(store.shop_items(alice)) == names


@pytest.mark.postgres
@pytest.mark.parametrize("store", ["postgres"], indirect=True)
def test_two_devices_adding_the_same_item_at_once_keep_one_and_neither_fails(store, two_users, slow_adds):  # noqa: F811
    alice, _ = two_users
    assert together(*[lambda: store.add_shop_item(alice, "Salt")] * 6) == [None] * 6
    assert store.shop_items(alice) == ["Salt"]


@pytest.mark.postgres
@pytest.mark.parametrize("store", ["postgres"], indirect=True)
def test_devices_racing_for_the_last_place_never_pass_the_limit(store, two_users, slow_adds):  # noqa: F811
    alice, _ = two_users
    for n in range(MAX_SHOP_ITEMS - 1):
        store.set_setting(alice, f"shop:{n}", f'{{"name": "Item {n}", "added": ""}}')  # not through the paused add
    outcomes = together(*[lambda name=f"Late {n}": store.add_shop_item(alice, name) for n in range(6)])
    assert sum(isinstance(outcome, ShopFull) for outcome in outcomes) == 5 and outcomes.count(None) == 1
    assert len(store.shop_items(alice)) == MAX_SHOP_ITEMS


# --- the API --------------------------------------------------------------------------------------------------------
@pytest.fixture
def people():
    db = memory_store()
    ana, ben = api_client(store=db), api_client(store=db)
    sign_in(ana, ANA, "Ana")
    sign_in(ben, BEN, "Ben")
    return ana, ben


def add(client, food, **extra):
    return client.post("/api/shopping/items", json={"food": food, **extra}, headers=WRITE)


def remove(client, *foods):
    return client.request("DELETE", "/api/shopping/items", json={"foods": list(foods)}, headers=WRITE)


def own(client):
    return [item["food"] for item in client.get("/api/shopping").json()["own"]]


def test_adding_and_removing_answer_with_the_whole_list(people):
    ana, _ = people
    assert [item["food"] for item in add(ana, " Salt ").json()["own"]] == ["Salt"]
    assert [item["food"] for item in add(ana, "Dish soap").json()["own"]] == ["Salt", "Dish soap"]
    assert [item["food"] for item in remove(ana, "salt").json()["own"]] == ["Dish soap"]


def test_a_new_account_sees_its_items_before_it_has_logged_anything(people):
    ana, _ = people
    add(ana, "Salt")
    body = ana.get("/api/shopping").json()
    assert body["empty"] and not body["shown"] and own(ana) == ["Salt"]


def test_ben_never_sees_or_removes_anas_items(people):
    ana, ben = people
    add(ana, "Salt")
    assert own(ben) == []
    assert remove(ben, "Salt").status_code == 200
    assert own(ana) == ["Salt"]


@pytest.mark.parametrize("food", ["", "   ", "x" * 61, "a\u0000b", "bell\u0007", None, 5])
def test_a_name_that_is_blank_too_long_or_has_control_characters_is_refused(people, food):
    ana, _ = people
    assert add(ana, food).status_code == 422
    assert own(ana) == []


def test_sixty_letters_line_breaks_and_joiners_are_fine(people):
    ana, _ = people
    assert add(ana, "x" * 60).status_code == 200
    assert add(ana, "two\nlines").status_code == 200  # one line, or it would break the shared text
    assert add(ana, "क्‍ष").status_code == 200  # Hindi and Tamil spelling uses zero-width joiners
    assert own(ana) == ["x" * 60, "two lines", "क्‍ष"]


def test_an_unknown_field_is_refused(people):
    ana, _ = people
    assert add(ana, "Salt", user_id=2).status_code == 422


def test_a_full_list_is_a_409_with_its_own_code(people):
    ana, _ = people
    for n in range(MAX_SHOP_ITEMS):
        assert add(ana, f"Item {n}").status_code == 200
    response = add(ana, "One more")
    assert response.status_code == 409 and response.json() == {"detail": "shop_full"}


def test_removing_needs_a_list_of_a_sensible_size(people):
    ana, _ = people
    assert remove(ana).status_code == 422
    assert remove(ana, *[f"Item {n}" for n in range(MAX_SHOP_ITEMS + 1)]).status_code == 422
