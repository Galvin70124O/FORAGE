"""Reset my account and Delete my account (BUILD_PLAN 4.2, decisions 16, 46 and 47).

Reset clears the person's kitchen (purchases, pantry checks, foods) and keeps the login and settings, so they stay
signed in. Delete removes the person and everything they own, and ends their session: the cookie of any device they
were signed in on gets 401 afterwards and can never bring the account back. Both need a typed confirmation, checked
on the server, and act only on the signed-in person: nothing in the body can name someone else.
"""

import pytest
from api_support import WRITE, api_client, memory_store, sign_in

ANA, BEN = "ana@example.invalid", "ben@example.invalid"
KITCHEN = ("/api/purchases", "/api/checks", "/api/foods")


def add_kitchen(client, food: str) -> None:
    bought = {"date": "2026-12-01", "food": food, "quantity": 2, "unit": "L", "total_price": 120}
    assert client.post("/api/purchases", json=bought, headers=WRITE).status_code == 201
    checked = {"date": "2026-12-03", "food": food, "remaining": 1}
    assert client.post("/api/checks", json=checked, headers=WRITE).status_code == 201


def kitchen(client) -> dict:
    return {path: client.get(path).json() for path in KITCHEN}


def replaying(store, client):
    """A second client that sends a copy of this client's session cookie. Checked to work before it is used, so a
    later 401 means the account is gone, not that the copy was never sent."""
    copy = api_client(store=store)
    copy.cookies.set("forage_session", client.cookies.get("forage_session"))
    assert copy.get("/api/me").status_code == 200
    return copy


def reset(client, word="reset", headers=WRITE, email=ANA, **extra):
    """`email` is the account on the person's screen; the session decides whose kitchen it is."""
    return client.post("/api/account/reset", json={"confirm": word, "email": email, **extra}, headers=headers)


def delete(client, word, headers=WRITE, **extra):
    return client.request("DELETE", "/api/account", json={"confirm": word, **extra}, headers=headers)


@pytest.fixture
def people():
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, ANA, "Ana")
    sign_in(ben, BEN, "Ben")
    add_kitchen(ana, "Milk")
    add_kitchen(ben, "Rice")
    assert ana.put("/api/settings/lang", json={"lang": "hi"}, headers=WRITE).status_code == 204
    return store, ana, ben


def test_reset_clears_the_kitchen_keeps_the_login_and_settings_and_leaves_ben_alone(people):
    _, ana, ben = people
    bens = kitchen(ben)
    response = reset(ana)
    assert response.status_code == 200
    assert response.json() == {"purchases": 1, "checks": 1, "foods": 1}
    assert kitchen(ana) == {path: [] for path in KITCHEN}
    assert ana.get("/api/me").json() == {"email": ANA, "name": "Ana"}  # same login, still signed in
    assert ana.get("/api/settings").json() == {"lang": "hi"}
    assert kitchen(ben) == bens and ben.get("/api/me").status_code == 200


def test_reset_takes_the_word_in_any_case_with_spaces_and_a_second_reset_finds_nothing(people):
    _, ana, _ = people
    assert reset(ana, "  RESET ").status_code == 200
    assert reset(ana).json() == {"purchases": 0, "checks": 0, "foods": 0}


@pytest.mark.parametrize("word", ["", "rest", "reset me", "delete", "yes", "रीसेट", ANA])
def test_reset_without_the_typed_word_is_a_400_and_deletes_nothing(people, word):
    _, ana, _ = people
    before = kitchen(ana)
    response = reset(ana, word)
    assert response.status_code == 400 and response.json() == {"detail": "confirm_reset"}
    assert kitchen(ana) == before


def test_reset_from_a_page_still_open_for_ana_does_not_touch_bens_kitchen(people):
    # Ana's page in one tab, then Ben signs in from another: the browser now sends Ben's cookie with Ana's page
    _, _, ben = people
    bens = kitchen(ben)
    response = reset(ben, email=ANA)
    assert response.status_code == 409 and response.json() == {"detail": "other_account"}
    assert kitchen(ben) == bens
    assert reset(ben, email=BEN).status_code == 200


