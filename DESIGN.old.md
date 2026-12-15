# FORAGE design

## Colour

Three tokens per mode, "midnight navy and tangerine". Nothing else in the UI, the charts or the exported PNGs is a
separate colour: every other value is a mix of `--bg`, `--text` and the accent (`tests/test_theme.py` solves each value
of the palette file as such a mix). The source of truth is [ui/themes/slate.toml](ui/themes/slate.toml);
`.streamlit/config.toml` points at it with `theme.base`.

| Token      | Dark      | Light     | Role |
|------------|-----------|-----------|------|
| `--bg`     | `#0C1A2E` | `#EDF2F9` | page background |
| `--text`   | `#E6EDF7` | `#0C1A2E` | all text; the surface steps are mixes of bg and text |
| `--accent` | `#FF8533` | `#F27318` | fills: primary button, gauge arc, chart highlight. As text or a mark in light mode it is deepened toward `--text` (`--brand`, `#8F4D21`) |

Surface ladder (each step is a visible mix of bg and text, about 1.1 to 1.2:1 against the one before):
page, then sidebar, card and raised (dark: `#0C1A2E`, `#152236`, `#1B293C`, `#283548`; light: `#EDF2F9`, `#DCE2EA`,
`#E2E7EF`, `#D6DCE5`).

Rules

- `--bg` and `--text` share one tint (a deep navy, hue about 215). The neutrals are clearly blue, not grey.
- `--accent` is orange (hue about 25), the opposite side of the wheel from the neutrals. Orange over green on purpose:
  this app sells urgency, not calm.
- The accent is used wherever something is active or urgent: the active nav item (14 % accent tint, accent bar, accent
  icon), the selected tab, pill, radio dot and checkbox, links, hover and focus rings, slider and progress fills, the
  gauge's filled arc, and the one highlighted chart series, bar or point.
- Use-soon and wasted chips are accent tints (12 to 24 % accent over bg) with accent-coloured text, the wasted one
  stronger, so urgency reads as warmth. Fresh stays a neutral tint. Chips always carry their words too.
- Charts: one tinted-neutral ramp, light to dark, and the accent for the single highlighted series.
- Light mode is the same hue family: a tinted light `--bg`, `--text` as the dark navy, and the accent deepened
  (`--brand`, `--accent` chart mark `#C6621C`) until it passes AA on the light surfaces.
- Streamlit theme: `primaryColor` = the text-safe accent, `backgroundColor` = bg, `textColor` = text,
  `baseRadius = "6px"`, the same value as the `--radius` token in `ui/theme.py`.
- Dark mode: this Streamlit (1.65) cannot set its theme from code, so the sidebar shows where the built-in switch is
  (⋮ menu, Settings, Theme). All FORAGE colours use `light-dark()` and follow it at once.

Contrast (WCAG 2.x; `tests/test_theme.py` enforces 4.5:1 for text and 3:1 for marks in both modes)

| Pair | Dark | Light |
|------|------|-------|
| text on bg | 14.8:1 | 15.5:1 |
| accent text on bg | 7.2:1 | 5.7:1 |
| button label (bg) on accent fill | 7.2:1 | 6.0:1 |
| use-soon chip text on its tint | 5.7:1 | 5.0:1 |
| wasted chip text on its tint | 4.8:1 | 4.7:1 |
| chart / gauge accent on card | 6.1:1 | 3.3:1 |

## Type, spacing, motion

- One family: Manrope for headings and text (`.streamlit/config.toml`; fallback `system-ui`).
- Five sizes: 0.75, 0.875, 1, 1.25, 2 rem. Headings h1 to h6: 2, 1.25, 1, 1, 0.875, 0.875 rem.
- Spacing on a 4 px grid (4, 8, 12, 16, 20, 24, 28, 32, 40, 48, 56, 64).
- One easing curve, `cubic-bezier(0.23, 1, 0.32, 1)`. No motion on buttons or other frequently used controls.
- No gradients, glows or emojis. Corners: one `--radius` token, 6 px, on every box-like element (cards, KPI tiles, panels, expanders, tables, chart containers, chips, tags, buttons, inputs). This replaces the earlier square-buttons, 2 px-cards rule. Nothing is pill-shaped, and no stylesheet hard-codes a radius.
