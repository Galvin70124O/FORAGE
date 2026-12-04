"""Home (Kitchen mode): what needs attention today, in plain words, from the user's own purchases and checks."""

import pandas as pd
import streamlit as st

from kitchen import amount_text, indian_number, round_rupees, shopping_items
from pantry import (
    analysis_frame,
    buy_list,
    coverage,
    expected_stock,
    expiring_soon,
    likely_wasted,
    stock_batches,
    unlocked,
    wasted_value,
    weeks_to_go,
)
from services.personal import checks as personal_checks
from services.personal import purchases as personal_purchases
from services.personal import require_user
from ui.components import empty_state, fmt_date, placeholder_lines, section
from ui.kitchen import flash, food_card, food_cards, lang, page_title, t, walkthrough

USE_FIRST_SHOWN = 5  # cards before "Show all", so the shopping and month sections stay in view
SHOW_ALL_KEY = "fg_use_first_all"

page_title("nav_home", "home_purpose")
db, uid = require_user()
if walkthrough(db, uid):
    st.stop()
flash()

# Three cards; each is one button (name, then a subtitle line), so the whole card is the click and focus target.
with st.container(horizontal=True, key="fg-home-actions"):
    for page, label, sub, icon, kind in [
            ("views/bought.py", "nav_bought", "home_sub_bought", "add_shopping_cart", "primary"),
            ("views/pantry.py", "nav_pantry", "home_sub_pantry", "kitchen", "secondary"),
            ("views/shopping.py", "nav_shopping", "home_sub_shopping", "list_alt", "secondary")]:
        if st.button(f"**{t(label)}**\n\n{t(sub)}", icon=f":material/{icon}:", type=kind, width="stretch",
                     key=f"home_{label}"):
            st.switch_page(page)

buys, checks = personal_purchases(uid), personal_checks(uid)
if buys.empty:
    empty_state(t("start_title"), t("start_body"), page="views/bought.py", page_label=t("log_purchase"))
    st.stop()

today = pd.Timestamp.today().normalize()
cover = coverage(buys, checks)
stock = expected_stock(buys, checks, today)
batches = stock_batches(buys, stock)

# Use first: what expires soon, then what will not be finished in time at the usual pace.
section(t("use_first"))
soon = expiring_soon(batches, today, 3)
on_hand = batches.groupby("Food").agg(Quantity=("Quantity", "sum"), Unit=("Unit", "first")) \
    if not batches.empty else pd.DataFrame()
categories = stock.set_index("Food")["Category"].to_dict() if not stock.empty else {}


def use_first_card(food: str, days: float | None, note: str | None = None) -> str:
    """Same items as before (expiring within 3 days, then likely to be wasted), shown as a card."""
    amount = amount_text(on_hand.at[food, "Quantity"], on_hand.at[food, "Unit"], food, lang()) if food in on_hand.index else None
    return food_card(food, amount, days, category=categories.get(food), note=note)


cards: list[str] = []
if not soon.empty:
    soon = soon.groupby("Food", as_index=False)["Days_Left"].min().sort_values("Days_Left")
    cards += [use_first_card(row.Food, float(row.Days_Left)) for row in soon.itertuples()]
if unlocked("buy_list", cover)[0]:
    risk = likely_wasted(batches, today)
    if not risk.empty:
        already = set(soon["Food"]) if not soon.empty else set()
        risk = risk.groupby("Food", as_index=False).agg(Value=("Value", "sum"), Expiry=("Expiry", "min"))
        for row in risk[~risk["Food"].isin(already)].itertuples():
            value = round_rupees(row.Value) if pd.notna(row.Value) and row.Value > 0 else 0
            days = float((row.Expiry - today).days) if pd.notna(row.Expiry) else None
            cards.append(use_first_card(row.Food, days, t("risk_note", amount=indian_number(value)) if value
                                        else t("risk_note_plain")))
if cards:
    show_all = st.session_state.get(SHOW_ALL_KEY, False) or len(cards) <= USE_FIRST_SHOWN
    food_cards(cards if show_all else cards[:USE_FIRST_SHOWN])  # soonest first, so the cut keeps the most urgent
    if not show_all:
        st.button(t("show_all", n=len(cards)), type="tertiary", key="home_use_first_all",
                  on_click=st.session_state.update, kwargs={SHOW_ALL_KEY: True})
else:
    st.write(t("nothing_expiring"))

# This week's shopping
section(t("shopping_head"))
shown, reliable, _ = unlocked("buy_list", cover)
if not shown:
    st.write(t("list_after_check"))
    st.page_link("views/pantry.py", label=t("do_pantry_check"), icon=":material/kitchen:")
else:
    items, _ = shopping_items(buy_list(stock, batches, today, 7))  # "enough" foods live on the Shopping list page
    st.write(t("to_buy_count", n=len(items)) if items else t("to_buy_none"))
    if items:
        st.page_link("views/shopping.py", label=t("open_list"), icon=":material/list_alt:")
    if not reliable:
        weeks = weeks_to_go("weeks", 3 - cover.get("weeks", 0), cover)
        if weeks > 0:
            st.caption(t("smarter_after", weeks=weeks, s="" if weeks == 1 else "s"))

# This month: deriving the periods takes a few seconds on a long history, so placeholder lines hold the
# section's final size while the figures are computed; the heading never stands alone and nothing jumps.
show_waste = unlocked("waste", cover)[0]
month_box = st.container()
with month_box:
    section(t("this_month"))
    loading = st.empty()
with loading.container():
    placeholder_lines([62, 48] if show_waste else [48], caption_width=36)

frame = analysis_frame(buys, checks)
month = frame[frame["Date"] >= today.replace(day=1)] if not frame.empty else frame
spent = buys.loc[buys["date"] >= today.replace(day=1), "total_price"].sum()
wasted = float(wasted_value(month).sum(min_count=1)) if show_waste and not month.empty else 0.0
wasted = 0.0 if pd.isna(wasted) else wasted

# Clear the placeholders and write the figures after them: refilling the same slot let the browser keep a
# placeholder bar whenever the figures had fewer lines (the one-line "quiet" month).
loading.empty()
with month_box:
    if spent <= 0 and wasted < 5:
        st.write(t("month_quiet"))  # nothing logged this month: one friendly line instead of "₹0" figures
    else:
        if show_waste:
            st.write(t("wasted_month", amount=indian_number(round_rupees(wasted))) if wasted >= 5 else t("no_waste_month"))
        st.write(t("spent_month", amount=indian_number(spent)))
    if checks.empty:
        st.caption(t("no_check_yet"))
    else:
        last = checks["date"].max()
        days = int((today - last).days)
        st.caption(t("last_check", date=fmt_date(last)))
        if days >= 8:
            st.warning(t("check_due", days=days))
