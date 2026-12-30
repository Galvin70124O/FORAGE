"""API skeleton: start-up settings check and the health route (BUILD_PLAN 1.1)."""

import os
import subprocess
import sys

import pytest
from api_support import ENV, ROOT, SECRET_VALUES, settings
from fastapi.testclient import TestClient

from api.main import create_app
from api.settings import REQUIRED, Settings


def test_start_up_loads_no_library_that_only_sign_in_or_a_later_phase_needs():
    # cold start at 0.1 CPU: Authlib was a fifth of it and a returning visitor's cookie never needs it;
    # scikit-learn, Pillow and SciPy are in the image for later phases only
    code = ("import sys; from api.main import create_app; create_app(); "
            "print(sorted(m for m in ('authlib', 'sklearn', 'PIL', 'scipy') if m in sys.modules))")
    env = {**os.environ, **ENV, "DATABASE_URL": "sqlite://", "PUBLIC_ORIGIN": "http://localhost:8000"}
    result = subprocess.run([sys.executable, "-c", code], cwd=ROOT, env=env, capture_output=True, text=True,
                            timeout=300, check=False)  # the asserts below report a failure with its stderr
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "[]"


def test_health_answers_even_when_the_database_cannot_be_reached():
    # port 9 (discard) refuses connections: any database call in /api/health would fail the request
    app = create_app(settings(DATABASE_URL="postgresql://user:pw@127.0.0.1:9/neondb"))
    response = TestClient(app, base_url="https://testserver").get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("name", REQUIRED)
def test_start_up_names_a_missing_variable_and_never_prints_a_value(name):
    env = {key: value for key, value in ENV.items() if key != name}
    with pytest.raises(SystemExit) as stopped:
        Settings.from_env(env)
    message = str(stopped.value)
    assert name in message
    assert not any(secret in message for secret in SECRET_VALUES.values())


def test_a_blank_allowlist_counts_as_missing_so_the_api_fails_closed():
    with pytest.raises(SystemExit, match="ALLOWED_EMAILS"):
        Settings.from_env({**ENV, "ALLOWED_EMAILS": "  "})


def test_a_short_session_secret_is_refused_without_echoing_it():
    with pytest.raises(SystemExit) as stopped:
        Settings.from_env({**ENV, "SESSION_SECRET": "short-secret"})
    assert "SESSION_SECRET" in str(stopped.value) and "short-secret" not in str(stopped.value)


@pytest.mark.parametrize("origin, ok", [("https://forage.vercel.app", True), ("http://localhost:5173", True),
                                        ("http://forage.vercel.app", False), ("forage.vercel.app", False)])
def test_public_origin_must_be_https_except_on_localhost(origin, ok):
    if ok:
        assert Settings.from_env({**ENV, "PUBLIC_ORIGIN": origin + "/"}).public_origin == origin
    else:
        with pytest.raises(SystemExit, match="PUBLIC_ORIGIN"):
            Settings.from_env({**ENV, "PUBLIC_ORIGIN": origin})


def test_a_deployed_api_refuses_a_sqlite_database_that_its_host_would_wipe():
    with pytest.raises(SystemExit, match="DATABASE_URL"):
        Settings.from_env({**ENV, "DATABASE_URL": "sqlite:///forage.db"})  # PUBLIC_ORIGIN is https here
    local = Settings.from_env({**ENV, "DATABASE_URL": "sqlite:///forage.db", "PUBLIC_ORIGIN": "http://localhost:8000"})
    assert local.database_url == "sqlite:///forage.db"


def test_settings_repr_hides_secrets():
    shown = repr(settings())
    assert not any(secret in shown for secret in SECRET_VALUES.values())


def test_health_needs_no_sign_in_and_never_touches_the_store():
    # the keep-awake pinger calls this every 10 minutes: a query here would keep Neon's compute awake all day
    class Untouchable:
        def __getattr__(self, name):
            raise AssertionError(f"/api/health used the store: {name}")
    response = TestClient(create_app(settings(), Untouchable()), base_url="https://testserver").get("/api/health")
    assert response.status_code == 200 and response.json() == {"status": "ok"}
