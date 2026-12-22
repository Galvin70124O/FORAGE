"""How big a request body may be. FastAPI reads and parses a JSON body before it asks who sent it, so without a cap one
signed-out request could fill the server's memory. The bytes are counted as they arrive: a body sent in chunks
declares no length."""

from __future__ import annotations

from fastapi import HTTPException

MAX_BODY_BYTES = 64 * 1024  # the longest small one is a pasted bill: 10,000 letters, up to 4 bytes each
SIGNED_IN_BYTES = {"/api/data/import": 8 * 1024 * 1024,  # 2,000,000 letters of CSV
                   "/api/data/restore": 1024 * 1024}  # 500 rows
OWN_LIMIT = "/api/bills/read"  # reads its body itself, after sign-in, with its own cap


class BodyLimit:
    """Sits inside the session middleware, so a signed-out request gets the small limit on every route."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or scope["path"] == OWN_LIMIT:
            return await self.app(scope, receive, send)
        signed_in = bool(scope["session"].get("email"))
        limit = SIGNED_IN_BYTES.get(scope["path"], MAX_BODY_BYTES) if signed_in else MAX_BODY_BYTES
        taken = 0

        async def counted():
            nonlocal taken
            message = await receive()
            taken += len(message.get("body", b""))
            if taken > limit:
                raise HTTPException(status_code=413, detail="body_too_large")  # FastAPI answers with it as it is
            return message

        await self.app(scope, counted, send)
