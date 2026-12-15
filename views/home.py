"""Home (Kitchen mode): what needs attention today, in plain words, from the user's own purchases and checks."""

from html import escape

import pandas as pd
import streamlit as st

from home import at_a_glance, basis, check_due_days, use_first
from kitchen import amount_text, indian_number, round_rupees
from services.personal import checks as personal_checks
from services.personal import purchases as personal_purchases
from services.personal import require_user
from ui.components import empty_state, placeholder_lines, section
from ui.kitchen import (
    flash,
    food_card,
    food_cards,
    lang,
    page_title,
    stat_tiles,
    t,
    walkthrough,
)

USE_FIRST_SHOWN = 5  # cards before "Show all", so the shopping and month sections stay in view
SHOW_ALL_KEY = "fg_use_first_all"
UNKNOWN = "—"  # a tile figure that cannot be worked out yet (never a misleading ₹0 or 0)

page_title("nav_home", "home_purpose")
db, uid = require_user()
if walkthrough(db, uid):
    st.stop()
flash()

buys, checks = personal_purchases(uid), personal_checks(uid)

# Three cards; each is one button (name, then a subtitle line), so the whole card is the click and focus target.
# With nothing logged yet the empty state below owns the one orange button, so the "I bought" card stays quiet.
with st.container(horizontal=True, key="fg-home-actions"):
    for page, label, sub, icon, kind in [
            ("views/bought.py", "nav_bought", "home_sub_bought", "add_shopping_cart",
             "secondary" if buys.empty else "primary"),
            ("views/pantry.py", "nav_pantry", "home_sub_pantry", "kitchen", "secondary"),
            ("views/shopping.py", "nav_shopping", "home_sub_shopping", "list_alt", "secondary")]:
        if st.button(f"**{t(label)}**\n\n{t(sub)}", icon=f":material/{icon}:", type=kind, width="stretch",
                     key=f"home_{label}"):
            st.switch_page(page)

if buys.empty:
    empty_state(t("start_title"), t("start_body"), page="views/bought.py", page_label=t("log_purchase"))
    st.stop()

today = pd.Timestamp.today().normalize()
base = basis(buys, checks, today)

# Pantry-check reminder first, under the quick actions: it is the one thing that keeps every figure below right.
if (days_since := check_due_days(checks, today)) is not None:
    with st.container(horizontal=True, key="fg-check-due"):
        st.markdown(f'<p>{escape(t("check_due", days=days_since))}</p>', unsafe_allow_html=True)
        if st.button(t("check_now"), key="home_check_now"):
            st.switch_page("views/pantry.py")

# Use first: what expires soon, then what will not be finished in time at the usual pace.
section(t("use_first"))


def use_first_card(item: dict) -> str:
    amount = amount_text(item["quantity"], item["unit"], item["food"], lang()) if item["quantity"] is not None else None
    value = item["risk_value"]
    note = None if value is None else t("risk_note", amount=indian_number(value)) if value else t("risk_note_plain")
    return food_card(item["food"], amount, item["days_left"], category=item["category"], note=note)


cards = [use_first_card(item) for item in use_first(base, today)]
if cards:
    show_all = st.session_state.get(SHOW_ALL_KEY, False) or len(cards) <= USE_FIRST_SHOWN
    food_cards(cards if show_all else cards[:USE_FIRST_SHOWN])  # soonest first, so the cut keeps the most urgent
    if not show_all:
        st.button(t("show_all", n=len(cards)), type="tertiary", key="home_use_first_all",
                  on_click=st.session_state.update, kwargs={SHOW_ALL_KEY: True})
else:
    st.write(t("nothing_expiring"))

# At a glance: this month's spend and waste, this week's list and the last check as stat tiles. Deriving the
# periods takes a few seconds on a long history, so placeholder lines hold the space while the figures are computed.
glance = st.container()
with glance:
    section(t("at_a_glance"))
    loading = st.empty()
with loading.container():
    placeholder_lines([62, 48], caption_width=36)

figures = at_a_glance(buys, checks, base, today)
spent, wasted, last_check = figures["spent"], figures["wasted"], figures["last_check"]
notes = [t(key, **values, **({"s": "" if values["weeks"] == 1 else "s"} if key == "smarter_after" else {}))
         for key, values in figures["notes"]]

# Clear the placeholders and write the figures after them: refilling the same slot let the browser keep a
# placeholder bar whenever the figures had fewer lines.
loading.empty()
with glance:
    stat_tiles([
        (f"₹{indian_number(spent)}", t("stat_spent")),
        (f"₹{indian_number(round_rupees(wasted)) if wasted >= 5 else 0}" if figures["show_waste"] else UNKNOWN,
         t("stat_wasted")),
        (str(figures["to_buy"]) if figures["list_shown"] else UNKNOWN, t("stat_to_buy")),
        (f"{last_check.day} {last_check:%b}" if last_check is not None else UNKNOWN, t("stat_last_check")),
    ])
    if notes:
        st.caption(" ".join(notes))
    if not figures["list_shown"]:
        st.page_link("views/pantry.py", label=t("do_pantry_check"), icon=":material/kitchen:")
    elif figures["to_buy"]:
        st.page_link("views/shopping.py", label=t("open_list"), icon=":material/list_alt:")
