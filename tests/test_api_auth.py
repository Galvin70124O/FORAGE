"""Google sign-in, the signed session cookie and the allowlist on every request (BUILD_PLAN 1.4)."""

import base64
import json
from urllib.parse import parse_qs, urlsplit

import itsdangerous
import pytest
from api_support import ENV, ORIGIN, WRITE, api_client, memory_store, settings, sign_in
from sqlalchemy import func, select

from store import users


@pytest.fixture
def client():
    return api_client()


def user_rows(client) -> int:
    with client.app.state.store.engine.connect() as conn:
        return conn.execute(select(func.count()).select_from(users)).scalar_one()


def session_cookie_header(response) -> str:
    return next(value for key, value in response.headers.multi_items()
                if key == "set-cookie" and value.startswith("forage_session="))


def test_login_sends_the_browser_to_google_with_our_callback_and_a_state(client):
    response = client.get("/api/auth/login", follow_redirects=False)
    assert response.status_code == 302
    target = urlsplit(response.headers["location"])
    query = parse_qs(target.query)
    assert target.netloc == "accounts.google.com"
    assert query["redirect_uri"] == [ORIGIN + "/api/auth/callback"]
    assert set(query["scope"][0].split()) == {"openid", "email", "profile"}
    assert query["state"][0] and query["nonce"][0]
    assert query["prompt"] == ["select_account"]  # Google always shows the account list
    cookie = session_cookie_header(response).lower()
    assert "httponly" in cookie and "secure" in cookie and "samesite=lax" in cookie and "path=/" in cookie


def test_an_allowed_verified_google_account_is_signed_in_and_me_answers(client):
    response = sign_in(client, "Ana@Example.invalid", "Ana")
    assert (response.status_code, response.headers["location"]) == (302, ORIGIN + "/")
    assert client.get("/api/me").json() == {"email": "ana@example.invalid", "name": "Ana"}
    assert user_rows(client) == 1


@pytest.mark.parametrize("email, verified, outcome", [("eve@example.invalid", True, "not_allowed"),
                                                      ("ana@example.invalid", False, "unverified")])
def test_a_refused_google_account_gets_no_session_and_no_user_row(client, email, verified, outcome):
    response = sign_in(client, email, verified=verified)
    assert response.headers["location"] == f"{ORIGIN}/?signin={outcome}"
    assert client.get("/api/me").status_code == 401
    assert user_rows(client) == 0


@pytest.mark.parametrize("query", ["", "?error=access_denied", "?code=x&state=never-issued"])
def test_a_callback_that_did_not_start_at_our_login_fails_safely(client, query):
    response = client.get("/api/auth/callback" + query, follow_redirects=False)  # Authlib's real state check
    assert response.headers["location"] == f"{ORIGIN}/?signin=failed"
    assert client.get("/api/me").status_code == 401


def test_me_without_a_session_is_401(client):
    assert client.get("/api/me").status_code == 401


def use_cookie(client, value: str) -> None:
    client.cookies.clear()
    client.cookies.set("forage_session", value)


def test_a_cookie_rewritten_to_another_allowed_email_is_401(client):
    sign_in(client, "ana@example.invalid")
    _, signature = client.cookies["forage_session"].split(".", 1)  # base64 JSON . timestamp . signature
    forged = base64.b64encode(json.dumps({"email": "ben@example.invalid", "name": "Ben"}).encode()).decode()
    use_cookie(client, forged + "." + signature)
    assert client.get("/api/me").status_code == 401


def test_a_cookie_signed_with_another_secret_is_401():
    store = memory_store()
    elsewhere = api_client(settings(SESSION_SECRET="x" * 40), store)
    sign_in(elsewhere, "ana@example.invalid")
    here = api_client(settings(), store)
    use_cookie(here, elsewhere.cookies["forage_session"])
    assert here.get("/api/me").status_code == 401


@pytest.mark.parametrize("claim", [{}, {"user_id": None}, {"user_id": 999}])
def test_a_signed_cookie_that_does_not_name_this_account_is_401(client, claim):
    sign_in(client, "ana@example.invalid")
    session = {"email": "ana@example.invalid", "name": "Ana", **claim}  # {}: every cookie from before ids were kept
    signer = itsdangerous.TimestampSigner(ENV["SESSION_SECRET"])
    use_cookie(client, signer.sign(base64.b64encode(json.dumps(session).encode())).decode())
    response = client.get("/api/me")
    assert response.status_code == 401 and response.json() == {"detail": "sign_in"}


def test_removing_an_email_from_the_allowlist_ends_its_session_on_the_next_request():
    store = memory_store()
    before = api_client(settings(), store)
    sign_in(before, "ana@example.invalid")
    after = api_client(settings(ALLOWED_EMAILS="ben@example.invalid"), store)  # redeployed, same SESSION_SECRET
    use_cookie(after, before.cookies["forage_session"])
    response = after.get("/api/me")
    assert response.status_code == 401
    assert "expires=thu, 01 jan 1970" in session_cookie_header(response).lower()  # the browser drops the cookie


def test_logout_ends_the_session(client):
    sign_in(client, "ana@example.invalid")
    assert client.post("/api/auth/logout", headers=WRITE).status_code == 204
    assert client.get("/api/me").status_code == 401


def test_the_session_cookie_holds_no_secret_and_expires_in_30_days(client):
    response = sign_in(client, "ana@example.invalid")
    cookie = session_cookie_header(response)
    assert "max-age=2592000" in cookie.lower()
    assert not any(value in cookie for value in (ENV["GOOGLE_CLIENT_SECRET"], ENV["SESSION_SECRET"]))
