"""BUILD_PLAN 2.4: each person keeps their own language (English, Hindi or Tamil); no route takes a user id."""

import pytest
from api_support import WRITE, api_client, memory_store, sign_in

from i18n import LANGUAGES


@pytest.fixture
def ana_and_ben():
    store = memory_store()
    ana, ben = api_client(store=store), api_client(store=store)
    sign_in(ana, "ana@example.invalid", "Ana")
    sign_in(ben, "ben@example.invalid", "Ben")
    return ana, ben


def test_a_new_person_reads_english(ana_and_ben):
    ana, _ = ana_and_ben
    assert ana.get("/api/settings").json() == {"lang": "en"}


@pytest.mark.parametrize("lang", sorted(LANGUAGES))
def test_the_chosen_language_is_kept_for_next_time(ana_and_ben, lang):
    ana, _ = ana_and_ben
    assert ana.put("/api/settings/lang", json={"lang": lang}, headers=WRITE).status_code == 204
    assert ana.get("/api/settings").json() == {"lang": lang}


def test_one_persons_language_never_changes_anothers(ana_and_ben):
    ana, ben = ana_and_ben
    ana.put("/api/settings/lang", json={"lang": "ta"}, headers=WRITE)
    assert ben.get("/api/settings").json() == {"lang": "en"}
    ben.put("/api/settings/lang", json={"lang": "hi"}, headers=WRITE)
    assert ana.get("/api/settings").json() == {"lang": "ta"}


def test_only_the_three_languages_are_accepted(ana_and_ben):
    ana, _ = ana_and_ben
    for bad in ("fr", "", "EN", None, 3):
        assert ana.put("/api/settings/lang", json={"lang": bad}, headers=WRITE).status_code == 422, bad
    assert ana.get("/api/settings").json() == {"lang": "en"}


def test_a_user_id_in_the_body_is_refused_not_ignored(ana_and_ben):
    ana, ben = ana_and_ben
    response = ben.put("/api/settings/lang", json={"lang": "hi", "user_id": 1}, headers=WRITE)
    assert response.status_code == 422
    assert ana.get("/api/settings").json() == {"lang": "en"}


def test_it_needs_the_app_header_and_a_signed_in_person(ana_and_ben):
    ana, _ = ana_and_ben
    assert ana.put("/api/settings/lang", json={"lang": "hi"}).status_code == 403
    signed_out = api_client()
    assert signed_out.get("/api/settings").status_code == 401
    assert signed_out.put("/api/settings/lang", json={"lang": "hi"}, headers=WRITE).status_code == 401


def test_a_value_left_in_the_database_that_is_no_language_reads_as_english(ana_and_ben):
    ana, _ = ana_and_ben
    store = ana.app.state.store
    store.set_setting(store.find_user_id("ana@example.invalid"), "lang", "klingon")
    assert ana.get("/api/settings").json() == {"lang": "en"}


def test_the_accepted_languages_are_exactly_the_ones_i18n_has():
    from typing import get_args

    from api.preferences import LangChange
    assert set(get_args(LangChange.model_fields["lang"].annotation)) == set(LANGUAGES)
