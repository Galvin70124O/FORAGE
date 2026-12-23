"""Kitchen mode logic: everyday amounts, pantry levels, repeat purchases and the shareable shopping list.

Pure functions (no Streamlit) so they are unit-tested. Quantities are always
stored in the food's base unit (kg, L, dozen, ...); these helpers translate
between that and what people say in a kitchen ("½ kg", "1 litre", "2 packets").
"""

from __future__ import annotations

import math
import re
from urllib.parse import quote

import pandas as pd

from i18n import STRINGS, translate

UNITS = ["kg", "g", "L", "ml", "piece", "dozen", "loaf", "pack", "bunch", "unit"]
CATEGORIES = ["Dairy", "Vegetables", "Fruits", "Grains", "Pulses", "Bakery", "Protein", "Snacks", "Essentials", "Other"]

# Everyday choices per base unit: (label, quantity in the base unit).
PRESETS = {
    "kg": [("250 g", 0.25), ("½ kg", 0.5), ("1 kg", 1.0), ("2 kg", 2.0), ("5 kg", 5.0)],
    "g": [("100 g", 100.0), ("200 g", 200.0), ("250 g", 250.0), ("500 g", 500.0), ("1 kg", 1000.0)],
    "L": [("½ litre", 0.5), ("1 litre", 1.0), ("2 litres", 2.0), ("5 litres", 5.0)],
    "ml": [("200 ml", 200.0), ("500 ml", 500.0), ("1 litre", 1000.0)],
    "piece": [("1 piece", 1.0), ("2 pieces", 2.0), ("4 pieces", 4.0), ("6 pieces", 6.0), ("12 pieces", 12.0)],
    "dozen": [("½ dozen", 0.5), ("1 dozen", 1.0), ("2 dozen", 2.0)],
    "loaf": [("1 loaf", 1.0), ("2 loaves", 2.0)],
    "pack": [("1 packet", 1.0), ("2 packets", 2.0), ("3 packets", 3.0), ("5 packets", 5.0)],
    "bunch": [("1 bunch", 1.0), ("2 bunches", 2.0), ("3 bunches", 3.0)],
    "unit": [("1", 1.0), ("2", 2.0), ("3", 3.0), ("5", 5.0)],
}

# Sensible defaults for common foods: (unit, category, days it usually stays good).
COMMON_FOODS = {
    "milk": ("L", "Dairy", 3), "curd": ("kg", "Dairy", 5), "paneer": ("g", "Dairy", 5), "butter": ("g", "Dairy", 30),
    "cheese": ("g", "Dairy", 20), "eggs": ("dozen", "Protein", 21), "egg": ("dozen", "Protein", 21),
    "bread": ("loaf", "Bakery", 5), "rice": ("kg", "Grains", 180), "atta": ("kg", "Grains", 90),
    "wheat flour": ("kg", "Grains", 90), "oats": ("pack", "Grains", 180), "dal": ("kg", "Pulses", 180),
    "sugar": ("kg", "Essentials", 365), "salt": ("kg", "Essentials", 365), "cooking oil": ("L", "Essentials", 180),
    "oil": ("L", "Essentials", 180), "tea": ("g", "Essentials", 180), "onion": ("kg", "Vegetables", 30),
    "potato": ("kg", "Vegetables", 30), "tomato": ("kg", "Vegetables", 7), "spinach": ("bunch", "Vegetables", 3),
    "coriander": ("bunch", "Vegetables", 4), "carrot": ("kg", "Vegetables", 14), "banana": ("dozen", "Fruits", 5),
    "apple": ("kg", "Fruits", 21), "orange": ("kg", "Fruits", 14), "chicken": ("kg", "Protein", 2),
    "fish": ("kg", "Protein", 2), "biscuit": ("pack", "Snacks", 90),
}
STARTER_FOODS = ["Milk", "Bread", "Eggs", "Rice", "Onion", "Tomato", "Potato", "Banana", "Curd"]

