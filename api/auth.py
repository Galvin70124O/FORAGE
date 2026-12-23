"""Google sign-in and the session (docs/ARCHITECTURE.md §5).

The session is a cookie signed with SESSION_SECRET (Starlette SessionMiddleware): it holds the account id, email and
name, readable by its owner but not changeable without the secret. ALLOWED_EMAILS is checked on every request, so
removing an email ends that person's access at once.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool
from starlette.middleware.sessions import SessionMiddleware
from starlette.responses import RedirectResponse

from api.settings import Settings
from identity import ALLOWED, Identity, access

log = logging.getLogger("forage.auth")

SESSION_COOKIE = "forage_session"
SESSION_DAYS = 30
GOOGLE_METADATA_URL = "https://accounts.google.com/.well-known/openid-configuration"

router = APIRouter()


def install(app, settings: Settings) -> None:
    """Add the session cookie and the auth routes to `app`; the Google client comes later, from google()."""
    app.add_middleware(SessionMiddleware, secret_key=settings.session_secret, session_cookie=SESSION_COOKIE,
                       max_age=SESSION_DAYS * 24 * 3600, same_site="lax", https_only=True)
    app.include_router(router)


def google(app):
    """The Google client, made on first use: Authlib is a fifth of start-up at 0.1 CPU, and a returning visitor
    with a cookie never needs it."""
    if getattr(app.state, "google", None) is None:
        from authlib.integrations.starlette_client import OAuth

        settings = app.state.settings
        app.state.google = OAuth().register("google", client_id=settings.google_client_id,
                                            client_secret=settings.google_client_secret,
                                            server_metadata_url=GOOGLE_METADATA_URL,
                                            client_kwargs={"scope": "openid email profile"})
    return app.state.google


def check_access(settings: Settings, email: str | None, name: str | None = None) -> tuple[str, Identity | None]:
    """identity.access with this deployment's allowlist: the same rule the Streamlit app uses."""
    user = {"is_logged_in": bool(email), "email": email, "name": name}
    return access({"auth": True, "ALLOWED_EMAILS": settings.allowed_emails}, user)


def current_identity(request: Request) -> Identity:
    """The signed-in, allowlisted person, or 401 (and the session is cleared)."""
    status, person = check_access(request.app.state.settings, request.session.get("email"),
                                  request.session.get("name"))
    if status != ALLOWED:
        request.session.clear()
        raise HTTPException(status_code=401, detail=status)
    return person


@dataclass(frozen=True)
class CurrentUser:
    user_id: int
    email: str
    name: str


def current_user(request: Request) -> CurrentUser:
    """Dependency for every personal route. user_id comes only from the signed session, through a read-only
    lookup; no route takes a user id from the client."""
    person = current_identity(request)
    user_id = request.app.state.store.find_user_id(person.email)
    # None: the account was deleted, and an old cookie never recreates it. Another id: deleted and signed up again, and
    # a cookie from before the delete must not open the new account.
    if user_id is None or user_id != request.session.get("user_id"):
        request.session.clear()
        raise HTTPException(status_code=401, detail="sign_in")
    return CurrentUser(user_id=user_id, email=person.email, name=person.name)


def back_to_app(request: Request, outcome: str | None = None) -> RedirectResponse:
    origin = request.app.state.settings.public_origin
    return RedirectResponse(f"{origin}/?signin={outcome}" if outcome else f"{origin}/", status_code=302)


@router.get("/api/auth/login")
async def login(request: Request) -> Response:
    callback = request.app.state.settings.public_origin + "/api/auth/callback"
    try:
        return await google(request.app).authorize_redirect(request, callback, prompt="select_account")
    except Exception:  # Google's metadata unreachable: tell the app, keep the details in the log
        log.exception("Sign-in could not start")
        return back_to_app(request, "failed")


@router.get("/api/auth/callback")
async def callback(request: Request) -> Response:
    """Google sends the browser here. Authlib checks state, nonce, issuer, audience and expiry of the ID token."""
    try:
        token = await google(request.app).authorize_access_token(request)
    except Exception:  # wrong or missing state, user cancelled, Google unreachable, invalid ID token
        log.warning("Sign-in callback refused", exc_info=True)
        request.session.clear()
        return back_to_app(request, "failed")
    info = token.get("userinfo") or {}
    if info.get("email_verified") is not True or not info.get("email"):
        request.session.clear()
        return back_to_app(request, "unverified")
    status, person = check_access(request.app.state.settings, info["email"], info.get("name"))
    if status != ALLOWED:
        request.session.clear()
        return back_to_app(request, "not_allowed")
    try:  # the only place a user row may be created: first sign-in of an allowlisted email
        user_id = await run_in_threadpool(request.app.state.store.user_id_for, person.email, person.name)
    except Exception:
        log.exception("Sign-in could not reach the database")
        request.session.clear()
        return back_to_app(request, "failed")
    request.session.clear()
    request.session.update({"user_id": user_id, "email": person.email, "name": person.name})
    return back_to_app(request)


@router.post("/api/auth/logout", status_code=204)
def logout(request: Request) -> Response:
    request.session.clear()
    return Response(status_code=204)


@router.get("/api/me")
def me(user: Annotated[CurrentUser, Depends(current_user)]) -> dict:
    return {"email": user.email, "name": user.name}
