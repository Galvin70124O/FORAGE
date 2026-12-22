# FORAGE design: Spice market

This file is the source of truth for the **new front end** (`web/`). The Streamlit app (`app.py`, `ui/`, `views/`),
which keeps running Insights, still follows [DESIGN.old.md](DESIGN.old.md) (navy and tangerine). Code comments in
`ui/theme.py`, `ui/charts.py`, `src/analysis.py` and `tests/test_theme.py` that say "DESIGN.md" mean that old file.
The visual reference is [docs/design-preview.html](docs/design-preview.html).

## 1. Character

A kitchen at night: roasted cocoa surfaces, oat-paper text, saffron for the one thing to do, chili only when food
is about to go to waste, sage only when something is fine. **Dark-first**: dark is the default and the design
is drawn there first. Light ("oat paper") is a full equal theme that the person chooses, saved per device.
It is quiet. Colour goes on data, status and the one primary action, never on chrome.

## 2. Colour tokens

Fills keep the brand values. Where a brand colour is too faint as text on a surface, it has a separate `*-text`
shade. Every pair that carries words reaches **4.5:1**. Control borders, focus rings and chart marks reach
**3:1** (WCAG 1.4.11). Ratios are against the theme's `--bg`, `--surface` and `--raised`, and the smallest is shown.

| Token | Dark | Light | Role (min contrast) |
| --- | --- | --- | --- |
| `--bg` | `#1A1410` | `#F6EFE2` | page ground |
| `--surface` | `#231B15` | `#FFFBF3` | cards, sheets, tab bar |
| `--raised` | `#2E241C` | `#EFE6D6` | inputs, pressed rows, nested panels |
| `--border` | `#3D3126` | `#E2D5C1` | card edges, row rules (decorative, about 1.2 to 1.45:1) |
| `--control` | `#8A7660` | `#8C7861` | input and secondary button borders (3:1 or more) |
| `--text` | `#F2E8D5` | `#2A1F17` | all running text (12.5:1 or more) |
| `--muted` | `#B8A992` | `#6B5A48` | secondary text, labels, axis ticks (5.3:1 or more) |
| `--saffron` | `#E8A33D` | `#E8A33D` | primary button fill, focus ring (dark) |
| `--on-saffron` | `#1A1410` | `#2A1F17` | label on saffron (8.5:1 / 7.5:1) |
| `--saffron-text` | `#E8A33D` | `#8A5300` | links, active tab label, selected state text (7:1 / 5.1:1) |
| `--chili` | `#A8321C` | `#A8321C` | alert fills: "use today", destructive button |
| `--on-chili` | `#F2E8D5` | `#FFFBF3` | label on chili (5.5:1 / 6.5:1) |
| `--chili-text` | `#E8705A` | `#A8321C` | alert words on a surface (5:1 / 5.4:1) |
| `--chili-tint` | `#3A1F17` | `#F8E1D9` | alert pill ground (ink: `--chili-ink`) |
| `--chili-ink` | `#E8705A` | `#7E2414` | text on `--chili-tint` |
| `--sage` | `#8FA37A` | `#4F6339` | OK text and marks (5.5:1 / 5.3:1) |
| `--sage-tint` | `#252A1C` | `#E4EBD9` | OK pill ground (ink: `--sage-ink`) |
| `--sage-ink` | `#8FA37A` | `#34431F` | text on `--sage-tint` |
| `--focus` | `#E8A33D` | `#8A5300` | 2px focus outline, 2px offset |
| `--chart-main` | `#E8A33D` | `#8A5300` | main chart series (3:1 or more on bg, surface and raised; light saffron fill is only 1.7 to 2.1:1, so light uses the saffron-text shade) |
| `--chart-neutral` | `#7A6650` | `#8C7861` | past or comparison bars (3:1 on surface) |
| `--grid` | `#3D3126` | `#E2D5C1` | 3 to 4 horizontal chart lines |

