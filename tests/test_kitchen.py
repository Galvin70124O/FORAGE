"""Kitchen mode: everyday amounts, pantry levels, repeat purchases, the share text, translations and the pages."""

import re
from pathlib import Path

import pandas as pd
import pytest

import kitchen
from i18n import LANGUAGES, STRINGS, placeholders, translate

ROOT = Path(__file__).resolve().parent.parent


# --- everyday amounts ------------------------------------------------------------
@pytest.mark.parametrize("quantity, unit, label, rounded", [
    (0.2, "kg", "250 g", 0.25), (0.4, "kg", "½ kg", 0.5), (0.7, "kg", "750 g", 0.75), (1.0, "kg", "1 kg", 1.0),
    (1.2, "kg", "1½ kg", 1.5), (0.3, "L", "½ litre", 0.5), (1.6, "L", "2 litres", 2.0), (1.0, "L", "1 litre", 1.0),
    (120, "g", "150 g", 150.0), (1300, "g", "1½ kg", 1500.0), (0.3, "dozen", "½ dozen", 0.5),
    (1.1, "dozen", "1½ dozen", 1.5), (2.3, "loaf", "3 loaves", 3.0), (0.6, "pack", "1 packet", 1.0),
    (2.0, "piece", "2 pieces", 2.0), (1.0, "bunch", "1 bunch", 1.0), (2.2, None, "3 items", 3.0), (0.4, "unit", "1 item", 1.0),
])
def test_everyday_amount_rounds_up_to_something_you_can_buy(quantity, unit, label, rounded):
    assert kitchen.everyday_amount(quantity, unit) == (label, rounded)


def test_everyday_amount_never_rounds_down():
    for unit in kitchen.PRESETS:
        for quantity in (0.01, 0.33, 0.9, 1.01, 2.6, 7.3):
            assert kitchen.everyday_amount(quantity, unit)[1] >= quantity - 1e-9


def test_presets_map_to_base_units():
    assert dict(kitchen.presets("kg"))["½ kg"] == 0.5
    assert dict(kitchen.presets("g"))["1 kg"] == 1000
    assert dict(kitchen.presets("L"))["1 litre"] == 1
    assert dict(kitchen.presets("pack"))["1 packet"] == 1
    assert kitchen.presets("made-up unit") == kitchen.PRESETS["unit"]
    assert kitchen.preset_for("kg", 0.5) == "½ kg"
    assert kitchen.preset_for("kg", 0.3) is None


def test_guess_for_new_foods():
    assert kitchen.guess("  Milk ") == ("L", "Dairy", 3)
    assert kitchen.guess("Wheat  flour") == ("kg", "Grains", 90)
    assert kitchen.guess("Dragon fruit") == ("unit", "Other", 7)


# --- pantry levels -----------------------------------------------------------------
@pytest.mark.parametrize("level, waste, expected", [
    ("full", "nothing", (2.0, 0.0)), ("half", "nothing", (1.0, 0.0)), ("almost_empty", "nothing", (0.2, 0.0)),
    ("finished", "nothing", (0.0, 0.0)), ("half", "about_half", (0.5, 1.0)), ("finished", "a_little", (0.0, 0.2)),
])
def test_pantry_levels_are_shares_of_what_was_available(level, waste, expected):
    left, wasted = kitchen.pantry_amounts(2.0, level, waste)
    assert (left, wasted) == pytest.approx(expected)
    assert left + wasted <= 2.0 + 1e-9


# --- repeat purchases and the shopping list ------------------------------------------
@pytest.fixture
def buys():
    return pd.DataFrame({"id": [1, 2, 3, 4], "food": ["Milk", "Rice", "Milk", "Eggs"],
                         "date": pd.to_datetime(["2026-10-01", "2026-10-12", "2026-10-15", "2026-10-20"]),
                         "quantity": [1.0, 5.0, 1.0, 1.0], "unit": ["L", "kg", "L", "dozen"],
                         "total_price": [60.0, 400.0, 62.0, None]})


def test_last_purchase_and_last_week(buys):
    assert kitchen.last_purchase(buys)["food"] == "Eggs"
    week = kitchen.last_week(buys, "2026-10-20")
    assert week["food"].tolist() == ["Milk"]  # 13 Oct–19 Oct: today's eggs and older rice are left out
    assert kitchen.last_week(buys.iloc[0:0], "2026-10-20").empty


def test_frequent_foods(buys):
    assert kitchen.frequent_foods(buys)[0] == "Milk"
    assert kitchen.frequent_foods(buys.iloc[0:0]) == kitchen.STARTER_FOODS


def test_starter_tiles_top_up_after_the_first_purchase(buys):
    """One purchase used to shrink the tiles from 9 starters to 1; starters not yet bought fill the rest,
    matched without case or spacing so a "milk " purchase does not add a second Milk tile."""
    first = buys.iloc[:1].assign(food="milk ")
    tiles = kitchen.frequent_foods(first)
    assert tiles[0] == "milk " and len(tiles) == 9 and "Milk" not in tiles
    assert tiles[1:] == [f for f in kitchen.STARTER_FOODS if f != "Milk"][:8]
    assert kitchen.frequent_foods(buys)[:3] == ["Milk", "Eggs", "Rice"] and len(kitchen.frequent_foods(buys)) == 9


