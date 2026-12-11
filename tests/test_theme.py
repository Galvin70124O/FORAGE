"""The active palette file: WCAG AA contrast in both modes, three colour tokens, one radius."""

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
def test_heatmap_cells_stay_readable_from_the_middle_to_both_ends(mode):
    """Each cell takes whichever of text / text_on_strong reads better on its own colour (ui.charts._readable_on):
    that choice passes AA on every step of the stepped ramp, on both sides."""
    from ui.charts import HEATMAP_SHARES, _mix, _readable_on
    negative, middle, positive = PALETTE[mode]["diverging"]
    options = [PALETTE[mode]["text"], PALETTE[mode]["text_on_strong"]]
    for end in (negative, positive):
        for share in HEATMAP_SHARES:
            cell = _mix(middle, end, share)
            assert contrast(_readable_on(cell, options), cell) >= TEXT, f"{mode} {cell}"


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_heatmap_diverges_neutral_middle_accent_positive_neutral_negative(mode):
    """No relationship sits at a neutral, strong positive goes to the accent, strong negative to a stronger neutral."""
    negative, middle, positive = PALETTE[mode]["diverging"]
    assert is_neutral(middle) and is_neutral(negative)
    assert positive == RAW["forage"][mode]["brand_fill"]
    assert contrast(negative, middle) >= 1.5 and contrast(positive, middle) >= 1.5, "ends must differ from the middle"


def test_heatmap_axis_labels_are_short_and_unique():
    from ui.charts import short_labels
    names = ["Purchased (unit)", "Consumed (unit)", "Waste (% of purchase)", "Consumed (share of purchase)", "Price (currency)"]
    labels = short_labels(names)
    assert labels == ["Purchased", "Consumed (unit)", "Waste", "Consumed (share)", "Price"]
    assert len(set(labels)) == len(labels)



def test_every_corner_is_the_one_radius_token():
    """One --radius (6 px) on every box-like element: config.toml agrees, and no stylesheet hard-codes a radius."""
    config = tomllib.loads((ROOT / ".streamlit" / "config.toml").read_text(encoding="utf-8"))
    assert config["theme"]["baseRadius"] == "6px"
    assert ":root { --radius: 6px; }" in CSS
    values = re.findall(r"border-radius:\s*([^;}!]+)", CSS + KITCHEN_CSS)
    assert values and {v.strip() for v in values} == {"var(--radius)"}


def _hex(rgb) -> str:
    return "#" + "".join(f"{round(c):02X}" for c in rgb)


def _resolve(value: str, p: dict, backdrop: str) -> str | None:
    """A CSS colour made of --fs-* variables, hex values and color-mix(), as a hex over `backdrop`."""
    value = value.replace("!important", "").strip()
    if value.startswith("var(--fs-"):
        return p[value[len("var(--fs-"):-1].replace("-", "_")]
    if re.fullmatch(r"#[0-9A-Fa-f]{6}", value):
        return value.upper()
    mix = re.fullmatch(r"color-mix\(in srgb,\s*(.+?)\s+(\d+)%,\s*(.+)\)", value)
    if not mix:
        return None
    top = _resolve(mix[1], p, backdrop)
    below = backdrop if mix[3].strip() == "transparent" else _resolve(mix[3], p, backdrop)
    if top is None or below is None:
        return None
    share = int(mix[2]) / 100
    return _hex(int(top[i:i + 2], 16) * share + int(below[i:i + 2], 16) * (1 - share) for i in (1, 3, 5))


SELECTED = re.compile(r':checked|\[aria-selected="true"\]|\[aria-checked="true"\]|\[aria-current="page"\]')


def _selected_state_rules() -> list[tuple[str, str | None, str | None]]:
    """(selector, background, text colour) for every rule that styles a selected, checked or current element."""
    css = re.sub(r"/\*.*?\*/", "", CSS + KITCHEN_CSS, flags=re.S)
    rules = []
    for selector, body in re.findall(r"([^{}]+)\{([^{}]*)\}", css):
        decls = dict(d.split(":", 1) for d in (x.strip() for x in body.split(";")) if ":" in d)
        background = decls.get("background-color") or decls.get("background")
        for one in (s.strip() for s in selector.split(",")):
            if SELECTED.search(one) and background and ":empty" not in one:
                rules.append((one, background.strip(), decls.get("color")))
    return rules


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_selected_state_text_reads_on_its_background(mode):
    """A radio, tab, pill or nav item that gets a background when selected must keep text that is not that colour
    (text inherits --fs-text when the rule sets none) and passes AA on it. Catches a fill that swallows its label."""
    p = tokens(mode)
    rules = _selected_state_rules()
    assert rules, "no selected-state rule found: the pattern in SELECTED is stale"
    for selector, background, colour in rules:
        for backdrop in (p["bg"], p["sidebar"]):
            fill = _resolve(background, p, backdrop)
            text = _resolve(colour, p, backdrop) if colour else p["text"]
            if fill is None or text is None:
                continue  # gradients, url() and the like: not a plain colour
            assert fill != text, f"{mode}: {selector} paints its text colour {text} on the same fill"
            assert contrast(text, fill) >= TEXT, f"{mode}: {selector} text {text} on {fill} is {contrast(text, fill):.2f}"