# Fallback category tag for foods stored without one, by whole word ("Toor dal" -> Pulses). A stored category wins.
FOOD_CATEGORIES = {
    **dict.fromkeys(["spinach", "palak", "onion", "tomato", "potato", "carrot", "coriander", "cabbage", "cauliflower",
                     "brinjal", "okra", "bhindi", "peas", "beans", "capsicum", "cucumber", "garlic", "ginger", "methi",
                     "mushroom", "radish", "beetroot", "pumpkin", "gourd"], "Vegetables"),
    **dict.fromkeys(["banana", "apple", "orange", "mango", "grape", "papaya", "guava", "pomegranate", "pineapple",
                     "watermelon", "lemon"], "Fruits"),
    **dict.fromkeys(["milk", "curd", "dahi", "paneer", "butter", "cheese", "ghee", "yogurt", "cream"], "Dairy"),
    **dict.fromkeys(["rice", "atta", "oats", "bread", "flour", "wheat", "maida", "rava", "suji", "poha", "pasta",
                     "noodles", "roti"], "Grains"),
    **dict.fromkeys(["dal", "chana", "rajma", "moong", "toor", "masoor", "urad", "lentil", "chickpea"], "Pulses"),
    **dict.fromkeys(["chicken", "mutton", "fish", "prawn", "meat"], "Meat"),
    "egg": "Eggs",
    **dict.fromkeys(["turmeric", "haldi", "cumin", "jeera", "saffron", "masala", "pepper", "cardamom", "cinnamon",
                     "clove", "mustard"], "Spices"),
    **dict.fromkeys(["biscuit", "chips", "namkeen", "cookie", "chocolate"], "Snacks"),
    "oil": "Oil",
}
LITRE_SPELLINGS = {"l", "lt", "ltr", "ltrs", "litre", "litres", "liter", "liters"}

# Pantry check: how full the food is, as a share of what was available.
LEVELS = {"full": 1.0, "half": 0.5, "almost_empty": 0.1, "finished": 0.0}
WASTE_LEVELS = {"nothing": 0.0, "a_little": 0.1, "about_half": 0.5}


def _key(food) -> str:
    """A food name for matching: lower case, single spaces (the same rule as store.name_key)."""
    return " ".join(str(food).lower().split())


def guess(food: str) -> tuple[str, str, int]:
    """(unit, category, shelf-life days) for a new food; a neutral default for anything unknown."""
    return COMMON_FOODS.get(_key(food), ("unit", "Other", 7))


def food_category(food, stored=None) -> str | None:
    """The stored category, else one inferred from the food's words (last word first, so "Mustard oil" is Oil);
    None when neither is known. Blank, NaN and "Other" count as not stored."""
    if isinstance(stored, str) and stored.strip() and stored.strip().lower() != "other":
        return stored.strip()
    for word in reversed(re.findall(r"[a-z]+", str(food).lower())):
        for form in (word, word[:-1], word[:-2]) if word.endswith("s") else (word,):  # tomatoes, eggs, peas
            if form in FOOD_CATEGORIES:
                return FOOD_CATEGORIES[form]
    return None


def in_words(label: str, lang: str) -> str:
    """An amount worded in English ("about 2 bunches"), in the reader's language. Only what is shown: stored units and
    quantities never pass through here. A word we have no translation for stays as it is."""
    if lang == "en":
        return label
    if label.startswith("about "):
        return translate("about_amount", lang, amount=in_words(label.removeprefix("about "), lang))
    if label.startswith("less than 1 "):
        word = in_words(label.removeprefix("less than "), lang).removeprefix("1 ")
        if lang == "hi" and word.endswith("ा"):  # a Hindi noun in -ा turns to -े before से: 1 गुच्छे से कम
            word = word[:-1] + "े"
        return translate("less_than", lang, unit=word)
    number, _, word = label.partition(" ")
    return f"{number} {translate(f'unit_{word}', lang)}" if f"unit_{word}" in STRINGS else label


def presets(unit: str | None, lang: str = "en") -> list[tuple[str, float]]:
    return [(in_words(label, lang), value) for label, value in PRESETS.get(unit or "unit", PRESETS["unit"])]


def preset_for(unit: str | None, quantity: float | None, lang: str = "en") -> str | None:
    """The everyday label matching a stored quantity exactly, if there is one."""
    if quantity is None or pd.isna(quantity):
        return None
    return next((label for label, value in presets(unit, lang) if math.isclose(value, float(quantity))), None)


