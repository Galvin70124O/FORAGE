# FORAGE rebuild: build plan

Every step is one small, verified commit: write the test first, make it pass, run the full suite
(`pytest -m "not postgres"`, plus `pytest -m postgres` against the Neon **test** branch for store steps), show
the diff, and wait for the owner's OK before committing. Nothing is pushed or deployed without an OK.
Work happens on branch `feature/forage-rebuild`. `main` and the live Streamlit app stay untouched until phase 8.

**Model per phase:** **Opus xhigh** for security, data and architecture work: auth, isolation, account
actions, deploy and cutover, break-testing review. **Sonnet medium** for screens built to an agreed design and
contract. A step marked "Sonnet high" has a fiddly part worth more effort.

Legend: **Test** is the check that proves the step. "e2e" means Playwright against the local stack
(API on SQLite in local single-user mode, plus `vite preview`).

**Front-end rule, every screen: never a blank screen while the API wakes.** The free API sleeps when idle and
takes a minute or more to wake. When a request has had no answer for **3 s**, the place where its content goes
shows a "Waking up" state: words that say what is happening and that nothing is wrong, never a blank area or a
spinner alone. The state gives way to the content when the answer comes, and to an error with Retry if the
request fails or passes Vercel's 120 s limit (504). While Render wakes it may answer with its own HTML loading
page, so a reply that is not the API's JSON counts as waking up, not as a broken app. Step 2.2 builds this
and tests it.

## Phase 0. Lift logic out of Streamlit (Opus xhigh)

