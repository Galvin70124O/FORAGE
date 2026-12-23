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
- Home's three requests run together; "Use today" appears as soon as its data arrives. (Replaced later that day: one
  request for everything, decision 61.)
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
- [x] 14. Speed: `periods` and `expected_stock` split by food once; `GET /api/home/all`; Home uses that one request
- [x] 15. Laptop: shopping list beside I bought; two short types share a row in Pantry and Shopping
- [x] 16. A turned tablet keeps a half-filled form; Tamil tab labels at 320 px; units in Hindi and Tamil on screen

## Tests changed because the look changed

- Web unit: `shape.test.ts`, `tokens.test.ts`, `pwa.test.ts`, `App.test.tsx`, `Home.test.tsx`, `Pantry.test.tsx`,
  `Bought.test.tsx`, `Shopping.test.tsx`; added to: `i18n.test.ts`, `MyData.test.tsx`; new: `food.test.tsx`,
  `LevelGauge.test.tsx`.
- Browser (`web/e2e/`): every `*.spec.ts` except `phone` and `pwa`, with `fixtures.ts`, `states.ts` and `api.ts`.
- Python: `test_theme.py` (navy-and-tangerine rules became kitchen-shelf rules), two tests in `test_api_bills.py`
  (bill rows now carry a type), one name and one comment in `test_kitchen.py`. Added to for the new fields: `test_api_bought.py`, `test_api_pantry.py`,
  `test_pantry.py`.
- Steps 14 to 16: `Home.test.tsx`, `home.spec.ts`, `account.spec.ts` and `fixtures.ts` (one request instead of three);
  added to: `Bought`, `Pantry`, `Shopping` and `format` tests, `src/test/setup.ts`, `bought.spec.ts`, `pantry.spec.ts`,
  `shell-breaks.spec.ts`, `test_kitchen.py`, `test_api_bought.py`; new: `test_pantry_same_figures.py` with
  `pantry_reference.py` (the old versions), `test_api_home_all.py`, `turning.spec.ts` (every form survives a turned
  tablet), four scenes in `a11y.spec.ts`.

## Checks on the final build (23 Dec)

- 834 Python tests and 7 Postgres tests (on a throwaway PostgreSQL 17 on this PC), 305 web unit tests, 157 browser tests
  (the 400 or so `@shots` screenshot scenes were not run; the screens were looked at on the real API instead).
- Accessibility sweep: 208 scenes, no violations. Main journeys walked on the real API at 1440 and 390 px, no errors. Real API with 0, 24 and 100 foods and with worst-case names.
- `data/precomputed/demo_results.pkl` rebuilt, because `src/kitchen.py` changed. Every value is the same as before.

Home on a PC held to 0.1 CPU, like Render's free plan (indicative, SQLite, no network):

| | 24 foods | 100 foods |
| --- | --- | --- |
| Before the redesign | 7.6 s | 36 s |
| Three requests: first part shown / all three | 19 / 24 s | 90 / 106 s, past the 90 s give-up |
| One request, each figure worked out once | 2.2 to 3.0 s | 6.8 to 7.2 s |

What is left of the time is mostly `stock_batches`, `buy_list` and `likely_wasted`, which still filter a table per food.

## Calmer look (23 Dec, branch `style/calmer-shelf`)

- [x] Home: typeface, corners, colours, level bars, thin line, list on a laptop, one block at the top
- [x] The same rules on Pantry, I bought, Shopping, My data, Account, the bill, sign-in and the message panels
- [x] `DESIGN.md` and decisions 67 to 71
- Tests changed because the look changed: web `shape`, `tokens`, `Home`, `Pantry`, `Shopping`; browser `home`, `bought`,
  `language`, `shots` (two old button names); new `wide.spec.ts`. No accessibility check was loosened.

## Left for later

- Shopping on a laptop asks for the list and the pantry (for the levels) at once, so both are worked out twice: 3.6 s with
  24 foods and 13.6 to 16.6 s with 100, at 0.1 CPU. I bought on a laptop also asks for the list: 1.5 s and 6.3 s, but its
  foods come first, in under a second. (Timed while the PC was busy, so these may read a little high.) One request for Shopping, as Home has, would fix it.
- A Hindi and a Tamil reader should check the new wording. Not tried on a real phone or with a screen reader.
