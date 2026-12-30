"""Keeps the tests away from real data. conftest.py imports this before any of the app's code.

Three layers: the app under test is given an empty secrets file and a throwaway local database; the run stops at once if
a database setting names anything but a test database on this PC; and if a test still opens secrets.toml or connects
elsewhere, that is refused and the run stops after that test, even when the app catches the error."""

from __future__ import annotations

import atexit
import os
import shutil
import sys
import tempfile
from pathlib import Path

import streamlit.config
from sqlalchemy import event
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.exc import ArgumentError

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
REDIRECTS = {"hostaddr", "service", "servicefile"}  # libpq settings that send a "localhost" address somewhere else
URL_SETTINGS = ("FORAGE_TEST_DATABASE_URL", "DATABASE_URL", "FORAGE_DATABASE_URL")
OWN_KITCHEN = "forage_local.db"  # data/forage_local.db: the person's own entries on this PC

refused: list[str] = []  # what a test tried; conftest.py stops the run when this is not empty

_folder = Path(tempfile.mkdtemp(prefix="forage-tests-"))
atexit.register(shutil.rmtree, _folder, ignore_errors=True)
_no_secrets = _folder / "empty.toml"
_no_secrets.write_text("", encoding="utf-8")
os.environ["FORAGE_LOCAL_DB"] = str(_folder / "tests.db")
os.environ["STREAMLIT_SECRETS_FILES"] = str(_no_secrets)  # for a Streamlit server that a test starts
streamlit.config.set_option("secrets.files", [str(_no_secrets)])  # for the app's code run inside the tests


def _problem(backend: str, target: dict) -> str | None:
    """Why these connection settings are not a test database on this PC, or None. Never repeats a password."""
    if backend == "sqlite":
        name = Path(str(target.get("database") or "")).name
        return f"it is your own kitchen, {OWN_KITCHEN}" if name.lower() == OWN_KITCHEN else None
    if REDIRECTS & set(target):
        return "it uses a setting that can point to another computer"
    host = target.get("host")
    if not host:
        return "it names no host"
    return None if host in LOCAL_HOSTS else f"its host is {host}"


def problem_with(url: str) -> str | None:
    try:
        parsed = make_url(url.replace("postgres://", "postgresql://", 1))
    except ArgumentError:
        return "it is not a database URL"
    return _problem(parsed.get_backend_name(), {"host": parsed.host, "database": parsed.database, **parsed.query})


def problem_in_settings(env=os.environ) -> str | None:
    for name in URL_SETTINGS:
        problem = problem_with(env[name]) if env.get(name) else None
        if problem:
            return (f"{name} is not a test database on this PC: {problem}. Tests may only use localhost. "
                    f"Clear {name}, or point it at a local test database.")
    return None


def _refuse(what: str) -> None:
    refused.append(what)
    raise RuntimeError(what)


@event.listens_for(Engine, "do_connect")
def _only_local_databases(dialect, _record, cargs, cparams) -> None:
    target = {"database": cargs[0] if cargs else None, **cparams}
    problem = _problem(dialect.name, target)
    if problem:
        _refuse(f"A test tried to open a real database: {problem}.")


def _no_secrets_file(action: str, args: tuple) -> None:
    if action == "open" and isinstance(args[0], (str, os.PathLike)):
        path = Path(args[0])
        if path.name == "secrets.toml" and path.parent.name == ".streamlit" and "r" in (args[1] or "r"):
            _refuse("A test tried to read .streamlit/secrets.toml.")


sys.addaudithook(_no_secrets_file)
