"""FORAGE's design tokens, the one stylesheet and the one Plotly template.

Every colour comes from the palette file that .streamlit/config.toml names in theme.base
(ui/themes/slate.toml): Streamlit reads its [theme.*] tables, this module reads the same file,
so switching palettes is that one line. Injected once per run by app.py:

- PALETTE: light and dark tokens, all derived from three colours per mode: --bg, --text and --accent (DESIGN.md,
  Colour). Status chips: fresh is a neutral tint, soon and gone (expired / wasted) are accent
  tints, gone the stronger, and every chip carries its words. The accent marks what is active or urgent.
  tests/test_theme.py checks text at 4.5:1 and marks at 3:1 against their surfaces, and that every colour is a
  mix of bg, text and the accent.
- CSS: Streamlit chrome, the pantry-label KPI cards, freshness meters, shelves,
  the waste gauge, demand cards and empty states (see ui/components.py).
- Plotly templates "forage_light" / "forage_dark": transparent background,
  hairline grid, one accent colour, Manrope; used by every chart in ui/charts.py.
"""

import tomllib
from pathlib import Path

import plotly.graph_objects as go
import plotly.io as pio
import streamlit as st

VERSION = "3.0"
ROOT = Path(__file__).resolve().parent.parent


def palette_file() -> Path:
    """The palette file named by theme.base in .streamlit/config.toml (a path from the project root)."""
    config = tomllib.loads((ROOT / ".streamlit" / "config.toml").read_text(encoding="utf-8"))
    base = config.get("theme", {}).get("base")
    if not base or base in {"light", "dark"}:
        raise RuntimeError("Set theme.base in .streamlit/config.toml to a palette file such as ui/themes/slate.toml")
    return ROOT / base


def load_palette(path: Path) -> dict:
    """{"light": tokens, "dark": tokens}: the file's [forage.<mode>] tokens plus the roles Streamlit also uses."""
    data = tomllib.loads(path.read_text(encoding="utf-8"))
    palette = {}
    for name in ("light", "dark"):
        streamlit_theme = data["theme"][name]
        series = streamlit_theme["chartCategoricalColors"]
        palette[name] = {**data["forage"][name], "bg": streamlit_theme["backgroundColor"],
                         "text": streamlit_theme["textColor"], "line": streamlit_theme["borderColor"],
                         "brand": streamlit_theme["primaryColor"], "series": series, "accent": series[0],
                         "context": series[1]}
    return palette


PALETTE = load_palette(palette_file())
FONT = "Manrope, system-ui, -apple-system, Segoe UI, sans-serif"  # the one font family, set in .streamlit/config.toml
HEIGHTS = {"small": 220, "medium": 280, "large": 340}


def mode() -> str:
    """'dark' or 'light', as reported by the browser for the active Streamlit theme."""
    theme = getattr(st.context, "theme", None)
    return "dark" if theme is not None and getattr(theme, "type", None) == "dark" else "light"


def colors() -> dict:
    return PALETTE[mode()]


# --- Plotly ------------------------------------------------------------------

def _template(name: str) -> go.layout.Template:
    p = PALETTE[name]
    axis = {"gridcolor": p["grid"], "linecolor": p["axis"], "tickcolor": p["axis"], "zerolinecolor": p["axis"],
                "title": {"font": {"color": p["muted"], "size": 12}}, "tickfont": {"color": p["muted"], "size": 11},
                "automargin": True, "ticks": "", "showline": False, "zeroline": False}
    return go.layout.Template(layout={
        "font": {"family": FONT, "color": p["text"], "size": 12},
        "paper_bgcolor": "rgba(0,0,0,0)", "plot_bgcolor": "rgba(0,0,0,0)",
        "colorway": p["series"],
        "xaxis": dict(axis, showgrid=False, showline=True),
        "yaxis": dict(axis, showgrid=True),
        "legend": {"orientation": "h", "yanchor": "bottom", "y": 1.02, "xanchor": "left", "x": 0, "title": None,
                    "font": {"color": p["muted"], "size": 11}, "bgcolor": "rgba(0,0,0,0)"},
        "hoverlabel": {"bgcolor": p["card"], "bordercolor": p["line_strong"], "font": {"family": FONT, "color": p["text"], "size": 12}},
        "margin": {"l": 8, "r": 16, "t": 16, "b": 8},
        "bargap": 0.3,
        "dragmode": False,
    })


for _name in PALETTE:
    pio.templates[f"forage_{_name}"] = _template(_name)


def plotly_template() -> str:
    return f"forage_{mode()}"


# --- CSS ---------------------------------------------------------------------

CSS_TOKENS = ["bg", "card", "text", "muted", "line", "line_strong", "brand", "brand_hover", "brand_tint", "fresh",
              "fresh_text", "fresh_tint", "soon", "soon_text", "soon_tint", "gone", "gone_text", "gone_tint", "stone",
              "stone_text", "stone_tint", "wood", "wood_dark", "on_brand", "brand_fill", "accent"]


def _variables(p: dict) -> str:
    return " ".join(f"--fs-{key.replace('_', '-')}: {p[key]};" for key in CSS_TOKENS)


def _adaptive_variables() -> str:
    """Both modes at once: light-dark() follows Streamlit's active scheme, so a switch from the ⋮ menu (which does
    not rerun the script) recolours FORAGE's own pieces at once instead of on the next rerun."""
    light, dark = PALETTE["light"], PALETTE["dark"]
    return " ".join(f"--fs-{key.replace('_', '-')}: light-dark({light[key]}, {dark[key]});" for key in CSS_TOKENS)


