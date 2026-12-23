# "The kitchen shelf" redesign: progress

Branch `redesign/kitchen-shelf`. Drawings: `C:\Users\galvi\forage-preview` (outside the repo).
Rules: tests first, small local commits, never push, never the live database. No change to calculations, the database,
sign-in or saved data. Three languages, offline screens and the typed confirmations stay.

## The owner's changes to the drawings (23 Dec)

1. Past its date: first on Home, above Use today, "Past its date. Check before using." Never say use or eat them.
2. The used-up part of a food is a pale tint of its own colour, not grey. Test spinach, banana, brinjal, curd, both themes.
3. Heading "Use today: Spinach", the same pattern in Hindi and Tamil.
4. Home on a phone: the 9 most urgent foods, then "Show all 24".
5. Pantry: each category starts on a new shelf; only categories with a single food share one.
6. Shopping on a phone: keep "Skip this week" and the note on how amounts are worked out.

Also:
- What gets saved stays as it is; "Full means 2 L" beside the control; Save is off until a level is chosen.
- Home's three requests run together; "Use today" appears as soon as its data arrives.
- Only the chosen language's fonts load.
- No reliable level: full colour with the amount in words. Never guess.
- Test Hindi and 100 foods. One table of all new Hindi and Tamil wording.
- After Home and Pantry work with real API data, show screenshots, then carry on.

## Steps

- [x] 1. API: `after_purchase`, `last_check`, categories for I bought and bill rows
- [x] 2. DESIGN.md rewritten, DESIGN.old.md deleted, decisions recorded
- [x] 3. Tokens, fonts, food drawings
- [x] 4. Shell and Home
- [x] 5. Pantry
- [x] 6. Real-data screenshots shown
- [x] 7. I bought and the bill reader
- [x] 8. Shopping
- [x] 9. More, My data, Account
- [x] 10. Sign-in; loading, offline and error screens
- [x] 11. Streamlit: colours only
- [x] 12. Checks: all tests, axe, contrast, 44 px, 320 px, long names, 0 and 100 foods, Hindi, both themes
- [x] 13. break-ui, mobile-native, ai-code-auditor, reality-checker

## Tests changed because the look changed

- Web unit: `shape.test.ts`, `tokens.test.ts`, `pwa.test.ts`, `App.test.tsx`, `Home.test.tsx`, `Pantry.test.tsx`,
  `Bought.test.tsx`, `Shopping.test.tsx`; added to: `i18n.test.ts`, `MyData.test.tsx`; new: `food.test.tsx`,
  `LevelGauge.test.tsx`.
- Browser (`web/e2e/`): every `*.spec.ts` except `phone` and `pwa`, with `fixtures.ts`, `states.ts` and `api.ts`.
- Python: `test_theme.py` (navy-and-tangerine rules became kitchen-shelf rules), two tests in `test_api_bills.py`
  (bill rows now carry a type), one name and one comment in `test_kitchen.py`. Added to for the new fields: `test_api_bought.py`, `test_api_pantry.py`,
  `test_pantry.py`.

## Checks on the final build (23 Dec)

- 791 Python tests (7 Postgres ones need a test database and were not run), 300 web unit tests, 143 browser tests
  (the 400 or so `@shots` screenshot scenes were not run; the screens were looked at on the real API instead).
- Accessibility sweep: 192 scenes, no violations. Real API with 0, 24 and 100 foods and with worst-case names.

## Left for later

- Amounts such as "bunch", "packet" and "loaf" are in English in the Hindi and Tamil screens (`src/kitchen.py`
  `amount_text`, older than this branch, shared with Streamlit).
- **Home is slower on a small server than before the redesign**, because it asks for three answers at once instead of
  one. Measured on a PC held to 0.1 CPU, like Render's free plan (indicative, SQLite, no network):

  | | 24 foods | 100 foods |
  | --- | --- | --- |
  | Before: the one request | 7.6 s | 36 s |
  | Now: first part shown / all three | 19 / 24 s | 90 / 106 s, past the 90 s give-up |
  | Now, with `periods` and `expected_stock` splitting the rows by food once | 10 / 12 s | 46 / 57 s |

  The last row is a trial outside the repo. It gave identical figures on 750 random kitchens. It is not in the app
  because it edits the calculation code, which the owner asked to leave alone.
- A Hindi and a Tamil reader should check the new wording. Not tried on a real phone or with a screen reader.
