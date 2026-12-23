# FORAGE design: the kitchen shelf

The source of truth for how FORAGE looks: the web app (`web/`) in full, and the Streamlit app for its colours only
(section 9). Exact values live in [web/src/styles/tokens.css](web/src/styles/tokens.css). If this file and the CSS
disagree, one of them is a bug.

## 1. The idea

Opening FORAGE should feel like looking at your own shelf, not filling in a form. It should also be calm
enough for an adult to use every day. Foods stand on a thin line as small drawings,
and **each drawing is its own gauge**: the part you have left is in full colour, the part you used up is a pale tint of
the same food. A thin level bar beside the amount says the same. What needs you first stands first.

Three rules decide most questions:

1. **One thing is loudest.** Food past its date, then food to use today, then everything else in order of days left.
2. **Never guess.** If the app doesn't know how much is left, the drawing is in full colour, there is no level bar and
   the amount is in words.
3. **Colour is never the only signal.** Every level, date and warning is also written.

## 2. Colour

Light is the default. Dark is a full theme with its own values, chosen by the person and saved on the device.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--bg` | `#ffffff` | `#141715` | the page |
| `--wash` | `#f4f6f4` | `#1e2220` | tiles, fields, the laptop's right side |
| `--wash-strong` | `#e4e8e5` | `#303633` | chosen, pressed, quiet buttons |
| `--ink` / `--muted` | `#15241b` / `#4f6056` | `#eef3ee` / `#a9b6ad` | text / second-line text |
| `--plank` | `#cdd4cf` | `#424a45` | the shelf's one thin line, and the line between rows |
| `--green` / `--on-green` | `#1f7a3d` / `#ffffff` | `#7fcf8a` / `#0e2214` | the main button and its words, level bars |
| `--track` | `#d3dad5` | `#424a45` | the used-up part of a level bar |
| `--green-text` | `#1b6d36` | `#8fd899` | links, the current page, the FORAGE name |
| `--urgent` / `--on-urgent` | `#c2281d` / `#ffffff` | `#ff8a78` / `#2d0905` | past its date, today and tomorrow, errors, delete |
| `--urgent-wash`, `--urgent-plank` | `#fdece8`, `#e5a598` | `#3b161f`, `#75323b` | the ground and line of urgent food |
| `--control` | `#78827c` | `#818b85` | the line round a field or an empty tick box |
| `--focus` | `#15241b` | `#eef3ee` | the keyboard focus ring |

- **Green is only for** main buttons, links, the current page and level bars. The one exception is the FORAGE name.
  Ticks, chosen tiles, tabs and headings are neutral.
- **Tomato red is only for** urgent food, error messages, and buttons that delete: an account, or a row on My data. Money wasted,
  prices and ordinary buttons are never red.
- **`--used`** makes the used-up tint: a filter that turns the food's own colours into a pale tint, a little dimmer
  in the dark theme so it doesn't glare.
  `--drawing` makes every drawing a little quieter.
  The used-up part must stay solid, never grey and never see-through. Grey makes bananas and spinach look rotten.
- Words reach 4.5:1 on their ground; controls, ticks and focus rings reach 3:1. `tokens.test.ts` checks every pair.
- No colour is written into a rule; it comes from a token (`shape.test.ts`). Only the food drawings have their own.

## 3. Type

| | English | Hindi | Tamil |
| --- | --- | --- | --- |
| Everything ("Shelf Text") | Mukta | Mukta | Mukta Malar |

- One family with two weights: 400 for text, 600 for headings, names and buttons. The two Muktas are sisters, so the three
  languages look like one app. They are served from our own site.
- Only the chosen language's letters are downloaded. Text shows at once in a system font and then swaps.
- One scale, from tokens only (phone / laptop): tab bar 13px, small 14/15px, text 16px, names 18px, `h2` 22/24px, `h1`
  28/30px. Tamil is a little smaller. On a laptop nothing is under 15px. Inputs are never under 16px: iPhones zoom in
  below that.
- Hindi and Tamil run longer than English. Let lines wrap; never fix a height round words.
- A food name is whatever the person typed. It wraps, then shortens after three lines, and never widens the page.

## 4. Space and corners

