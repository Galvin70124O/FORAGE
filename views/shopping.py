"""Shopping list (Kitchen mode): what to buy this week in everyday amounts, with a list to share on WhatsApp."""

import pandas as pd
import streamlit as st

from kitchen import share_text, shopping_items, whatsapp_link
from pantry import buy_list, coverage, expected_stock, stock_batches, unlocked, weeks_to_go
from services.personal import checks as personal_checks
from services.personal import purchases as personal_purchases
from services.personal import require_user
from ui.components import empty_state, section
from ui.icons import material
from ui.kitchen import flash, food_card, food_cards, lang, page_title, t

page_title("nav_shopping", "shop_purpose")
db, uid = require_user()
flash()

buys, checks = personal_purchases(uid), personal_checks(uid)
if buys.empty:
    empty_state(t("start_title"), t("start_body"), page="views/bought.py", page_label=t("log_purchase"))
    st.stop()

today = pd.Timestamp.today().normalize()
cover = coverage(buys, checks)
shown, reliable, _ = unlocked("buy_list", cover)
if not shown:
    st.info(t("list_after_check"))
    st.page_link("views/pantry.py", label=t("do_pantry_check"), icon=":material/kitchen:")
    st.stop()

stock = expected_stock(buys, checks, today)
items, enough = shopping_items(buy_list(stock, stock_batches(buys, stock), today, 7), lang())
# The list is worked out from the pantry, so "Clear ticked items" hides them for this visit; no data changes.
cleared = st.session_state.setdefault("k_cleared", set())
ticked = [food for food, _ in items if food not in cleared and st.session_state.get(f"k_got_{food}")]


def clear_ticked() -> None:
    cleared.update(ticked)
    for food in ticked:
        st.session_state.pop(f"k_got_{food}", None)


all_cleared = bool(items) and all(food in cleared for food, _ in items)
items = [(food, amount) for food, amount in items if food not in cleared]

categories = stock.set_index("Food")["Category"].to_dict() if not stock.empty else {}
section(t("buy_these"))
if not items:
    st.write(t("list_cleared") if all_cleared else t("nothing_to_buy"))
with st.container(horizontal=True, key="fg-cardrow-shop"):
    for i, (food, amount) in enumerate(items):
        with st.container(border=True, key=f"fg-wcard-shop-{i}"):
            st.checkbox(f"{material(categories.get(food))} **{food}**", key=f"k_got_{food}")
            st.caption(amount)
if ticked:
    st.button(t("clear_ticked", n=len(ticked)), on_click=clear_ticked, icon=":material/done_all:", key="k_clear_ticked")
st.caption(t("list_note"))
if not reliable:
    weeks = weeks_to_go("weeks", 3 - cover.get("weeks", 0), cover)
    if weeks > 0:
        st.caption(t("smarter_after", weeks=weeks, s="" if weeks == 1 else "s"))

if enough:
    with st.expander(f"{t('skip_these')} ({len(enough)})"):
        food_cards([food_card(food, category=categories.get(food), note=t("enough_skip", food=food), chip=False)
                    for food in enough])

if items:
    section(t("share_list"), t("share_help"))
    text = share_text(t("share_title"), items)
    st.code(text, language=None, wrap_lines=True)
    st.link_button(t("send_whatsapp"), whatsapp_link(text), type="primary", width="stretch",
                   icon=":material/send:")