def _fraction(value: float) -> str:
    """1.5 -> '1½', 0.5 -> '½', 2.0 -> '2', 0.25 -> '¼', 0.75 -> '¾'."""
    whole, part = divmod(round(value * 4) / 4, 1)
    tail = {0.25: "¼", 0.5: "½", 0.75: "¾"}.get(round(part, 2), "")
    return (f"{int(whole)}" if whole or not tail else "") + tail


def _plural(count: float, one: str, many: str) -> str:
    return one if count <= 1 else many


def _items(lang: str) -> tuple[str, str]:
    """('item', 'items') in the reader's language, for foods bought by the "unit"."""
    return translate("item_one", lang), translate("item_many", lang)


def everyday_amount(quantity: float, unit: str | None, lang: str = "en") -> tuple[str, float]:
    """Round a needed quantity UP to an amount you can buy, as (label, quantity in the base unit)."""
    label, rounded = _everyday(quantity, unit, lang)
    return in_words(label, lang), rounded


def _everyday(quantity: float, unit: str | None, lang: str) -> tuple[str, float]:
    quantity = max(float(quantity), 0.0)
    unit = unit or "unit"
    if unit in ("kg", "L"):
        word, small = ("kg", "g") if unit == "kg" else ("litre", "ml")
        if quantity <= 0.75:
            rounded = max(math.ceil(quantity * 4 - 1e-9) / 4, 0.25)
            label = "½ kg" if unit == "kg" and rounded == 0.5 else "½ litre" if rounded == 0.5 else \
                f"{rounded * 1000:.0f} {small}"
            return label, rounded
        rounded = math.ceil(quantity * 2 - 1e-9) / 2
        name = word if unit == "kg" else _plural(rounded, "litre", "litres")
        return f"{_fraction(rounded)} {name}", rounded
    if unit in ("g", "ml"):
        if quantity >= 1000:
            return _everyday(quantity / 1000, "kg" if unit == "g" else "L", lang)[0], math.ceil(quantity / 500 - 1e-9) * 500
        rounded = max(math.ceil(quantity / 50 - 1e-9) * 50, 50)
        return f"{rounded:.0f} {unit}", float(rounded)
    if unit == "dozen":
        rounded = max(math.ceil(quantity * 2 - 1e-9) / 2, 0.5)
        return f"{_fraction(rounded)} dozen", rounded
    rounded = float(max(math.ceil(quantity - 1e-9), 1))
    names = {"piece": ("piece", "pieces"), "loaf": ("loaf", "loaves"), "pack": ("packet", "packets"),
             "bunch": ("bunch", "bunches")}
    if unit in names:
        return f"{rounded:.0f} {_plural(rounded, *names[unit])}", rounded
    return f"{rounded:.0f} {_plural(rounded, *_items(lang))}", rounded


COUNT_NAMES = {"piece": ("piece", "pieces"), "loaf": ("loaf", "loaves"), "pack": ("packet", "packets"),
               "bunch": ("bunch", "bunches")}
# Foods bought by the dozen that read better by name ("about 1 banana"); any other dozen food reads in pieces.
DOZEN_NAMES = {"egg": ("egg", "eggs"), "eggs": ("egg", "eggs"), "banana": ("banana", "bananas"),
               "bananas": ("banana", "bananas")}


def _counted(value: float, one: str, many: str, step: float, *, mark_rounded: bool = True) -> str:
    """value rounded to `step` with its word; 'less than 1 ...' for anything above 0 but under half of one,
    so a rounded amount never reads 'about 0'."""
    if value <= 0:
        return f"0 {many}".strip()
    if value < 0.5:
        return f"less than 1 {one}".strip()
    rounded = round(value / step) * step
    shown = _fraction(rounded) if step < 1 else f"{rounded:.0f}"
    prefix = "about " if mark_rounded and not math.isclose(rounded, value, abs_tol=1e-6) else ""
    return f"{prefix}{shown} {one if rounded <= 1 else many}".strip()


def amount_text(quantity: float, unit: str | None, food: str | None = None, lang: str = "en") -> str:
    """A stored amount in everyday words, without rounding up: '120 g', '6 eggs', 'about 1 banana' (a dozen
    food in pieces), '½ packet'. 'about' marks a rounded count."""
    return in_words(_amount(quantity, unit, food, lang), lang)


