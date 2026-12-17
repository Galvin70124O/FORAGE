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
    - Photos: JPEG, PNG or WebP, judged by their bytes; at most 10 MB, 6000 px a side and 24 MP.
    - Larger photos are scaled to 3000 px before reading.
    - One 90 s deadline for the whole reading.
    - One reading at a time: a second one gets 429 `busy` at once, not a queue.
    - 20 readings an hour per person, refused attempts included.
    - The text route (`/api/bills/parse`) has no budget: it takes at most 10,000 characters and parses them in milliseconds.
    - Measured on this PC, the largest accepted photo adds 72 MB to the API's memory, down from 338 MB.
40. **Saving a bill reuses `POST /api/purchases`, one row at a time.** No batch route: it would be a second way to write a purchase, with its own checks. A row that saved is never sent again, so a double tap or Save after a half-failed save sends only the rows still missing. Every row is dated today (the reader does not read the bill's date), and a price left empty or at 0 is saved as no price.
41. **The file picker stays the browser's own control, dressed as a secondary button** (`::file-selector-button`). This also covers the CSV upload in My data. A screen reader and a keyboard get the native control. The catch: the browser writes the button's words ("Choose File") in the browser's language, not the app's. The app's label above it is in the app's language.
42. **After a reading, focus moves to the rows.** The new heading "Check each row, then save" takes focus and scrolls to the top. The wait message and a refusal scroll into view when they appear: on a phone they were below the photo or under the tab bar.
