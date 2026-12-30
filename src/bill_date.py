"""The day a shopping bill was printed, read from its text.

Day first, as Indian bills print it. Unclear means None, never a guess: the app then offers today and says so, while a
wrong date would quietly move food's use-by day. Every pattern here is bounded, so no text is slow to read.
"""

from __future__ import annotations

import datetime as dt
import re

EARLIEST = dt.date(2000, 1, 1)  # as api/kitchen.py: before this a date is a misreading
AHEAD = dt.timedelta(days=1)  # India may already be in tomorrow by the server's clock
CENTURY = 2000  # a two-digit year is of this one
LABEL_REACH = 40  # letters before a date that can still name it as a number ("Bill No: 12-12-26")

# --- the shapes a date is printed in. OCR's O for 0, l or I for 1 and S for 5 may stand among the digits. ------------
_SWAPS = str.maketrans("OoIlS", "00115")
_ONE_OR_TWO, _FOUR = r"[\dOoIlS]{1,2}", r"[\dOoIlS]{4}"
_YEAR = rf"({_FOUR}|[\dOoIlS]{{2}}(?!\s?(?::\d|(?i:[ap]\.?m)\b)))"  # "12 Dec 18:42" and "12 Dec 10 AM" have a time, not a year
_MONTH = (r"((?i:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?"
          r"|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?))")
_TH, _GAP = r"(?i:st|nd|rd|th)?", r"[\s,./'’-]"
_START = r"(?<![^\W_])(?<!\d[./-])"  # not in the middle of a longer number
_END = r"(?:(?=[T,/-]?\d{1,2}:\d{2})|(?![^\W_]|[./-][^\W_]))"  # a time may follow at once; more of a number may not
_SHAPES = [(re.compile(_START + shape + _END), order) for shape, order in [
    (rf"({_FOUR})([./-])({_ONE_OR_TWO})\2({_ONE_OR_TWO})", (4, 3, 1)),  # groups that hold the day, month and year
    (rf"({_ONE_OR_TWO})([./-])({_ONE_OR_TWO})\2{_YEAR}", (1, 3, 4)),
    (rf"({_ONE_OR_TWO}){_TH}{_GAP}{{0,3}}{_MONTH}{_GAP}{{0,3}}{_YEAR}", (1, 2, 3)),
    (rf"{_MONTH}{_GAP}{{0,3}}({_ONE_OR_TWO}){_TH}{_GAP}{{1,3}}({_FOUR})", (2, 1, 3)),
]]
_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")

# --- what the words beside it say -----------------------------------------------------------------------------------
_BILL_DATE = re.compile(r"\b(?:bill|invoice|inv|receipt|memo)\W{0,3}(?:date|dt)", re.IGNORECASE)
_DATE = re.compile(r"\b(?:dated?|dt)(?![a-z])", re.IGNORECASE)
_OTHER_DAY = re.compile(
    r"\bexp(?:iry|ir(?:es|ed|ing|ation)|\W?(?:date|dt))?(?![a-z])|\bbest\W{0,3}before|\buse\W{0,3}(?:by|before)|\bbb[de]\b"
    r"|\b(?:mfg|mfd|manufactur|pkd|packed|packing|pkg\W?(?:date|dt))|\bslot\b|\bvalid|\boffer\b|\b(?:dob|birth)"
    r"|\bdeliver|\b(?:exchange|return)\W{1,3}(?:by|before|till|until|within)\b"
    r"|\bdue", re.IGNORECASE)
_IN_A_NUMBER = re.compile(  # "Bill No: 12-12-26" and "INV-12-12-26", but not "Date-12/12/26"
    r"(?:(?:\b(?:no|number|num|id|ref|token)|#)\W{0,4}|[^\W_](?<!date)(?<!dated)(?<!dt)[./#-])$", re.IGNORECASE)
# Lines that use those words but head no date: "FREE HOME DELIVERY", "Delivery charges 30", "Balance due 0.00".
_SERVICE = re.compile(r"\b(?:(?:free|home|door)\W{1,3}){1,2}deliver(?:y|ed)\b(?!\W{0,3}(?:date|dt|slot|time|on|by)\b)"
                      r"|\bdelivery\W{1,3}(?:charge|fee)s?", re.IGNORECASE)
_PRICED = re.compile(r"(?!.*\b(?:deliver|slot)).*\d(?:/-)?\s*$", re.IGNORECASE)
_UNLABELLED, _LABELLED, _BILL_LABELLED = 0, 1, 2


def _number(text: str) -> int:
    if text.lower()[:3] in _MONTHS:
        return _MONTHS.index(text.lower()[:3]) + 1
    if not any(c.isdigit() for c in text):
        raise ValueError("a word, or too little left of a number to repair")
    return int(text.translate(_SWAPS))


def _dates_in(line: str) -> list[tuple[int, int, dt.date | None]]:
    """Everything on the line with the shape of a date, as (start, end, day), in order; a day that can't be is None."""
    found = []
    for shape, order in _SHAPES:
        for match in shape.finditer(line):
            if _IN_A_NUMBER.search(line[max(0, match.start() - LABEL_REACH):match.start()]):
                continue
            try:
                day, month, year = (_number(match[group]) for group in order)
                date = dt.date(year if len(match[order[2]]) == 4 else CENTURY + year, month, day)
            except ValueError:
                date = None
            found.append((match.start(), match.end(), date))
    return sorted(found, key=lambda one: one[0])


def _label(words: str) -> int:
    return _BILL_LABELLED if _BILL_DATE.search(words) else _LABELLED if _DATE.search(words) else _UNLABELLED


def bill_date(text: str, today: dt.date) -> dt.date | None:
    """The bill's date, or None when the text has no clear one.

    A bill or invoice date wins over any other labelled date, and that over one with no label. If the best kind has two
    different dates, or one that is impossible, after tomorrow or before 2000, nothing else is tried: None.
    """
    found: dict[int, set] = {_BILL_LABELLED: set(), _LABELLED: set(), _UNLABELLED: set()}
    above = _UNLABELLED  # a label alone on the line before: OCR often puts the date itself on the next one
    other_column = False  # a heading such as "Exp" or "Due date" stood alone: a bare date below may belong to it
    for line in filter(str.strip, text.splitlines()):
        dates, other_day = _dates_in(line), _OTHER_DAY.search(line)
        if not dates:
            heading = _SERVICE.sub("", line)
            if _OTHER_DAY.search(heading) and not _PRICED.match(heading):
                other_column = True
            above = _UNLABELLED if other_day else _label(line)
            continue
        end = 0
        for start, next_end, date in [] if other_day else dates:
            label = _label(line[end:start]) or above
            end = next_end
            if label or not other_column:
                found[label].add(date)
        above = _UNLABELLED
    best = next((dates for dates in found.values() if dates), {None})
    date = best.pop() if len(best) == 1 else None
    return date if date and EARLIEST <= date <= today + AHEAD else None
