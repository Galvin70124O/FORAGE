# FORAGE rebuild: architecture

Status: proposed, 14 Dec 2026. Needs the owner's OK before any code is written.
Scope: the Kitchen app (Home, I bought, Pantry check, Shopping list, My data, bill reader, account actions)
as an installable phone-first web app. Insights stays on Streamlit (see DECISIONS.md).

## 1. Requirements and constraints

- **Users:** a handful of allowlisted people, each logging a few purchases a day and a pantry check once a
  week, mostly on a phone. Peak load is a few requests a second at most.
- **Must keep:** the `src/` logic and its 484 tests, the Neon schema and data as they are, allowlist-only
  Google sign-in, per-user isolation, English, Hindi and Tamil labels (`src/i18n.py`).
- **Budget:** free tiers. Measured on the official docs on 14 Dec 2026:

| Service | Free-tier facts | What it means for FORAGE |
| --- | --- | --- |
| Render web service (Docker) | 0.1 CPU, 512 MB RAM. Spins down after 15 min with no inbound traffic and takes **about 1 min** to wake. Ephemeral disk. Can restart at any time. 750 instance hours a month per workspace. No background workers, cron jobs, one-off jobs or persistent disk. ([render.com/docs/free](https://render.com/docs/free), [compute plans](https://render.com/docs/compute-plans)) | The first request after a quiet spell waits about a minute plus our own import time. In-memory caches vanish on spin-down. No job queue, so anything slow runs in the request process. One always-on service uses 720 to 744 of the 750 hours, so a keep-alive pinger is possible for one service only. |
| Vercel Hobby | 100 GB transfer, 1 M function invocations, 4 active-CPU hours a month. Proxied (rewrite) requests time out after **120 s**. Hobby is for **personal or non-commercial use** only. Exceeding a limit pauses the project for up to 30 days. ([plans/hobby](https://vercel.com/docs/plans/hobby), [limits](https://vercel.com/docs/limits), [terms §4](https://vercel.com/legal/terms)) | A static front end costs only bandwidth. The API proxy must answer within 120 s, cold start included. A college project fits "non-commercial". |
| Neon (existing) | Unchanged; already used by the Streamlit app. | Same tables, same `Store` code, so both apps can run side by side during the move. |

**Measured on this machine** (12 logical CPUs, Windows, 14 Dec):

| Step | Peak memory | Time here |
| --- | --- | --- |
| Import pandas, SQLAlchemy and the Kitchen modules | 100 MB | 3.4 s |
| Add scikit-learn, scipy, `waste_risk` | 177 MB | +6.5 s |
| OCR of one fixture bill (Tesseract child process not counted) | 196 MB | 1.3 to 1.7 s |
| Waste-risk classifier fit, 400 rows (one household's year) | 196 MB | 2.6 s |
| Classifier fit, full 7,300-row demo | 211 MB | 4.2 s |

Memory fits 512 MB with room for the web server and Tesseract. **Speed is the risk:** at 0.1 CPU these
times could be roughly 10 to 30 times longer. That is an estimate. It was not measured, because Docker
is not installed here. BUILD_PLAN step 1.7 measures it on Render itself before any screen is built.

## 2. High-level design

```
 Phone / desktop browser (installed PWA)
        │  https://<app>.vercel.app   (one origin: the page, the API and the cookie)
        ▼
 Vercel CDN ── static files: web/dist (HTML, JS, CSS, fonts, icons, service worker)
        │  rewrite /api/*  →  https://<api>.onrender.com/api/*      (120 s proxy timeout)
        ▼
 Render web service: Docker (python:3.12-slim + tesseract-ocr), uvicorn + FastAPI, 1 worker
        │  api/  ─ auth, routes, pydantic schemas, small in-process caches
        │  src/  ─ store, pantry, kitchen, recommendations, waste, waste_risk, ocr, i18n (unchanged)
        ▼
 Neon Postgres (existing tables: users, foods, purchases, pantry_checks, settings)

 Streamlit Community Cloud (existing app.py): Insights mode, linked from the new app's More tab
```

## 3. Stack choice

### 3.1 Front end

| | **A. Vite + React + TypeScript, static SPA** (recommended) | B. Next.js (App Router) on Vercel |
| --- | --- | --- |
| Hosting cost | Static files on the CDN: only transfer counts. | Server components and route handlers spend Hobby's 4 active-CPU hours and function invocations. |
| Fit | The API already lives on Render; a second server layer would duplicate it. | Strong when the server renders data; here every byte of data comes from the Python API. |
| PWA | `vite-plugin-pwa` (Workbox) gives the manifest and a cached shell in a few lines. | Possible, with more setup around the router and server rendering. |
| Complexity | One build output, one routing model (React Router). | Server and client components, caching rules, middleware. |
| Risk | No SEO, but the app sits behind a login. | More moving parts to debug on a free tier. |

**Recommendation: A.** Data fetching with TanStack Query, which gives retry, "waking up" states and
refetch after writes. Charts are small hand-written SVG components, following DESIGN.md: two or three chart
types do not justify a chart library. Icons are Lucide (ISC licence), tree-shaken.

### 3.2 API framework

| | **A. FastAPI** (recommended) | B. Flask |
| --- | --- | --- |
| Validation at the trust boundary | pydantic models on every request and response, enforced by the framework | Hand-written, or extra libraries |
| Types shared with the front end | OpenAPI schema generated, so TypeScript types come from it (`openapi-typescript`) | Manual |
| Auth | Authlib's Starlette client, plus Starlette's signed session middleware | Authlib's Flask client |
| Sync pandas code | Plain `def` routes run in a thread pool, so `src/` stays synchronous | Sync by nature |
| Familiarity | New to the project, with a `fastapi-review` skill available | The owner has written Flask before |

**Recommendation: A.** Schema validation and generated types remove a whole class of bugs between two
codebases. One uvicorn worker, because RAM is 512 MB and the work is CPU-bound.

## 4. How `src/` is called

- `api/` imports `src/` modules directly; `src/` stays free of web frameworks.
- **Lift, don't fork.** The parts of `services/` that hold logic move into `src/` before the API uses them,
  with their tests, and the Streamlit services call the lifted versions. Both apps then run one copy of the
  code during the transition:
  - Home figures in `services/pantry_view.py` and `services/overview.py` (`month_rate`, the deltas and
    the "use first" list) become a new `src/home.py`;
  - `ui.components.fmt_qty` and `fmt_date`, which services import, become `src/formatting.py`;
  - the gating in `services/personal.py` (`gate`, which unlocks a feature after enough checks) becomes
    `src/gates.py`.
- Each route has one job: validate input (pydantic), take `user_id` from the session, call one `src`
  function or `Store` method, and return a pydantic model. No SQL in `api/`; `store.py` stays the only
  module that reads or writes personal data.

Planned routes (v1):

| Route | Calls |
| --- | --- |
| `GET /api/health` | nothing heavy (used for warm-up) |
| `GET /api/auth/login`, `GET /api/auth/callback`, `POST /api/auth/logout`, `GET /api/me` | Authlib, `identity.access`, `Store.user_id_for` |
| `GET /api/home` | `pantry`, `kitchen`, `waste`, new `src/home.py` |
| `GET/POST /api/purchases`, `PATCH/DELETE /api/purchases/{id}`, `POST /api/purchases/restore` | `Store.add_purchase`, `update_purchase`, `delete_rows`, `restore` |
| same for `/api/checks` | `Store.add_check` and the rest |
| `GET /api/foods`, `PATCH /api/foods/{id}` | `Store.foods`, `update_food` |
| `GET /api/shopping` | `recommendations` / `kitchen` shopping list |
| `POST /api/bills/read` (image) and `POST /api/bills/parse` (text) | `ocr.read_bill_image`, `pantry.parse_bill` |
| `GET /api/export/{kind}.csv`, `POST /api/import/{kind}` | `Store.purchases`, `import_purchases` and the rest |
| `GET /api/risk` | `waste_risk` (see §7) |
| `POST /api/account/reset`, `DELETE /api/account` | new `Store.reset_user`, existing `Store.delete_user` |
| `GET/PUT /api/settings/{key}` | `Store.get_setting` / `set_setting` (language, onboarding) |

## 5. Auth and sessions

```
browser ─GET /api/auth/login──────────▶ API: Authlib makes state+nonce (stored in the session cookie)
        ◀─302 accounts.google.com────── redirect_uri = https://<app>.vercel.app/api/auth/callback
Google  ─302 /api/auth/callback?code─▶ (through the Vercel rewrite) API exchanges the code, verifies the ID token
                                        (issuer, audience, expiry, nonce, email_verified)
                                        identity.access(email) → allowed / not_allowed
                                        if allowed: user_id = Store.user_id_for(email, name)
        ◀─302 /  + Set-Cookie: forage_session (signed, HttpOnly, Secure, SameSite=Lax, Path=/, 30 days)
```

- **One origin.** The page and `/api/*` are both served from the Vercel domain through a rewrite, so the
  session cookie is first-party. A front end on `vercel.app` calling `onrender.com` directly would rely
  on third-party cookies, which Safari blocks. Calls made straight to `onrender.com` carry no cookie and
  get 401.
- **Session content:** account id, email and name, signed with `SESSION_SECRET` (Starlette `SessionMiddleware`,
  itsdangerous, which adds the signing time and enforces the 30 days). This is stateless, so no new table is needed and Neon stays as it is.
- **user_id is never taken from the client.** Every protected route depends on `current_user()`. It reads
  the signed cookie, checks `ALLOWED_EMAILS` on every request (so removing someone takes effect at once),
  and maps the email to `user_id` through a new **read-only** `Store.find_user_id(email)` (not cached for
  now: DECISIONS 25). `Store.user_id_for` creates the user row when the
  email is new, so only the login callback calls it. Using it on every request would recreate a deleted account.
- **No caching of personal responses:** every `/api/*` response sends `Cache-Control: no-store, private`, so
  Vercel's CDN, which can cache rewrites, never serves one person's data to another. A test asserts it on
  every route.
- **Installed iPhone app (biggest unknown):** on iOS, an installed PWA has its own cookie store, and the
  Google sign-in page opens outside the app's scope. The cookie may land in Safari instead of the app and
  cause a sign-in loop. Step 1.8 tests this on a real iPhone before any screen is built. The fallback is to
  open the login in the app's own window and confirm with `/api/me` afterwards.
  No route accepts a `user_id` in its path, query or body. Tests prove that user A's ids give 404 to user B.
- **CSRF:** SameSite=Lax cookie, plus every state-changing route requires the header
  `X-Forage: 1` and `Content-Type: application/json` (or multipart for images). A cross-site form cannot
  set either without a CORS preflight, which the API refuses. The OAuth `state` parameter guards the
  login itself.
- **Delete-account ends the session:** the cookie is cleared, and `current_user` refuses an email whose
  user row no longer exists. It does not silently recreate the account (today's `ACCOUNT_DELETED` rule).
  The id in the cookie must also match the account's, so a copy from before the delete stays dead after
  the person signs up again.
- **Local development:** with no Google variables set, the API runs as the existing local single user
  (`identity` already does this) on SQLite, so the screens can be built without Google.
- **Limits:** `bills/read` allows 20 readings an hour per person, counted in memory (`api/bills.py`). The
  account routes have no rate limit: they need a typed confirmation and only touch the person's own rows.
  Every request body has a size cap (`api/limits.py`, DECISIONS 48).

## 6. Caching (replaces the 25 `st.cache_*` wrappers and the 60 s read cache)

| Today | New |
| --- | --- |
| About 20 wrappers in `services/data.py` for demo, M5, Instacart, backtests and FP-growth (Insights) | **Not needed in the API.** Insights stays on Streamlit with its caches. Later read-only Insights pages read the precomputed files (`data/public/*`, `data/precomputed/demo_results.pkl`) exported to static JSON at build time and served by Vercel's CDN. |
| `_store()` `st.cache_resource` | One SQLAlchemy engine per process (`pool_pre_ping`, `pool_recycle=300`, `pool_size=2`), created at start-up. |
| `personal.py` `st.cache_data(ttl=60)` per user | **No server read cache in v1.** Each read is one indexed query by `user_id` for a few hundred rows. If measurement shows it is slow, add a dict keyed by `(user_id, version)`, where `version` is bumped by every write route. A TTL guess would show stale data after a save. |
| `personal_classifier` `cache_resource(max_entries=16, ttl=3600)` | In-process LRU of 16 entries keyed by `(user_id, data fingerprint)`, where the fingerprint is the row counts and the newest `created_at`. Lost on spin-down, then rebuilt on demand. |
| Screen state, toasts, undo (session state) | Client state. TanStack Query caches reads in the browser and refetches after each write. The undo buffer for deleted rows lives in the client for 10 s and calls `POST /restore`. |

## 7. Long-running work

- **Backtests, FP-growth, M5 and the full demo models are not in the API.** They stay on Streamlit. Later
  read-only pages use precomputed results only. Nothing heavy runs on Render's 0.1 CPU because of them.
- **The personal waste-risk classifier** (2.6 s here, estimated 25 to 80 s on Render) is the one heavy
  job left. Home never waits for it. `GET /api/risk` returns the cached result, or `202 {status:"training"}`
  and starts one fit in a single-thread `ThreadPoolExecutor` (at most one fit at a time, to protect RAM).
  The client polls every 5 s and shows the risk block as loading. If the result is under 30 rows it keeps
  today's "not enough data yet" message.
- **Import time:** `main.py` imports only FastAPI, SQLAlchemy and the store at start-up. pandas, scikit-learn
  and the OCR module are imported inside the routes that need them (the pattern `services/data.py` already
  uses), so `/api/health` answers as soon as the container is up.
- **Cold start, the user-facing part:** the shell (cached by the service worker) loads at once and calls
  `/api/health`. While that fails or returns non-JSON (Render's wake page) or 502/503, the screen shows
  "Waking up the kitchen…" in place and retries with backoff for up to 90 s. An optional keep-alive ping
  every 14 min (an external free uptime monitor) removes most cold starts, at the cost of almost all 750
  free hours. That is an owner decision; see OPEN_QUESTIONS.

## 8. OCR

- **Image:** `python:3.12-slim` plus `apt-get install tesseract-ocr tesseract-ocr-eng` (the same packages
  as `packages.txt`). `ocr.tesseract_command()` finds it on PATH.
- **Client side first:** the camera or upload screen downsizes the photo in the browser to 1800 px on the long
  side (`ocr.TARGET_SIDE`), as JPEG at about 0.85 quality, which is usually under 600 KB. It converts HEIC
  where the browser can, so uploads stay small and the 0.1 CPU does less work. Vercel's request-body limit
  for external rewrites is not stated in the docs I read; step 3.1 measures it with a 5 MB upload.
- **Server:** `POST /api/bills/read` checks the type and size (`ocr.MAX_BYTES`, `MAX_SIDE`), runs
  `read_bill_image` in the thread pool behind a semaphore of 1, and returns `{text, confidence, warnings,
  rows}`, where `rows` comes from `pantry.parse_bill`. Nothing is stored or logged. Rows are saved only after
  the person reviews them, through the normal purchases route.
- **Time budget:** `ocr.TIMEOUT_S = 60`, plus about 60 s of Render wake time, can exceed Vercel's 120 s.
  The bill screen therefore calls `/api/health` when it opens, so the service is awake before the photo is
  taken. If a read still times out, the screen says so and keeps the photo for one retry.

## 9. Repo layout: monorepo (this repository)

```
api/                 FastAPI app: main.py, auth.py, deps.py (current_user), routes/*.py, schemas.py
  tests/             API tests: auth, isolation, every route (TestClient + SQLite; Postgres marker reused)
web/                 Vite + React + TS: src/screens, src/components, src/api (generated types), public/
  vercel.json        rewrites /api/* to Render; SPA fallback to index.html
src/                 unchanged logic, plus lifted home.py, formatting.py, gates.py
app.py, views/, ui/, services/   Streamlit (Insights; Kitchen until cutover)
Dockerfile           API image (copies src/, api/, data/templates only)
docs/DEPLOY_API.md   creating the Render service by hand: region, free plan, health check, env var names
tests/               existing 484 tests, kept green throughout
```

One repo keeps `src/` shared without packaging it. Render builds from `Dockerfile` and Vercel builds from
`web/`. Each ignores the other's folder through the build settings, so a docs change triggers neither.

## 10. Secrets (names only)

| Where | Names |
| --- | --- |
| Render (environment) | `DATABASE_URL` (Neon pooled URL, today's `[connections.sql] url`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `ALLOWED_EMAILS`, `PUBLIC_ORIGIN` (the Vercel URL, used for the redirect URI and the Origin check; no CORS, see DECISIONS 23) |
| Vercel | none. `vercel.json` holds the public Render URL, which is not a secret |
| Streamlit Cloud | unchanged: `ALLOWED_EMAILS`, `[auth]`, `[auth.google]`, `[connections.sql]` |
| Local | `api/.env` (git-ignored by the existing `.env` rule) and `.streamlit/secrets.toml`. Tests use only `FORAGE_TEST_DATABASE_URL`, which must be on this PC |

The API checks the required variables at start-up and exits with a message naming the missing ones, never
their values. Logs never print URLs, tokens or bill text.

## 11. Cutover and rollback

1. **Parallel run.** The new app goes live at its Vercel URL while the Streamlit app stays exactly as it is.
   Both use the same Neon tables through the same `Store` code, so an entry made in one shows in the other.
   Allowlisted users try it for at least a week.
2. **Go/no-go:** the break-testing list (BUILD_PLAN phase 7) is all green; no data-isolation failure; cold
   start, measured on Render, is under 90 s; the owner signs off.
3. **Switch (one small Streamlit commit, with the owner's OK):** the Streamlit app defaults to Insights,
   and its Kitchen pages show one line with a link to the new app. README links are updated.
4. **Rollback:** revert that one commit and redeploy Streamlit. No data migration happened, so there is
   nothing to undo in Neon. The Vercel and Render deployments can be rolled back to the previous deploy in
   each dashboard. Render's free plan keeps the two most recent deploys.
5. **Later:** remove the Kitchen pages from Streamlit only after a month with no rollback.

## 12. What to revisit as it grows

- A paid Render instance ($7 a month, no spin-down, 0.5 CPU) if cold starts annoy users or the classifier
  is too slow.
- Postgres row-level security as a second guard if more people get access.
- Offline logging and push notifications (out of v1).
- A job runner, if Insights pages ever need live computation.
