"""Kitchen-mode building blocks: translated text, the language picker, big tiles, messages and the walkthrough."""

from __future__ import annotations

import math
from html import escape

import streamlit as st

from i18n import LANGUAGES, STRINGS, translate
from ui.components import freshness_status

WALKTHROUGH = [("walk1_title", "walk1_body"), ("walk2_title", "walk2_body"), ("walk3_title", "walk3_body")]
ONBOARDED = "onboarded"

# Food card icons: edit freely. Lookup is by lower-case food name, then by category, then the tin.
FOOD_ICONS = {
    "milk": "🥛", "curd": "🥣", "paneer": "🧀", "butter": "🧈", "ghee": "🧈", "cheese": "🧀", "eggs": "🥚",
    "egg": "🥚", "chicken": "🍗", "fish": "🐟", "rice": "🍚", "atta": "🌾", "wheat flour": "🌾", "bread": "🍞",
    "onion": "🧅", "tomato": "🍅", "potato": "🥔", "carrot": "🥕", "spinach": "🥬", "cabbage": "🥬",
    "brinjal": "🍆", "chilli": "🌶️", "green chilli": "🌶️", "garlic": "🧄", "ginger": "🫚", "cucumber": "🥒",
    "corn": "🌽", "banana": "🍌", "apple": "🍎", "mango": "🥭", "orange": "🍊", "grapes": "🍇", "lemon": "🍋",
    "coconut": "🥥", "dal": "🫘", "toor dal": "🫘", "chana": "🫘", "rajma": "🫘", "sugar": "🍬", "tea": "🍵",
    "oil": "🫗", "biscuits": "🍪",
}
CATEGORY_ICONS = {"dairy": "🥛", "vegetables": "🥬", "fruits": "🍎", "grains": "🌾", "pulses": "🫘", "bakery": "🍞",
                  "protein": "🥚", "snacks": "🍪"}
FALLBACK_ICON = "🥫"


def food_icon(food: str, category: str | None = None) -> str:
    key = str(food).strip().lower()
    return FOOD_ICONS.get(key) or CATEGORY_ICONS.get(str(category or "").strip().lower()) or FALLBACK_ICON


def category_name(category: str | None) -> str:
    """The translated category heading; unknown or blank categories fall back to the raw value or "Other"."""
    raw = str(category).strip() if isinstance(category, str) and category.strip() else "Other"
    key = f"cat_{raw.lower()}"
    return t(key) if key in STRINGS else raw


def freshness_chip(days_left: float | None) -> str:
    """The days-left chip: same colours and thresholds as the Insights shelves (freshness_status), text always
    written out, and a neutral "No date" chip when there is no expiry."""
    if days_left is None or (isinstance(days_left, float) and math.isnan(days_left)):
        return f'<span class="fg-tag">{escape(t("chip_no_date"))}</span>'
    days = math.floor(days_left)
    text = (t("chip_expired") if days < 0 else t("chip_today") if days == 0 else t("chip_one_day") if days == 1
            else t("chip_days", days=days))
    return f'<span class="fg-tag fs-{freshness_status(days_left)}">{escape(text)}</span>'


def food_card(food: str, amount: str | None = None, days_left: float | None = None, *, category: str | None = None,
              note: str | None = None, chip: bool = True) -> str:
    """One food card as HTML: icon, name, amount left and the days-left chip. Every value is escaped."""
    parts = [f'<span class="fg-card-icon" aria-hidden="true">{food_icon(food, category)}</span>',
             f'<p class="fg-card-name">{escape(str(food))}</p>']
    if amount:
        parts.append(f'<p class="fg-card-amount">{escape(amount)}</p>')
    if chip:
        parts.append(freshness_chip(days_left))
    if note:
        parts.append(f'<p class="fg-card-note">{escape(note)}</p>')
    return f'<div class="fg-card">{"".join(parts)}</div>'


def food_cards(cards: list[str]) -> None:
    """A responsive grid of food cards (4 per row on a desktop, 2 on a phone)."""
    if cards:
        st.html(f'<div class="fg-cards">{"".join(cards)}</div>')


def lang() -> str:
    return st.session_state.get("lang", "en")


