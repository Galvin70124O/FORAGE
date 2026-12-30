"""The day a shopping bill was printed, read from its text."""

from __future__ import annotations

import datetime as dt


def bill_date(text: str, today: dt.date) -> dt.date | None:
    """The bill's date, or None when the text has no clear one. Agent C fills this in."""
    return None