- Corners are small, by what a thing is: button and field 8px, panel and tile 12px, small parts 6px. Only the tick boxes
  are round. The current page has a line under it (above it in the phone's tabs), not a pill.
- Boxes are drawn only round something you type in. A thin line may divide rows. Tiles, choices, cards and quiet buttons are washes of colour.
- Never a box inside a box.
- Everything you tap is at least 44px in both directions.
- **Phone:** one column, tab bar at the bottom (70px plus the safe area). Works from 320px wide.
- **Laptop (900px and up):** a top bar (76px) and two columns: the shelf on the left; on the right, on a wash, what goes
  with it (the shopping list, the pantry check or the purchase form). Turning a tablet keeps a half-filled form.
- **One frame.** The layout stops growing at 1440px (`--frame`) and stands in the middle. Every screen starts under the
  FORAGE name and ends under the email; the right side's ground runs on to the window's edge, so no hole is left there.
- **Close together.** A name, its amount and its price must read at a glance, so lists get columns or a cap, never a
  long empty gap (`wide.spec.ts`).

## 5. Parts

**Shelf.** Foods stand on one thin line, bottoms aligned, with the name, the amount, a level bar and the days left in words
below. Up to 1 day left is a red tag, 2 to 3 days is bold, and more is quiet.
Home's shelf is ordered by days left. It shows the 9 most urgent foods on a phone and 24 on a laptop, then "Show all".
**Where Home has 600px or more it is a list:** drawing, name, amount, level bar and days on one centred line, in straight
columns, with the thin line only as a divider. The sample on sign-in is the same list.
When no food has a date, "No dates for these foods" stands once above them; a screen reader hears "No date" for each food.
The pantry's shelves go by type. A type starts its own shelf; types with a single food share the last one, each labelled.
On a laptop a lone type is an ordinary short type when it is the only one.
On a laptop two types with up to six foods between them stand side by side, each under its own heading. On a phone it is always one
type per row. "Skip this week" in Shopping follows the same rule.

**Past its date.** First on Home, above everything: "Past its date. Check before using." Never tell anyone to use or eat
these foods.

**Use today.** One food on the urgent wash, headed "Use today: Spinach". With several, each stands on the red line under one
heading. With none there is no card: "Nothing to use up today" is one short line, and on a laptop it is the heading of the
block below.

**This month.** Two plain figures in a row, thrown away ("About ₹X") and spent, with the pantry-check reminder beside them.
No drawing. ₹0 appears only when it is known to be zero.

**Level bar.** 4px high (6px in the list), green on `--track`, from `shareLeft()`. When that is not known there is no bar.

**Food drawings.** `web/src/food/drawings.ts`: one hand-drawn set on a 96px grid, flat colours, one soft shadow, no
outline. A name with no drawing of its own gets the drawing for its type. No emojis, photos or copied icons.
Interface icons are Lucide.

**Pantry check.** Drag the level down the food, or tap a level, or use the arrow keys. It snaps to Full, Half, Almost
empty and Finished. Nothing is chosen at the start, and nothing saves until Save. "Full" means what there was at the last
check, so the screen says "Full means 2 L". The exact amount and "Thrown any away?" stay.

**I bought.** Scanning a bill comes first, as the one green button. Foods are tiles with their drawings.
Recent purchases stand in columns, so a price stays near its food.
On a laptop the right side shows the shopping list until a food is picked, then the form.

**Shopping.** Large ticks, with the whole row as the target. Ticked food sinks to the bottom. "Skip this week" and the
note on how amounts are worked out stay on every size. Sharing to WhatsApp sits in a bar at the bottom.

**More sheet.** Up from the bottom on a phone, under its button on a laptop.

**Sign-in.** Says what the app does, one button, and a made-up shelf labelled "A sample shelf, not real data".

**Danger.** Reset and Delete always need the typed word or email. Their buttons are urgent red only at that last step.

## 6. Motion

Only where it explains something: the level dropping (260ms), the sheet arriving (220ms), a press (140ms). One curve,
`--ease`. While a finger is dragging, the level follows it with no delay. Nothing moves to decorate, nothing loops, and
with reduced motion on nothing travels.

## 7. States

Every screen that loads data has all of these. `web/e2e/states.ts` lists them, and the browser and accessibility tests
use that list.

- **Loading:** an empty shelf where the shelf will be, no shimmer. Home loads with one request.
- **Waking up:** after 3 seconds, once per page, never a blank area.
- **Error and offline:** what happened and a "Try again" button, in the place of the part that failed. What was typed stays.
- **Empty:** a heading, a sentence and one button that starts things off, in a panel no wider than 720px.

## 8. Words

- Short, plain words in English, Hindi and Tamil, all from `src/i18n.py`. No emojis.
- Amounts the way a kitchen says them: "½ loaf", "1¼ L", "less than 1 bunch". "About" when it is worked out, not counted.
  Units are named in the chosen language on screen only. What gets saved is still the English code, such as "bunch".
- Say what a button does ("Save", "Read the bill"), and what happened after it.

## 9. The Streamlit app

It takes the colours from this file and nothing else: its layout, its 6px corners and Manrope are its own. The palette is
[ui/themes/shelf.toml](ui/themes/shelf.toml), named by `theme.base` in `.streamlit/config.toml`, and
`tests/test_theme.py` checks that its main colours equal the web app's.

- In its charts the green marks the one thing to notice, and everything else is a quiet grey-green.
- Red is only for what is urgent or wasted: the "gone" tokens. Use-soon is a stronger green-grey.
- The waste gauge is neutral. A green arc would say "good" about wasted food.
