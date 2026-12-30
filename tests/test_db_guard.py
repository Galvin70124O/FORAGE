"""No test may read secrets.toml or reach a real database (tests/db_guard.py). Each case starts a second pytest on a
throwaway test file, in a folder with a decoy secrets.toml whose database host cannot exist."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
REMOTE = "postgresql://someone:pw-do-not-print@decoy-db.invalid/forage"
DECOY = f'[connections.sql]\nurl = "{REMOTE}"\n[connections.sql_test]\nurl = "{REMOTE}"\n'
STOPPED = 2


def run_pytest(folder: Path, test_code: str, **env: str) -> subprocess.CompletedProcess:
    (folder / ".streamlit").mkdir()
    (folder / ".streamlit" / "secrets.toml").write_text(DECOY, encoding="utf-8")
    (folder / "test_inner.py").write_text(test_code, encoding="utf-8")
    clean = {key: value for key, value in os.environ.items() if not key.endswith("DATABASE_URL")}
    return subprocess.run(
        [sys.executable, "-m", "pytest", "-q", "-p", "conftest", "-p", "no:cacheprovider", "test_inner.py"], cwd=folder,
        env={**clean, "PYTHONPATH": os.pathsep.join([str(ROOT / "tests"), str(ROOT)]), **env},
        capture_output=True, text=True, timeout=100, check=False)


RAN = "from pathlib import Path\ndef test_runs(): Path('ran').touch()\n"


@pytest.mark.parametrize("name", ["FORAGE_TEST_DATABASE_URL", "DATABASE_URL", "FORAGE_DATABASE_URL"])
def test_a_remote_database_url_stops_the_run_before_any_test(tmp_path, name):
    result = run_pytest(tmp_path, RAN, **{name: REMOTE})
    said = result.stdout + result.stderr
    assert result.returncode == STOPPED, said
    assert name in said and "decoy-db.invalid" in said  # which setting, and where it points
    assert "pw-do-not-print" not in said
    assert not (tmp_path / "ran").exists()


def test_a_local_database_url_is_let_through(tmp_path):
    result = run_pytest(tmp_path, RAN, FORAGE_TEST_DATABASE_URL="postgresql://tester@127.0.0.1:9/postgres")
    assert result.returncode == 0, result.stdout + result.stderr
    assert (tmp_path / "ran").exists()


@pytest.mark.parametrize("url", [
    "postgresql://u@db.example.com/x",
    "postgresql://u@localhost.example.com/x",
    "postgresql://u@localhost,db.example.com/x",
    "postgresql:///x",  # no host: PGHOST or a service file would decide
    "postgresql://u@localhost/x?host=db.example.com",
    "postgresql://u@localhost/x?hostaddr=203.0.113.9",
    "postgresql://u@localhost/x?service=live",
    "sqlite:///data/forage_local.db",  # the person's own kitchen on this PC
    "not a url",
])
def test_only_a_test_database_on_this_pc_is_accepted(url):
    from db_guard import problem_with
    assert problem_with(url)


@pytest.mark.parametrize("url", ["postgresql://u@localhost/x", "postgres://u:p@127.0.0.1:54329/x",
                                 "postgresql+psycopg://u@[::1]/x", "sqlite://", "sqlite:///tmp/other.db"])
def test_databases_on_this_pc_are_accepted(url):
    from db_guard import problem_with
    assert problem_with(url) is None


def test_the_app_under_test_sees_no_secrets_and_a_throwaway_database(tmp_path):
    result = run_pytest(tmp_path, """
def test_session():
    from services import session
    assert session.secrets() == {} and session.current_mode() == "single_user"
    assert session.LOCAL_DB.name != "forage_local.db"
    assert session.store() is not None
""")
    assert result.returncode == 0, result.stdout + result.stderr


def test_connecting_to_a_real_database_stops_the_run_even_when_the_error_is_caught(tmp_path):
    result = run_pytest(tmp_path, f"""
from pathlib import Path
from sqlalchemy import create_engine
def test_connects():
    try:
        create_engine("{REMOTE.replace('postgresql', 'postgresql+psycopg')}").connect()
    except Exception:
        pass
def test_after(): Path("ran").touch()
""")
    said = result.stdout + result.stderr
    assert result.returncode == STOPPED, said
    assert "decoy-db.invalid" in said and "pw-do-not-print" not in said
    assert not (tmp_path / "ran").exists()


def test_reading_secrets_toml_stops_the_run_even_when_the_error_is_caught(tmp_path):
    result = run_pytest(tmp_path, """
from pathlib import Path
def test_reads():
    try:
        Path(".streamlit/secrets.toml").read_text()
    except Exception:
        pass
def test_after(): Path("ran").touch()
""")
    said = result.stdout + result.stderr
    assert result.returncode == STOPPED, said
    assert "secrets.toml" in said and "pw-do-not-print" not in said
    assert not (tmp_path / "ran").exists()
