# Summary of the unattended run (17 Dec 2026)

Branch `feature/forage-frontend`, 13 commits ahead of `main` (the last one is this summary), nothing pushed. When you are back: `git push -u origin feature/forage-frontend`.

**Committed:** 2.1 to 2.9 and 5.1 (hashes in the Phase 2 table below), plus one audit fix. Last gate on the final tree: `pytest -m "not postgres"` 642 passed; web unit tests 230 passed; browser tests 83 passed; build clean.

**Blocked:** nothing. The git guard never refused a commit, so `docs/BLOCKED.md` does not exist.

**Not started, as told:** Phase 3 (bill reader), Phase 4 (delete all and delete account), Phase 7 (security), and the rest of Phase 5 (5.2 phone feel, 5.3 accessibility, 5.4 reviewers). Phase 6 (Insights) is also untouched.

**Final checks run in this session**
- ai-code-auditor: `npm audit` found 0 vulnerabilities; no secrets in the branch; every new route needs a signed-in person and the `X-Forage` header. One real finding, fixed (a CSV download could carry spreadsheet formulas, commit 04ad377). `pip-audit` is not installed, so the Python dependencies were not audited.
- reality-checker: ran the built app in real Chrome against the real API (not mocks) on a throwaway local store. Sign-out, sign-in, Home, logging a purchase, a pantry check, the shopping list, My data (delete then Undo, still there after a reload; change a quantity; the same CSV uploaded twice added nothing the second time; download), Hindi saved on the server and applied after clearing the device, and sign-out again. No console errors and no unexpected 4xx or 5xx. Verdict: **NEEDS WORK before real use, rating B-**, for the reasons under "Not verified".

**Needs your decision**
1. Push the branch and open a PR, or look at the screenshots first (`docs/ui-shots/`, git-ignored, 390 and 1440 px, light and dark).
2. Hindi and Tamil text was written by me and has not been read by a speaker.
3. The PWA icons are placeholders.
4. Home dropped the Streamlit quick-action cards; amount labels such as "½ litre" stay English (decision 25).
5. My data leaves out the Foods editor, blank CSV templates and editing a row's date or unit (decision 35).
6. The Streamlit My data export has the same spreadsheet-formula problem; I did not touch it (decision 47).

**Not verified**
- Anything on Vercel or Render after these commits: the `vercel.json` build override, the SPA fallback and the `/api` rewrite are tested only by simulation.
- Real Google sign-in (I used a throwaway login shortcut), a real phone, installing the PWA on an iPhone, and peak memory on Render (still blank in the table above).
- Pillow: the API is on 13.0.0 (commit bd95e0f); the Streamlit app stays on 12.3.0 because streamlit 1.65.0 requires pillow<13, so its 42 advisories stay until Streamlit is upgraded or retired at cutover.
- Keyboard-only use and a screen reader (5.3); `axe` was not run.
- `/impeccable hooks on` wrote its config but reported no provider folder to repair, so the hook may not be running.
- Two odd things I could not explain: Vitest sometimes fails the first run after a new test file is added (the next run passes, decision 34), and an effect written as `useEffect(() => window.scrollTo(0, 0), [x])` crashed Chrome but not jsdom (decision 27).
- Model: the session reported itself as Sonnet 5.5; I could not check the effort level.

# Rebuild progress: phases 0 and 1 (branch feature/forage-rebuild)

Rules: failing test first, then the code, then the whole suite. Nothing committed until the owner has seen `git diff --cached`. Stop at 1.7.