def test_shopping_items_and_share_text():
    plan = pd.DataFrame({"Food": ["Rice", "Milk", "Salt"], "Unit": ["kg", "L", "kg"],
                         "Need": [1.2, 3.5, 0.1], "Usable_Stock": [0.0, 2.1, 0.5], "Buy": [1.2, 1.4, 0.0]})
    items, enough = kitchen.shopping_items(plan)
    assert items == [("Milk", "1½ litres"), ("Rice", "1½ kg")]
    assert enough == ["Salt"]
    text = kitchen.share_text("Shopping list (FORAGE)", items)
    assert text.splitlines() == ["Shopping list (FORAGE)", "- Milk: 1½ litres", "- Rice: 1½ kg"]
    assert kitchen.whatsapp_link(text).startswith("https://wa.me/?text=Shopping%20list")


def test_default_mode_and_rupee_rounding():
    assert kitchen.default_mode(True) == "kitchen"
    assert kitchen.default_mode(False) == "insights"
    assert kitchen.round_rupees(447) == 450
    assert kitchen.round_rupees(1234) == 1250


def test_rupee_amounts_use_indian_grouping():
    values = (0, 999, 999.6, 1000, 99999, 100000, 126765, 12345678, -2233)
    assert [kitchen.indian_number(v) for v in values] == \
        ["0", "999", "1,000", "1,000", "99,999", "1,00,000", "1,26,765", "1,23,45,678", "-2,233"]
    assert kitchen.indian_number(float("nan")) == kitchen.indian_number(None) == "–"  # missing: a dash, not a crash


def test_signed_rupee_change_puts_the_sign_before_the_symbol():
    from services.overview import _delta
    assert _delta(128765, 2000, "₹{} vs last month") == "+₹1,26,765 vs last month"
    assert _delta(0, 2233, "₹{} vs last month") == "-₹2,233 vs last month"


def test_no_rupee_amount_is_formatted_with_western_grouping():
    """Every ₹ shown as text goes through kitchen.indian_number (₹1,26,765, not ₹126,765)."""
    western = re.compile(r"₹\{[^}]*:[+]?,|₹\{:\+,|amount=f\"\{[^}]*:,")
    offenders = [f"{path.relative_to(ROOT)}:{n}" for folder in ("views", "services", "ui", "src")
                 for path in (ROOT / folder).glob("*.py")
                 for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1) if western.search(line)]
    assert offenders == []


# --- translations ------------------------------------------------------------------------
def test_every_string_has_every_language_with_the_same_placeholders():
    for key, entry in STRINGS.items():
        assert set(entry) == set(LANGUAGES), key
        english = placeholders(entry["en"]) - {"s"}  # {s} is the English plural ending only
        for lang, text in entry.items():
            assert text.strip(), (key, lang)
            assert placeholders(text) - {"s"} == english, (key, lang)


def test_translate_fills_placeholders_and_falls_back_to_english():
    assert translate("use_today", "en", food="spinach") == "Use the spinach today."
    assert "spinach" in translate("use_today", "ta", food="spinach")
    assert translate("wasted_month", "hi", amount="450").startswith("इस महीने लगभग ₹450")
    assert translate("nav_home", "xx") == "Home"


def test_counts_of_one_use_the_singular():
    singulars = [k for k in STRINGS if k.endswith("_one") and k.removesuffix("_one") in STRINGS]  # not check_one
    assert len(singulars) == 13
    for key in singulars:
        assert "n" in placeholders(STRINGS[key.removesuffix("_one")]["en"]), key  # pairs with a counted string
    assert translate("saved_many", "en", n=1) == "Saved 1 purchase."
    assert translate("saved_many", "en", n=2) == "Saved 2 purchases."
    assert translate("repeat_week_body", "en", n=1) == "Add this item again, dated today?"
    assert translate("deleted_purchases", "en", n=1) == "Deleted 1 purchase."
    assert translate("restored", "ta", n=1).startswith("1 பதிவு")
    assert translate("all_done", "hi", n=1) == "हो गया: 1 चीज़ जाँची गई।"


@pytest.mark.parametrize("days, tone, text", [(-1, "fs-gone", "Past its date"), (0, "fs-soon", "Use today"),
                                              (1, "fs-soon", "1 day left"), (2, "fs-soon", "2 days left"),
                                              (3, "fs-fresh", "3 days left"), (None, None, "No date"),
                                              (float("nan"), None, "No date")])
def test_food_card_chip_uses_the_insights_freshness_thresholds_and_always_has_text(days, tone, text):
    from ui import components
    from ui.kitchen import freshness_chip
    chip = freshness_chip(days)
    assert f">{text}<" in chip
    if tone is None:
        assert 'class="fg-tag"' in chip  # neutral chip, no status colour
    else:
        assert tone == f"fs-{components.freshness_status(days)}" and tone in chip


