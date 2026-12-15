# FORAGE: current state (audit of 14 Dec 2026, branch main, clean tree)

Read-only audit. Nothing was changed except these notes and `docs/current-state-shots/`.

## 1. Structure

Entry point: `app.py` (139 lines). It sets the page config, picks a mode, builds `st.navigation`, then runs the page.
Two modes, kept in `st.session_state["app_mode"]`:

| Mode | Pages (file) | Needs sign-in |
| --- | --- | --- |
| Kitchen (default when signed in) | Home `views/home.py`, I bought `views/bought.py`, Pantry check `views/pantry.py`, Shopping list `views/shopping.py`, My data `views/my_data.py` | yes (or local single user) |
| Project insights (default for visitors) | Overview `views/overview.py`, Data Quality `views/data_quality.py`, EDA `views/eda.py`, Waste & Expiry `views/waste.py`, Forecasting `views/forecasting.py`, Recommendations `views/recommendations.py` | no |
| Both | Privacy `views/privacy.py`, Terms `views/terms.py` (hidden from nav, linked in sidebar footer) | no |

Insights run on one of four sources chosen in the sidebar, never mixed: Demo data, My data, M5 (Walmart), Instacart.
Sub-sections shared by pages: `views/backtest_section.py`, `risk_section.py`, `tests_section.py`, `common.py`.

Features asked about:
- Dashboard: Home (Kitchen) and Overview (Insights). Logic in `services/overview.py`, `services/pantry_view.py`.
- Waste analysis: `views/waste.py`, `src/waste.py`, `src/waste_risk.py` (classifier).
- Forecast: `views/forecasting.py`, `src/prediction.py`, `src/horizon.py`, `src/backtest.py`, `src/m5_forecasting.py`, `src/explain.py`.
- Recommendations / shopping list: `views/recommendations.py`, `views/shopping.py`, `src/recommendations.py`, `src/kitchen.py`, `src/basket.py` (FP-growth).
- Account reset: there is no "reset". There are (a) per-kind "delete all purchases / pantry checks" and (b) "Delete my account and data" (typed-email confirmation) in `views/my_data.py:208-240`, calling `Store.delete_user`. Row delete has a 10 s Undo bar (`Store.restore`).
- Other: 3-language UI (English, Hindi, Tamil) in `src/i18n.py`; onboarding walkthrough (`ui/kitchen.py`); CSV import/export in My data; install-on-phone help text.

Folders: `src/` logic (31 modules), `services/` Streamlit glue and caching, `views/` pages, `ui/` theme, charts, components, `scripts/` one-off tools, `tests/` (23 files, about 484 tests), `data/` (demo CSVs, `precomputed/demo_results.pkl`, aggregated public M5/Instacart results).

## 2. Logic versus UI

| Layer | Streamlit coupling | Notes |
| --- | --- | --- |
| `src/*` (all modules) | None. No `import streamlit`; only a docstring mentions `st.user` | Cleaning (`clean_data`, `data_quality`, `schema_mapper`), stats (`stats`, `hypothesis`), ML (`prediction`, `horizon`, `backtest`, `explain`, `waste_risk`, `m5_forecasting`, `basket`), recommendations, pantry maths (`pantry`, `kitchen`), OCR (`ocr`), DB (`store`), identity rules (`identity`). Callable from an API as they are. |
| `services/data.py` (430 lines) | Heavy: 25 `st.*` uses, ~25 `@st.cache_resource` / `@st.cache_data` wrappers | Thin wrappers that call `src` and cache the result per process. Rewrite the caching (e.g. `functools.lru_cache`, or a job store); the bodies are plain pandas/sklearn. Also imports `ui.components.fmt_date`. |
| `services/overview.py` | cache decorators, imports `streamlit` | Builds dashboard numbers; logic is reusable, decorators are not. |
| `services/pantry_view.py` | imports `ui.components.fmt_qty`, `services.personal` | Pure shaping code, but reaches into UI and Streamlit-bound modules. |
| `services/personal.py` | `st.stop`, `st.session_state`, `st.cache_data(ttl=60)`, `st.toast`, `st.logout` | Read cache, toasts and gating are Streamlit. Rewrite as API routes. |
| `services/session.py` | `st.secrets`, `st.user`, `st.login/logout`, `st.connection`, session state | All auth and DB wiring. Rewrite. |
| `ui/*`, `views/*`, `app.py` | Fully Streamlit (HTML via `unsafe_allow_html`, `st.dialog`, `st.fragment`, camera input) | Replaced by the new front end. `ui/theme.py` (568 lines) is the CSS and design tokens to port; palette file `ui/themes/slate.toml`. |
| `ui/kitchen.py:t()` | reads language from session state; translation table itself is `src/i18n.py` (clean) | Keep `src/i18n.py`, move language choice to the client or a user setting. |

Needs rewriting before an API can call it: everything in `services/` (about 930 lines), plus a few helpers imported from `ui.components` (`fmt_date`, `fmt_qty`) and `ui.kitchen` (`t`, `amount` helpers). Formatting code that lives in `ui/` (e.g. `food_card`, `freshness_chip`) returns HTML strings and will be replaced by front-end components.

## 3. Database and auth

