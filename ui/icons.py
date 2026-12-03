"""Food category line icons for buttons and checkboxes (Pantry check, Shopping list), instead of an emoji.

Material Symbols Rounded, the family Streamlit draws for ":material/name:". HTML food cards use a text tag instead.
"""

CATEGORY_ICONS = {"dairy": "water_full", "vegetables": "eco", "fruits": "nutrition", "grains": "grain",
                  "pulses": "bubble_chart", "bakery": "bakery_dining", "protein": "egg", "snacks": "cookie",
                  "essentials": "inventory_2"}
FALLBACK_ICON = "grocery"  # Other, blank and unknown categories

def category_icon(category: str | None) -> str:
    """The Material Symbols name for a food category, e.g. "egg" for Protein; the fallback for anything else."""
    return CATEGORY_ICONS.get(str(category or "").strip().lower(), FALLBACK_ICON)


def material(category: str | None) -> str:
    """The same icon in Streamlit's form, for icon= and labels: ":material/egg:"."""
    return f":material/{category_icon(category)}:"