@pytest.mark.parametrize("quantity,unit,food,expected", [
    (0.05, "dozen", "Banana", "about 1 banana"),  # 0.6 of a banana: the old "0.05 dozen"
    (0.5, "dozen", "Eggs", "6 eggs"),
    (1.3, "dozen", "Banana", "about 16 bananas"),
    (0.03, "dozen", "Banana", "less than 1 banana"),  # under half a piece: never "about 0"
    (0.5, "dozen", "Mango", "6 pieces"),  # a dozen food without a known plural
    (0.0, "dozen", "Eggs", "0 eggs"),
    (0.12, "kg", None, "120 g"),
    (0.0, "L", "Milk", "0 L"),  # nothing left: not "0 ml"
    (0.0003, "kg", None, "less than 1 g"),
    (0.4, "pack", None, "less than 1 packet"),
    (0.5, "pack", None, "½ packet"),
    (2.0, "loaf", None, "2 loaves"),
    (1.6, "piece", None, "about 1½ pieces"),
    (1.5, "kg", None, "1½ kg"),
    (2.0, "L", "Milk", "2 L"),
    (2.0, "l", "Milk", "2 L"),  # litre spellings from uploads and bills all read "L"
    (0.5, "l", "Milk", "500 ml"),
    (1.5, "Ltr", None, "1½ L"),
    (1.0, "litre", None, "1 L"),
    (3.0, "Liters", None, "3 L"),
    (500, "ml", None, "500 ml"),
])
def test_amount_text_reads_as_an_everyday_amount(quantity, unit, food, expected):
    assert kitchen.amount_text(quantity, unit, food) == expected


@pytest.mark.parametrize("lang, three, none, one", [
    ("en", "3 items", "0 items", "1 item"),
    ("hi", "3 वस्तुएँ", "0 वस्तुएँ", "1 वस्तु"),
    ("ta", "3 பொருட்கள்", "0 பொருட்கள்", "1 பொருள்"),
])
def test_foods_counted_in_units_read_as_items_in_each_language(lang, three, none, one):
    """'Oats 3' / 'Oats 0' on Shopping and Pantry check: a bare number says nothing about what is counted."""
    assert kitchen.amount_text(3, "unit", "Oats", lang=lang) == three
    assert kitchen.amount_text(0, "unit", "Oats", lang=lang) == none
    assert kitchen.amount_text(1, None, lang=lang) == one
    assert kitchen.everyday_amount(2.2, "unit", lang=lang) == (three, 3.0)
    plan = pd.DataFrame({"Food": ["Oats"], "Unit": ["unit"], "Buy": [3.0], "Need": [3.0]})
    assert kitchen.shopping_items(plan, lang=lang) == ([("Oats", three)], [])


@pytest.mark.parametrize("quantity, unit, food, hindi, tamil", [
    (1.0, "bunch", None, "1 गुच्छा", "1 கட்டு"),
    (2.0, "bunch", None, "2 गुच्छे", "2 கட்டுகள்"),
    (0.3, "bunch", None, "1 गुच्छे से कम", "1-க்கும் குறைவான கட்டு"),
    (0.5, "pack", None, "½ पैकेट", "½ பாக்கெட்"),
    (2.0, "loaf", None, "2 लोफ़", "2 ரொட்டிகள்"),
    (1.6, "piece", None, "लगभग 1½ पीस", "சுமார் 1½ எண்ணம்"),
    (0.55, "dozen", "Eggs", "लगभग 7 अंडे", "சுமார் 7 முட்டைகள்"),
    (0.03, "dozen", "Banana", "1 केले से कम", "1-க்கும் குறைவான வாழைப்பழம்"),
    (0.2, "unit", None, "1 वस्तु से कम", "1-க்கும் குறைவான பொருள்"),
    (1.5, "kg", None, "1½ kg", "1½ kg"),  # kg, g, L and ml are written the same way in all three
    (2.0, "crate", None, "2 crate", "2 crate"),  # a unit we have no word for stays as it was typed
])
def test_amounts_are_worded_in_hindi_and_tamil(quantity, unit, food, hindi, tamil):
    assert kitchen.amount_text(quantity, unit, food, "hi") == hindi
    assert kitchen.amount_text(quantity, unit, food, "ta") == tamil


def test_amounts_to_buy_and_to_choose_from_are_worded_too_and_mean_the_same():
    assert kitchen.everyday_amount(0.4, "dozen", "hi") == ("½ दर्जन", 0.5)
    assert kitchen.everyday_amount(1.4, "L", "ta") == ("1½ லிட்டர்", 1.5)
    assert kitchen.everyday_amount(1400, "ml", "hi") == ("1½ लीटर", 1500)
    assert kitchen.presets("pack", "ta")[:2] == [("1 பாக்கெட்", 1.0), ("2 பாக்கெட்டுகள்", 2.0)]
    assert kitchen.preset_for("bunch", 3, "hi") == "3 गुच्छे"
    for unit, choices in kitchen.PRESETS.items():
        for lang in ("en", "hi", "ta"):
            assert [value for _, value in kitchen.presets(unit, lang)] == [value for _, value in choices]


