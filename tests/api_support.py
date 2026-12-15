"""Shared helpers for the API tests: settings, a client on a throwaway SQLite store, and a signed-in session."""

import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api.auth import google
from api.main import create_app
from api.settings import Settings
from store import Store

ORIGIN = "https://testserver"
SECRET_VALUES = {"GOOGLE_CLIENT_SECRET": "gcs-do-not-print-1234", "SESSION_SECRET": "s" * 40,
                 "DATABASE_URL": "postgresql://user:db-password-do-not-print@host/db"}
ENV = {"GOOGLE_CLIENT_ID": "client-id.apps.googleusercontent.com", "ALLOWED_EMAILS": "ana@example.invalid,ben@example.invalid",
       "PUBLIC_ORIGIN": ORIGIN, **SECRET_VALUES}
WRITE = {"X-Forage": "1"}  # the header every state-changing request must carry


def settings(**overrides: str) -> Settings:
    return Settings.from_env({**ENV, **overrides})


GOOGLE_METADATA = {"issuer": "https://accounts.google.com", "_loaded_at": time.time(),
                   "authorization_endpoint": "https://accounts.google.com/o/oauth2/v2/auth",
                   "token_endpoint": "https://oauth2.googleapis.com/token",
                   "jwks_uri": "https://www.googleapis.com/oauth2/v3/certs"}


def api_client(app_settings: Settings | None = None, store: Store | None = None) -> TestClient:
    """A client on a fresh app; Google's metadata is preloaded (as if fetched) so no test touches the network."""
    app = create_app(app_settings or settings(), store or memory_store())
    google(app).server_metadata.update(GOOGLE_METADATA)
    return TestClient(app, base_url=ORIGIN)


def all_routes(app) -> list[tuple[str, set[str]]]:
    """(path, methods) of every route, those added through include_router (FastAPI 0.168 wraps them) included."""
    found = []
    for route in app.routes:
        if hasattr(route, "effective_route_contexts"):
            found += [(context.path, set(context.methods)) for context in route.effective_route_contexts()]
        elif hasattr(route, "methods"):
            found.append((route.path, set(route.methods)))
    return found


def sign_in(client, email: str, name: str = "Ana", verified: bool = True):
    """Run the Google callback with Google's answer replaced (no network): the ID-token checks are Authlib's."""
    async def google_says(request, **kwargs):
        return {"userinfo": {"email": email, "name": name, "email_verified": verified}}

    google(client.app).authorize_access_token = google_says
    return client.get("/api/auth/callback?code=fake&state=fake", follow_redirects=False)


def memory_store() -> Store:
    """One in-memory SQLite database shared by every connection (the API's thread pool included)."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    store = Store(engine, retry_wait=0)
    store.create_tables()
    return store
