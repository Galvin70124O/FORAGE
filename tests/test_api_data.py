"""BUILD_PLAN 2.9: My data's routes. CSV export, CSV import that skips what is already there, and the restore behind
the 10-second Undo. Every person reads and writes only their own rows."""

import pytest
from api_support import WRITE, api_client, memory_store, sign_in

ANA, BEN = "ana@example.invalid", "ben@example.invalid"
PURCHASES_CSV = "date,food,quantity,unit,total_price\n2026-12-01,Rice,5,kg,300\n2026-12-02,milk ,2,L,120\n"
CHECKS_CSV = "date,food,remaining,wasted\n2026-12-03,Rice,4,0\n"


@pytest.fixture
def ana_and_ben():
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, ANA, "Ana")
    sign_in(ben, BEN, "Ben")
    return ana, ben


def importing(client, csv, commit=True):
    return client.post("/api/data/import", json={"csv": csv, "commit": commit}, headers=WRITE)


def restoring(client, kind, rows):
    return client.post("/api/data/restore", json={"kind": kind, "rows": rows}, headers=WRITE)


def test_export_purchases_uses_the_columns_the_importer_reads(ana_and_ben):
    ana, _ = ana_and_ben
    importing(ana, PURCHASES_CSV)
    response = ana.get("/api/data/purchases.csv")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "forage_purchases.csv" in response.headers["content-disposition"]
    lines = response.text.strip().splitlines()
    assert lines[0] == "date,food,category,quantity,unit,total_price,shelf_life_days"
    assert len(lines) == 3 and lines[1].startswith("2026-12-01,Rice,")


def test_export_checks_has_four_columns(ana_and_ben):
    ana, _ = ana_and_ben
    importing(ana, CHECKS_CSV)
    assert ana.get("/api/data/checks.csv").text.strip().splitlines() == ["date,food,remaining,wasted",
                                                                          "2026-12-03,Rice,4.0,0.0"]


def test_an_export_never_hands_a_spreadsheet_a_formula(ana_and_ben):
    ana, _ = ana_and_ben
    importing(ana, 'date,food,quantity\n2026-12-01,"=HYPERLINK(""https://evil.example"",""x"")",1\n'
                   "2026-12-02,@SUM(1+1),1\n2026-12-03,+cmd|calc,1\n2026-12-04,Rice,1\n")
    foods = [line.split(",", 1)[1] for line in ana.get("/api/data/purchases.csv").text.strip().splitlines()[1:]]
    assert not [food for food in foods if food.lstrip('"')[:1] in "=+-@\t\r"]
    assert any(food.startswith("'") for food in foods) and any(food.startswith("Rice") for food in foods)


def test_export_with_nothing_logged_is_just_the_header(ana_and_ben):
    ana, _ = ana_and_ben
    assert ana.get("/api/data/checks.csv").text.strip() == "date,food,remaining,wasted"


def test_an_export_holds_only_your_own_rows(ana_and_ben):
    ana, ben = ana_and_ben
    importing(ana, PURCHASES_CSV)
    assert len(ben.get("/api/data/purchases.csv").text.strip().splitlines()) == 1


def test_a_preview_reports_what_would_happen_and_adds_nothing(ana_and_ben):
    ana, _ = ana_and_ben
    body = importing(ana, PURCHASES_CSV, commit=False).json()
    assert body["kind"] == "purchases" and body["valid"] == 2 and body["added"] is None
    assert [row["food"] for row in body["sample"]] == ["Rice", "milk"]
    assert ana.get("/api/purchases").json() == []


def test_importing_twice_adds_nothing_the_second_time(ana_and_ben):
    ana, _ = ana_and_ben
    assert importing(ana, PURCHASES_CSV).json()["added"] == 2
    second = importing(ana, PURCHASES_CSV).json()
    assert (second["added"], second["skipped"]) == (0, 2)
    assert len(ana.get("/api/purchases").json()) == 2


def test_checks_import_twice_adds_nothing_the_second_time(ana_and_ben):
    ana, _ = ana_and_ben
    assert importing(ana, CHECKS_CSV).json()["kind"] == "checks"
    assert importing(ana, CHECKS_CSV).json()["added"] == 0
    assert len(ana.get("/api/checks").json()) == 1


def test_the_report_counts_what_was_dropped(ana_and_ben):
    ana, _ = ana_and_ben
    csv = ("date,food,quantity\n2026-12-01,Rice,5\n2026-12-01,Rice,5\n,Tea,1\n2026-12-02,Sugar,-3\n"
           "2026-12-03,Oil,1\n")
    body = importing(ana, csv, commit=False).json()
    assert (body["valid"], body["duplicates"], body["missing"], body["invalid"]) == (2, 1, 1, 1)