CSS = """
/* ---------- Streamlit chrome: no footer or Deploy button; tighter top. The ⋮ menu stays: it holds the
   System / Light / Dark switch ---------- */
[data-testid="stAppDeployButton"], .stDeployButton, footer, [data-testid="stDecoration"],
[data-testid="stToolbarActions"] { display: none !important; }  /* toolbar actions: Fork / GitHub / Deploy; the ⋮ menu is separate */
/* ---------- Corners: one radius token on every box-like element, nothing pill-shaped (baseRadius in config.toml matches) ---------- */
:root { --radius: 6px; }
[data-testid="stButtonGroup"] button, [data-baseweb="checkbox"] > div, [data-testid="stTabs"] [data-baseweb="tab"],
[data-testid="stSidebarNav"] a, [data-testid="stBaseButton-primary"], [data-testid="stBaseButton-secondary"] {
  border-radius: var(--radius) !important; }
[data-testid="stPlotlyChart"], [data-testid="stVegaLiteChart"], [data-testid="stDataFrame"], [data-testid="stTable"],
[data-testid="stImage"] img { border-radius: var(--radius); overflow: hidden; }
[data-baseweb="tooltip"], [data-baseweb="tooltip"] > div, [data-baseweb="popover"] > div, [data-testid="stTooltipContent"],
[data-testid="stToast"] { border-radius: var(--radius) !important; }
/* tabular figures everywhere text runs, so quantities, ₹ and dates line up */
.block-container, [data-testid="stSidebar"], [data-testid="stToast"] { font-variant-numeric: tabular-nums; }
[data-testid="stMainMenu"] button { min-width: 44px; min-height: 44px; }
header[data-testid="stHeader"] { background: transparent; }
.block-container { padding-top: 2.5rem; padding-bottom: 4rem; max-width: 1232px; }
[data-testid="stVerticalBlock"] { gap: 1rem; }
h1 { letter-spacing: -0.01em; margin: 0 !important; padding: 0 !important; line-height: 1.15 !important; }
h2 { padding-top: 0.5rem !important; }
h3 { padding-bottom: 0 !important; }
hr { margin: 0.5rem 0 !important; border-color: var(--fs-line) !important; }
[data-testid="stCaptionContainer"], .stCaption { color: var(--fs-muted); opacity: 1; }  /* Streamlit's 0.6 fails contrast on dark */

/* ---------- Surfaces: cards on the --radius corner, 1 px borders, almost no shadow ---------- */
[data-testid="stVerticalBlockBorderWrapper"], [data-testid="stVerticalBlock"][class*="border"] { border-radius: var(--radius); }
[data-testid="stExpander"] details { border-radius: var(--radius); border-color: var(--fs-line); background: var(--fs-card); }
[data-testid="stExpander"] summary p { font-weight: 600; }
[data-testid="stAlertContainer"] { border-radius: var(--radius); border: 1px solid var(--fs-line); }
[data-testid="stAlertContainer"]:has([data-testid="stAlertContentInfo"]) { background: var(--fs-stone-tint); }
[data-testid="stAlertContainer"]:has([data-testid="stAlertContentWarning"]) { background: var(--fs-soon-tint); }
[data-testid="stAlertContainer"]:has([data-testid="stAlertContentSuccess"]) { background: var(--fs-fresh-tint); }
[data-testid="stAlertContainer"]:has([data-testid="stAlertContentError"]) { background: var(--fs-gone-tint); }
[data-testid="stAlertContentInfo"], [data-testid="stAlertContentInfo"] * { color: var(--fs-text) !important; }
[data-testid="stAlertContentWarning"], [data-testid="stAlertContentWarning"] * { color: var(--fs-soon-text) !important; }
[data-testid="stAlertContentSuccess"], [data-testid="stAlertContentSuccess"] * { color: var(--fs-fresh-text) !important; }
[data-testid="stAlertContentError"], [data-testid="stAlertContentError"] * { color: var(--fs-gone-text) !important; }
[data-testid="stDataFrame"], [data-testid="stTable"] { font-variant-numeric: tabular-nums; }
[data-testid="stTabs"] [data-baseweb="tab"] p { font-weight: 600; }
/* primary fill is saffron in both modes; primaryColor stays the text-safe accent (deeper saffron in light) */
[data-testid="stBaseButton-primary"], [data-testid="stBaseLinkButton-primary"] { background: var(--fs-brand-fill);
  border-color: var(--fs-brand-fill); }
[data-testid="stBaseButton-primary"], [data-testid="stBaseButton-primary"] p,
[data-testid="stBaseLinkButton-primary"], [data-testid="stBaseLinkButton-primary"] * { color: var(--fs-on-brand) !important; }
/* after a tap, phones keep Streamlit's darker hover fill under the dark text: hold the saffron fill instead */
[data-testid="stBaseButton-primary"]:is(:hover, :active, :focus), [data-testid="stBaseLinkButton-primary"]:is(:hover, :active, :focus) {
  background: var(--fs-brand-fill); border-color: var(--fs-brand-fill); }
@media (hover: hover) and (pointer: fine) {
  [data-testid="stBaseButton-primary"]:hover, [data-testid="stBaseLinkButton-primary"]:hover {
    background: var(--fs-brand-hover); border-color: var(--fs-brand-hover); }
}
[data-testid="stPlotlyChart"] { margin-top: -0.5rem; }

/* ---------- Sidebar: brand, navigation, signed-in user ---------- */
[data-testid="stSidebarHeader"] { padding-bottom: 0.5rem; }
[data-testid="stSidebarNav"] a { border-radius: var(--radius); min-height: 40px; }
/* active item: accent tint (14 %) and an accent bar; the label stays the text colour, the icon takes the text-safe accent */
[data-testid="stSidebarNav"] a[aria-current="page"] { background: color-mix(in srgb, var(--fs-brand-fill) 14%, transparent);
  box-shadow: inset 2px 0 0 var(--fs-brand); }  /* a bar, not a border: the label does not shift */
[data-testid="stSidebarNav"] a[aria-current="page"] span { color: var(--fs-text); font-weight: 600; }
[data-testid="stSidebarNav"] a[aria-current="page"] [data-testid="stIconMaterial"] { color: var(--fs-brand); }
/* selected tab, segmented control and pills: the text-safe accent (primaryColor), selected pill on an accent tint */
[data-testid="stTab"][aria-selected="true"], [data-testid="stTab"][aria-selected="true"] p { color: var(--fs-brand) !important; }
[data-testid="stTab"][aria-selected="true"] div:empty { background-color: var(--fs-brand) !important; }
[data-testid="stButtonGroup"] button[aria-checked="true"] { color: var(--fs-text) !important; border-color: var(--fs-brand) !important;
  background: color-mix(in srgb, var(--fs-brand-fill) 14%, transparent) !important; }
[data-testid="stTab"]:hover, [data-testid="stTab"]:hover p, [data-testid="stBaseButton-tertiary"]:hover,
[data-testid="stBaseButton-tertiary"]:hover * { color: var(--fs-brand) !important; }
[data-testid="stBaseButton-secondary"]:hover { border-color: var(--fs-brand) !important; color: var(--fs-text) !important; }
/* focus rings in the text-safe accent (3:1 against every surface in both modes) */
[data-testid="stTab"]:focus-visible { outline: 2px solid var(--fs-brand); outline-offset: -2px; box-shadow: none !important; }
[data-baseweb="input"]:focus-within, [data-baseweb="base-input"]:focus-within, [data-baseweb="textarea"]:focus-within,
[data-baseweb="select"] > div:focus-within { border-color: var(--fs-brand) !important; box-shadow: none !important; }
a:not([data-testid]):focus-visible, button:focus-visible { outline: 2px solid var(--fs-brand); outline-offset: 2px; }
/* links, slider track, progress bar and checked checkbox: Streamlit paints them in primaryColor = --fs-brand already */
/* secondary sidebar actions (Install on your phone, the mode switch, Log out): ghost buttons, compact by type size
   only; all three keep the 44 px touch target so they line up */
.st-key-fg-install details, .st-key-switch_mode button, .st-key-fs-account .stButton button[kind="secondary"] {
  background: transparent; border: 1px solid var(--fs-line); border-radius: var(--radius); }
.st-key-fg-install summary, .st-key-fg-install summary p, .st-key-switch_mode button, .st-key-switch_mode button p,
.st-key-fs-account .stButton button[kind="secondary"], .st-key-fs-account .stButton button[kind="secondary"] p {
  color: var(--fs-muted); font-size: 0.875rem; font-weight: 500; }
.st-key-fg-install summary { min-height: 44px; padding-top: 0; padding-bottom: 0; }
@media (hover: hover) and (pointer: fine) {
  .st-key-fg-install summary:hover p, .st-key-switch_mode button:hover p,
  .st-key-fs-account .stButton button[kind="secondary"]:hover p { color: var(--fs-text); }
  .st-key-switch_mode button:hover, .st-key-fs-account .stButton button[kind="secondary"]:hover {
    border-color: var(--fs-line-strong); background: transparent; }
}
/* label only: letter-spacing / small caps on the collapse icon break its ligature into stray glyphs */
[data-testid="stNavSectionHeader"] [data-testid="stMarkdownContainer"] { font-variant: all-small-caps;
  letter-spacing: 0.1em; font-weight: 600; }
.st-key-fs-account { border-top: 1px solid var(--fs-line); padding-top: 0.75rem; }
.fg-footer { font-size: 0.75rem; color: var(--fs-muted); line-height: 1.6; }

/* ---------- Page header ---------- */
.fg-purpose { margin: 0.25rem 0 0 0; font-size: 1rem; color: var(--fs-muted); max-width: 48rem; line-height: 1.5; }
.fg-detail { font-size: 0.75rem; color: var(--fs-muted); margin-top: 0.25rem; }
.fg-pill { display: inline-block; float: right; margin-top: 0.5rem; padding: 0.25rem 0.75rem; border-radius: var(--radius);
  border: 1px solid var(--fs-line-strong); background: var(--fs-card); font-size: 0.75rem; font-weight: 500;
  white-space: nowrap; color: var(--fs-muted); }
.fg-pill b { font-weight: 600; color: var(--fs-text); }
.fg-formula { font-size: 0.875rem;
  color: var(--fs-muted); }
.fs-chart-title { font-weight: 600; font-size: 1rem; line-height: 1.3;
  margin: 0; color: var(--fs-text); }
.fs-chart-sub { font-size: 0.75rem; color: var(--fs-muted); margin: 0.25rem 0 0 0; }

/* ---------- Action list ---------- */
.fg-action { padding: 0.75rem 0; border-bottom: 1px solid var(--fs-line); }
.fg-action:last-child { border-bottom: none; }
.fg-action-title { font-weight: 600; }
.fg-action-why { font-size: 0.875rem; color: var(--fs-muted); }
.fg-tag { display: inline-block; font-size: 0.75rem; font-weight: 600; padding: 0.25rem 0.5rem; border-radius: var(--radius);
  margin-right: 0.5rem; vertical-align: 1px; white-space: nowrap; background: var(--fs-stone-tint); color: var(--fs-stone-text); }
.fg-tag.fs-gone { background: var(--fs-gone-tint); color: var(--fs-gone-text); }
.fg-tag.fs-soon { background: var(--fs-soon-tint); color: var(--fs-soon-text); }
.fg-tag.fs-fresh { background: var(--fs-fresh-tint); color: var(--fs-fresh-text); }

/* ---------- 1. Pantry-label KPI cards ---------- */
.fs-labels { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; }
.fs-label { position: relative; background: var(--fs-card); border: 1px solid var(--fs-line-strong); border-radius: var(--radius);
  padding: 16px 20px 16px; min-width: 0; }
.fs-label-name { font-weight: 500; font-size: 0.75rem; color: var(--fs-muted); line-height: 1.3;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fs-label-value { font-weight: 600; font-size: 2rem; line-height: 1.15;
  margin-top: 4px; color: var(--fs-text); font-variant-numeric: tabular-nums lining-nums; white-space: nowrap; }
.fs-label-value.fs-small { font-size: 1.25rem; }
.fs-label-value.fs-text { font-size: 1.25rem; line-height: 1.3; margin-top: 8px;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: break-word; }
.fs-label-compare { font-size: 0.875rem; color: var(--fs-muted); margin-top: 8px; font-variant-numeric: tabular-nums; }
.fs-label-compare b { font-weight: 700; }
.fs-good { color: var(--fs-fresh-text); } .fs-bad { color: var(--fs-gone-text); } .fs-flat { color: var(--fs-stone-text); }
.fs-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: -4px; }
.fs-chip { font-size: 0.75rem; color: var(--fs-muted); background: var(--fs-card); border: 1px solid var(--fs-line);
  border-radius: var(--radius); padding: 4px 12px; font-variant-numeric: tabular-nums; }
.fs-chip b { color: var(--fs-text); font-weight: 600; }

/* ---------- 2. Freshness meter ---------- */
.fs-meter { position: relative; height: 6px; border-radius: var(--radius); background: var(--fs-stone-tint); overflow: hidden;
  margin-top: 4px; }
.fs-meter-fill { position: absolute; inset: 0 auto 0 0; border-radius: var(--radius); }
.fs-meter-fill.fs-fresh { background: var(--fs-fresh); } .fs-meter-fill.fs-soon { background: var(--fs-soon); }
.fs-meter-fill.fs-gone { background: var(--fs-gone); }
.fs-meter-text { font-size: 0.75rem; font-weight: 700; line-height: 1.2; margin-top: 8px; white-space: nowrap;
  font-variant-numeric: tabular-nums; }
.fs-meter-text.fs-fresh { color: var(--fs-fresh-text); } .fs-meter-text.fs-soon { color: var(--fs-soon-text); }
.fs-meter-text.fs-gone { color: var(--fs-gone-text); }

/* ---------- 3. Shelves ---------- */
.fs-shelf { margin: 4px 0 8px 0; }
.fs-shelf-head { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.fs-shelf-title { font-weight: 600; font-size: 1rem; margin: 0; }
.fs-shelf-count { font-size: 0.75rem; font-weight: 700; border-radius: var(--radius); padding: 4px 8px; background: var(--fs-stone-tint);
  color: var(--fs-stone-text); font-variant-numeric: tabular-nums; }
.fs-shelf-note { font-size: 0.875rem; color: var(--fs-muted); }
.fs-shelf-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 16px;
  align-items: end; padding: 8px 8px 12px; }
.fs-shelf-empty { font-size: 0.875rem; color: var(--fs-muted); padding: 12px 8px 12px; font-style: italic; }
.fs-plank { position: relative; height: 9px; border-radius: var(--radius); margin: 0 0 20px 0;
  background: var(--fs-wood); }
.fs-plank::before, .fs-plank::after { content: ""; position: absolute; top: 9px; width: 10px; height: 8px;
  background: var(--fs-wood-dark); clip-path: polygon(0 0, 100% 0, 50% 100%); }
.fs-plank::before { left: 7%; } .fs-plank::after { right: 7%; }
.fs-jar { position: relative; background: var(--fs-card); border: 1px solid var(--fs-line-strong); border-radius: var(--radius);
  padding: 12px 12px 12px; margin-top: 8px; }
.fs-jar::before { content: ""; position: absolute; left: 22%; right: 22%; top: -6px; height: 6px; border-radius: var(--radius);
  background: var(--fs-stone); }
.fs-jar.fs-fresh::before { background: var(--fs-fresh); } .fs-jar.fs-soon::before { background: var(--fs-soon); }
.fs-jar.fs-gone::before { background: var(--fs-gone); }
.fs-jar-name { font-weight: 600; font-size: 1rem; line-height: 1.25; overflow-wrap: anywhere; }
.fs-jar-qty { font-size: 0.75rem; color: var(--fs-muted); font-variant-numeric: tabular-nums; }

/* ---------- 4. Waste-bin gauge ---------- */
.fs-gauge { background: var(--fs-card); border: 1px solid var(--fs-line); border-radius: var(--radius); padding: 16px 20px;
  text-align: center; height: 100%; }
.fs-gauge svg { width: 100%; max-width: 260px; height: auto; display: block; margin: 4px auto 0; }
.fs-gauge-name { font-weight: 500; font-size: 0.75rem; color: var(--fs-muted); text-align: left; }
.fs-gauge-sentence { font-size: 1rem; margin: 8px 0 0 0; line-height: 1.4; }
.fs-gauge-note { font-size: 0.75rem; color: var(--fs-muted); margin-top: 4px; }

/* ---------- 5. Demand cards ---------- */
.fs-demands { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
.fs-demand { position: relative; background: var(--fs-card); border: 1px solid var(--fs-line-strong); border-radius: var(--radius);
  padding: 16px 16px; min-width: 0; }
.fs-demand-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.fs-demand-name { font-weight: 600; font-size: 1rem; line-height: 1.25; overflow-wrap: anywhere; }
.fs-demand-value { font-weight: 600; font-size: 1.25rem; line-height: 1.1;
  margin-top: 8px; font-variant-numeric: tabular-nums lining-nums; }
.fs-demand-value span { font-size: 0.875rem; font-weight: 500; color: var(--fs-muted); }
.fs-demand-what { font-size: 0.75rem; color: var(--fs-muted); }
.fs-confidence { display: flex; align-items: center; gap: 8px; font-size: 0.75rem; margin-top: 12px; color: var(--fs-muted); }
.fs-dots { display: inline-flex; gap: 4px; }
.fs-dots i { width: 7px; height: 7px; border-radius: var(--radius); background: var(--fs-stone-tint); border: 1px solid var(--fs-line-strong); }
.fs-dots i.on { background: var(--fs-text); border-color: var(--fs-text); }
.fs-demand-note { font-size: 0.75rem; color: var(--fs-muted); margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--fs-line);
  line-height: 1.4; }
.fs-stamp { display: inline-block; flex: none; border-radius: var(--radius); padding: 0.25rem 0.5rem; font-weight: 600;
  font-size: 0.75rem; line-height: 1.4; white-space: nowrap; }
.fs-stamp.fs-more { background: var(--fs-fresh-tint); color: var(--fs-fresh-text); }
.fs-stamp.fs-less { background: var(--fs-gone-tint); color: var(--fs-gone-text); }

/* ---------- 6. Empty states ---------- */
[class*="st-key-fs-empty"] { text-align: center; align-items: center; background: var(--fs-card); padding: 48px 24px !important;
  border: 1px solid var(--fs-line) !important; border-radius: var(--radius); }
/* the next step reads as the primary button: solid accent fill, dark text */
[class*="st-key-fs-empty"] [data-testid="stPageLink"] a { background: var(--fs-brand-fill); border: 1px solid var(--fs-brand-fill);
  border-radius: var(--radius); padding: 0 1.25rem; justify-content: center; }
[class*="st-key-fs-empty"] [data-testid="stPageLink"] a * { color: var(--fs-on-brand) !important; font-weight: 600; }
@media (hover: hover) and (pointer: fine) {
  [class*="st-key-fs-empty"] [data-testid="stPageLink"] a:hover { background: var(--fs-brand-hover); border-color: var(--fs-brand-hover); }
}
.fs-empty { text-align: center; margin-bottom: 8px; }  /* Streamlit's markdown wrapper sets text-align: left */
.fs-empty svg { width: 56px; height: 56px; display: block; margin: 4px auto 8px; }
.fs-empty-title { font-weight: 600; font-size: 1.25rem; margin: 0; }
.fs-empty .fs-empty-body { color: var(--fs-muted); margin: 4px auto 0; max-width: 34rem; line-height: 1.5; }

/* ---------- 7. Loading placeholders: a grey bar inside the same paragraph / caption element as the text it
   stands in for, so the line keeps its final height ---------- */
.fs-skeleton { display: inline-block; height: 0.75em; border-radius: var(--radius); vertical-align: -0.05em;
  background: var(--fs-line); animation: fs-pulse 1.6s cubic-bezier(0.23, 1, 0.32, 1) infinite alternate; }
@keyframes fs-pulse { from { opacity: 1; } to { opacity: 0.45; } }
@media (prefers-reduced-motion: reduce) { .fs-skeleton { animation: none; } }

/* ---------- Touch targets of at least 44 px ---------- */
.stButton button, .stDownloadButton button, .stFormSubmitButton button, .stLinkButton a { min-height: 44px; }
[data-testid="stPageLink"] a { min-height: 44px; display: flex; align-items: center; }
[data-baseweb="input"], [data-baseweb="select"] > div { min-height: 44px; }
[data-testid="stCheckbox"] label { min-height: 44px; align-items: center; }

/* ---------- Selected choice widgets: label text stays --fs-text on a clear background, the selected dot is the accent ---------- */
[data-testid="stRadioOption"], [data-testid="stRadioOption"][data-selected="true"], [data-testid="stRadioOption"]:hover,
[data-testid="stCheckbox"] label, [data-testid="stToggle"] label { background: transparent !important; }
[data-testid="stRadioOption"] p, [data-testid="stCheckbox"] label p, [data-testid="stToggle"] label p { color: var(--fs-text) !important; }
[data-testid="stRadioOption"] > div > div:first-child { background: transparent !important; border: 2px solid var(--fs-text); box-sizing: border-box; }
[data-testid="stRadioOption"][data-selected="true"] > div > div:first-child { border-color: var(--fs-brand); }
[data-testid="stRadioOption"] > div > div:first-child > div { background: transparent !important; }
[data-testid="stRadioOption"][data-selected="true"] > div > div:first-child > div { background: var(--fs-brand) !important; }

/* ---------- Touch screens: text fields at 16 px, the size below which iPhone Safari zooms in on focus
   (with baseFontSize 15 Streamlit draws them at 13 px). Covers Streamlit's inputs, selects and text areas and the data
   editor's cell editors (glide-data-grid overlay). Zoom itself is never disabled. ---------- */
@media (pointer: coarse) {
  input, textarea, select, [data-baseweb="input"] input, [data-baseweb="textarea"] textarea,
  [data-baseweb="select"] > div, .gdg-growing-entry textarea, .gdg-input, .gdg-clip-region input,
  .gdg-clip-region textarea { font-size: 1rem !important; }
}

/* ---------- Taps: no grey flash, no 300 ms wait, no text selection on buttons, a slight press. FORAGE adds no
   hover styles of its own; any added later go inside @media (hover: hover) and (pointer: fine) so they don't stick
   after a tap on a phone ---------- */
html { -webkit-tap-highlight-color: transparent; }
button, a, [role="button"], [role="tab"], label, summary, [data-baseweb="select"] { touch-action: manipulation; }
button, [role="button"], [role="tab"] { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
/* ---------- Phone width: one column, no sideways scrolling ---------- */
@media (max-width: 640px) {
  .block-container { padding-left: 1rem; padding-right: 1rem; padding-top: 3.5rem; }
  .fg-pill { float: none; margin: 0.25rem 0 0 0; }
  .fg-pill-wrap { text-align: left !important; }
  .fg-purpose { font-size: 0.875rem; line-height: 1.4; }
  h1 { font-size: 1.25rem !important; }
  .fs-labels { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .fs-label { padding: 12px 12px 12px; }
  .fs-label-name { font-size: 0.75rem; white-space: normal; }
  .fs-labels > .fs-label:last-child:nth-child(odd) { grid-column: 1 / -1; }
  .fs-label-compare { font-size: 0.75rem; }
  .fs-demands { grid-template-columns: 1fr; }
  .fs-shelf-row { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
  .fs-label-value { font-size: 1.25rem; }
  .fs-label-value.fs-small { font-size: 1rem; }
  [data-testid="stElementToolbar"] { display: none; }
}
@media (max-width: 340px) {
  .fs-labels { grid-template-columns: 1fr; }
}
"""

