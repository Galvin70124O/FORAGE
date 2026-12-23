# FORAGE: decisions already made

Append new decisions at the bottom with a date. Reread at the start of each session.

## 14 Dec 2026: front-end rebuild

1. **Rebuild the front end as an installable, phone-first web app.** Keep the Python data, ML and database logic and expose it through an API.
2. **Style.** Meadowbrook-like warm palette (saffron, chili, oat, cocoa, sage), dark-first, with an editorial serif for headings. Square buttons and inputs, 2px corners on cards and badges, no emojis (icons only). *Superseded by 14 Dec decision 13 (exact tokens).*
3. **Bill-image reader.** Design a placeholder screen in the layout now. Build the real reader after the new UI is stable. *Superseded by 14 Dec decision 11: wire the existing reader.*
4. **Process.** Audit, then a written plan for approval, then build page by page, then break-testing. Do not commit, push or touch the live deployment without explicit OK.

## 14 Dec 2026: rebuild plan (second session)

5. **Hosting.** Front end on Vercel (Hobby); API as a Docker container (with the Tesseract binary) on Render (free). Start on free tiers. Limits checked on the official docs on 14 Dec: see ARCHITECTURE.md §1.
6. **Insights stays on Streamlit** as a separate app, linked from the new app. The most useful Insights views come back as read-only pages in a later phase (BUILD_PLAN phase 6).
7. **Database.** Reuse the existing Neon database as is (same tables, same `Store` code). No schema change.
8. **Sign-in.** Keep allowlist-only Google sign-in.
9. **v1 scope.** No offline logging and no push notifications. Installable PWA with a cached shell only.
10. **Stack** (recommended in ARCHITECTURE.md §3, pending owner OK): Vite + React + TypeScript static SPA; FastAPI API; monorepo (`api/`, `web/` beside `src/`); `/api/*` proxied through a Vercel rewrite so the session cookie is first-party.
11. **Bill reader.** Wire the existing `src/ocr.py` reader into the new UI as a camera or upload screen.
12. **Design file.** The new DESIGN.md replaces the old one, which is kept as DESIGN.old.md. The Streamlit app keeps following DESIGN.old.md.
13. **Style: Spice market, dark-first.** bg #1A1410, surfaces #231B15 / #2E241C, border #3D3126, oat text #F2E8D5, muted #B8A992, saffron #E8A33D, chili #C8442B as given, sage #8FA37A. Light: oat bg #F6EFE2, cocoa text. Fraunces for headings, Manrope for UI. Square buttons and inputs, 2px corners on cards and badges, no emojis. Contrast fixes made in DESIGN.md: chili fill darkened to #A8321C (oat label 5.5:1; #C8442B gave 4.0:1), with separate text shades for chili, saffron and sage where the brand value is under 4.5:1.
14. **Account actions.** Replace the separate "delete all purchases / checks" actions with one "Reset my account" (wipes this user's kitchen data, keeps the login). Keep "Delete my account and data" separate.

## 15 Dec 2026: answers to the open questions

15. **Languages.** Keep all three (English, Hindi, Tamil) in the new app.
16. **Reset my account** clears kitchen data only (purchases, foods, pantry checks). The login row and settings (language, onboarding) stay.
17. **Domain.** The free `*.vercel.app` address for now; a custom domain later. The Google redirect URI is `https://<vercel-domain>/api/auth/callback`; the owner adds it in Google Cloud.
18. **Neon** stays where it is. The Render service goes in the Render region closest to it.
19. **No keep-alive ping** for now. Measure the cold start first (BUILD_PLAN step 1.7).
20. **Work happens on branch `feature/forage-rebuild`.** Never commit to `main`; show `git diff --cached` before any commit; no push.

## 15 Dec 2026: phases 0 and 1, where the build differs from the plan

21. **Phase 0 retargeted.** 0.1 (`fmt_qty`/`fmt_date`) and 0.3 (`gate()`) were skipped: the first is used only by Insights pages, which stay on Streamlit, and `gate()` is a one-line wrapper over `pantry.unlocked`, already Streamlit-free. 0.2 lifted the Kitchen Home figures from `views/home.py` into `src/home.py`, pinned by characterisation tests first.
22. **One additive method in `src/store.py`:** `Store.find_user_id(email)`, read-only. No existing `src/` logic changed. `user_id_for` (get-or-create) is called only by the sign-in callback.
23. **No CORS middleware** (the plan said "CORS to PUBLIC_ORIGIN only"). The page and the API share one origin through the Vercel rewrite, so CORS is not needed; granting none means another site's script cannot call the API at all. A test checks that no `Access-Control-Allow-Origin` header is ever sent.
24. **A refused sign-in redirects** to `PUBLIC_ORIGIN/?signin=not_allowed` (or `unverified`, `failed`) for the front end to explain, in place of a 403 page from the API.
25. **No in-process cache for `find_user_id`** yet (ARCHITECTURE §5 describes one). It is one indexed query per request; add the cache only if the Render numbers show it matters, because a cache must be cleared on reset and delete.
26. **Database connect timeout of 10 s** (`connect_timeout`, unless `DATABASE_URL` already sets one). Without it an unreachable host held a request for minutes, past Vercel's 120 s limit. A database outage now returns 503 `database_unavailable`, which the app shows as "waking up".
27. **A deployed API refuses a SQLite `DATABASE_URL`**: Render's disk is wiped on restart, so every write would be lost.
28. **No `ValueError` to 400 mapping.** The request models already refuse every value the Store would; any `ValueError` left is a bug and stays a logged 500.
29. **Data routes moved into phase 1** (purchases, checks, foods: list, add, change, delete), because the isolation suite (1.6) needs routes that take ids. Phase 2 adds their screens and the remaining validation (dates not in the future).
30. **The API image installs Pillow, scikit-learn and SciPy already**, so the Render measurement in 1.7 sees the real image size. mlxtend is left out: FP-growth stays in the Streamlit Insights app.
31. **Whole-suite runs** were done after 0.2, after 1.1 to 1.2, after 1.2 to 1.4 together and after 1.5 to 1.6 together, not after every single step: one run takes 2 to 10 minutes on this PC. Each step's own tests ran RED then GREEN.
32. **No `render.yaml`.** The Render service is created by hand from `docs/DEPLOY_API.md` (region, free plan, Dockerfile path, health check, env var names). A Blueprint would be a second way to do the same thing; dropping it also drops PyYAML, which only its test needed.
33. **Render region: Ohio.** The Neon test branch's host is in `us-east-2` (Ohio); the owner confirms production is in the same region before creating the service. From this PC a Neon connection takes about 2.1 s (about nine round trips of 235 ms each); DNS, IPv6, GSS and the pooler were ruled out.
34. **Authlib is loaded on the first sign-in, not at start-up.** At 0.1 CPU it was 7.6 s of a 37.5 s import, and a returning visitor with a cookie never needs it. pandas (14.5 s), FastAPI (9 s) and SQLAlchemy (5.3 s) stay at start-up: every data request needs them, so loading them later would only move the wait. A test checks that start-up loads none of Authlib, scikit-learn, Pillow or SciPy.
35. **Waking-up rule for the front end:** after 3 s without an answer a screen shows "Waking up", never a blank area; a reply that is not the API's JSON (Render's own loading page) counts as waking up. Recorded in BUILD_PLAN; built in 2.2.
36. **No keep-alive yet** (as in 20). `docs/DEPLOY_API.md` section 7 says how to add a 10-minute pinger and what it costs in free hours, if the Render numbers call for it.
37. **Buttons are 10px-radius, not square (17 Dec, owner).** One new token, `--radius-button: 10px`, for filled/secondary/destructive buttons, the choice buttons, icon buttons and the active tab-bar and rail item. Inputs stay square (`--radius-control: 0`) and cards stay 2px; the owner asked about buttons only. The tab bar's 2px top bar became a `--raised` block, so `saffron-text` on `raised` is covered by the contrast test in both themes.
38. **The bill photo goes up as base64 inside JSON (17 Dec, owner).** `api/guard.py` stays as it is. Multipart would need `python-multipart`, which is not in the API image, and Starlette writes uploaded parts over 1 MB to a temp file. The route reads the body itself, after sign-in, with a byte cap. Uploads are about a third larger, which is fine: the web app sends 1800 px.
39. **Bill reader limits.**
    - Photos: judged by their bytes; at most 10 MB and 6000 px a side; 24 MP for a JPEG, 8 MP for a PNG or WebP, which can't be decoded at a reduced size. The API takes JPEG and PNG only (decision 43).
    - A JPEG with more than 40 scans or 2,000 markers is refused: real photos have a handful, and a file packed with them took 490 MB.
    - Larger photos are scaled to 3000 px before reading.
    - 60 s for the upload to arrive, then one 90 s deadline for the whole reading.
    - One reading at a time: a second one gets 429 `busy` at once, not a queue.
    - 20 readings an hour per person, refused attempts included.
    - The text route (`/api/bills/parse`) has no budget: it takes at most 10,000 characters and skips any line over 200 letters. Without that skip, one crafted line kept the parser busy for minutes.
    - Corrected 22 Dec: the 72 MB first written here was for a plain large JPEG. Measured on this PC through the route, the worst photo the API accepts (a four-colour JPEG of 24 MP, padded to 10 MB) adds 255 MB, so about 383 MB of Render's 512 MB in all.