@pytest.mark.parametrize("csv, code", [("colour,shape\nred,round\n", "unrecognised_file"),
                                       ("", "unreadable_file"), ("TOO_MANY", "too_many_rows")])
def test_a_file_that_cannot_be_used_is_refused_with_a_reason(ana_and_ben, csv, code):
    ana, _ = ana_and_ben
    if csv == "TOO_MANY":  # built here: a 5,000-line parameter would overflow the environment variable pytest sets
        csv = "date,food,quantity\n" + "2026-12-01,Rice,1\n" * 5001
    response = importing(ana, csv)
    assert (response.status_code, response.json()["detail"]) == (422, code)
    assert ana.get("/api/purchases").json() == []


def test_an_import_lands_in_the_signed_in_persons_account_only(ana_and_ben):
    ana, ben = ana_and_ben
    importing(ben, PURCHASES_CSV)
    assert ana.get("/api/purchases").json() == []
    assert len(ben.get("/api/purchases").json()) == 2


def test_an_import_refuses_a_user_id_in_the_body(ana_and_ben):
    ana, _ = ana_and_ben
    response = ana.post("/api/data/import", json={"csv": PURCHASES_CSV, "commit": True, "user_id": 2}, headers=WRITE)
    assert response.status_code == 422


def test_deleted_purchases_come_back_exactly_as_they_were(ana_and_ben):
    ana, _ = ana_and_ben
    importing(ana, "date,food,category,quantity,unit,total_price,shelf_life_days\n"
                   "2026-12-01,Rice,Grains,5,kg,300,180\n2026-12-01,Rice,Grains,5,kg,300,180\n")
    before = ana.get("/api/purchases").json()
    assert len(before) == 1  # the importer drops the repeat: it is a duplicate row in the file
    ana.post("/api/purchases", json={"date": "2026-12-01", "food": "Rice", "quantity": 5, "unit": "kg",
                                     "total_price": 300}, headers=WRITE)  # a real repeat purchase
    both = ana.get("/api/purchases").json()
    assert len(both) == 2
    for row in both:
        assert ana.delete(f"/api/purchases/{row['id']}", headers=WRITE).status_code == 204
    assert ana.get("/api/purchases").json() == []
    assert restoring(ana, "purchases", both).json() == {"restored": 2}
    after = ana.get("/api/purchases").json()
    assert [{k: v for k, v in r.items() if k != "id"} for r in after] == [{k: v for k, v in r.items() if k != "id"}
                                                                          for r in both]


def test_a_deleted_check_comes_back_unless_that_day_was_checked_again(ana_and_ben):
    ana, _ = ana_and_ben
    importing(ana, CHECKS_CSV)
    row = ana.get("/api/checks").json()[0]
    ana.delete(f"/api/checks/{row['id']}", headers=WRITE)
    ana.post("/api/checks", json={"date": "2026-12-03", "food": "Rice", "remaining": 1}, headers=WRITE)
    assert restoring(ana, "checks", [row]).json() == {"restored": 0}
    assert [r["remaining"] for r in ana.get("/api/checks").json()] == [1.0]


def test_restore_puts_rows_back_into_the_callers_account_even_if_the_rows_name_another_food_owner(ana_and_ben):
    ana, ben = ana_and_ben
    importing(ana, PURCHASES_CSV)
    rows = ana.get("/api/purchases").json()
    assert restoring(ben, "purchases", rows).json() == {"restored": 2}
    assert len(ana.get("/api/purchases").json()) == 2  # Ana's own rows are untouched, not doubled
    assert len(ben.get("/api/purchases").json()) == 2


@pytest.mark.parametrize("body", [
    {"kind": "foods", "rows": []},
    {"kind": "purchases", "rows": [{"date": "2026-12-01", "food": "Rice"}]},
    {"kind": "purchases", "rows": [{"date": "2026-12-01", "food": "Rice", "quantity": -1}]},
    {"kind": "purchases", "rows": [{"date": "2026-12-01", "food": "Rice", "quantity": 1, "user_id": 2}]},
    {"kind": "checks", "rows": [{"date": "2026-12-01", "food": "Rice", "quantity": 1}]},
    {"kind": "purchases", "rows": [{"date": "2026-12-01", "food": "Rice", "quantity": 1}] * 501},
])
def test_restore_refuses_rows_it_cannot_trust(ana_and_ben, body):
    ana, _ = ana_and_ben
    assert ana.post("/api/data/restore", json=body, headers=WRITE).status_code == 422
    assert ana.get("/api/purchases").json() == []


def test_the_guard_header_is_required_to_write(ana_and_ben):
    ana, _ = ana_and_ben
    assert ana.post("/api/data/import", json={"csv": PURCHASES_CSV, "commit": True}).status_code == 403
    assert ana.post("/api/data/restore", json={"kind": "checks", "rows": []}).status_code == 403