KITCHEN_CSS = """
/* Kitchen mode: one centred 960 px column, readable text and touch targets of at least 44 px. */
.block-container { max-width: 960px; margin: 0 auto; padding-left: 32px; padding-right: 32px; }
.block-container p, .block-container li, .block-container label p { font-size: 1rem; }
[class*="st-key-fg-tiles"] button { min-height: 56px; min-width: 104px; font-size: 1rem; padding: 0 1rem; }
[class*="st-key-fg-levels"] button { min-height: 64px; min-width: 120px; font-size: 1rem; flex: 1 1 40%; }
[class*="st-key-fg-tiles"], [class*="st-key-fg-levels"] { gap: 0.5rem; }
/* labels that carry data ("Repeat last purchase (Basmati rice, 5 kg)") wrap instead of hiding the amount */
.stButton button p { white-space: normal; overflow-wrap: anywhere; }
/* while a rerun is pending the old elements are marked stale: a tap must not land on the previous food's button */
[data-stale="true"] button { pointer-events: none; }
.st-key-fg-undo button { pointer-events: auto !important; }  /* its fragment reruns every 2 s: Undo must not miss a tap */
[data-testid="stButtonGroup"] button { min-height: 44px; padding: 0 1rem; font-size: 1rem; }
.fg-message { padding: 0.75rem 1rem; border: 1px solid var(--fs-line); background: var(--fs-card); border-radius: var(--radius); margin: 0; }
.fg-message b { font-weight: 600; }
.fg-messages { list-style: none; margin: 0; padding: 0 1rem; border: 1px solid var(--fs-line); background: var(--fs-card);
  border-radius: var(--radius); }
.fg-messages li { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; padding: 0.75rem 0;
  border-bottom: 1px solid var(--fs-line); margin: 0; }
.fg-messages li:last-child { border-bottom: none; }
.fg-messages b { font-weight: 600; }
.fg-message-aside { flex: none; color: var(--fs-muted); font-size: 0.875rem; font-variant-numeric: tabular-nums; text-align: right; }
.fg-list { margin: 0; padding-left: 1.25rem; }
.fg-list li { padding: 0.25rem 0; }
/* Food cards: category tag, name, amount left, days-left chip. A tone step and a firm border, no shadow. */
.fg-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 12px;
  margin-bottom: 1rem; }  /* st.markdown's container pulls the next block up by 1rem */
.fg-card { display: flex; flex-direction: column; gap: 4px;
  background: var(--fs-card); border: 1px solid var(--fs-line-strong); border-radius: var(--radius); padding: 16px 16px; min-width: 0; }
.fg-card-cat { font-size: 0.75rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; line-height: 1.2;
  color: var(--fs-muted); overflow-wrap: anywhere; }
/* the same tile around the Material icon on widget cards (pantry button, shopping checkbox) */
[class*="st-key-fg-wcard"] [data-testid="stIconMaterial"] { font-size: 1.25rem; padding: 8px; border-radius: var(--radius);
  background: var(--fs-brand-tint); color: var(--fs-text); }
.fg-cards .fg-card-name { margin: 0; font-weight: 600; font-size: 1rem; line-height: 1.3; overflow-wrap: anywhere; }
.fg-cards .fg-card-amount { margin: 0; color: var(--fs-muted); font-size: 1rem; font-variant-numeric: tabular-nums; }
.fg-cards .fg-card:first-child .fg-tag.fs-gone { background: var(--fs-brand-fill); color: var(--fs-on-brand); }
.fg-card .fg-tag, .fg-card-meta .fg-tag { justify-self: start; margin: 4px 0 0 0; white-space: normal; max-width: 100%;
  overflow-wrap: anywhere; }  /* last resort only: chip words are sized to fit a 390px card (see phone rule below) */
.fg-cards .fg-card-note { grid-column: 1 / -1; margin: 8px 0 0 0; font-size: 0.875rem; color: var(--fs-muted); }
.fg-group { font-weight: 600; font-size: 1rem; margin: 0.5rem 0 0 0; }
/* Cards that hold a widget (shopping checkbox, pantry check button) are keyed bordered containers. */
[class*="st-key-fg-cardrow"] { display: grid !important; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 12px; align-items: start; }
[class*="st-key-fg-cardrow"] > * { width: auto !important; min-width: 0; }
[class*="st-key-fg-wcard"] { gap: 0.25rem !important; padding: 12px 16px !important; height: auto !important;
  border-color: var(--fs-line-strong) !important; border-radius: var(--radius) !important; background: var(--fs-card); }
[class*="st-key-fg-wcard"] [data-testid="stCaptionContainer"] { padding-left: 1.75rem; font-variant-numeric: tabular-nums; }
[class*="st-key-fg-wcard"] button { justify-content: flex-start; font-weight: 600; min-height: 48px; font-size: 1rem; }
[class*="st-key-fg-wcard"] button > div { justify-content: flex-start; align-items: flex-start; }
[class*="st-key-fg-wcard"] button p { text-align: left; overflow-wrap: anywhere; }  /* long names wrap left, not centred */
[class*="st-key-fg-wcard"] button > div > span { align-items: baseline; }  /* icon sits on the name's first line */
[class*="st-key-fg-wcard"] button[kind="secondary"] { background: transparent; border-color: transparent; padding-left: 4px; }
@media (hover: hover) and (pointer: fine) {
  [class*="st-key-fg-wcard"] button[kind="secondary"]:hover { background: var(--fs-brand-tint); }
}
.fg-card-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 4px 4px 0;
  color: var(--fs-muted); font-size: 1rem; font-variant-numeric: tabular-nums; }
/* Home quick actions: three equal cards. Each card is one button whose label is two paragraphs (name, subtitle). */
.st-key-fg-home-actions { gap: 12px; align-items: stretch; }
.st-key-fg-home-actions > * { flex: 1 1 0 !important; min-width: 0; width: auto !important; }
.st-key-fg-home-actions .stButton, .st-key-fg-home-actions .stButton > div { height: 100%; }
.st-key-fg-home-actions button { height: 100%; min-height: 112px; padding: 16px; justify-content: flex-start;
  align-items: flex-start; border-radius: var(--radius); text-align: left;
  }
.st-key-fg-home-actions button > div { width: 100%; justify-content: flex-start; align-items: flex-start; }
.st-key-fg-home-actions button > div > span { flex-direction: column; align-items: flex-start; gap: 12px; }
.st-key-fg-home-actions [data-testid="stIconMaterial"] { font-size: 1.25rem; margin: 0; }
.st-key-fg-home-actions button p { display: block; margin: 0; text-align: left; line-height: 1.3; }  /* Streamlit inlines them */
.st-key-fg-home-actions button p:first-child { font-size: 1rem; }
.st-key-fg-home-actions button p + p { font-size: 0.875rem; font-weight: 400; margin-top: 4px; }
.st-key-fg-home-actions button[kind="secondary"] { background: var(--fs-card);
  border: 1px solid color-mix(in srgb, var(--fs-wood) 35%, transparent); }
.st-key-fg-home-actions button[kind="secondary"] [data-testid="stIconMaterial"] { color: var(--fs-text); }
.st-key-fg-home-actions button[kind="secondary"] p + p { color: var(--fs-muted); }
.st-key-fg-home-actions button:focus-visible { border-color: var(--fs-brand);
  outline: 2px solid var(--fs-brand); outline-offset: 2px; box-shadow: none; }
@media (hover: hover) and (pointer: fine) {
  .st-key-fg-home-actions button[kind="secondary"]:hover { border-color: var(--fs-text); background: var(--fs-card); }
  .st-key-fg-home-actions button[kind="secondary"]:hover p:first-child { color: var(--fs-text); }
}
/* one row on a phone too: the text wraps beside Hide instead of Hide taking a 44 px line of its own, and Hide sits
   on the text's last line (it reads as the end of the sentence) instead of floating beside a two-line block */
.st-key-fg-demo-note { gap: 0.25rem; align-items: last baseline; flex-wrap: nowrap; }
.st-key-fg-demo-note > div:first-child { flex: 1 1 auto; min-width: 0; }
.st-key-fg-demo-note > div:last-child { flex: 0 0 auto; width: auto !important; }
/* Undo: a snackbar pinned to the bottom, so it is in view wherever the delete happened (table or dialog) */
.st-key-fg-undo { position: fixed; left: 50%; bottom: calc(1rem + env(safe-area-inset-bottom, 0px)); z-index: 999990;
  width: max-content !important; max-width: calc(100vw - 2rem); transform: translateX(-50%);
  align-items: center; gap: 0.75rem; padding: 0.25rem 0.5rem 0.25rem 1rem; border: 1px solid var(--fs-line-strong);
  background: var(--fs-card); border-radius: var(--radius);
  transition: opacity 200ms cubic-bezier(0.23, 1, 0.32, 1), transform 200ms cubic-bezier(0.23, 1, 0.32, 1); }
@starting-style { .st-key-fg-undo { opacity: 0; transform: translate(-50%, 8px); } }
@media (prefers-reduced-motion: reduce) {
  @starting-style { .st-key-fg-undo { transform: translateX(-50%); } }
}
.st-key-fg-undo [data-testid="stMarkdownContainer"] p { margin: 0; }
.st-key-fg-demo-note button { min-height: 44px; }
[class*="st-key-fg-wcard"] [data-testid="stCheckbox"] label { min-height: 44px; align-items: flex-start; padding-top: 12px; }  /* whole row is the tap target; box stays on the first line when a name wraps */
[class*="st-key-fg-wcard"] [data-testid="stCheckbox"] p { overflow-wrap: anywhere; }
@media (max-width: 640px) {
  [class*="st-key-fg-tiles"] button { flex: 1 1 calc(33% - 0.5rem); min-width: 96px; }
  .fg-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .fg-card { padding: 12px; }
  [class*="st-key-fg-cardrow"] { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
}
/* At a glance: stat tiles, a big tabular figure over a small label */
.fs-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 1rem; }
.fs-stat { background: var(--fs-card); border: 1px solid var(--fs-line-strong); border-radius: var(--radius);
  padding: 16px 16px; min-width: 0; }
.fs-stats .fs-stat-value { margin: 0; font-weight: 600; font-size: 1.25rem;
  line-height: 1.15; font-variant-numeric: tabular-nums lining-nums; overflow-wrap: anywhere; }
.fs-stats .fs-stat-label { margin: 4px 0 0 0; font-size: 0.875rem; line-height: 1.35; color: var(--fs-muted);
  overflow-wrap: anywhere; }  /* wraps, never cut: Tamil labels run long */
/* Pantry-check reminder: turmeric note with the button on the same row */
/* the button drops under the text once the text would get narrower than 15rem (phones, long Tamil labels) */
.st-key-fg-check-due { gap: 0.5rem 0.75rem; align-items: center; flex-wrap: wrap; padding: 8px 8px 8px 16px;
  background: var(--fs-soon-tint); border: 1px solid var(--fs-line); border-radius: var(--radius); }
.st-key-fg-check-due > div:first-child { flex: 1 1 15rem; min-width: 0; }
.st-key-fg-check-due > div:last-child { flex: 0 0 auto; width: auto !important; }
.st-key-fg-check-due [data-testid="stMarkdownContainer"] { margin-bottom: 0; }  /* its -1rem pulled the wrapped button over the text */
.st-key-fg-check-due [data-testid="stMarkdownContainer"] p { margin: 0; color: var(--fs-soon-text); }
@media (max-width: 640px) {
  .fs-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .fs-stats .fs-stat-value { font-size: 1.25rem; }
  .fs-stat { padding: 12px; }
}
@media (max-width: 480px) {
  .block-container { padding-left: 16px; padding-right: 16px; }
  /* quick actions: a compact row of three equal tiles, icon and name only, so Use first is on the first screen */
  .st-key-fg-home-actions { gap: 8px; }
  .st-key-fg-home-actions button { min-height: 64px; padding: 8px 4px; justify-content: center; }
  .st-key-fg-home-actions button > div { justify-content: center; }
  .st-key-fg-home-actions button > div > span { align-items: center; gap: 4px; }
  .st-key-fg-home-actions [data-testid="stIconMaterial"] { font-size: 1.25rem; }
  .st-key-fg-home-actions button p { text-align: center; }
  .st-key-fg-home-actions button p:first-child { font-size: 0.75rem; line-height: 1.25; }
  .st-key-fg-home-actions button p + p { display: none; }
}
@media (max-width: 340px) {
  .fg-cards { grid-template-columns: 1fr; }
}
"""