def test_food_icons_follow_the_category_with_a_generic_fallback():
    from ui.icons import FALLBACK_ICON, category_icon, material
    assert category_icon(" Protein ") == "egg" and material("Dairy") == ":material/water_full:"
    assert category_icon(None) == category_icon("Other") == category_icon("Something new") == FALLBACK_ICON


def test_food_card_shows_a_text_category_tag_instead_of_an_icon():
    from ui.kitchen import food_card
    card = food_card("Milk", "1 L", 2, category="Dairy")
    assert '<span class="fg-card-cat">Dairy</span>' in card and "<svg" not in card
    assert '<span class="fg-card-cat">Spices</span>' in food_card("Saffron", category=None)  # inferred from the name
    assert "fg-card-cat" not in food_card("Mystery box", category="Other")  # unknown: no tag, never "Other"


@pytest.mark.parametrize("food, stored, expected", [
    ("Bread", "Bakery", "Bakery"),  # a stored category always wins
    ("Spinach", None, "Vegetables"), ("Spinach", "Other", "Vegetables"), ("Spinach", " other ", "Vegetables"),
    ("Milk", float("nan"), "Dairy"), ("Basmati rice", "", "Grains"), ("Toor dal", None, "Pulses"),
    ("Tomatoes", None, "Vegetables"), ("Amul milk", None, "Dairy"), ("Chicken", None, "Meat"), ("Eggs", None, "Eggs"),
    ("Turmeric powder", None, "Spices"), ("Mustard oil", None, "Oil"), ("Banana", None, "Fruits"),
    ("Parle-G biscuits", None, "Snacks"), ("Wheat flour", None, "Grains"),
    ("Boiled sweets", None, None), ("Steak sauce", None, None),  # whole words only: no "oil" in boiled, "tea" in steak
    ("Mystery box", None, None), ("", None, None),
])
def test_food_category_uses_the_stored_one_then_the_name(food, stored, expected):
    assert kitchen.food_category(food, stored) == expected


def test_inferred_categories_have_a_label_in_every_language():
    for category in set(kitchen.FOOD_CATEGORIES.values()):
        assert f"cat_{category.lower()}" in STRINGS, category


@pytest.mark.parametrize("days, tone", [(-1, "fs-gone"), (0, "fs-gone"), (1, "fs-gone"), (1.9, "fs-gone"),
                                        (2, "fs-soon"), (3, "fs-soon"), (3.5, "fs-soon"), (4, None), (12, None)])
def test_use_first_chip_is_urgent_to_one_day_soon_to_three_then_muted(days, tone):
    from ui.kitchen import food_card
    chip = re.search(r'<span class="(fg-tag[^"]*)">', food_card("Milk", "1 L", days, category="Dairy")).group(1)
    assert chip == (f"fg-tag {tone}" if tone else "fg-tag"), chip


EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿️‍]")


def test_no_emoji_in_any_language_or_on_a_food_card():
    from ui.kitchen import food_card
    texts = [text for by_lang in STRINGS.values() for text in by_lang.values()]
    texts.append(food_card("Milk", "1 L", 2, category="Dairy", note="note"))
    assert [text for text in texts if EMOJI.search(text)] == []


def test_kitchen_text_has_no_jargon():
    banned = ("WAPE", "MAE", "RMSE", "p-value", "synthetic", "Random Forest", "Linear Regression", "classifier")
    for key, entry in STRINGS.items():
        for word in banned:
            assert word.lower() not in entry["en"].lower(), (key, word)


# --- pages (single local user, temporary database) ----------------------------------------
@pytest.fixture
def local_app(tmp_path, monkeypatch):
    """The app in single-user mode (no sign-in, no database) with its SQLite file in a temporary folder."""
    import streamlit as st
    from streamlit.testing.v1 import AppTest

    from services import session
    monkeypatch.setattr(session, "LOCAL_DB", tmp_path / "forage_test.db")
    st.cache_data.clear()
    st.cache_resource.clear()
    app = AppTest.from_file(str(ROOT / "app.py"), default_timeout=120)
    app.secrets["FORAGE_TEST"] = "1"  # replaces .streamlit/secrets.toml: no [auth], no [connections.sql]
    yield app
    st.cache_data.clear()
    st.cache_resource.clear()


def _store():
    from services import session
    return session._store(False)


def _fresh_reads():
    """Rows written straight to the store bypass the app's 60-second read cache; clear it like a save does."""
    from services.personal import _read
    _read.clear()


def _button(app, label):
    return next(b for b in app.button if b.label == label)


def test_signed_in_users_land_in_the_kitchen_with_the_walkthrough(local_app):
    local_app.run()
    assert not local_app.exception
    assert local_app.session_state["app_mode"] == "kitchen"
    assert any("Step 1 of 3" in c.value for c in local_app.caption)
    _button(local_app, "Skip").click().run()
    assert not local_app.exception
    uid = local_app.session_state["user_id"]
    assert _store().get_setting(uid, "onboarded") == "1"
    assert not any("Step 1 of 3" in c.value for c in local_app.caption)