- [x] 0.1 skipped: `fmt_qty` / `fmt_date` are used only by Insights pages, which stay on Streamlit
- [x] 0.2 Home figures lifted from views/home.py into src/home.py (retargeted: the plan named the wrong module)
- [x] 0.3 skipped: `gate()` is a one-line wrapper over `pantry.unlocked`, already Streamlit-free
- [x] 0.4 every src module imports with streamlit blocked
- [x] 1.1 API skeleton, /api/health, start-up env check
- [x] 1.2 Dockerfile, .dockerignore (checked as files; Docker is not installed here). render.yaml dropped: the service is created by hand
- [x] 1.3 engine + Store from DATABASE_URL
- [x] 1.4 Google login, signed cookie, allowlist on every request
- [x] 1.5 find_user_id, current_user, CSRF, no-store (plus a 10 s database connect timeout and 503 on outage)
- [x] 1.6 data routes + isolation suite
- [x] 1.7 deployed (16 Dec): API on Render, test page on Vercel, `/api` rewrite working (PR #2 and #3 merged into main). Local numbers below; the Render numbers (cold start, memory) are the owner's, measured by hand and still blank
- [x] 1.8 sign-in works end to end from a desktop browser (`/api/me` returned the owner's email), and on a real iPhone: sign-in and Add to Home Screen both work (owner, 17 Dec, PR #4 merged as 14dc600).

## Live addresses (no secrets)

| What | Address |
|---|---|
| API (Render, Ohio, free) | https://forage-api.onrender.com |
| App (Vercel, Root Directory `web`) | https://forage-kitchen-khaki.vercel.app |
| Google redirect URI | https://forage-kitchen-khaki.vercel.app/api/auth/callback |

Render cold start (measured by the owner on the deployed free instance after about 24 idle minutes): 22,455 ms (about 22.5 s). Warm calls about 290 ms (health: 294 ms and 286 ms). Cold start is under the 90 s plan threshold, no keep-alive pinger needed for now. (Which path was timed, direct, via Vercel or signed in, was not recorded.)
Peak memory on Render: ___ MB.

# Phase 2: DONE (17 Dec; PR #4 merged into main as 14dc600). Branch feature/forage-frontend, cut from main on 16 Dec

Rules: failing test first, then the code, then the whole suite, a secret scan and the `.gitignore` check before every commit. Never pushed from here. 2.1 was committed after the owner's OK; from 2.2 on the owner authorised local commits during an unattended run (16 to 17 Dec). Decisions taken in that run: `docs/decisions-unattended.md`. Anything blocked: `docs/BLOCKED.md`.

| Step | Commit | Tests run before the commit | Skipped or open |
|---|---|---|---|
| 2.1 Vite + React + TS, tokens, contrast test, `/check`, generated API types | 427e8b1 | pytest 553 passed; web 65 passed; build | none |
| 2.2 app shell, "Waking up", sign-in and not-allowed screens | 8c95f57 | pytest 553 passed; web 100 passed; e2e 9 passed; build; light/dark 390/1440 shots in `docs/ui-shots/` | the per-screen "Waking up" check comes with each screen (2.5 on); the e2e test was written after the code, the logic under it (`outcome`, `resource`) was red first |
| 2.3 PWA manifest and shell-only service worker, offline state | 8ec4297 | pytest 553 passed; web 122 passed; e2e 11 passed (Chrome installability errors empty; offline reload shows "No connection" and recovers); build | installability checked in Playwright's incognito-like context (that one error filtered); not tried on a real phone or on Vercel; built files are kept from the second visit on (first-visit offline not covered) |
| 2.4 EN/HI/TA from `src/i18n.py`, `GET /api/settings`, `PUT /api/settings/lang` | 57ee63f | pytest 566 passed; web 138 passed; e2e 13 passed (Tamil chosen, kept after reload, Noto Sans Tamil loaded; Hindi in Devanagari type); build; EN/HI/TA shots in `docs/ui-shots/` | Hindi and Tamil text is mine, unread by a speaker: the owner should read it; the first language-adoption bug (startup wrote "en" as a choice) was caught by a new test and fixed |
| 2.5 Home: use-first, may-waste, to-buy, thrown-away, first-run state (`GET /api/home`) | 24edff0 | pytest 573 passed; web 171 passed; e2e 18 passed (first-run state, worst-case data at 320 and 390 px, waking inside the page); build; light/dark 390/1440 shots of first-run, filled, worst-case, waking and error in `docs/ui-shots/` | `ai-code-auditor` and `reality-checker` not yet run (once at the end); Streamlit's three quick-action cards left out (decision 19); Hindi/Tamil of the new wording unread by a speaker |
| 2.6 I bought: usual foods, amounts, price, another day, new food, repeat last and last week (`GET /api/bought`, `GET /api/bought/food`, `POST /api/bought/repeat`, future-date rule on `POST /api/purchases`) | 3755990 | pytest 589 passed; web 184 passed; e2e 22 passed (two purchases logged and shown on Home; worst-case data at 320 and 390 px; new-food fields); build; light/dark 390/1440 shots of the list, amounts, new food, repeat-week, worst case and waking in `docs/ui-shots/` | bill paste and photo are Phase 3 and not here; amount labels such as "½ litre" stay English in every language, as on the Streamlit page; not tried on a real phone
| 2.7 Pantry: level buttons, thrown away, exact amounts, check everything (`GET /api/pantry`, `POST /api/pantry/check`) | c136ddc | pytest 611 passed; web 195 passed; e2e 25 passed (check everything saves each food once, with a real double tap on one spot; worst-case data at 320 and 390 px); build; light/dark 390/1440 shots of the list, card, queue, first-run, worst case and error in `docs/ui-shots/` | the double-tap test was shown to fail with the guard removed; the exact-amount "too much" sentence is built on the phone from what was typed; not tried on a real phone
| 2.8 Shopping: this week's list, tick off, clear ticked, copy, WhatsApp (`GET /api/shopping`) | 06a4dab | pytest 618 passed; web 207 passed; e2e 28 passed (ticked items clear and survive a reload; the WhatsApp link carries exactly the list on screen; worst-case data at 320 and 390 px); build; light/dark 390/1440 shots in `docs/ui-shots/` | ticks live on this device for the day (decision 32); the page text of Streamlit's copy button is replaced by a Copy list button; not tried on a real phone or in the WhatsApp app
| 2.9 My data: purchases and pantry checks newest first, Change (quantity and price, or left and thrown away), Delete with a 10-second Undo, CSV download and upload with a preview (`GET /api/data/purchases.csv`, `GET /api/data/checks.csv`, `POST /api/data/import`, `POST /api/data/restore`) | 400f1cd | pytest 641 passed, 5 deselected; web 230 passed; e2e 32 passed (a delete comes back with Undo; the same file imported twice adds nothing the second time; worst-case rows at 320 and 390 px: no side scroll, no spill, 44 px targets, the Undo bar on screen); build clean; shots viewed (data, checks, change, undo, files, first run, worst; dark and light; 390 and 1440). Also fixed: `Store.import_purchases` crashed on a CSV with no shelf_life_days column (NaN passed to `int()`); the Streamlit page had the same crash. Skipped: editing foods, blank CSV templates, editing a row's date or unit (see decisions 35 to 38). |
| 5.1 States for every screen that loads data: loading (flat bars), waking up, still asleep, no connection, error (Retry), plus the first-run empty states already built. `e2e/states.ts` is one table that feeds the assertions and the screenshots; the temporary `stub_body` string is gone | 59d6f7f | pytest 641 passed, 5 deselected; web 230 passed; e2e 83 passed (5 screens x 5 states x 320 and 390 px: the heading and navigation stay, the block says what is happening, no side scroll, Retry targets 44 px; Retry on an error loads the screen); 100 state shots viewed in part (home asleep, data offline, pantry loading, bought error, shopping waking; dark and light; 390 and 1440). Not done: "when the data was last good" shows only after a refresh that failed, not on a first load (nothing was ever good); no per-block errors, the screens load one resource each (decisions 43 to 45). |
| Audit fix (ai-code-auditor): CSV download no longer hands a spreadsheet a formula (a food named `=HYPERLINK(...)` is written with a leading quote); found by running it, regression test `test_an_export_never_hands_a_spreadsheet_a_formula` | 04ad377 | pytest 642 passed, 5 deselected |

# Phase 5: design polish (branch feature/forage-polish, cut from main 14dc600 on 17 Dec). Nothing pushed.

| Step | Commit | Evidence |
|---|---|---|
| 1.8 and Phase 2 marked done | 45fcad9 | docs only |
| 2b buttons 10px (DESIGN.md first, then `--radius-button`; inputs stay square, cards 2px) | 156dacc | `shape.test.ts` red then green; contrast test re-run (saffron-text on raised passes in both themes); light/dark 390/1440 shots read |
| 5.2 phone feel | 58c91d6 | `e2e/phone.spec.ts`: iPhone 13 and Pixel 7 profiles x 5 screens (every control 44 px, fields 16 px, no sideways scroll), 320 px x 5 screens, pinch zoom kept. Found and fixed: skip link 40 px, "Files" tab 43 px |
| 5.3 accessibility | 04d2ec6 | axe (wcag2a/aa, 2.1, 2.2 AA, best-practice): 0 violations on 164 scenes (every screen and state, light and dark, 390 and 1440); a probe proved axe fails a nameless button and low contrast. Keyboard-only spec: skip link, every control reachable with a 2px ring and a name, More sheet traps focus and returns it. Found and fixed: My data tabs had no arrow/Home/End keys and no labelled panel. `npm run a11y` runs the sweep (1.2 min) |
| 5.4 reviewers, merged list | 39a1bc1 | see below |
| oddities | a375b97, c54d5f0 | scrollTo cause found (decision 48); Vitest flake not reproduced (decision 49); one Undo-timer test made tolerant after it flaked once under load. That explanation was wrong: the test moved the clock before the delete had answered. Fixed in 34bbc55 (22 Dec) |

**5.4 merged findings (Impeccable detect + emil-design-eng), P0/P1 fixed**
- P1 [Impeccable side-tab] `.notice` had a 3px coloured left stripe: now a sage tint with sage ink. Fixed.
- P1 [Impeccable side-tab] `.undo` bar had a 3px saffron stripe: now a bordered floating bar. Fixed.
- P1 [Emil: pressable must respond] tab-bar and rail items had no `:active` state: added. Fixed.
- P2 [Emil] the More sheet has no exit animation and its backdrop does not fade (it enters in 200ms ease-out and is removed at once). Not changed: occasional use, DESIGN.md asks for quiet motion.
- P2 [Impeccable] the detector ran in regex-only mode on source; the rules that need a rendered page (tiny text, low contrast) were covered by axe instead.

**Worst case (break-ui)**: long names, a 1.27 crore figure, 1,284 items, 60-row lists and empty states were already fixtures (`HOME_WORST`, `BOUGHT_WORST`, `PANTRY_WORST`, `SHOP_WORST`, `DATA_WORST`, empty first-run states); all 240 screenshots re-taken (light/dark, 390/1440, plus Hindi and Tamil) in `docs/ui-shots/` (git-ignored) and the worst-case, normal and state sets read as contact sheets. Nothing broke.

**Final gate on this branch**: `pytest -m "not postgres"` 645 passed; web unit 242 passed; browser tests 107 passed; axe sweep 164 passed; build clean; `npm audit` 0 vulnerabilities.

**reality-checker (17 Dec): NEEDS WORK, B-.** Evidence: the built app in real Chrome (iPhone 13 profile) against the real API on a throwaway store: signed-out screen, sign-in, Home, log Rice, Pantry check Milk Half, Shopping, My data delete then Undo (still right after a reload), the same CSV uploaded twice (second adds nothing), light theme kept across a reload, Hindi saved on the server and applied after clearing the device's copy, sign out. The only console error was the expected 401 from the signed-out `/api/me` probe; no other 4xx or 5xx.
Not verified: a real phone with VoiceOver or TalkBack (axe and a keyboard run are not a screen reader), real Google sign-in, the Vercel deploy of this branch, page-load timing (no Lighthouse run), Hindi and Tamil by a speaker, real PWA icons (placeholders), and the motion on a device.

# Phases 3 and 4: bill reader, account reset and delete (branch feature/forage-bill-reader, cut from feature/forage-polish 4d8b22e on 17 Dec). Nothing pushed.

| Step | Commit | Evidence |
|---|---|---|
| 3.1a reader hardening (`src/ocr.py`): JPEG, PNG or WebP by the bytes; 10 MB, 6000 px a side, 24 MP; scaled to 3000 px before the work; one 90 s deadline for all three Tesseract runs | 771f62f | `tests/test_ocr.py` red then green; pytest 666 passed; web 242 passed; build |
| 3.1b `POST /api/bills/read` and `/api/bills/parse` (`api/bills.py`): base64 in JSON (decision 38), read after sign-in with a byte cap, one reading at a time, 20 an hour per person, nothing written to disk or logged | 793ba09 | `tests/test_api_bills.py` 39 tests red then green, including a planted temp-file write that the no-disk test caught; pytest 705 passed |
| 3.2 and 3.3 bill screen in I bought: photo shrunk to 1800 px JPEG in the browser, preview, Read the bill, wait message; paste text; rows to check and correct; only kept rows saved, once each | 7db6a6c | `e2e/bill.spec.ts` 8 tests (1350 x 1800 JPEG sent for a 3000 x 4000 photo; double tap saves once; half-failed save resends only the missing rows; 4 refusals shown on screen; wait message on screen; 320 px worst case); `billPhoto.test.ts` 3; axe on the photo and review steps, light and dark, 390 and 1440 (172 passed in all); pytest 705, web 246, browser 383 passed; build |
| Merge of feature/forage-polish (the Undo timer fix) | d19cba0 | clean merge |
| Memory of a hostile photo bounded: no WebP at the API, 8 MP for a PNG, one upload per person at a time (decisions 43, 44) | 797e582 | tests red then green in `test_ocr.py` and `test_api_bills.py`; worst-case photos added to `scripts/measure_api.py` |
| A bill can't be read again over rows already saved (decision 45) | a3ce551 | `e2e/bill.spec.ts`, 4 tests red then green |
| 4.1 `Store.reset_user`: purchases, checks and foods of one person, one transaction | 7230768 | SQLite and Postgres (test branch): a failure half way rolls everything back, another person's rows are untouched |
| 4.2 `POST /api/account/reset`, `DELETE /api/account`, typed confirmation checked on the server | 6d25af5 | `tests/test_api_account.py` red then green |
| A session names its account, so an old cookie can't open a later account with the same email (`api/auth.py`, decision 46) | 6d787a4 | failing test first; everyone signs in once after this deploys |
| 4.3 Account screen (More > Account), goodbye screen | 2cc4e0c | `e2e/account.spec.ts` 6 tests; phone, keyboard and axe scenes added |
| 4.4 privacy page covers the web app: Reset, Delete, Vercel and Render | 25815a7 | the owner should read the wording |
| Sign out stays in view in the More sheet at 320 x 568 | 54f9df0 | the shell test that failed after 4.3 passes |
| A deleted account's id is never reused on SQLite (Postgres never did) | 3919b3d | found by running the real app; store and API tests red then green |

**Review of the upload and account code (22 Dec; one Opus sub-agent, xhigh, read-only).** 11 defects, none of which let one person read another's data. All are fixed, each with a test that failed first:

| Defect | Fixed in |
|---|---|
| A signed-out caller could fill the memory with one large body (602 MB) | 3f99bf1 |
| A photo padded with empty segments or scans cost 490 MB or minutes; a damaged one gave a 500; a stalled upload never gave up (4 findings) | 3ab1f15 |
| One crafted line of bill text kept the parser busy for minutes | 5e8c674 |
| Reset from a page left open could clear the kitchen of whoever signed in since; a lost reply hid that an account was gone; a reset of an empty kitchen said nothing useful (3 findings) | 1af1e69 |
| A lost reply saved a bill row twice; a review could disappear half-saved (2 findings) | 04b66db |

Also on 22 Dec: `a0e7c1d` made the no-disk test deterministic (it failed 3 runs in 24), and `9373b63` rounded the corners (decision 51).

**Peak memory (Windows job object, this PC, `python scripts/measure_api.py bills [--route]`), measured again on 22 Dec.** The API process with the reader loaded holds about 128 MB. What one reading adds, through the route:

| Photo | Adds |
|---|---|
| 1800 px JPEG, what the web app sends | 63 MB |
| 12 MP phone JPEG | 96 MB |
| largest plain JPEG (24 MP, 8.4 MB) | 103 MB |
| largest PNG with transparency (8 MP) | 113 MB |
| progressive four-colour JPEG, 24 MP | 211 MB |
| the 8 MP PNG padded to 10 MB | 248 MB |
| worst accepted: the four-colour JPEG padded to 10 MB | 255 MB |
| 24 MP PNG | refused (413), 6 MB |
| JPEG made of empty segments | refused (422), 69 MB |

So the worst case is about 383 MB of Render's 512 MB. The "about 230 MB" written here on 17 Dec was wrong: it covered plain JPEGs only. Before 797e582, a 24 MP WebP added 439 MB and a 200-byte WebP took 1.1 GB just to open.

**3.2 and 3.3 UI pass (break-ui, mobile-native, screenshots `bill-*` in `docs/ui-shots/`, light and dark, 390 and 1440)**: found and fixed: a refusal and the wait message were below the photo or under the tab bar on a phone; the rows started off screen after a reading; the raw "Choose File / No file chosen" control (also on My data's Files tab). Held up: a 79-character food name, 10,000 pieces and Rs 99,99,999 at 320 px; an empty food and an empty price; a 200-character unbroken skipped line.

**Final gate on 04b66db (22 Dec)**: `pytest -m "not postgres"` 780 passed; web unit 257; browser 139; axe 192 scenes, 0 violations; build clean; `npm audit` 0. `pip-audit -r requirements-api.txt` 1: Pillow 13.0.0, CVE-2026-137940 (ImageMath on TIFF), no fix released; the API opens JPEG and PNG only. The Streamlit `requirements.txt` stays on Pillow 12.3.0 with 12 known advisories (Streamlit needs Pillow below 13; not audited again after the review fixes). ai-code-auditor over the review fixes: nothing found. The Postgres tests (7, Neon test branch) ran on 3919b3d, and `src/store.py` has not changed since.

**reality-checker (22 Dec): NEEDS WORK, B.** The code is ready to push and review; the deployed app is unproven. Evidence: the built app in real Chrome against the real API on a throwaway store, 15 of 15 checks. A bill photo read, corrected and saved; a row whose reply was dropped sent again and found once in the database; reset; delete; the cookie from before the delete refused; a second person's rows the same before and after. Bill and account screenshots at 390 and 1280 px, light and dark.

Not verified:
- After the deploy, check first: does Vercel forward a DELETE body? Send one with a wrong email: 400 `confirm_email` is right, 422 means the body was lost. Then upload a large photo through Vercel, and read the peak memory on Render.
- A real phone and a screen reader; real Google sign-in; Hindi and Tamil by a speaker; the privacy page wording by the owner.

Known limits:
- A row can still be saved twice after a lost reply: from the single-food form; from a bill if the API restarts between the two sends (decision 49), or if the person cancels and reads the bill again; and when the database saves a row but its answer to the API is lost, because the store then tries again.
- The memory figures are for one photo at a time. Uploads arriving from other people at the same moment add to them.
- `crypto.randomUUID` needs HTTPS or localhost, so the bill rows can't be tested on a phone over `http://<this PC's address>`.
- A grainy photo can be read upside down; the person sees the rows before saving.
- Someone still signed in to the Streamlit app after deleting their account on the web gets a new, empty account there.
- No rate limit on the account routes.

## Evidence (RED then GREEN per step)

| Step | RED | GREEN | Whole suite after |
|---|---|---|---|
| 0.2 | characterisation values pinned from the old view code; `ModuleNotFoundError: home` | tests/test_home.py 3 passed | 487 passed, 4 deselected |
| 0.4 | (guard test; positive control on `ui.kitchen` proves the block works) | 2 passed | in the 487 above |
| 1.1 | `ModuleNotFoundError: api` | tests/test_api_app.py 14 passed | 505 passed, 1 failed: my 0.1 s health stopwatch (0.27 s on a busy machine). Replaced by "health answers with the database unreachable" |
| 1.2 | 3 failed (files missing) | tests/test_api_image.py 3 passed | (in the 1.2 run above) |
| 1.3 | `ModuleNotFoundError: api.db` | tests/test_api_db.py 2 passed | see 1.4 |
| 1.4 | 11 errors, 2 failed: `app.state` has no `oauth` | tests/test_api_auth.py 13 passed | 1.2 to 1.4: 521 passed, 0 failed |
| 1.5 | 9 failed: no `find_user_id`, no 503, no 403s, no headers | tests/test_api_guard.py + store test: 13 passed. Then RED/GREEN for the connect timeout (the outage test took 263 s without it, 4 s with it) | see 1.6 |
| 1.5 | Postgres (Neon **test** branch) | `pytest tests/test_store.py -m postgres`: 5 passed, incl. `find_user_id`. First connection took 403 s (did not happen again, see the Neon probe below), later setups about 16 s | |
| 1.6 | 1 failed, 14 errors: routes missing | tests/test_api_isolation.py 16 passed. Mutation check: `delete_purchase` without the user filter makes exactly the 2 relevant isolation tests fail | 1.5 to 1.6: 551 passed, 0 failed |
| audit | sqlite `DATABASE_URL` accepted when deployed: no failure | settings refuses it: test passes | final run below |

## 1.7 local measurement (`python scripts/measure_api.py [--cpu 0.1]`, 15 Dec)

Indicative only: this PC's cores are not Render's, and Windows' peak working set is close to, not equal to, the
memory Render reports. The cap is a Windows Job Object hard cap; `cores_used` shows what each process really got.

| | Full speed, run 2 | 0.1 CPU, run 1 | 0.1 CPU, run 2 |
|---|---|---|---|
| Start until `/api/health` answers | 5.9 s | 40.8 s | 39.0 s |
| First signed-in `/api/me` (first DB query, local SQLite) | 0.01 s | 0.01 s | 0.10 s |
| Save one purchase / list purchases | 0.08 / 0.11 s | 0.52 / 0.02 s | 0.04 / 0.58 s |
| API peak memory | 128 MB | 128 MB | 128 MB |
| CPU share the API really got | - | 0.089 cores | 0.100 cores |
| Import scikit-learn + Pillow (later phases) | 6.6 s | 22.5 s | 62.7 s |
| OCR, 4 bill fixtures | 1.1 to 1.6 s each | 10.7 to 18.4 s each | 19.6 to 30.6 s each |
| Waste-risk models trained on 400 rows | 3.0 s | 14.2 s | 36.9 s |
| Heavy-work process peak memory (Tesseract not counted) | 176 MB | 176 MB | 176 MB |

Full-speed run 1 (first start, files not yet virus-scanned): health 18.5 s, sklearn import 27.0 s.

## 15 Dec follow-up: Neon, start-up time, keep-alive

**Neon probe** (test branch, from this PC, read-only: connect and `SELECT 1`, five tries, 10 s timeout):

| Check | Result |
|---|---|
| Host | pooled (`-pooler`), `us-east-2` (Ohio), port 5432, `sslmode=require`, `channel_binding=require`: correct for psycopg |
| DNS | 0.09 s first lookup, then cached; 3 IPv4 addresses, no IPv6 record, so IPv6 cannot be what hangs |
| TCP connect (IPv4) | 0.23 to 0.25 s |
| Connect + `SELECT 1` | 2.84, 2.13, 2.14, 2.02, 2.17 s; the same with `gssencmode=disable`, with IPv4 forced through `hostaddr`, and with both |
| Round trip on an open connection | median 232 ms, max 464 ms |

What is slow: distance. A new connection is about nine round trips (TCP, TLS, SCRAM with channel binding,
start-up, the query) at about 235 ms each, so about 2.1 s. The 16 s test setups are `create_tables` checking
the catalog, about 60 round trips. The single 403 s did not happen again. The likeliest cause is a one-off stall
(Neon waking the compute, or the network) that nothing timed out: the test fixture's engine has no
`connect_timeout`, so libpq waits as long as it takes. The API's engine gives up after 10 s (1.5). Unproven, as
it did not repeat. Next to the database (Render in Ohio) each round trip should be about a millisecond.

**Start-up at 0.1 CPU** (`python -X importtime`, under the same cap): importing the API took 37.5 s.

| Package | Time | Needed when |
|---|---|---|
| pandas (through `src/store.py`) | 14.5 s | every data request |
| FastAPI | 9.0 s | always |
| Authlib (`api/auth.py`) | 7.6 s | only the sign-in routes |
| SQLAlchemy | 5.3 s | every data request |

scikit-learn, Pillow and SciPy were already not loaded at start-up. Bytecode is already compiled in the image
(`compileall` for `src/` and `api/`; pip compiles the libraries) and uvicorn already runs one worker. Change:
Authlib is now loaded on the first sign-in (DECISIONS 34). RED: the new start-up test printed `['authlib']`.
GREEN: `[]`; the API tests pass (62).

Before and after, 0.1 CPU, `scripts/measure_api.py --cpu 0.1 --runs 2`:

| | Before, run 1 | Before, run 2 | After, run 1 | After, run 2 |
|---|---|---|---|---|
| Start until `/api/health` answers | 40.8 s | 39.0 s | 40.6 s | 42.0 s |
| CPU share the API really got | 0.089 | 0.100 | 0.077 | 0.081 |
| CPU time spent starting (time x share) | 3.6 core-s | 3.9 core-s | 3.1 core-s | 3.4 core-s |
| API peak memory | 128 MB | 128 MB | 120 MB | 120 MB |

The wall-clock times hide the change: the "after" runs got less CPU (the PC was busier). A paired test
settles it: start-up (import and `create_app`) with Authlib loaded lazily or eagerly, alternated under the same
cap: six pairs run, five captured (the first one's output was cut off). Lazy was faster in all five: 31.4/34.5, 21.4/45.1, 33.0/40.4, 29.7/36.2, 27.4/33.2 s, a median
saving of 6.5 s (mean 28.6 s against 37.9 s). The rest is pandas, FastAPI and SQLAlchemy, which every data request
needs. Render runs Linux without this PC's antivirus scan of each file, so its times will differ; only Render's numbers decide.

Keep-alive: docs/DEPLOY_API.md section 7. Waking-up rule: docs/BUILD_PLAN.md, before phase 0.