Rules:
- One accent family (saffron). Chili and sage are **status only**: chili on what will be wasted, overdue or
  destructive; sage on fresh, saved or done. Never chili and sage on the same object.
- No gradients, glows, glass or blur. No shadow on anything at rest. Only the More sheet, a menu and a dialog
  float, with `0 8px 24px rgb(0 0 0 / .35)` in dark and `0 8px 24px rgb(42 31 23 / .12)` in light.
- Surfaces are separated by a tone step plus a 1px `--border`. Never use both a border and a shadow.
- No violet, no indigo, no navy. Light mode is oat with chili used only on alerts. This brushes against the
  "cream with terracotta" tell, so chili is limited to one mark per object and never used as decoration.

## 3. Type

Two faces, each with one job.

| Role | Face | Size / line height | Weight | Notes |
| --- | --- | --- | --- | --- |
| Screen title (h1) | **Fraunces** | 28/34 desktop, 24/30 phone | 600, `opsz` auto, `SOFT` 50 | One per screen, a noun ("Pantry check"). Tracking -0.01em |
| Section title (h2) | **Fraunces** | 20/26 | 600 | Card and section heads |
| Lead figure | Manrope | 32/36 | 700 | The screen's one answer (₹ thrown away this month). Tabular figures |
| Figure | Manrope | 22/28 | 600 | Other figures. Tabular figures |
| Body, controls | Manrope | 16/24 | 500 | 16px minimum on inputs (prevents iOS zoom) |
| Small, labels | Manrope | 14/20 | 500 | Labels above values, list sublines |
| Meta, axis ticks | Manrope | 12/16 | 500 | Never under 12px |

- Five sizes do the work: 12, 14, 16, 20/22, 28/32. Nothing over 32px; this is an app, not a landing page.
- Sentence case everywhere. No uppercase tracked labels, no monospace, no italics for emphasis.
- `font-variant-numeric: tabular-nums` on every figure, price, quantity and date in a list. ₹ with Indian grouping
  (₹1,20,000), no space after ₹. Units as a smaller `--muted` suffix ("1.5 kg").
- Both fonts self-hosted (woff2, `font-display: swap`) in `web/`. The preview loads them from Google Fonts.
- Hindi and Tamil fall back to Noto Sans Devanagari and Noto Sans Tamil for both roles. Fraunces has no Indic glyphs.

## 4. Space and grid

- 4px base. Scale: 4, 8, 12, 16, 24, 32, 48, 64.
- Phone: 16px outer margin, 12px gap between cards, card padding 16px. Desktop: 32px margin, 16px gap, card padding 20px.
- Desktop canvas: a 240px left rail plus a fluid content column, max 1120px. Phone: one column, the bottom tab bar.
- Touch targets 44px or more. Controls 48px tall on phone, 40px on desktop. One height per row of controls.

## 5. Shape

Softly rounded, never pill-shaped. Three tokens in `tokens.css`, and every corner uses one of them (`shape.test.ts`
checks). Changed on 22 Dec: square inputs and 2px cards are gone.

| Token | Size | For |
| --- | --- | --- |
| `--radius-control` | 10px | what you tap or type in (buttons, choice and icon buttons, the active tab-bar and rail item, inputs) and message bars |
| `--radius-card` | 12px | cards, sheets, photos, the Undo bar: a little more than the controls inside them |
| `--radius-small` | 6px | badges, pills, chips, loading bars: they are 20 to 24px tall, and 10px would make them pills |

- Avatars are the only round shape. Underlined tabs (My data) and bars in charts keep square ends.

## 6. Components

**Buttons.** One filled primary per screen: `--saffron` fill, `--on-saffron` label, 600 weight. Secondary:
transparent with a 1px `--control` border and `--text` label. Tertiary: text only, `--saffron-text`. Destructive:
`--chili` fill, `--on-chili` label, only inside the account screen's confirm step. Pressed: translate 1px down and
darken the fill 8%. Disabled: `--raised` fill, `--muted` label, plus a line saying why.

