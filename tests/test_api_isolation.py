"""Isolation: one person can never read or change another's rows, by id guessing or otherwise (BUILD_PLAN 1.6)."""

import pytest
from api_support import WRITE, all_routes, api_client, memory_store, sign_in

# Every route that takes an id, with a body that would change the row. The first test fails when a new id route
# is added without a case here, so isolation is checked for it before it ships.
ROUTES_WITH_ID = {
    ("PATCH", "/api/purchases/{row_id}"): {"quantity": 9, "food": "Taken"},
    ("DELETE", "/api/purchases/{row_id}"): None,
    ("PATCH", "/api/checks/{row_id}"): {"remaining": 9},
    ("DELETE", "/api/checks/{row_id}"): None,
    ("PATCH", "/api/foods/{row_id}"): {"category": "Taken"},
}
LIST_FOR = {"/api/purchases/{row_id}": "/api/purchases", "/api/checks/{row_id}": "/api/checks", "/api/foods/{row_id}": "/api/foods"}
PUBLIC = {"/api/health", "/api/auth/login", "/api/auth/callback", "/api/auth/logout"}
LISTS = ("/api/purchases", "/api/checks", "/api/foods")


def add(client, path, body):
    response = client.post(path, json=body, headers=WRITE)
    assert response.status_code == 201, response.text
    return response.json()["id"]


@pytest.fixture
def ana_and_ben():
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, "ana@example.invalid", "Ana")
    sign_in(ben, "ben@example.invalid", "Ben")
    add(ana, "/api/purchases", {"date": "2026-12-01", "food": "Milk", "quantity": 2, "unit": "L",
                                "total_price": 120, "category": "Dairy", "shelf_life_days": 5})
    add(ana, "/api/checks", {"date": "2026-12-03", "food": "Milk", "remaining": 1, "wasted": 0.5})
    add(ben, "/api/purchases", {"date": "2026-12-01", "food": "Rice", "quantity": 5, "unit": "kg"})
    add(ben, "/api/checks", {"date": "2026-12-04", "food": "Rice", "remaining": 4})
    return ana, ben


def snapshot(client) -> dict:
    return {path: client.get(path).json() for path in LISTS}


def own_ids(client, path) -> set[int]:
    return {row["id"] for row in client.get(LIST_FOR[path]).json()}


def test_every_route_that_takes_an_id_has_an_isolation_case():
    routes = {(method, path) for path, methods in all_routes(api_client().app) if "{" in path for method in methods}
    assert routes == set(ROUTES_WITH_ID)


def test_each_person_lists_only_their_own_rows(ana_and_ben):
    ana, ben = ana_and_ben
    assert [row["food"] for row in ana.get("/api/purchases").json()] == ["Milk"]
    assert [row["food"] for row in ben.get("/api/purchases").json()] == ["Rice"]
    assert [row["food"] for row in ben.get("/api/checks").json()] == ["Rice"]
    assert [row["name"] for row in ben.get("/api/foods").json()] == ["Rice"]


@pytest.mark.parametrize("method, path", ROUTES_WITH_ID)
def test_ben_gets_404_for_every_id_of_anas_and_her_rows_stay_as_they_were(ana_and_ben, method, path):
    ana, ben = ana_and_ben
    before = snapshot(ana)
    for row_id in own_ids(ana, path):
        response = ben.request(method, path.replace("{row_id}", str(row_id)), json=ROUTES_WITH_ID[(method, path)],
                               headers=WRITE)
        assert response.status_code == 404, (path, row_id)
    assert snapshot(ana) == before


@pytest.mark.parametrize("method, path", ROUTES_WITH_ID)
def test_guessing_ids_finds_nothing_that_is_not_yours(ana_and_ben, method, path):
    ana, ben = ana_and_ben
    before, bens = snapshot(ana), own_ids(ben, path)
    for guess in [n for n in range(1, 40) if n not in bens]:
        response = ben.request(method, path.replace("{row_id}", str(guess)), json=ROUTES_WITH_ID[(method, path)],
                               headers=WRITE)
        assert response.status_code == 404, (path, guess)
    for nonsense in ("0", "-1", str(2**40), "1.5", "abc", "1%20OR%201=1"):
        response = ben.request(method, path.replace("{row_id}", nonsense), json=ROUTES_WITH_ID[(method, path)],
                               headers=WRITE)
        assert response.status_code == 422, (path, nonsense)
    assert snapshot(ana) == before


def test_a_user_id_sent_in_a_body_is_refused_not_ignored(ana_and_ben):
    ana, ben = ana_and_ben
    before = snapshot(ana)
    response = ben.post("/api/purchases", headers=WRITE, json={"user_id": 1, "date": "2026-12-02", "food": "Tea",
                                                               "quantity": 1})
    assert response.status_code == 422
    assert snapshot(ana) == before


def test_every_personal_route_is_401_when_signed_out():
    client = api_client()
    checked = 0
    for path, methods in all_routes(client.app):
        if path in PUBLIC:
            continue
        for method in methods - {"HEAD"}:
            response = client.request(method, path.replace("{row_id}", "1"), json={}, headers=WRITE)
            assert response.status_code == 401, (method, path)
            checked += 1
    assert checked >= 11  # /api/me and the ten kitchen routes


def test_your_own_rows_can_be_changed_and_deleted(ana_and_ben):
    ana, _ = ana_and_ben
    purchase = ana.get("/api/purchases").json()[0]["id"]
    assert ana.patch(f"/api/purchases/{purchase}", json={"quantity": 3}, headers=WRITE).status_code == 204
    assert ana.get("/api/purchases").json()[0]["quantity"] == 3
    assert ana.patch(f"/api/purchases/{purchase}", json={}, headers=WRITE).status_code == 400
    assert ana.patch(f"/api/purchases/{purchase}", json={"quantity": None}, headers=WRITE).status_code == 422
    assert ana.delete(f"/api/purchases/{purchase}", headers=WRITE).status_code == 204
    assert ana.get("/api/purchases").json() == []


def test_renaming_a_food_onto_another_of_yours_is_a_409(ana_and_ben):
    ana, _ = ana_and_ben
    add(ana, "/api/purchases", {"date": "2026-12-02", "food": "Curd", "quantity": 1})
    curd = next(row["id"] for row in ana.get("/api/foods").json() if row["name"] == "Curd")
    assert ana.patch(f"/api/foods/{curd}", json={"name": "milk"}, headers=WRITE).status_code == 409