def test_log_a_purchase_with_a_tile_and_an_everyday_amount(local_app):
    local_app.session_state["onboarded"] = True
    local_app.run()
    local_app.switch_page("views/bought.py").run()
    _button(local_app, "Milk").click().run()
    assert not local_app.exception
    _button(local_app, "Save").click().run()
    assert not local_app.exception
    assert any("Saved: Milk, 1 litre" in s.value for s in local_app.success)
    buys = _store().purchases(local_app.session_state["user_id"])
    assert buys[["food", "quantity", "unit"]].values.tolist() == [["Milk", 1.0, "L"]]


def test_tile_after_a_saved_search_pick_saves_the_tile_food(local_app):
    """A food picked in the search box and saved must not come back when a tile is tapped next."""
    local_app.session_state["onboarded"] = True
    local_app.run()
    uid = local_app.session_state["user_id"]
    db, day = _store(), pd.Timestamp.today().normalize() - pd.Timedelta(days=3)
    for food in kitchen.STARTER_FOODS:  # nine usual foods fill the tiles
        for _ in range(3):  # more than Paneer will have, so it stays out of the tiles after it is saved
            db.add_purchase(uid, day, food, 1.0, kitchen.guess(food)[0], 50.0)
    db.add_purchase(uid, day, "Paneer", 200.0, "g", 90.0)  # bought once: only reachable through search
    _fresh_reads()
    local_app.switch_page("views/bought.py").run()

    def search():
        return next(s for s in local_app.selectbox if s.label == translate("search_food", "en"))

    picked = search().set_value("Paneer")
    stale_id = picked.id
    local_app.run()
    _button(local_app, "Save").click().run()
    assert search().value is None  # the search box is cleared after a save

    def browser_keeps_shown_value():
        # A browser keeps showing (and sends back) a widget's value unless the server resets that widget;
        # popping its session_state key does not. AppTest rebuilds values from the server, so mimic the browser.
        if search().id == stale_id:
            search().set_value("Paneer")

    _button(local_app, "Milk").click()
    browser_keeps_shown_value()
    local_app.run()
    local_app.number_input(key="k_price_Milk").set_value(99.0)
    browser_keeps_shown_value()
    local_app.run()
    _button(local_app, "Save").click()
    browser_keeps_shown_value()
    local_app.run()
    assert not local_app.exception
    latest = _store().purchases(uid).sort_values("id").tail(2)
    assert latest[["food", "total_price"]].values.tolist() == [["Paneer", 90.0], ["Milk", 99.0]]


def test_pantry_level_button_stores_the_remaining_quantity(local_app):
    local_app.session_state["onboarded"] = True
    local_app.run()
    uid = local_app.session_state["user_id"]
    _store().add_purchase(uid, pd.Timestamp.today().normalize() - pd.Timedelta(days=2), "Rice", 2.0, "kg", 200.0)
    _fresh_reads()
    local_app.switch_page("views/pantry.py").run()
    _button(local_app, "Rice").click().run()
    _button(local_app, "Half").click().run()
    assert not local_app.exception
    checks = _store().checks(uid)
    assert checks[["food", "remaining", "wasted"]].values.tolist() == [["Rice", 1.0, 0.0]]


@pytest.mark.parametrize("page", ["views/home.py", "views/bought.py", "views/pantry.py", "views/shopping.py",
                                  "views/my_data.py"])
@pytest.mark.parametrize("lang", list(LANGUAGES))
def test_kitchen_pages_render_in_every_language(local_app, page, lang):
    local_app.session_state["onboarded"] = True
    local_app.session_state["lang"] = lang
    local_app.run()
    uid = local_app.session_state["user_id"]
    today = pd.Timestamp.today().normalize()
    db = _store()
    if db.purchases(uid).empty:
        db.add_purchase(uid, today - pd.Timedelta(days=9), "Milk", 2.0, "L", 120.0)
        db.add_check(uid, today - pd.Timedelta(days=2), "Milk", 0.5, 0.25)
        db.add_purchase(uid, today - pd.Timedelta(days=1), "Milk", 1.0, "L", 60.0)
        _fresh_reads()
    local_app.switch_page(page).run()
    assert not local_app.exception, [e.value for e in local_app.exception]
    assert local_app.title[0].value == translate({"views/home.py": "nav_home", "views/bought.py": "nav_bought",
                                                   "views/pantry.py": "nav_pantry", "views/shopping.py": "nav_shopping",
                                                   "views/my_data.py": "nav_my_data"}[page], lang)


def test_home_with_no_purchases_points_to_i_bought(local_app):
    local_app.session_state["onboarded"] = True
    local_app.run()
    local_app.switch_page("views/home.py").run()
    assert not local_app.exception, [e.value for e in local_app.exception]
    shown = " ".join(str(getattr(e, "proto", "")) for e in local_app.get("html") + local_app.get("markdown"))
    assert "Start by logging what you buy" in shown and "tap I bought…" in shown
    links = [link.proto for link in local_app.get("page_link")]
    assert any(p.label == "Log a purchase" and p.page.endswith("bought") for p in links), links


