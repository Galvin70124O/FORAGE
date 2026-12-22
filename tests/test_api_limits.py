"""How much of a request body the API takes in. FastAPI reads and parses a JSON body before it asks who sent it, so
without a cap anyone, signed out, could fill the server's memory with one request."""

import asyncio
import json

import pytest
from api_support import WRITE, api_client, sign_in

from api.bills import MAX_TEXT_CHARS
from api.data import MAX_CSV_CHARS, MAX_RESTORE_ROWS

CHUNK = b"x" * 65_536  # what uvicorn hands over at a time
CHUNKS = 160  # 10 MB, sent without a Content-Length
BODY_ROUTES = [("POST", "/api/purchases"), ("POST", "/api/bills/parse"), ("POST", "/api/account/reset"),
               ("DELETE", "/api/account"), ("POST", "/api/data/restore"), ("POST", "/api/data/import")]


def send_streamed(app, method: str, path: str, cookie: str = "") -> tuple[int, dict, int]:
    """(status, body, chunks the app took) for a long body with no declared length, straight into the ASGI app."""
    taken, sent = 0, []

    async def receive():
        nonlocal taken
        taken += 1
        return {"type": "http.request", "body": CHUNK, "more_body": taken < CHUNKS}

    async def send(message):
        sent.append(message)

    headers = [(b"host", b"testserver"), (b"x-forage", b"1"), (b"content-type", b"application/json"),
               (b"transfer-encoding", b"chunked"), (b"cookie", cookie.encode())]
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "path": path,
             "raw_path": path.encode(), "query_string": b"", "root_path": "", "scheme": "https", "headers": headers,
             "client": ("203.0.113.9", 1), "server": ("testserver", 443), "state": {}}
    asyncio.run(app(scope, receive, send))
    body = b"".join(message.get("body", b"") for message in sent)
    return sent[0]["status"], json.loads(body), taken


@pytest.mark.parametrize("method, path", BODY_ROUTES)
def test_signed_out_a_long_body_is_cut_off_early_on_every_route(method, path):
    status, body, taken = send_streamed(api_client().app, method, path)
    assert (status, body) == (413, {"detail": "body_too_large"})
    assert taken <= 3


@pytest.mark.parametrize("method, path", [route for route in BODY_ROUTES if route[1] != "/api/data/import"])
def test_signed_in_a_long_body_is_cut_off_too(method, path):
    client = api_client()
    sign_in(client, "ana@example.invalid")
    status, body, taken = send_streamed(client.app, method, path, f"forage_session={client.cookies.get('forage_session')}")
    assert (status, body) == (413, {"detail": "body_too_large"})
    assert taken < 20


def test_the_largest_bodies_the_app_really_sends_still_pass():
    """Each at its route's own limit, in Tamil: three bytes a letter."""
    client = api_client()
    sign_in(client, "ana@example.invalid")

    def post(path: str, body: dict):
        content = json.dumps(body, ensure_ascii=False).encode()  # as JSON.stringify writes it
        return client.post(path, content=content, headers={**WRITE, "Content-Type": "application/json"})

    assert post("/api/bills/parse", {"text": "த" * MAX_TEXT_CHARS}).status_code == 200
    row = {"date": "2026-12-01", "food": "த" * 120, "category": "த" * 80, "unit": "த" * 20, "quantity": 1}
    assert post("/api/data/restore", {"kind": "purchases", "rows": [row] * MAX_RESTORE_ROWS}).status_code == 200
    csv = "date,food,quantity\n2026-12-01," + "த" * (MAX_CSV_CHARS - 100) + ",1\n"
    assert post("/api/data/import", {"csv": csv}).status_code != 413
