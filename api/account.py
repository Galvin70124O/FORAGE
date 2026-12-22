"""Reset my account and Delete my account (BUILD_PLAN 4.2, decisions 16, 46 and 47).

Both act only on the signed-in person: the session decides who, and an email in the body can only stop the request,
when the page was opened for another account. Both need a typed confirmation, checked here and not only in the browser:
the word "reset" to reset, the person's own email to delete. Reset clears the kitchen (purchases, pantry checks, foods) and keeps the login and settings, so the
person stays signed in. Delete removes the person and everything they own in one transaction, then ends the session;
a cookie kept on another device gets 401 afterwards, even once the person signs up again: it names the old account id,
and current_user never creates an account.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from api.kitchen import Db, Strict, User

router = APIRouter(prefix="/api/account", tags=["account"])
RESET_WORD = "reset"  # the same word in every language: the screen shows it to type, as it is


class Confirm(Strict):
    confirm: str = Field(max_length=320)  # 320: the longest email address


class ConfirmReset(Confirm):
    email: str = Field(max_length=320)  # the account on the person's screen, only ever compared with the session's


class ResetCounts(BaseModel):
    purchases: int
    checks: int
    foods: int


def typed(value: str) -> str:
    return value.strip().casefold()


@router.post("/reset")
def reset_account(body: ConfirmReset, user: User, store: Db) -> ResetCounts:
    if typed(body.confirm) != RESET_WORD:
        raise HTTPException(status_code=400, detail="confirm_reset")
    if typed(body.email) != typed(user.email):  # someone else signed in from another tab since this page was opened
        raise HTTPException(status_code=409, detail="other_account")
    return ResetCounts(**store.reset_user(user.user_id))


@router.delete("", status_code=204)
def delete_account(body: Confirm, request: Request, user: User, store: Db) -> Response:
    if typed(body.confirm) != typed(user.email):
        raise HTTPException(status_code=400, detail="confirm_email")
    store.delete_user(user.user_id)
    request.session.clear()  # only once the delete went through: a failed delete leaves the person signed in
    return Response(status_code=204)