def test_home_use_first_shows_five_soonest_then_all_on_request(local_app):
    local_app.session_state["onboarded"] = True
    local_app.run()
    uid = local_app.session_state["user_id"]
    yesterday = pd.Timestamp.today().normalize() - pd.Timedelta(days=1)
    foods = ["Milk", "Curd", "Paneer", "Bread", "Spinach", "Tomato", "Banana"]
    for days, food in enumerate(foods, start=1):  # Milk expires first, Banana last (all within 3 days)
        _store().add_purchase(uid, yesterday, food, 1.0, "unit", 50.0, shelf_life_days=min(days, 4))
    _fresh_reads()
    local_app.switch_page("views/home.py").run()

    def cards():
        shown = " ".join(e.proto.body for e in local_app.markdown if "fg-card-name" in e.proto.body)
        return re.findall(r'class="fg-card-name">([^<]+)<', shown)

    assert not local_app.exception, [e.value for e in local_app.exception]
    first = cards()
    assert len(first) == 5 and first[0] == "Milk", first
    _button(local_app, translate("show_all", "en", n=len(foods))).click().run()
    assert sorted(cards()) == sorted(foods)


def test_home_puts_i_bought_first_and_the_rest_as_secondary(local_app):
    """Once something is logged, "I bought" is the one primary card; while Home is empty the empty state's own
    button is the primary, so all three cards stay secondary (never two green fills)."""
    local_app.session_state["onboarded"] = True
    local_app.run()
    local_app.switch_page("views/home.py").run()
    kinds = lambda: {b.key: b.proto.type for b in local_app.button if b.key and b.key.startswith("home_nav")}  # noqa: E731
    assert kinds() == {"home_nav_bought": "secondary", "home_nav_pantry": "secondary", "home_nav_shopping": "secondary"}
    uid = local_app.session_state["user_id"]
    _store().add_purchase(uid, pd.Timestamp.today().normalize(), "Milk", 1.0, "unit", 50.0, shelf_life_days=3)
    _fresh_reads()
    local_app.switch_page("views/home.py").run()
    assert kinds() == {"home_nav_bought": "primary", "home_nav_pantry": "secondary", "home_nav_shopping": "secondary"}
    cards = {b.key: (b.label, b.proto.type) for b in local_app.button if b.key and b.key.startswith("home_nav")}
    # each card is one button: name on the first line, a one-line subtitle under it (the whole card is the target)
    assert cards["home_nav_bought"][0] == "**I bought…**\n\nLog today's shopping"
    assert cards["home_nav_pantry"][0] == "**Pantry check**\n\nUpdate what's left"
    assert cards["home_nav_shopping"][0] == "**Shopping list**\n\nWhat to buy this week"


@pytest.mark.parametrize("checked_days_ago, reminded", [(10, True), (0, False)])
def test_home_pantry_reminder_sits_above_use_first_with_a_check_now_button(local_app, checked_days_ago, reminded):
    local_app.session_state["onboarded"] = True
    local_app.run()
    uid = local_app.session_state["user_id"]
    today = pd.Timestamp.today().normalize()
    _store().add_purchase(uid, today - pd.Timedelta(days=12), "Rice", 2.0, "kg", 200.0)
    _store().add_check(uid, today - pd.Timedelta(days=checked_days_ago), "Rice", 1.0, 0.0)
    _fresh_reads()
    local_app.switch_page("views/home.py").run()
    assert not local_app.exception, [e.value for e in local_app.exception]
    buttons = [b for b in local_app.button if b.key == "home_check_now"]
    assert bool(buttons) == reminded
    if reminded:
        shown = " ".join(e.proto.body for e in local_app.markdown)
        assert translate("check_due", "en", days=10) in shown
        assert buttons[0].label == "Check now" and buttons[0].proto.type == "secondary"
        assert local_app.subheader[0].value == translate("use_first", "en")  # reminder comes before it
        buttons[0].click().run()
        assert local_app.title[0].value == "Pantry check"


def test_home_figures_are_stat_tiles_with_a_dash_for_what_is_not_known_yet(local_app):
    local_app.session_state["onboarded"] = True
    local_app.run()
    uid = local_app.session_state["user_id"]
    _store().add_purchase(uid, pd.Timestamp.today().normalize(), "Milk", 1.0, "L", 1250.0)
    _fresh_reads()
    local_app.switch_page("views/home.py").run()
    assert not local_app.exception, [e.value for e in local_app.exception]
    tiles = " ".join(e.proto.body for e in local_app.markdown if "fs-stats" in e.proto.body)
    values = re.findall(r'class="fs-stat-value">([^<]+)<', tiles)
    labels = re.findall(r'class="fs-stat-label">([^<]+)<', tiles)
    # spent; waste not unlocked yet (never "₹0"); no list before the first check; no check yet
    assert values == ["₹1,250", "—", "—", "—"], values
    assert labels == [translate(k, "en") for k in ("stat_spent", "stat_wasted", "stat_to_buy", "stat_last_check")]


def test_mode_switch_is_remembered(local_app):
    local_app.session_state["onboarded"] = True
    local_app.run()
    _button(local_app, "Open Project insights").click().run()
    assert not local_app.exception
    assert local_app.session_state["app_mode"] == "insights"
    local_app.run()
    assert local_app.session_state["app_mode"] == "insights"
    _button(local_app, "Back to Kitchen").click().run()
    assert local_app.session_state["app_mode"] == "kitchen"