| # | Step | Test |
| --- | --- | --- |
| 0.1 | Move `fmt_qty`, `fmt_date` from `ui/components.py` to `src/formatting.py`; `ui/components.py` re-exports them | Existing tests green; new `tests/test_formatting.py` covers the moved functions |
| 0.2 | Move the Home figures (`month_rate`, deltas, use-first, expiring) from `services/overview.py` and `services/pantry_view.py` into `src/home.py`. The services call it | `tests/test_home.py`: the same figures as today for a fixed purchases and checks fixture (snapshot of today's output taken before the move) |
| 0.3 | Move `gate()` rules from `services/personal.py` into `src/gates.py` | Unit tests for each gate's unlock threshold |
| 0.4 | `grep -n "import streamlit" src/` returns nothing; Streamlit app clicked through on demo data | A test that imports every `src` module with `streamlit` blocked in `sys.modules` |

## Phase 1. API skeleton, auth and isolation (Opus xhigh)

| # | Step | Test |
| --- | --- | --- |
| 1.1 | `api/main.py`: FastAPI app, `/api/health`, start-up check of required env vars, lazy heavy imports, `requirements-api.txt` | `GET /api/health` 200 in under 100 ms in TestClient; start-up with a missing var exits with its name and no value |
| 1.2 | `Dockerfile` (python:3.12-slim + tesseract), Render service created by hand (docs/DEPLOY_API.md); build locally if Docker is available, else on Render's free plan in a throwaway service | Image builds; container answers `/api/health`; `tesseract --version` inside |
| 1.3 | Engine and `Store` dependency, `get_db()`; SQLite for tests and local, Neon URL in prod | Route test hits SQLite; `pytest -m postgres` against the Neon test branch |
| 1.4 | Google login with Authlib (`/login`, `/callback`, `/logout`, `/me`), signed session cookie, allowlist on every request | Mocked OIDC: allowed email gets a cookie and `/me` 200; non-allowlisted gets 403 page; unverified email refused; tampered cookie gives 401; removing an email from `ALLOWED_EMAILS` gives 401 on the next request |
| 1.5 | New read-only `Store.find_user_id(email)`; `current_user()` dependency built on it; CSRF header and content-type rule; CORS to `PUBLIC_ORIGIN` only; `Cache-Control: no-store, private` on every `/api/*` response | `find_user_id` never inserts (row count unchanged for an unknown email); POST without `X-Forage` gives 403; with a wrong Origin gives 403; GET works without the header; every route's response carries `no-store` |
| 1.6 | **Isolation suite**: two users, every route that takes an id | For each route, user B using user A's ids gets 404 and A's rows are unchanged. The suite fails if a new route is added without an isolation case (route list read from the app) |
| 1.7 | Deploy the skeleton to Render free + `web/` placeholder on Vercel with the `/api` rewrite; **measure** cold start, import time, OCR time on the 4 fixtures, classifier fit on 400 rows, peak RAM | Numbers written into ARCHITECTURE §1. **Stop and review with the owner if a cold request exceeds 90 s or RAM exceeds 400 MB** |
| 1.8 | Login end to end on the deployed pair, with a test Google account on the allowlist | Manual: sign in on a phone (Safari and Chrome), cookie is on the Vercel domain, `/api/me` works, logout clears it. **Also from the installed app on a real iPhone** (Add to Home Screen): sign-in lands back in the app, signed in, with no loop. If it fails, stop and pick a fix before phase 2 |

## Phase 2. Front-end shell and Kitchen core screens (Sonnet medium; 2.1 to 2.3 Sonnet high)

| # | Step | Test |
| --- | --- | --- |
| 2.1 | `web/` Vite + React + TS; design tokens from DESIGN.md as CSS variables; Fraunces + Manrope self-hosted; generated API types | Contrast test (port of `tests/test_theme.py` AA checks) runs over the token file in both themes |
| 2.2 | App shell: bottom tab bar (phone), left rail (desktop), More sheet, "Waking up" state, sign-in screen, not-allowed screen | e2e: API down, or answering with an HTML page, shows "Waking up" after 3 s, then recovers when it comes back; no layout shift |
| 2.3 | PWA: manifest, icons, service worker caching the shell only (no API responses) | Lighthouse "installable"; offline reload shows the shell and an honest "no connection" message, never stale data |
| 2.4 | Language: EN/HI/TA from `src/i18n.py` exported to JSON at build; choice saved with `PUT /api/settings/lang` | Unit: every key exists in all three; e2e: switch to Tamil, reload, still Tamil |
| 2.5 | Home: use-first, may-waste, to-buy count, thrown-away this month (API `GET /api/home`) | API test: figures equal `src/home.py` for the fixture; e2e: empty account shows the first-run state |
| 2.6 | I bought: food tiles, search, everyday amounts, repeat last purchase and last week, date, save | API tests for validation (quantity > 0, price ≥ 0, date not in future); e2e: log 2 items, they show on Home |
| 2.7 | Pantry check: four level buttons, "thrown any away", check-everything queue | Regression from today: two fast taps save exactly one check; queue advances by one |
| 2.8 | Shopping list: items, tick boxes, copy text, WhatsApp share link | e2e: ticked items clear; share link text matches the list |
| 2.9 | My data: lists, edit, delete with 10 s Undo, CSV export and import (skip duplicates) | API: restore puts back exactly the deleted rows; import twice adds nothing the second time |

## Phase 3. Bill reader (Opus xhigh for 3.1; Sonnet medium for 3.2 and 3.3)

| # | Step | Test |
| --- | --- | --- |
| 3.1 | `POST /api/bills/read` and `/api/bills/parse`; size and type checks, semaphore, timeout, rate limit; measure Vercel's body limit with a 5 MB upload | Fixtures in `tests/fixtures/bills` give the same text as `tests/test_ocr.py`; 11 MB gives 413; non-image gives 415; nothing written to disk or logs |
| 3.2 | Camera/upload screen: in-browser downscale to 1800 px, preview, "Read the bill", progress | e2e with a fixture file: rows appear for review |
| 3.3 | Review rows, edit, save through the purchases route | e2e: saved rows show in My data exactly once |

## Phase 4. Account actions (Opus xhigh)

| # | Step | Test |
| --- | --- | --- |
| 4.1 | `Store.reset_user(user_id)`: deletes this user's purchases, pantry checks and foods (settings per the open question), keeps the `users` row, one transaction | SQLite and Postgres: A's kitchen rows gone, A can still sign in, **B's rows untouched**, counts returned |
| 4.2 | `POST /api/account/reset` with typed confirmation ("reset"), and `DELETE /api/account` with the typed email; delete clears the cookie | API: wrong confirmation gives 400 and nothing deleted; after delete, the old cookie gets 401 and no user row is recreated |
| 4.3 | Account screen in More: Reset my account, Delete my account and data, each naming exactly what goes | e2e: reset leaves an empty Home and the same login; delete ends on the goodbye screen |
| 4.4 | Privacy page text updated for the new app (what Reset and Delete remove) | Copy review by owner |

## Phase 5. Design polish (Sonnet high; review pass Opus high)

| # | Step | Test |
| --- | --- | --- |
| 5.1 | Every block's empty, loading, error and zero states (DESIGN.md §9) | e2e screenshot set: each state rendered, light and dark, 390 and 1440 |
| 5.2 | Phone feel: safe areas, no input zoom, tap highlight, `100dvh`, 44 px targets (mobile-native skill) | Playwright on iPhone and Pixel profiles; no horizontal scroll at 320 px |
| 5.3 | Accessibility pass (design:accessibility-review) | axe has 0 serious issues; keyboard-only run through every screen |
| 5.4 | Reviewers: impeccable + emil-design-eng; merge findings into one list and fix P0/P1 | Before/after screenshots |

## Phase 6. Read-only Insights pages (Sonnet medium)

| # | Step | Test |
| --- | --- | --- |
| 6.1 | Build script exports chosen precomputed results (`data/public/*`, demo artefacts) to static JSON in `web/public/insights/` | Exported numbers equal the Streamlit page's numbers for the same source |
| 6.2 | Two or three pages (which ones: owner picks after phase 5), plus a link to the full Streamlit Insights app | e2e: pages render from JSON with the API down |

## Phase 7. Break-testing (Opus xhigh review; Sonnet medium to run)

| # | Step | Test |
| --- | --- | --- |
| 7.1 | break-ui on every screen: long food names, Tamil text, 0 and 10,000 items, huge prices, missing fields | Findings list, all P0/P1 fixed |
| 7.2 | Security: ai-code-auditor + security-review on `api/`; try IDOR, CSRF, oversized and malformed uploads, cookie tampering | Each attack has a test that now fails safely |
| 7.3 | Cold-start and slow-network runs on the deployed pair (Render asleep, 3G throttling) | Every screen shows a state within 1 s; no spinner without words; no lost write |
| 7.4 | reality-checker pass with evidence | Verdict READY, or the list of what is not |

## Phase 8. Cutover (Opus xhigh; every action needs the owner's OK)

| # | Step | Test |
| --- | --- | --- |
| 8.1 | Parallel run, at least one week, both apps on the same Neon tables | No isolation or data errors in Render logs; owner's checklist |
| 8.2 | Streamlit commit: default to Insights, Kitchen pages link to the new app; README links | Streamlit tests green; both URLs work |
| 8.3 | Rollback drill: revert 8.2 locally, confirm the old Kitchen works against the same data | Done once before 8.2 goes live |
| 8.4 | After a month without rollback, remove Kitchen pages from Streamlit | Suite green, Insights unaffected |
