"""GET /api/shopping/all: the list and the pantry in one answer, worked out once (it was two slow requests)."""

from test_api_home_all import DAY, ana_and_ben, calls, fixed_day  # noqa: F401  (fixtures)
from test_api_home import EMAIL, seed


def test_it_says_exactly_what_the_two_older_routes_say(ana_and_ben):  # noqa: F811
    store, ana, ben = ana_and_ben
    for history in (None, True):
        if history:
            seed(store, EMAIL, history=True)
        for lang in ("en", "ta"):
            body = ana.get("/api/shopping/all", params={"today": DAY, "lang": lang}).json()
            assert body == {"shopping": ana.get("/api/shopping", params={"today": DAY, "lang": lang}).json(),
                            "pantry": ana.get("/api/pantry", params={"day": DAY, "lang": lang}).json()}
    assert body["shopping"]["items"] and body["pantry"]["foods"]
    assert ben.get("/api/shopping/all", params={"today": DAY}).json()["pantry"]["foods"] == []


def test_the_slow_figures_are_worked_out_once(ana_and_ben, calls):  # noqa: F811
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=True)
    calls.update(periods=0, expected_stock=0)
    assert ana.get("/api/shopping/all", params={"today": DAY}).status_code == 200
    assert calls == {"periods": 1, "expected_stock": 1}


def test_your_own_item_is_shown_once_when_the_list_already_has_it(ana_and_ben):  # noqa: F811
    store, ana, _ = ana_and_ben
    seed(store, EMAIL, history=True)
    uid = store.find_user_id(EMAIL)
    listed = ana.get("/api/shopping", params={"today": DAY}).json()["items"][0]["food"]
    store.add_shop_item(uid, listed.upper())
    store.add_shop_item(uid, "Salt")
    for path in ("/api/shopping", "/api/shopping/all", "/api/home/all"):
        body = ana.get(path, params={"today": DAY}).json()
        assert [item["food"] for item in body.get("shopping", body)["own"]] == ["Salt"], path
