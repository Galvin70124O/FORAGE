"""current_user from the session only; CSRF and content-type rules; no-store on every response (BUILD_PLAN 1.5)."""

import pytest
from api_support import ORIGIN, WRITE, all_routes, api_client, settings, sign_in
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select

from api.main import create_app
from store import Store, users

UNREACHABLE_NEON = "postgresql://user:pw@127.0.0.1:9/neondb"


@pytest.fixture
def client():
    return api_client()


def signed_in(client, email="ana@example.invalid"):
    sign_in(client, email)
    return client


def test_a_deleted_account_gets_401_and_is_not_recreated_by_its_old_cookie(client):
    signed_in(client)
    store = client.app.state.store
    store.delete_user(store.find_user_id("ana@example.invalid"))
    assert client.get("/api/me").status_code == 401
    with store.engine.connect() as conn:
        assert conn.execute(select(func.count()).select_from(users)).scalar_one() == 0
    assert client.get("/api/me").status_code == 401  # the cleared cookie stays signed out


def test_a_database_outage_is_a_503_the_app_can_show_as_waking_up():
    first = api_client()
    signed_in(first)
    unreachable = create_engine(UNREACHABLE_NEON.replace("postgresql://", "postgresql+psycopg://"),
                                connect_args={"connect_timeout": 2})  # libpq's minimum, to keep the test short
    down = TestClient(create_app(settings(), Store(unreachable, retry_wait=0)), base_url=ORIGIN)
    down.cookies.set("forage_session", first.cookies["forage_session"])
    response = down.get("/api/me")
    assert (response.status_code, response.json()) == (503, {"detail": "database_unavailable"})


@pytest.mark.parametrize("headers, status", [({}, 403), ({**WRITE, "Origin": "https://evil.example"}, 403),
                                             ({"Origin": ORIGIN}, 403), ({**WRITE, "Origin": ORIGIN}, 204),
                                             (WRITE, 204)])
def test_a_state_change_needs_the_x_forage_header_and_our_origin(client, headers, status):
    signed_in(client)
    assert client.post("/api/auth/logout", headers=headers).status_code == status


def test_a_body_that_is_not_json_or_multipart_is_refused(client):
    signed_in(client)
    response = client.post("/api/auth/logout", headers={**WRITE, "Content-Type": "text/plain"}, content=b"x")
    assert response.status_code == 415


def test_reads_need_no_header(client):
    assert signed_in(client).get("/api/me").status_code == 200


def client_inputs(dependant) -> set[str]:
    """Every name a route reads from the request: path, query, header, cookie and body fields, dependencies too."""
    names = set()
    for param in (dependant.path_params + dependant.query_params + dependant.header_params
                  + dependant.cookie_params):
        names.add(param.name)
    for param in dependant.body_params:
        names |= set(getattr(param.field_info.annotation, "model_fields", {})) | {param.name}
    for sub in dependant.dependencies:
        names |= client_inputs(sub)
    return names


def test_no_route_reads_a_user_id_from_the_client(client):
    inputs = {}
    for route in client.app.routes:
        for context in getattr(route, "effective_route_contexts", list)():
            inputs.setdefault(context.path, set()).update(client_inputs(context.dependant))
    assert "quantity" in inputs["/api/purchases/{row_id}"]  # the walk does reach body fields
    assert not {path: names for path, names in inputs.items() if any("user" in name.lower() for name in names)}


def test_another_site_gets_no_cors_permission(client):
    response = client.options("/api/me", headers={"Origin": "https://evil.example",
                                                  "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in response.headers


def every_response(client):
    """One response from every route and method, signed in and out, plus 404, 405 and a 500."""
    def boom():
        raise RuntimeError("internal detail that must not leak")

    client.app.add_api_route("/api/test-boom", boom)
    calls = [("GET", "/api/not-a-route"), ("PUT", "/api/health"), ("GET", "/api/test-boom")]
    for path, methods in all_routes(client.app):
        calls += [(method, path.replace("{row_id}", "1")) for method in methods - {"HEAD"}]
    for signed in (False, True):
        if signed:
            signed_in(client)
        for method, path in calls:
            yield path, client.request(method, path, headers=WRITE, follow_redirects=False)


def test_every_response_says_no_store_and_nosniff_and_a_500_leaks_nothing(client):
    seen = 0
    for path, response in every_response(client):
        seen += 1
        assert response.headers.get("cache-control") == "no-store, private", path
        assert response.headers.get("x-content-type-options") == "nosniff", path
        if path == "/api/test-boom":
            assert (response.status_code, response.json()) == (500, {"detail": "server_error"})
    assert seen >= 12