def test_no_shadows_except_the_active_nav_bar():
    """Depth comes from borders and surface steps, not shadows: the only box-shadow values are none and the nav item's 2 px inset bar."""
    values = {v.strip() for v in re.findall(r"box-shadow:\s*([^;}!]+)", CSS + KITCHEN_CSS)}
    assert values <= {"none", "inset 2px 0 0 var(--fs-brand)"}, values


def test_radio_dots_are_left_to_the_accent():
    """The selected radio dot is Streamlit's primaryColor, the accent: no rule may recolour the radio's own divs."""
    assert not re.search(r"radiogroup[^{}]*\{[^{}]*background", CSS + KITCHEN_CSS)


def test_demo_note_keeps_hide_beside_the_text():
    """On a phone the notice wrapped Hide onto a 44 px line of its own: an empty band above My data's KPIs."""
    rule = re.search(r"\.st-key-fg-demo-note \{([^}]*)\}", KITCHEN_CSS).group(1)
    assert "flex-wrap: nowrap" in rule


def hue_and_saturation(hex_colour: str) -> tuple[float, float]:
    r, g, b = (int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    hue, _, saturation = colorsys.rgb_to_hls(r, g, b)
    return hue * 360, saturation


def is_neutral(hex_colour: str) -> bool:
    """The tinted family shared by bg and text (a navy, hue about 215) or no real saturation at all."""
    hue, saturation = hue_and_saturation(hex_colour)
    return saturation < 0.05 or 195 <= hue <= 235


def is_accent_family(hex_colour: str) -> bool:
    hue, saturation = hue_and_saturation(hex_colour)
    return 10 <= hue <= 40 and saturation > 0.5


def rgb(hex_colour: str) -> list[int]:
    return [int(hex_colour[i:i + 2], 16) for i in (1, 3, 5)]


def mix_of(colour: str, tokens3: tuple[str, str, str]) -> tuple[float, float]:
    """Least-squares weights of `colour` = a*t1 + b*t2 + (1-a-b)*t3: (smallest weight, worst channel error)."""
    c, (t1, t2, t3) = rgb(colour), (rgb(t) for t in tokens3)
    u, v, w = ([x[i] - t3[i] for i in range(3)] for x in (t1, t2, c))
    uu, vv, uv = sum(x * x for x in u), sum(x * x for x in v), sum(x * y for x, y in zip(u, v))
    uw, vw = sum(x * y for x, y in zip(u, w)), sum(x * y for x, y in zip(v, w))
    det = uu * vv - uv * uv
    a, b = (uw * vv - vw * uv) / det, (vw * uu - uw * uv) / det
    error = max(abs(w[i] - a * u[i] - b * v[i]) for i in range(3))
    return min(a, b, 1 - a - b), error


def three_tokens(mode: str) -> tuple[str, str, str]:
    """bg, text and the accent fill: the only three colours of a mode."""
    return RAW["theme"][mode]["backgroundColor"], RAW["theme"][mode]["textColor"], RAW["forage"][mode]["brand_fill"]


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_the_three_tokens_share_two_families(mode):
    """DESIGN.md, Colour: bg and text are one tinted navy family, the accent is orange."""
    bg, text, accent = three_tokens(mode)
    assert is_neutral(bg) and is_neutral(text) and is_accent_family(accent)


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_every_colour_is_a_mix_of_bg_text_and_accent(mode):
    """No fourth colour: every value in the palette file lies between bg, text and the accent (rounding tolerance)."""
    colours = {**RAW["forage"][mode], **RAW["theme"][mode]}
    flat = [(k, c) for k, v in colours.items() if k != "sidebar" for c in (v if isinstance(v, list) else [v])]
    flat += list(RAW["theme"][mode]["sidebar"].items())
    stray = [(k, c) for k, c in flat if mix_of(c, three_tokens(mode))[0] < -0.03 or mix_of(c, three_tokens(mode))[1] > 6]
    assert stray == []


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_accent_roles_keep_the_accent_hue(mode):
    """primaryColor and the first chart colour are the accent, in light mode deepened toward the text colour: same hue."""
    theme, brand = RAW["theme"][mode], RAW["forage"][mode]
    accent_hue = hue_and_saturation(brand["brand_fill"])[0]
    for colour in (theme["primaryColor"], theme["linkColor"], theme["chartCategoricalColors"][0], brand["soon"], brand["gone"]):
        assert abs(hue_and_saturation(colour)[0] - accent_hue) <= 15, colour
    if mode == "dark":
        assert theme["primaryColor"] == brand["brand_fill"] == theme["chartCategoricalColors"][0]


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_urgency_reads_as_warmth_and_gets_stronger_to_gone(mode):
    """Fresh is the neutral tint; use-soon and gone are accent tints, the gone one carrying more accent."""
    p = tokens(mode)
    bg = three_tokens(mode)[0]
    assert is_neutral(p["fresh_tint"])
    distance = {name: sum(abs(a - b) for a, b in zip(rgb(p[f"{name}_tint"]), rgb(bg))) for name in ("fresh", "soon", "gone")}
    assert distance["soon"] > 0 and distance["gone"] > distance["soon"], distance
    for name in ("soon", "gone"):
        assert rgb(p[f"{name}_tint"])[0] > rgb(p[f"{name}_tint"])[2], f"{name} tint is not warm"


def over(colour: str, share: float, surface: str) -> str:
    """`colour` at `share` opacity over `surface`, as CSS color-mix(in srgb, colour X%, transparent) paints it."""
    mixed = [round(share * int(colour[i:i + 2], 16) + (1 - share) * int(surface[i:i + 2], 16)) for i in (1, 3, 5)]
    return "#" + "".join(f"{c:02X}" for c in mixed)


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_active_nav_item_text_reads_on_its_tint(mode):
    rule = re.search(r'\[data-testid="stSidebarNav"\] a\[aria-current="page"\] \{([^}]*)\}', CSS).group(1)
    tint, percent = re.search(r"color-mix\(in srgb, var\(--fs-([a-z-]+)\) (\d+)%, transparent\)", rule).groups()
    share = int(percent) / 100
    label = re.search(r'a\[aria-current="page"\] span \{ color: var\(--fs-([a-z-]+)\)', CSS).group(1).replace("-", "_")
    p = tokens(mode)
    assert contrast(p[label], over(p[tint.replace("-", "_")], share, p["sidebar"])) >= TEXT


def test_frequently_used_controls_have_no_motion():
    """No hover lift, press scale or transition on buttons and the Home tiles; the one easing curve is the only one."""
    assert "translateY" not in KITCHEN_CSS and "scale(" not in CSS
    assert not re.search(r"button[^{}]*\{[^}]*transition", CSS + KITCHEN_CSS)
    assert set(re.findall(r"cubic-bezier\([^)]*\)|ease-in-out|ease-out|ease\b", CSS + KITCHEN_CSS)) == {"cubic-bezier(0.23, 1, 0.32, 1)"}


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


@pytest.mark.parametrize("mode", ["light", "dark"])
@pytest.mark.parametrize("surface", ["bg", "sidebar", "card", "surface_2"])
def test_selected_choice_label_is_readable_and_dot_is_accent(mode, surface):
    """Radio / checkbox / toggle labels keep --fs-text on a transparent label, so their text sits on the surface
    behind them: it must differ from it and pass AA. The selected dot is the text-safe accent (brand)."""
    p = tokens(mode)
    assert p["text"].lower() != p[surface].lower()
    assert contrast(p["text"], p[surface]) >= TEXT, f"{mode}: label text on {surface}"
    assert contrast(p["brand"], p[surface]) >= UI, f"{mode}: selected dot on {surface}"


def test_selected_choice_css_pins_label_colours_and_accent_dot():
    css = re.sub(r"\s+", " ", CSS)
    for widget in ("stRadioOption", "stCheckbox", "stToggle"):
        assert re.search(rf'\[data-testid="{widget}"\][^{{]*\{{ background: transparent !important; \}}', css), widget
        assert re.search(rf'\[data-testid="{widget}"\][^{{]*p[^{{]*\{{ color: var\(--fs-text\) !important; \}}', css), widget
    assert re.search(r'\[data-selected="true"\] > div > div:first-child > div \{ background: var\(--fs-brand\) !important; \}', css)


def test_eda_script_imports_with_the_active_palette():
    """src/analysis.py unpacks three chart colours from the palette file; a fourth entry used to crash the import."""
    import analysis  # tests/conftest.py puts src/ on the path

    assert analysis.ACCENT.startswith("#") and analysis.NEUTRAL.startswith("#") and analysis.NEUTRAL_LIGHT.startswith("#")