@pytest.mark.parametrize("page, heading", [("views/privacy.py", "What is stored, and why"),
                                           ("views/terms.py", "Not food-safety advice")])
def test_privacy_and_terms_open_for_a_visitor_who_has_not_signed_in(local_app, page, heading):
    local_app.secrets["auth"] = {"redirect_uri": "x", "cookie_secret": "c",
                                 "google": {"client_id": "x", "client_secret": "y", "server_metadata_url": "m"}}
    local_app.run()
    assert local_app.session_state["app_mode"] == "insights"  # a visitor, not signed in
    local_app.switch_page(page).run()
    assert not local_app.exception
    assert any(heading in m.value for m in local_app.markdown)
    assert "galvin.g.godsberry@gmail.com" in " ".join(m.value for m in local_app.markdown)


# --- My data: deleting things ---------------------------------------------------------------
@pytest.fixture
def signed_in(local_app, monkeypatch):
    """The app with a real (not shared local) signed-in person, so the account and bulk deletes are offered."""
    from identity import ALLOWED, Identity
    from services import session
    monkeypatch.setattr(session, "access_status", lambda: (ALLOWED, Identity("ann@example.com", "Ann")))
    local_app.session_state["onboarded"] = True
    return local_app


def _my_data(app):
    app.run()
    uid = app.session_state["user_id"]
    db = _store()
    day = pd.Timestamp.today().normalize() - pd.Timedelta(days=2)
    db.add_purchase(uid, day, "Milk", 1.0, "L", 60.0)
    db.add_check(uid, day, "Milk", 0.5, 0.0)
    other = db.user_id_for("bob@example.com", "Bob")
    db.add_purchase(other, day, "Rice", 5.0, "kg", 300.0)
    _fresh_reads()
    app.switch_page("views/my_data.py").run()
    return db, uid, other


def test_demo_user_is_shared_so_account_and_bulk_deletes_are_hidden(local_app):
    local_app.session_state["onboarded"] = True
    _my_data(local_app)
    assert not local_app.exception
    labels = {b.label for b in local_app.button}
    assert not labels & {translate(k, "en") for k in ("delete_account", "delete_all_purchases", "delete_all_checks")}
    assert any(translate("demo_unavailable", "en") in c.value for c in local_app.caption)


def test_delete_account_needs_the_typed_email_and_leaves_other_users_alone(signed_in):
    db, uid, other = _my_data(signed_in)
    _button(signed_in, translate("delete_account", "en")).click().run()
    assert any("ann@example.com" in e.value for e in signed_in.text)  # names exactly what goes
    signed_in.text_input(key="confirm_account").set_value("someone@else.com").run()
    _button(signed_in, translate("delete_account_now", "en")).click().run()
    assert not db.purchases(uid).empty  # wrong email: nothing deleted
    signed_in.text_input(key="confirm_account").set_value(" Ann@Example.com ").run()
    _button(signed_in, translate("delete_account_now", "en")).click().run()
    assert not signed_in.exception
    assert db.purchases(uid).empty and db.checks(uid).empty and db.foods(uid).empty
    assert db.purchases(other)["food"].tolist() == ["Rice"]
    assert any(translate("account_deleted", "en") in s.value for s in signed_in.markdown)
    assert translate("log_out", "en") in {b.label for b in signed_in.button}
    signed_in.switch_page("views/bought.py").run()  # every personal page stays on the goodbye screen
    assert db.user_id_for("bob@example.com") == other and db.foods(uid).empty


def test_delete_account_dialog_shows_the_name_as_plain_text(local_app, monkeypatch):
    """A Google name is user-controlled: '**Ann** [x](…)' must read literally, not bold or as a link."""
    from identity import ALLOWED, Identity
    from services import session
    name = "**Ann** <b>x</b> [link](http://e.invalid) _y_"
    monkeypatch.setattr(session, "access_status", lambda: (ALLOWED, Identity("ann@example.com", name)))
    local_app.session_state["onboarded"] = True
    _my_data(local_app)
    _button(local_app, translate("delete_account", "en")).click().run()
    assert not local_app.exception
    expected = translate("your_account", "en", email="ann@example.com", name=name)
    assert expected in [e.value for e in local_app.text]
    assert not any("**Ann**" in m.value for m in local_app.markdown)


def test_delete_account_label_shows_an_email_with_underscores_literally(local_app, monkeypatch):
    """Widget labels are markdown: 'first_last_x@example.com' showed 'last' in italics."""
    from identity import ALLOWED, Identity
    from services import session
    email = "first_last_x@example.com"
    monkeypatch.setattr(session, "access_status", lambda: (ALLOWED, Identity(email, "F")))
    local_app.session_state["onboarded"] = True
    db, uid, _ = _my_data(local_app)
    _button(local_app, translate("delete_account", "en")).click().run()
    box = local_app.text_input(key="confirm_account")
    assert box.label == translate("type_email", "en", email=r"first\_last\_x@example\.com")
    box.set_value(email).run()  # the check still compares the real address
    _button(local_app, translate("delete_account_now", "en")).click().run()
    assert not local_app.exception and db.purchases(uid).empty


