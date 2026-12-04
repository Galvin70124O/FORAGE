"""The active palette file: WCAG AA contrast in both modes, and green kept for status only."""

import colorsys
import re
import tomllib

import pytest

from ui.theme import CSS, KITCHEN_CSS, PALETTE, ROOT, palette_file

RAW = tomllib.loads(palette_file().read_text(encoding="utf-8"))
TEXT, UI = 4.5, 3.0  # WCAG AA: body text; large text and UI marks


def luminance(hex_colour: str) -> float:
    channels = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def contrast(a: str, b: str) -> float:
    high, low = sorted((luminance(a), luminance(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def tokens(mode: str) -> dict:
    """PALETTE tokens plus Streamlit-only surfaces (secondary background, sidebar)."""
    theme = RAW["theme"][mode]
    return {**PALETTE[mode], "surface_2": theme["secondaryBackgroundColor"],
            "sidebar": theme["sidebar"]["backgroundColor"], "sidebar_2": theme["sidebar"]["secondaryBackgroundColor"]}


PAIRS = [  # (foreground, background, minimum, where it is used)
    ("text", "bg", TEXT, "body text"), ("text", "card", TEXT, "card text"), ("text", "surface_2", TEXT, "inputs"),
    ("text", "sidebar", TEXT, "sidebar text"), ("text", "brand_tint", TEXT, "hover, highlighted table row"),
    ("muted", "bg", TEXT, "captions"), ("muted", "card", TEXT, "card captions"), ("muted", "sidebar", TEXT, "footer"),
    ("muted", "surface_2", TEXT, "placeholders"), ("muted", "stone_tint", TEXT, "muted on neutral fills"),
    ("brand", "bg", TEXT, "links"), ("brand", "card", TEXT, "links in cards"),
    ("brand", "brand_tint", TEXT, "active nav item"), ("brand", "sidebar", TEXT, "sidebar links"),
    ("on_brand", "brand_fill", TEXT, "primary button label"), ("on_brand", "brand_hover", TEXT, "hovered primary button"),
    ("brand", "stone_tint", UI, "confidence dots"), ("brand", "line_strong", UI, "primary vs border"),
    ("logo", "bg", UI, "logo"), ("logo", "sidebar", UI, "sidebar logo"), ("logo", "card", UI, "logo on card"),
    ("stone_text", "stone_tint", TEXT, "neutral chip"), ("stone_text", "card", TEXT, "neutral text"),
    ("fresh_text", "fresh_tint", TEXT, "fresh chip"), ("soon_text", "soon_tint", TEXT, "use-soon chip"),
    ("gone_text", "gone_tint", TEXT, "wasted chip"), ("fresh_text", "card", TEXT, "fresh text"),
    ("soon_text", "card", TEXT, "use-soon text"), ("gone_text", "card", TEXT, "wasted text"),
    ("fresh", "card", UI, "fresh meter"), ("soon", "card", UI, "use-soon meter"), ("gone", "card", UI, "wasted meter"),
    ("accent", "bg", UI, "chart accent"),
]


@pytest.mark.parametrize("mode", ["light", "dark"])
@pytest.mark.parametrize("fg,bg,minimum,where", PAIRS)
def test_meets_wcag_aa_contrast(mode, fg, bg, minimum, where):
    p = tokens(mode)
    assert contrast(p[fg], p[bg]) >= minimum, f"{mode} {where}: {fg} on {bg} is {contrast(p[fg], p[bg]):.2f}"


def test_logo_reads_on_both_modes_sidebars():
    """The logo is an image drawn by the script, so after a switch from the ⋮ menu it keeps the old mode's colour
    until the next rerun: each mode's logo must also read on the other mode's sidebar."""
    for drawn in ("light", "dark"):
        for shown in ("light", "dark"):
            assert contrast(PALETTE[drawn]["logo"], tokens(shown)["sidebar"]) >= UI, f"{drawn} logo on {shown} sidebar"


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_heatmap_end_colours_carry_their_label_colour(mode):
    negative, _, positive = PALETTE[mode]["diverging"]
    for end in (negative, positive):
        assert contrast(PALETTE[mode]["text_on_strong"], end) >= TEXT


def test_corners_come_from_the_two_radius_tokens():
    """Controls square, cards and tags 2 px: every border-radius in the stylesheets is one of the two tokens."""
    config = tomllib.loads((ROOT / ".streamlit" / "config.toml").read_text(encoding="utf-8"))
    assert config["theme"]["baseRadius"] == "0px"
    values = re.findall(r"border-radius:\s*([^;}!]+)", CSS + KITCHEN_CSS)
    assert values and {v.strip() for v in values} <= {"var(--fs-radius-control)", "var(--fs-radius-card)"}


def test_demo_note_keeps_hide_beside_the_text():
    """On a phone the notice wrapped Hide onto a 44 px line of its own: an empty band above My data's KPIs."""
    rule = re.search(r"\.st-key-fg-demo-note \{([^}]*)\}", KITCHEN_CSS).group(1)
    assert "flex-wrap: nowrap" in rule


STATUS = {"fresh", "fresh_text", "fresh_tint"}  # the only tokens allowed to be green


def is_green(hex_colour: str) -> bool:
    r, g, b = (int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    hue, _, saturation = colorsys.rgb_to_hls(r, g, b)
    return 75 <= hue * 360 <= 170 and saturation > 0.05  # 0.05 also catches green-tinted near-black surfaces


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_only_fresh_status_tokens_are_green(mode):
    colours = {**{k: v for k, v in RAW["forage"][mode].items() if k not in STATUS}, **RAW["theme"][mode]}
    flat = [(k, c) for k, v in colours.items() if k != "sidebar" for c in (v if isinstance(v, list) else [v])]
    flat += list(RAW["theme"][mode]["sidebar"].items())
    assert [k for k, c in flat if is_green(c)] == []


def over(colour: str, share: float, surface: str) -> str:
    """`colour` at `share` opacity over `surface`, as CSS color-mix(in srgb, colour X%, transparent) paints it."""
    mixed = [round(share * int(colour[i:i + 2], 16) + (1 - share) * int(surface[i:i + 2], 16)) for i in (1, 3, 5)]
    return "#" + "".join(f"{c:02X}" for c in mixed)


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_active_nav_item_text_reads_on_its_saffron_tint(mode):
    rule = re.search(r'\[data-testid="stSidebarNav"\] a\[aria-current="page"\] \{([^}]*)\}', CSS).group(1)
    share = int(re.search(r"color-mix\(in srgb, var\(--fs-brand-fill\) (\d+)%, transparent\)", rule).group(1)) / 100
    label = re.search(r'a\[aria-current="page"\] span \{ color: var\(--fs-([a-z-]+)\)', CSS).group(1).replace("-", "_")
    p = tokens(mode)
    assert contrast(p[label], over(p["brand_fill"], share, p["sidebar"])) >= TEXT


def test_home_cards_lift_only_for_a_mouse_and_only_when_motion_is_allowed():
    """The 1 px lift must not stick after a phone tap or move anything under prefers-reduced-motion."""
    outside, *blocks = KITCHEN_CSS.split("@media")
    lifts = [block for block in blocks if "translateY(-1px)" in block]
    assert lifts and "translateY(-1px)" not in outside
    for block in lifts:
        query = block.split("{")[0]
        assert "prefers-reduced-motion: no-preference" in query
        assert ":hover" not in block or "hover: hover" in query


def test_sidebar_ghost_buttons_keep_the_44px_touch_target():
    """A 36 px 'compact' rule lost the cascade to the 44 px touch-target rule for the mode switch only, so Install,
    the switch and Log out came out at three different heights."""
    ghost = re.compile(r"fg-install|switch_mode|fs-account")
    heights = [int(px) for selector, body in re.findall(r"([^{}]+)\{([^{}]*)\}", CSS) if ghost.search(selector)
               for px in re.findall(r"min-height:\s*(\d+)px", body)]
    assert heights and min(heights) >= 44, heights


def _token(rule: str, prop: str) -> str:
    return re.search(rf"(?<![-\w]){prop}:\s*var\(--fs-([a-z-]+)\)", rule).group(1).replace("-", "_")


@pytest.mark.parametrize("mode", ["light", "dark"])
@pytest.mark.parametrize("selector", [r"\.fg-tag\.fs-gone", r"\.fg-tag\.fs-soon", r"\.fg-tag"])
def test_use_first_chip_colours_meet_aa(mode, selector):
    """Chili (to 1 day), turmeric (2-3 days) and the muted chip, read from the rules the chips actually use."""
    rule = re.search(rf"(?:^|\n|\}})\s*{selector} \{{([^}}]*)\}}", CSS).group(1)
    p = tokens(mode)
    fg, bg = p[_token(rule, "color")], p[_token(rule, "background")]
    assert contrast(fg, bg) >= TEXT, f"{mode} {selector}: {contrast(fg, bg):.2f}"


def test_home_quick_actions_never_drop_below_44px():
    """Round 1 left 'min-height: 0' on the phone tiles, which beat the 44 px touch-target rule."""
    heights = [int(px) for selector, body in re.findall(r"([^{}]+)\{([^{}]*)\}", KITCHEN_CSS)
               if "fg-home-actions" in selector for px in re.findall(r"min-height:\s*(\d+)", body)]
    assert heights and min(heights) >= 44, heights


def test_empty_state_is_a_solid_card():
    rule = re.search(r'\[class\*="st-key-fs-empty"\] \{([^}]*)\}', CSS).group(1)
    assert "dashed" not in rule and "solid" in rule


def test_primary_button_keeps_its_fill_after_a_tap():
    """Phones keep :hover/:focus after a tap; outside the mouse-only hover rule the fill must stay the saffron fill,
    or Streamlit's darker hover shows under the dark button text (seen on Scan a bill's Read the bill)."""
    outside_media = CSS.split("@media (hover: hover)")[0]
    rule = re.search(r'\[data-testid="stBaseButton-primary"\]:is\(:hover, :active, :focus\)[^{]*\{([^}]*)\}', outside_media)
    assert rule and "background: var(--fs-brand-fill)" in rule.group(1)
