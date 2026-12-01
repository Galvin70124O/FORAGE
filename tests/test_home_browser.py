"""Browser regression test for Home's "This month" slot.

AppTest rebuilds a container from scratch, but the real frontend keeps a replaced container's children, so a
leftover loading bar only shows up in a browser. The server runs in Demo mode (empty secrets file) on a
temporary SQLite file (FORAGE_LOCAL_DB), never on data/forage_local.db. Skipped when Playwright's Chromium
is not installed.
"""

import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pandas as pd
import pytest
from sqlalchemy import create_engine

from i18n import translate
from identity import LOCAL_EMAIL, LOCAL_NAME
from store import Store

ROOT = Path(__file__).resolve().parent.parent
sync_api = pytest.importorskip("playwright.sync_api")
SERVER_START_SECONDS = 60


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture
def demo_server(tmp_path):
    """A Demo-mode app on a temporary database; yields (url, store, user id)."""
    db_file, secrets_file = tmp_path / "forage_browser.db", tmp_path / "empty_secrets.toml"
    secrets_file.write_text("")
    store = Store(create_engine(f"sqlite:///{db_file.as_posix()}"))
    store.create_tables()
    uid = store.user_id_for(LOCAL_EMAIL, LOCAL_NAME)
    store.set_setting(uid, "onboarded", "1")
    port = _free_port()
    server = subprocess.Popen(
        [sys.executable, "-m", "streamlit", "run", "app.py", "--server.port", str(port), "--server.headless", "true",
         "--secrets.files", str(secrets_file)],
        cwd=ROOT, env={**os.environ, "FORAGE_LOCAL_DB": str(db_file)},
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://127.0.0.1:{port}"
    try:
        deadline = time.monotonic() + SERVER_START_SECONDS
        while True:
            try:
                urllib.request.urlopen(f"{url}/_stcore/health", timeout=2)
                break
            except OSError:
                if time.monotonic() > deadline or server.poll() is not None:
                    pytest.fail("the Streamlit test server did not start")
                time.sleep(0.5)
        yield url, store, uid
    finally:
        server.terminate()
        server.wait(timeout=30)


def test_quiet_month_leaves_no_loading_bar_in_the_browser(demo_server):
    """Waste unlocked + nothing logged this month: every placeholder bar is gone once Home has finished."""
    url, store, uid = demo_server
    month_start = pd.Timestamp.today().normalize().replace(day=1)  # all data last month: this month is quiet
    store.add_purchase(uid, month_start - pd.Timedelta(days=30), "Rice", 2.0, "kg", 200.0)
    store.add_check(uid, month_start - pd.Timedelta(days=20), "Rice", 1.5, 0.0)
    # Checked today: one period (waste unlocks) and no "check due" warning, which would fill the leftover slot.
    store.add_check(uid, pd.Timestamp.today().normalize(), "Rice", 1.0, 0.0)
    with sync_api.sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as error:  # Playwright installed without its browser
            pytest.skip(f"Chromium is not available: {error}")
        page = browser.new_page()
        page.goto(url)
        page.get_by_text(translate("month_quiet", "en")).wait_for(timeout=120_000)  # the figures have been written
        page.wait_for_timeout(1000)  # let the last deltas paint
        leftover = page.locator(".fs-skeleton").count()
        browser.close()
    assert leftover == 0, f"{leftover} loading bar(s) left under This month"