40. **Saving a bill reuses `POST /api/purchases`, one row at a time.** No batch route: it would be a second way to write a purchase, with its own checks. A row that saved is never sent again, so a double tap or Save after a half-failed save sends only the rows still missing. Every row is dated today (the reader does not read the bill's date), and a price left empty or at 0 is saved as no price.
41. **The file picker stays the browser's own control, dressed as a secondary button** (`::file-selector-button`). This also covers the CSV upload in My data. A screen reader and a keyboard get the native control. The catch: the browser writes the button's words ("Choose File") in the browser's language, not the app's. The app's label above it is in the app's language.
42. **After a reading, focus moves to the rows.** The new heading "Check each row, then save" takes focus and scrolls to the top. The wait message and a refusal scroll into view when they appear: on a phone they were below the photo or under the tab bar.
43. **The API refuses WebP bill photos (22 Dec).** Pillow sets aside a WebP's whole canvas just to open it: a 200-byte file claiming 12,000 x 12,000 px took 1.1 GB before any size check could run. The web app turns every photo into a JPEG first, so people can still choose a WebP there; the Streamlit app still reads one under the 8 MP limit.
44. **One upload per person at a time (22 Dec).** The reading lock came after the upload, so one person could hold 20 bodies of 14 MB in memory. A second upload by the same person now gets 429 `busy`; other people are not held up.
45. **After one row of a bill is saved, or may be, that bill can't be read again (22 Dec).** A new reading forgot which rows were saved, and Save sent them twice. "May be" means the reply was lost. To start over, Cancel and open the reader again; Cancel waits until a save in progress has finished.
46. **The session holds the account id, and `api/auth.py` checks it (22 Dec).** With only the email in it, an old cookie worked again once the person deleted their account and signed up again. Cookies without an id are refused, so everyone signs in once more after this deploys.
47. **Reset and delete (22 Dec, building on 16).** The word `reset` is the same in every language; delete takes the person's own email, any case, spaces around it ignored. The server decides; the browser check only enables the button. Reset stays on the Account screen and shows what went; delete ends on a goodbye screen outside the app. Both clear the shopping ticks kept in the browser.
48. **Every request body has a size cap (22 Dec).** `api/limits.py`: 64 KB by default; for a signed-in person 8 MB on `/api/data/import` and 1 MB on `/api/data/restore`. The bill photo route keeps its own cap. Before this, a signed-out caller could send 150 MB to any route and the API read it all into memory (up to 602 MB).
49. **The bill screen names each row, and the API saves a name once (22 Dec).** When a reply is lost, the screen can't know whether the row was saved, so Save sends it again under the same name and the API corrects the purchase it already has. The names are kept in memory, the latest 1,000: a unique column would survive a restart too, but `create_tables` does not add columns to a live table, so that needs a migration first. The single-food form does not send a name yet.
50. **Reset carries the email shown on screen (22 Dec).** A page left open after someone else signed in on the same browser would have cleared the wrong kitchen. The API answers 409 `other_account` and nothing is removed. After a delete whose reply was lost, the screen asks `/api/me` before it says anything.
51. **Corners are softly rounded everywhere (22 Dec, owner; replaces the corner rules in 2 and 37).** Three shared tokens: `--radius-control` 10px (buttons, inputs, message bars), `--radius-card` 12px (cards, sheet, photo, Undo bar), `--radius-small` 6px (badges, pills, loading bars). `shape.test.ts` fails on a corner that uses anything else.
52. **The look is now "the kitchen shelf" (23 Dec, owner).** It replaces every earlier look: decisions 2, 12, 13, 37 and 51, and "Spice market" and "navy and tangerine". `DESIGN.md` is rewritten and `DESIGN.old.md` is deleted. White or near-black, leafy green, and tomato red only for urgent; light is the default.
53. **The drawing is the gauge.** Full colour is what is left; a pale tint of the food's own colour is what is used up, never grey. With no reliable level the drawing stays in full colour and the amount is in words. A name with no drawing gets its type's drawing.
54. **Three read-only API fields.** `after_purchase` (what there was right after the last purchase) and `last_check` on each pantry food, and `category` on the foods in I bought and on bill rows. No table and no existing figure changed. The web app also works with an API that doesn't send them yet, so deploy the API first or together with it.
55. **"Full" has two meanings, and both stay.** On Home it is what there was after the last purchase. In Pantry check it is what there was at the last check, because that is what gets saved, so the screen says "Full means 2 L" beside the control. Save is off until a level or an amount is chosen.
56. **Food past its date comes first on Home:** "Past its date. Check before using." The app never says to use or eat it.
57. **Home sends three requests at once** (food, shopping list, money wasted), and each part appears when its own answer arrives. (Replaced by 61: one request.) The page shows 9 foods on a phone and 24 on a laptop, most urgent first, then "Show all".
58. **Each type of food starts its own shelf in the pantry.** Only types with a single food share one, the last, each with its label. (On a laptop, see also 63.)
59. **Fonts load by language.** Baloo 2 and Mukta for English and Hindi, Baloo Thambi 2 and Mukta Malar for Tamil, from our own site. Hindi and Tamil letters are downloaded only when that language is chosen, and never hold up the page.
60. **The Streamlit app takes the new colours only** (`ui/themes/shelf.toml`); its layout, corners and font stay. The waste gauge is neutral, since green would say "good". The correlation chart is now green and grey, so its caption changed in all three languages.
61. **Home gets everything from one request, `GET /api/home/all` (23 Dec).** `periods` and `expected_stock` are worked out once per request and handed along as an argument (`pantry.basis`). There is no cache, so one person's figures can never reach another. The old routes stay for the other screens and for installed copies of the app that still call them. Deploy the API before the web app, or together with it.
62. **`periods` and `expected_stock` split the rows by food once** instead of filtering the whole table for every food. The old versions live in `tests/pantry_reference.py`, and `tests/test_pantry_same_figures.py` compares the two on 750 random kitchens and the odd cases. Home at a tenth of a CPU: 24 foods 7.6 s to 2.4 s, 100 foods 36 s to 7.2 s.
63. **Two short types share a row on a laptop** (up to six foods between them, own headings) in Pantry and in Shopping's "Skip this week". Phones keep one type per row.
64. **The form and the shelf stay in the same place in the page at every width**, and the one not in use is hidden on a phone. That is why turning a tablet no longer clears a half-filled form.
65. **I bought shows the shopping list on a laptop until a food is picked.** It costs one more request, only on a wide screen.
66. **Units are translated on screen only** (`unit_*` in `src/i18n.py`). Saved rows, CSV files and the API's `unit` field keep the English code. `kitchen.py` is part of the demo results' fingerprint, so after changing it run `python scripts/precompute_demo.py`.
67. **A calmer shelf (23 Dec, owner; changes 52, 59 and parts of 65).** Baloo is gone: Mukta (Mukta Malar for Tamil) for everything, in two weights. Corners are 8, 12 and 6px. The shelf is one thin line, the drawings are about half their old size, and the bin drawing and the big "nothing today" card are gone. A thin level bar stands beside each amount, and only where the level is known.
68. **Green and red each have a short list of jobs.** Green: main buttons, links, the current page, level bars, and the FORAGE name as the one exception. Red: urgent food, plus error messages and the buttons that reset or delete an account, because red warns people before they lose data (owner, 23 Dec). Everything else is neutral. `shape.test.ts` checks the green list.
69. **On a laptop Home is a list, not a shelf.** With 6 foods at 1920px the shelf left most of the page empty. The list keeps the drawing, name, amount, bar and days on one centred line, with the amount right after the name. Phones keep the shelf of three.
70. **One frame of 1440px for every laptop screen.** Wider screens centre it instead of stretching it, so a name and its amount never drift apart. Everything starts under the FORAGE name and ends under the email. Small text on a laptop is 15px. `wide.spec.ts` checks all of this at 1920px.
71. **A lone type of food may share a row on a laptop** (adds to 63): when only one type has a single food, it stands beside another short type under its own heading. With two or more, they still share the last shelf.
