# FORAGE rebuild: open questions

## Still needs you (2)

1. **Production's Neon region.** The test branch is in Ohio (`us-east-2`). Confirm in the Neon console that
   production is in the same project or region before the Render service is created (Render cannot move it later).
2. **Google OAuth publishing status.** Is the OAuth client in "Testing" (only listed test users can sign in) or
   "In production"? It decides whether a new allowlisted person also has to be added as a test user.

## Answered 15 Dec (DECISIONS 15 to 20, 33)

1. **Languages:** keep all three.
2. **Reset my account** clears kitchen data only (purchases, pantry, checks); the login and settings stay.
3. **Domain:** `<name>.vercel.app` for now, a custom domain later.
4. **Google Cloud:** the owner adds `https://<name>.vercel.app/api/auth/callback` (docs/DEPLOY_API.md section 2).
5. **Neon region:** Render goes in Ohio, next to the test branch (DECISIONS 33).
6. **Keep-alive:** none yet; the cold start is measured first. docs/DEPLOY_API.md section 7 says how, if needed.

## Answered by the 14 Dec decisions

| # | Question (from the 14 Dec audit) | Answer |
| --- | --- | --- |
| 1 | Where do the API and front end run? | Vercel (static SPA) and Render (Docker, free). See ARCHITECTURE.md §1 for the limits and what they mean. |
| 2 | How does Google login work without `st.login`? | Authlib OIDC in the API, a signed HttpOnly cookie on the Vercel domain through the `/api` rewrite, allowlist checked on every request (ARCHITECTURE §5). Item 4 above is the part only you can do. |
| 3 | Allowlist or open sign-in? | Allowlist only. Open sign-in (`next-pass.md` item d) is dropped for now. |
| 4 | Reuse Neon as is? | Yes, the same tables and `Store`. Both apps run on it during the parallel run, and no migration is needed. |
| 5 | Row-level security? | Not in v1. Isolation stays in `store.py` plus an API isolation suite that covers every route (BUILD_PLAN 1.6). Revisit if access widens. |
| 6 | Does Insights move? | No: it stays on Streamlit, linked from More. Read-only pages from precomputed results come later (phase 6). |
| 7 | Three languages? | Moved to "Still needs you", item 1. |
| 8 | Reset? | One "Reset my account" (new `Store.reset_user`) plus "Delete my account and data". Settings scope: item 2 above. |
| 9 | Offline behaviour? | None in v1. The shell is cached; no data is cached and no writes are queued. |
| 10 | Push notifications? | Not in v1. |
| 11 | Exact palette and serif? | Given on 14 Dec: Spice market tokens, Fraunces and Manrope. Contrast-fixed in DESIGN.md. |
| 12 | Dark-only or a light choice? | Dark-first with a full light theme as a choice, saved per device. |
| 13 | Replace DESIGN.md? | Yes. The old file is kept as DESIGN.old.md, which the Streamlit app still follows. |
| 14 | Bill reader placeholder or real? | Real: wire `src/ocr.py` (phase 3). Tesseract runs in the Docker image. |
| 15 | Long jobs? | Backtests, FP-growth and M5 stay on Streamlit. The personal classifier runs on demand in one background thread and is cached (ARCHITECTURE §7). |
| 16 | Memory and cold start on a small host? | Memory measured here: about 211 MB peak, under 512 MB. Speed at 0.1 CPU is not measured yet; BUILD_PLAN 1.7 does that before any screen is built, with a stop rule. |
| 17 | Keep the Playwright browser test? | Keep it while Kitchen is on Streamlit. The new app gets its own Playwright e2e suite (phases 2 to 7). |
| 18 | Does `origin/main` match local `main`? | Still not checked. It does not block planning; check before the `rebuild` branch is created. |