- Store: `src/store.py`, SQLAlchemy Core only, so the same code runs on Neon Postgres online and SQLite locally. Tables: `users`, `foods`, `purchases`, `pantry_checks`, `settings`. Indexes on `(user_id, date)`. One retry on dropped connection (Neon cold start).
- Connection: `services/session.py:_store`, `st.connection("sql", url=[connections.sql].url, pool_pre_ping=True, pool_recycle=300)`, cached with `st.cache_resource`. Tables are created once by `scripts/init_db.py`; the app does not create them online.
- Auth: Streamlit's `st.login("google")` (OIDC via Authlib), config in `[auth]` secrets. Access needs a Google login and the email in `ALLOWED_EMAILS` (empty or missing list lets nobody in; a misconfigured deployment fails closed). Rules are pure and tested in `src/identity.py`. No `"*"` open sign-in yet (item (d) in `docs/next-pass.md`, unchecked).
- Isolation: every `Store` method takes `user_id` and filters on it; no SQL exists elsewhere. The user id comes from `db.user_id_for(email, name)` and is cached in session state. There is no row-level security in Postgres; isolation is application-level only. Tests: `tests/test_store.py`, `scripts/check_database.py`.
- No auth mode: with no `[auth]`, a single shared local user (`local-user@forage.local`) and SQLite file `data/forage_local.db` ("Demo mode").
- Delete: `Store.delete_user` removes children then the user, explicit deletes. After it the session is flagged and shows a goodbye screen until sign-out.
- Personal-data reads are cached 60 s per user (`services/personal.py`), cleared after writes.

## 4. Deployment today

- Streamlit Community Cloud, repo `Galvin70124O/FORAGE`, branch `main`, file `app.py`, Python 3.12 (set in the Cloud UI, not `runtime.txt`). Live at forage-pantry.streamlit.app. Steps in `docs/deploy.md`, `docs/google_login_setup.md`.
- `requirements.txt` (pinned): streamlit 1.65.0, altair, plotly, pandas 3.0.6, numpy, scipy, scikit-learn, mlxtend, matplotlib, Authlib, httpx, SQLAlchemy 2.1.5, psycopg[binary], Pillow, pytest. `packages.txt`: tesseract-ocr, tesseract-ocr-eng (apt).
- Secrets (names only, in `.streamlit/secrets.toml` or the Cloud Secrets box): `ALLOWED_EMAILS`; `[auth]` `redirect_uri`, `cookie_secret`; `[auth.google]` `client_id`, `client_secret`, `server_metadata_url`; `[connections.sql]` `url`; local only `[connections.sql_test]` `url`.
- Env vars: `FORAGE_LOCAL_DB`, `FORAGE_DATABASE_URL` (scripts), `FORAGE_TEST_DATABASE_URL` (tests), `TESSERACT_CMD`.
- Config: `.streamlit/config.toml` (theme, `maxUploadSize = 2` MB, headless, usage stats off).
- `.gitignore` covers `.env`, `.env.*` (except `.env.example`), `.streamlit/secrets.toml`, any `secrets.toml`, `.venv/`, `*.db`, `data/real/`, `dataset/`, `review-shots/`, `repomix-output.*`, `graphify-out/`. Verified with `git check-ignore`; neither `.env` nor `secrets.toml` is tracked.

## 5. Bill-image reader (already exists)

- `src/ocr.py` (187 lines): Tesseract run as a subprocess, image over stdin, text over stdout, nothing written to disk or logged. Pillow pre-processing (rotate, upscale to about 1800 px, contrast), 10 MB and 6000 px limits, 60 s timeout, confidence score with photo tips. Output goes to `pantry.parse_bill`.
- UI: `views/bought.py` (camera input or upload, "Read the bill", editable text, review rows, save). It is hidden when Tesseract is not installed.
- Fixtures: `tests/fixtures/bills/*`, tests in `tests/test_ocr.py`. This is a working feature, not a placeholder. The planned "placeholder screen" would sit on top of an existing, tested backend.

## 6. Screenshots

In `docs/current-state-shots/` (40 PNG, first screen only, not full page). The folder is kept on the owner's PC only (git-ignored), so a clone does not have it. Run from an empty secrets file on a throwaway SQLite DB seeded with 10 weeks of invented household data, so Neon and the live app were never touched.
- Dark and light, desktop 1440x900 and phone 390x844: Home, I bought, Pantry check, Shopping list, My data, Privacy, Terms.
- Desktop only (dark and light): Overview, Data Quality, EDA, Waste & Expiry, Forecasting, Recommendations.
- Missing: the six Insights pages at phone width. The phone sidebar could not be opened by my script, so I stopped rather than guess. Older phone captures of those pages exist in `docs/ui-review/` (dark and light, Demo data only, 4 pages).
- Only the Demo data source was captured. M5 and Instacart variants, the signed-in Google flow and the "not on allowlist" screen were not.

## 7. Other facts worth knowing

- Design today: navy and tangerine, Manrope, 6 px radius, three-token palette (`ui/themes/slate.toml`, `DESIGN.md`). This conflicts with the new brief; see OPEN_QUESTIONS.
- Heavy compute runs inside the page request on first view: backtests, classifier training, FP-growth, permutation importance. Demo results are precomputed in `data/precomputed/demo_results.pkl` and only trusted when data, code and library versions match (`src/artifacts.py`). Personal classifier is cached up to 16 entries for 1 h.
- Local-only items not in the repo: `data/forage_local.db`, `data/my_food_data.csv`, `data/real/`, `dataset/`.
- Branch state at audit: `main`, 4 commits ahead of the last known push per memory notes; not verified against `origin`.
