# FORAGE in one page

Read this first. Details: `DESIGN.md` (look and words), `docs/ARCHITECTURE.md`, `docs/DECISIONS.md` (why), `docs/SWARM_PLAN.md`.

## What it is
A kitchen app for Indian homes. You log what you buy and check your shelf once a week; it says what to use first, what you
wasted and what to buy. English, Hindi and Tamil. In daily use, so real people's data is at stake.

## Layout
| Part | What it is | Runs on |
|---|---|---|
| `web/` | The app people use: React, TypeScript, Vite | Vercel, which passes `/api` on |
| `api/` | FastAPI over `src/`: sign-in, isolation, limits | Render, free plan: sleeps when idle, 0.1 CPU, 512 MB |
| `src/` | The logic. `store.py` is the only file that touches personal data | |
| `app.py`, `views/`, `services/`, `ui/` | The older Streamlit app; it still has Insights, Privacy and Terms | Streamlit Cloud |
| `tests/`, `web/src/**/*.test.*`, `web/e2e/` | pytest, Vitest, Playwright | |

## Rules
- Test first, smallest change that works, match the code around it. Explain why in a comment, never what.
- Every query filters by the signed-in person. The server validates everything; the browser only helps.
- All words come from `src/i18n.py`, in three languages. After a change run `python scripts/export_i18n.py`, and list new
  lines in `docs/TRANSLATIONS_TO_CHECK.md`. After an API change run `python scripts/export_openapi.py`, then
  `npm.cmd run types` in `web/`.
- Look: `DESIGN.md`. Tokens only, soft corners, no emojis, green and red only for their listed jobs, targets of 44 px, text
  contrast AA, works at 320 px and in both themes.
- The web app must also work for a moment with an older API: read a new field as `data.own ?? []`.
- Conventional commits, local only.

## Tests
- `python -m pytest`. `tests/db_guard.py` stops the run if a test could reach `secrets.toml` or a database that isn't on
  this PC. Postgres tests need `FORAGE_TEST_DATABASE_URL` on localhost.
- In `web/`: `npx.cmd tsc --noEmit`, `npm.cmd test`, `npm.cmd run e2e`, `npm.cmd run a11y`. In a worktree set `E2E_PORT` to
  your own number, or you test someone else's build.

## Decisions in force (30 Dec 2026)
- Own shopping items live in the account, one `settings` row each: 50 items, 60 letters. Two devices can't undo each other.
- A bill's date: read from the bill, always shown and editable; unclear means today; the future is refused; more than 60 days
  ago needs a tick to confirm. Dates are day first, as in India.
- A purchase's day: from 2000 to tomorrow, checked on the server for new and changed rows.
- Insights and the Streamlit switch wait until after 2 Jan 2027.

## Off-limits
- The live site and any Neon database, `secrets.toml`, `.env`. Test Reset and Delete only with a throwaway local account.
- Pushing, merging into `main`, deploying, force-anything.
- New tables, columns or dependencies, `api/auth.py` and `api/guard.py`'s checks: ask first.
- During the swarm, any file another agent owns (`docs/SWARM_PLAN.md`). Need a change there? Stop and ask the main chat.
