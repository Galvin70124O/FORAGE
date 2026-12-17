"""A person's own settings. Today only the language; the user id comes from the signed session, never from the client."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Response

from api.kitchen import Db, Strict, User
from i18n import LANGUAGES

LANG_KEY = "lang"  # the same settings row the Streamlit app reads, so one choice follows the person to both apps
DEFAULT_LANG = "en"

router = APIRouter(prefix="/api")


class LangChange(Strict):
    lang: Literal["en", "hi", "ta"]  # tests/test_api_language.py checks this equals i18n.LANGUAGES


class Preferences(Strict):
    lang: Literal["en", "hi", "ta"]


@router.get("/settings")
def read_settings(user: User, db: Db) -> Preferences:
    stored = db.get_setting(user.user_id, LANG_KEY, DEFAULT_LANG)
    return Preferences(lang=stored if stored in LANGUAGES else DEFAULT_LANG)


@router.put("/settings/lang", status_code=204)
def change_language(change: LangChange, user: User, db: Db) -> Response:
    db.set_setting(user.user_id, LANG_KEY, change.lang)
    return Response(status_code=204)