**Inputs.** Label above, 14px `--muted`, 8px gap. 48px tall field, `--raised` fill, 1px `--control` border; on focus
a 2px `--focus` outline. Errors: one sentence below in `--chili-text`, tied with `aria-describedby`. Hints, such as
accepted file types and size, sit below the field, never as placeholder only.

**Cards.** `--surface`, 1px `--border`, `--radius-card`, no shadow. Head: h2 (Fraunces 20) plus an optional right-aligned
`--muted` period ("Dec 2026"). Cards in one row end on the same bottom edge.

**Food row / food card.** Name 16/600, amount in `--muted` tabular, one status pill at most: "Use today" (chili
tint), "2 days" (neutral), "Fresh" (sage tint). The category is a 12px `--muted` word, not a coloured chip.

**Pills and badges.** 24px tall, `--radius-small`, 12px/600 text, tint ground with dark same-hue ink. Never above a heading.

**Bottom tab bar (phone).** Fixed, `--surface`, 1px top `--border`, height 64px plus `env(safe-area-inset-bottom)`.
Five items: Home, I bought, Pantry, Shopping, More. Each is a 24px outline icon over a 12px label. Active: icon and
label in `--saffron-text` on a `--raised` block with a 10px radius, inset 4px from the item's edges (replaces the old 2px top
bar). Inactive: `--muted`. The 44px or larger hit area
spans the whole item. `aria-current="page"` on the active one.

**Left rail (desktop).** The same five destinations as labelled rows (40px, 16px icon, 14px label) under the FORAGE
mark. Active: `--raised` fill with a 10px radius plus `--text` label. Account at the bottom.

**More sheet.** Account, Language, Theme, Insights (opens the Streamlit app in a new tab, labelled as such),
Install help, Privacy, Terms.

**Icons.** Lucide outline, 1.5px stroke, 20px (tab bar 24px), `currentColor`. No emojis anywhere, including
empty states and toasts.

**Toast.** Bottom, above the tab bar, `--text` on `--raised`, one line, auto-hide after 4s, or 10s with an Undo action.

## 7. Charts

- One question, one series. The main series is `--chart-main` (the current month, today's line; saffron in dark, the darker saffron-text shade in light). Comparison and
  past periods use `--chart-neutral`. Status colours appear only on a mark that is a status (an over-budget bar
  in `--chili`).
- Bars have square corners; lines are 2px straight segments with no smoothing and no point markers. A forecast
  after today is dashed.
- 3 to 4 horizontal `--grid` lines, no y-axis line, ticks in 12px `--muted` with round steps, and the top tick
  above the maximum.
- No legend for a single series. With two, a small key in the card head, where each swatch is the mark itself.
- Values in ₹ with Indian grouping. The figure the card leads with is the value of the saffron mark.
- Phone: full width, 160 to 200px tall, 3 to 4 x labels, never rotated.

## 8. Motion

Feedback only: press (80ms), sheet open (200ms, ease-out, translateY), toast in and out (160ms), and a row
appearing after save (opacity only). No entrance animations. `prefers-reduced-motion`: no travel, opacity only.

## 9. States

- **Loading:** the final layout with flat `--raised` bars at each value's real size. No shimmer, no shift when data lands.
- **Waking up** (Render cold start): in place of the screen's content, "Waking up the kitchen…" plus a
  plain progress line, retrying for up to 90s, then "Still asleep. Try again" with a button.
- **Empty:** the card keeps its frame and head, plus one sentence on what will appear and one action that makes
  it appear.
- **Zero:** printed as a value ("₹0 thrown away"), in `--sage` when zero is good news.
- **Missing:** a `--muted` dash.
- **Error:** inside the block that failed, one sentence on what failed and when the data was last good, plus Retry.

## 10. Writing

Plain words a non-technical person uses in a kitchen: "Use today", "About ₹70 may go to waste", "Nothing to buy
yet". The same nouns as the Streamlit app's i18n keys, so the Hindi and Tamil translations carry over.