def t(key: str, **values) -> str:
    return translate(key, lang(), **values)


def language_picker(db=None, uid: int | None = None) -> None:
    """English / हिन्दी / தமிழ், remembered per session and, when signed in, in the user's settings."""
    def changed() -> None:
        if db is not None and uid is not None and st.session_state.get("lang"):
            db.set_setting(uid, "lang", st.session_state["lang"])

    if "lang" not in st.session_state:
        stored = db.get_setting(uid, "lang") if db is not None and uid is not None else None
        st.session_state["lang"] = stored if stored in LANGUAGES else "en"
    st.segmented_control(t("language"), list(LANGUAGES), format_func=LANGUAGES.get, key="lang",
                         on_change=changed, required=True)


def page_title(title_key: str, purpose_key: str) -> None:
    st.title(t(title_key), anchor=False)
    st.markdown(f'<p class="fg-purpose">{t(purpose_key)}</p>', unsafe_allow_html=True)


def tiles(options: list[str], key: str, *, selected: str | None = None, labels: dict | None = None) -> str | None:
    """Big tappable text tiles that wrap on a phone; returns the option tapped in this run, if any."""
    tapped = None
    with st.container(horizontal=True, key=f"fg-tiles-{key}"):
        for i, option in enumerate(options):
            label = (labels or {}).get(option, option)
            if st.button(label, key=f"{key}_{i}", type="primary" if option == selected else "secondary"):
                tapped = option
    return tapped


def success(message: str) -> None:
    """Call after a write: clears the cached reads and shows `message` at the top of the next run."""
    from services.personal import saved
    saved(message)
    st.session_state["flash"] = st.session_state.pop("toast", message)


def flash() -> None:
    """Show the success message queued before the last rerun."""
    if message := st.session_state.pop("flash", None):
        st.success(message)


def walkthrough(db, uid: int) -> bool:
    """Three short screens shown once per user (stored in settings). True while it is showing."""
    if st.session_state.get(ONBOARDED) or db.get_setting(uid, ONBOARDED) == "1":
        st.session_state[ONBOARDED] = True
        return False
    step = st.session_state.setdefault("walk_step", 0)

    def finish() -> None:
        db.set_setting(uid, ONBOARDED, "1")
        st.session_state[ONBOARDED] = True

    def advance() -> None:
        st.session_state["walk_step"] += 1

    title, body = WALKTHROUGH[step]
    with st.container(border=True, key="fg-walkthrough"):
        st.caption(t("walk_step", i=step + 1, n=len(WALKTHROUGH)))
        st.subheader(t(title))
        st.write(t(body))
        st.progress((step + 1) / len(WALKTHROUGH))
        with st.container(horizontal=True, key="fg-walk-buttons"):
            last = step == len(WALKTHROUGH) - 1
            st.button(t("start") if last else t("next"), type="primary", on_click=finish if last else advance)
            if not last:
                st.button(t("skip"), on_click=finish)
    return True


def install_help() -> None:
    with st.expander(t("install_title")):
        st.markdown(f"**Android**  \n{t('install_android')}")
        st.markdown(f"**iPhone**  \n{t('install_iphone')}")
        st.caption(t("install_after"))


def message_list(rows: list[tuple[str, str | None, str | None]]) -> None:
    """Several messages as one card with dividers: (sentence, food to bold, short note on the right such as
    "Tomorrow"). Replaces a stack of separately bordered boxes."""
    from html import escape
    items = []
    for text, food, aside in rows:
        body = escape(text)
        if food:
            body = body.replace(escape(food), f"<b>{escape(food)}</b>", 1)
        note = f'<span class="fg-message-aside">{escape(aside)}</span>' if aside else ""
        items.append(f"<li><span>{body}</span>{note}</li>")
    if items:
        st.markdown(f'<ul class="fg-messages">{"".join(items)}</ul>', unsafe_allow_html=True)


def message(text: str) -> None:
    """A plain bordered message line (no colour coding, readable on a phone)."""
    from html import escape
    st.markdown(f'<p class="fg-message">{escape(text)}</p>', unsafe_allow_html=True)