def test_check_everything_saves_once_per_run_and_says_saved_without_moving_the_buttons(local_app):
    """Fast taps: two level taps in one run save one check and advance the queue by one; "Saved" is a toast,
    not a line inserted above the card that pushes the next food's buttons under the thumb."""
    local_app.session_state["onboarded"] = True
    local_app.run()
    uid = local_app.session_state["user_id"]
    day = pd.Timestamp.today().normalize() - pd.Timedelta(days=2)
    for food in ("Rice", "Milk"):
        _store().add_purchase(uid, day, food, 2.0, kitchen.guess(food)[0], 100.0)
    _fresh_reads()
    local_app.switch_page("views/pantry.py").run()
    _button(local_app, translate("check_everything", "en", n=2)).click().run()
    _button(local_app, "Half").click()
    _button(local_app, "Full").click()
    local_app.run()
    assert not local_app.exception
    assert len(_store().checks(uid)) == 1 and local_app.session_state["k_queue_pos"] == 1
    assert not local_app.success and any("Saved" in toast.value for toast in local_app.toast)


def _undo_payload(uid, at):
    row = {"date": "2026-03-01", "food": "Milk", "category": "Dairy", "quantity": 1.0, "unit": "L",
           "total_price": 60.0, "shelf_life_days": 3}
    return {"kind": "purchases", "rows": [row], "uid": uid, "at": at, "shown": False}


def test_undo_bar_puts_deleted_purchases_back(local_app):
    import time
    local_app.session_state["onboarded"] = True
    local_app.run()
    uid = local_app.session_state["user_id"]
    local_app.session_state["fg_undo"] = _undo_payload(uid, time.time())
    local_app.switch_page("views/my_data.py").run()
    assert any(translate("deleted_purchases", "en", n=1) in m.value for m in local_app.markdown)
    _button(local_app, translate("undo", "en")).click().run()
    assert not local_app.exception
    assert _store().purchases(uid)[["food", "total_price"]].values.tolist() == [["Milk", 60.0]]
    assert translate("undo", "en") not in {b.label for b in local_app.button}


@pytest.mark.parametrize("age, shown", [(11, False), (1, True)])
def test_undo_bar_goes_after_ten_seconds_or_the_next_action(local_app, age, shown):
    import time
    local_app.session_state["onboarded"] = True
    local_app.run()
    local_app.session_state["fg_undo"] = {**_undo_payload(local_app.session_state["user_id"], time.time() - age),
                                          "shown": shown}  # shown: this is already the next rerun after the delete
    local_app.switch_page("views/my_data.py").run()
    assert translate("undo", "en") not in {b.label for b in local_app.button}


def test_delete_all_purchases_needs_the_count_typed_and_can_be_undone(signed_in):
    db, uid, other = _my_data(signed_in)
    _button(signed_in, translate("delete_all_purchases", "en")).click().run()
    signed_in.text_input(key="confirm_purchases").set_value("2").run()
    signed_in.button(key="do_delete_purchases").click().run()  # the dialog's own button
    assert len(db.purchases(uid)) == 1  # wrong count: nothing deleted
    signed_in.text_input(key="confirm_purchases").set_value("1").run()
    signed_in.button(key="do_delete_purchases").click().run()
    assert not signed_in.exception
    assert db.purchases(uid).empty and len(db.checks(uid)) == 1  # checks stay
    assert db.purchases(other)["food"].tolist() == ["Rice"]
    assert any(translate("deleted_purchases", "en", n=1) in m.value for m in signed_in.markdown)
    _button(signed_in, translate("undo", "en")).click().run()
    assert db.purchases(uid)[["food", "total_price"]].values.tolist() == [["Milk", 60.0]]


def test_clear_ticked_items_hides_them_from_the_list_and_the_shared_text(local_app):
    local_app.session_state["onboarded"] = True
    local_app.run()
    uid, db = local_app.session_state["user_id"], _store()
    today = pd.Timestamp.today().normalize()
    for weeks_ago in (4, 3, 2, 1):  # a month of buying and finishing milk and bread: enough to unlock the list
        day = today - pd.Timedelta(weeks=weeks_ago)
        for food, unit in (("Milk", "L"), ("Bread", "loaf")):
            db.add_purchase(uid, day, food, 2.0, unit, 60.0)
            db.add_check(uid, day + pd.Timedelta(days=6), food, 0.0, 0.0)
    _fresh_reads()
    local_app.switch_page("views/shopping.py").run()
    assert not local_app.exception
    boxes = {box.key: box for box in local_app.checkbox}
    assert {"k_got_Milk", "k_got_Bread"} <= set(boxes)
    boxes["k_got_Milk"].check().run()
    _button(local_app, translate("clear_ticked", "en", n=1)).click().run()
    assert not local_app.exception
    keys = {box.key for box in local_app.checkbox}
    assert "k_got_Milk" not in keys and "k_got_Bread" in keys
    assert all("Milk" not in code.value for code in local_app.code)
