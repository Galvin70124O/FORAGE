"""Rules every request passes through (docs/ARCHITECTURE.md §5): CSRF and content-type checks on state changes,
no-store and nosniff on every response, and errors that never show internals."""

from __future__ import annotations

import logging

from fastapi import Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, OperationalError

from store import NotFound, ShopFull

log = logging.getLogger("forage.api")

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
BODY_TYPES = ("application/json", "multipart/form-data")  # JSON, or a bill photo upload
EVERY_RESPONSE = {"Cache-Control": "no-store, private",  # Vercel's CDN must never keep one person's data
                  "X-Content-Type-Options": "nosniff"}


def refusal(request: Request, public_origin: str) -> tuple[int, str] | None:
    """(status, reason) when a state-changing request could have come from another site, else None.
    A cross-site form or link cannot add the X-Forage header; a script on another site would need a CORS
    preflight, and the API grants none."""
    if request.method in SAFE_METHODS:
        return None
    if request.headers.get("x-forage") != "1":
        return 403, "missing_x_forage"
    origin = request.headers.get("origin")
    if origin is not None and origin != public_origin:
        return 403, "wrong_origin"
    has_body = request.headers.get("content-length", "0") != "0" or "transfer-encoding" in request.headers
    if has_body and not request.headers.get("content-type", "").lower().startswith(BODY_TYPES):
        return 415, "unsupported_media_type"
    return None


# Store errors as short codes the front end translates; the messages themselves stay in the server.
ERROR_CODES = {NotFound: (404, "not_found"),  # also another person's row: it is not found for this user
               ShopFull: (409, "shop_full"),
               IntegrityError: (409, "conflict")}  # e.g. renaming a food onto another of yours
# No ValueError mapping: the request models refuse every value the Store would, so any ValueError is a bug (500).


def install(app, public_origin: str) -> None:
    """Add the guard as the outermost middleware, so even its own refusals and any 500 carry the headers."""
    for error, (status, code) in ERROR_CODES.items():
        app.add_exception_handler(error, lambda request, exc, status=status, code=code:
                                  JSONResponse({"detail": code}, status_code=status))

    @app.middleware("http")
    async def guard(request: Request, call_next):
        refused = refusal(request, public_origin)
        if refused:
            response = JSONResponse({"detail": refused[1]}, status_code=refused[0])
        else:
            try:
                response = await call_next(request)
            except OperationalError:  # Neon unreachable or still waking after the store's retry
                log.warning("Database unavailable for %s %s", request.method, request.url.path, exc_info=True)
                response = JSONResponse({"detail": "database_unavailable"}, status_code=503)
            except Exception:
                log.exception("Unhandled error for %s %s", request.method, request.url.path)
                response = JSONResponse({"detail": "server_error"}, status_code=500)
        response.headers.update(EVERY_RESPONSE)
        return response