_JAR = ('<rect x="8.5" y="2.5" width="11" height="4" rx="1.5" fill="{logo}"/>'
        '<path d="M8 8.5h12a3 3 0 0 1 3 3V22a3.5 3.5 0 0 1-3.5 3.5h-11A3.5 3.5 0 0 1 5 22V11.5a3 3 0 0 1 3-3z" '
        'fill="none" stroke="{logo}" stroke-width="2"/>'
        '<path d="M9.2 21.6c-.2-5 3.4-8.4 9.6-8.2.3 5.8-3.6 8.8-9.6 8.2z" fill="{logo}"/>'
        '<path d="M10.2 20.8c2-2.4 4-4 6.6-5.4" fill="none" stroke="{logo_tint}" stroke-width="1.1" '
        'stroke-linecap="round"/>')


def icon_svg() -> str:
    """The jar-and-leaf mark (favicon and collapsed-sidebar logo) in the palette's logo colours."""
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" role="img" '
            f'aria-label="FORAGE">{_JAR.format(**colors())}</svg>')


def wordmark_svg() -> str:
    """The mark followed by FORAGE in Manrope, for the sidebar."""
    p = colors()
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="164" height="32" viewBox="0 0 164 32" role="img" '
            f'aria-label="FORAGE"><g transform="translate(0 2)">{_JAR.format(**p)}</g>'
            '<text x="34" y="24" font-family="Manrope, system-ui, sans-serif" font-size="21" '
            f'font-weight="700" letter-spacing="2.4" fill="{p["logo"]}">FORAGE</text></svg>')


def apply_styles(*, kitchen: bool = False) -> None:
    """Inject the stylesheet (called once per run from app.py): the active mode's tokens, then both modes via
    light-dark() where the browser supports it (iOS 17.5+, Chrome 123+); older browsers keep the active mode's."""
    css = (f":root {{ {_variables(colors())} }}\n"
           f"@supports (color: light-dark(#000, #fff)) {{ :root {{ {_adaptive_variables()} }} }}\n{CSS}"
           + (KITCHEN_CSS if kitchen else ""))
    st.html(f"<style>{css}</style>")