def _amount(quantity: float, unit: str | None, food: str | None, lang: str) -> str:
    quantity = max(float(quantity), 0.0)
    if isinstance(unit, str) and unit.strip().lower() in LITRE_SPELLINGS:  # "l", "ltr" from uploads and bills
        unit = "L"
    if unit == "dozen":
        one, many = DOZEN_NAMES.get(_key(food or ""), ("piece", "pieces"))
        return _counted(quantity * 12, one, many, 1)
    if unit in ("kg", "L") and 0 < quantity < 1:  # nothing left reads "0 L", not "0 ml"
        small = "g" if unit == "kg" else "ml"
        return _counted(quantity * 1000, small, small, 1, mark_rounded=False)
    if unit in COUNT_NAMES:
        return _counted(quantity, *COUNT_NAMES[unit], 0.25)
    if unit in (None, "", "unit"):
        return _counted(quantity, *_items(lang), 0.25)
    shown = _fraction(quantity) if abs(quantity * 4 - round(quantity * 4)) < 1e-6 else f"{quantity:.2f}".rstrip("0").rstrip(".")
    return f"{shown} {unit}"


def pantry_amounts(available: float, level: str, waste: str = "nothing") -> tuple[float, float]:
    """(left, thrown away) from a level button: waste is taken first, the level applies to what remained."""
    available = max(float(available), 0.0)
    wasted = round(WASTE_LEVELS[waste] * available, 3)
    left = round(LEVELS[level] * (available - wasted), 3)
    return left, wasted


def last_purchase(purchases: pd.DataFrame) -> pd.Series | None:
    if purchases.empty:
        return None
    return purchases.sort_values(["date", "id"]).iloc[-1]


def last_week(purchases: pd.DataFrame, today) -> pd.DataFrame:
    """Purchases from the 7 days before today, to repeat as today's shop."""
    if purchases.empty:
        return purchases
    today = pd.Timestamp(today).normalize()
    window = purchases[(purchases["date"] >= today - pd.Timedelta(days=7)) & (purchases["date"] < today)]
    return window.sort_values(["date", "id"])


def frequent_foods(purchases: pd.DataFrame, n: int = 9) -> list[str]:
    """Most often bought first (ties: most recent first), topped up with starter foods not bought yet."""
    if purchases.empty:
        return STARTER_FOODS[:n]
    stats = purchases.groupby("food").agg(times=("id", "size"), last=("date", "max"))
    bought = stats.sort_values(["times", "last"], ascending=False).head(n).index.tolist()
    seen = {_key(food) for food in bought}
    return (bought + [food for food in STARTER_FOODS if _key(food) not in seen])[:n]


def shopping_items(plan: pd.DataFrame, lang: str = "en") -> tuple[list[tuple[str, str]], list[str]]:
    """([(food, everyday amount)], [foods you have enough of]) from pantry.buy_list."""
    to_buy = plan[plan["Buy"] > 0].sort_values("Food")
    items = [(row.Food, everyday_amount(row.Buy, row.Unit, lang)[0]) for row in to_buy.itertuples()]
    enough = plan[(plan["Buy"] <= 0) & (plan["Need"] > 0)]["Food"].sort_values().tolist()
    return items, enough


def share_text(title: str, items: list[tuple[str, str]]) -> str:
    return "\n".join([title, *[f"- {food}: {amount}" for food, amount in items]])


def whatsapp_link(text: str) -> str:
    return "https://wa.me/?text=" + quote(text)


def default_mode(signed_in: bool) -> str:
    """Signed-in people land in the Kitchen; visitors (and the viva demo) land on Project insights."""
    return "kitchen" if signed_in else "insights"


def indian_number(value: float) -> str:
    """A whole number grouped the Indian way, for ₹ amounts: 126765 -> '1,26,765', -2233 -> '-2,233'; '–' if missing."""
    if value is None or pd.isna(value):
        return "–"
    whole = round(float(value))
    digits = str(abs(whole))
    head, tail = digits[:-3], digits[-3:]
    grouped = re.sub(r"(\d)(?=(\d{2})+$)", r"\1,", head) + "," + tail if head else tail
    return ("-" if whole < 0 else "") + grouped


def round_rupees(value: float) -> int:
    """'About ₹450': round to the nearest ₹10 (₹50 above ₹1,000)."""
    step = 50 if value >= 1000 else 10
    return int(round(value / step) * step)