def test_delete_removes_ana_ends_every_session_of_hers_and_leaves_ben_alone(people):
    store, ana, ben = people
    phone = api_client(store=store)  # Ana is also signed in on a second device
    sign_in(phone, ANA, "Ana")
    replay = replaying(store, ana)  # the old cookie, sent again by anyone who kept a copy
    bens = kitchen(ben)

    response = delete(ana, ANA)
    assert response.status_code == 204
    assert ana.get("/api/me").status_code == 401  # this device: the cookie was cleared
    assert phone.get("/api/me").status_code == 401  # the other device: its cookie names an account that is gone

    assert replay.get("/api/me").status_code == 401
    assert replay.post("/api/purchases", json={"date": "2026-12-05", "food": "Tea", "quantity": 1, "unit": "kg"},
                       headers=WRITE).status_code == 401
    assert store.find_user_id(ANA) is None  # never recreated from an old cookie

    assert kitchen(ben) == bens and ben.get("/api/me").json()["email"] == BEN


def test_signing_in_again_after_a_delete_starts_an_empty_account(people):
    store, ana, _ = people
    old_id = store.find_user_id(ANA)
    assert delete(ana, ANA).status_code == 204
    sign_in(ana, ANA, "Ana")
    assert store.find_user_id(ANA) != old_id
    assert kitchen(ana) == {path: [] for path in KITCHEN}
    assert ana.get("/api/settings").json() == {"lang": "en"}


def test_delete_takes_the_email_in_any_case_with_spaces(people):
    store, ana, _ = people
    assert delete(ana, "  Ana@Example.INVALID ").status_code == 204
    assert store.find_user_id(ANA) is None


@pytest.mark.parametrize("word", ["", "reset", "delete", BEN, "ana@example", ANA + "x", "ana@example.invalid.com"])
def test_delete_needs_your_own_email_typed_and_deletes_nothing_otherwise(people, word):
    store, ana, ben = people
    before, bens = kitchen(ana), kitchen(ben)
    response = delete(ana, word)
    assert response.status_code == 400 and response.json() == {"detail": "confirm_email"}
    assert kitchen(ana) == before and ana.get("/api/me").status_code == 200
    assert store.find_user_id(BEN) is not None and kitchen(ben) == bens  # typing Ben's email never deletes Ben


def test_a_delete_that_fails_keeps_the_person_signed_in_with_everything(people, monkeypatch):
    store, ana, _ = people
    before = kitchen(ana)

    def broken(user_id):
        raise RuntimeError("database went away")

    monkeypatch.setattr(store, "delete_user", broken)
    assert delete(ana, ANA).status_code == 500
    assert ana.get("/api/me").status_code == 200 and kitchen(ana) == before


@pytest.mark.parametrize("send", [lambda client: reset(client, headers={}), lambda client: delete(client, ANA, headers={})])
def test_both_need_the_x_forage_header(people, send):
    store, ana, _ = people
    before = kitchen(ana)
    response = send(ana)
    assert response.status_code == 403 and response.json() == {"detail": "missing_x_forage"}
    assert kitchen(ana) == before and store.find_user_id(ANA) is not None


@pytest.mark.parametrize("send", [lambda client, ben_id: reset(client, user_id=ben_id),
                                  lambda client, ben_id: delete(client, BEN, user_id=ben_id)])
def test_a_user_id_in_the_body_is_refused_not_used(people, send):
    store, ana, ben = people
    bens = kitchen(ben)
    assert send(ana, store.find_user_id(BEN)).status_code == 422
    assert kitchen(ben) == bens and store.find_user_id(BEN) is not None


@pytest.mark.parametrize("send", [lambda client: client.post("/api/account/reset", content=b"reset", headers={**WRITE, "Content-Type": "application/json"}),
                                  lambda client: client.request("DELETE", "/api/account", headers=WRITE)])
def test_a_missing_or_broken_body_is_refused(people, send):
    store, ana, _ = people
    before = kitchen(ana)
    assert send(ana).status_code == 422
    assert kitchen(ana) == before and store.find_user_id(ANA) is not None


def test_a_cookie_from_before_a_delete_stays_dead_after_signing_in_again(people):
    store, ana, _ = people
    replay = replaying(store, ana)
    assert delete(ana, ANA).status_code == 204
    sign_in(ana, ANA, "Ana")
    assert replay.get("/api/me").status_code == 401
    assert ana.get("/api/me").status_code == 200  # the new sign-in works


def test_an_old_cookie_stays_dead_for_the_newest_account_too(people):
    store, _, ben = people  # Ben signed up last: SQLite would hand his id to the next account
    replay = replaying(store, ben)
    assert delete(ben, BEN).status_code == 204
    sign_in(ben, BEN, "Ben")
    assert replay.get("/api/me").status_code == 401
