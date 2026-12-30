"""A purchase's day: not in the future and not absurdly old, whether it is being added or changed."""

import datetime as dt

import pytest
from api_support import WRITE, api_client, memory_store, sign_in

TODAY = dt.date(2026, 12, 15)


@pytest.fixture
def ana(monkeypatch):
    monkeypatch.setattr("api.kitchen.server_today", lambda: TODAY)
    client = api_client(store=memory_store())
    sign_in(client, "ana@example.invalid", "Ana")
    return client


def add(client, day):
    return client.post("/api/purchases", json={"date": day, "food": "Milk", "quantity": 1}, headers=WRITE)


REFUSED = [("2026-12-17", "future_date"), ("9999-12-31", "future_date"), ("1999-12-31", "too_old"), ("0002-01-01", "too_old")]


@pytest.mark.parametrize("day, code", REFUSED)
def test_adding_refuses_an_impossible_day(ana, day, code):
    response = add(ana, day)
    assert response.status_code == 422 and response.json() == {"detail": code}
    assert ana.get("/api/purchases").json() == []


@pytest.mark.parametrize("day, code", REFUSED)
def test_changing_refuses_an_impossible_day_and_leaves_the_row_alone(ana, day, code):
    row = add(ana, "2026-12-01").json()["id"]
    response = ana.patch(f"/api/purchases/{row}", json={"date": day, "quantity": 9}, headers=WRITE)
    assert response.status_code == 422 and response.json() == {"detail": code}
    assert [(p["date"], p["quantity"]) for p in ana.get("/api/purchases").json()] == [("2026-12-01", 1)]


def test_the_day_and_unit_can_be_corrected(ana):
    row = add(ana, "2026-12-01").json()["id"]
    assert ana.patch(f"/api/purchases/{row}", json={"date": "2026-11-20", "unit": "L"}, headers=WRITE).status_code == 204
    assert [(p["date"], p["unit"]) for p in ana.get("/api/purchases").json()] == [("2026-11-20", "L")]
