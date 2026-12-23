"""The FORAGE API application. Run with:  uvicorn api.main:create_app --factory --workers 1"""

from __future__ import annotations

from fastapi import FastAPI

from api import account, auth, bills, bought, data, guard, home, home_all, kitchen, pantry, preferences, shopping
from api.db import store_for
from api.limits import BodyLimit
from api.settings import Settings
from store import Store


def create_app(settings: Settings | None = None, store: Store | None = None) -> FastAPI:
    """The app for these settings and store; both default to the environment (tests pass their own)."""
    settings = settings or Settings.from_env()
    app = FastAPI(title="FORAGE API", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    app.state.store = store or store_for(settings.database_url)
    app.state.named_rows = kitchen.NamedRows()

    @app.get("/api/health")
    def health() -> dict:
        """Liveness only: never touches the database, so it answers while Neon is asleep."""
        return {"status": "ok"}

    app.add_middleware(BodyLimit)  # added before the session, so it sits inside it and can see who is signed in
    auth.install(app, settings)
    app.include_router(kitchen.router)
    app.include_router(preferences.router)
    app.include_router(home.router)
    app.include_router(home_all.router)
    app.include_router(bought.router)
    app.include_router(pantry.router)
    app.include_router(shopping.router)
    app.include_router(data.router)
    app.include_router(bills.router)
    app.include_router(account.router)
    guard.install(app, settings.public_origin)  # last added = outermost
    return app
