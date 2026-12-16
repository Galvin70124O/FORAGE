# Decisions taken during the unattended run (16 to 17 Dec 2026)

The owner was away. Each decision below was taken with the stated default, so it can be reversed cheaply.
Newest at the bottom. Nothing here was pushed.

1. **Model.** Ran on Sonnet 5.5 as requested; the effort level could not be read from inside the session, so it is not asserted here.
2. **No root rules file exists** (no CLAUDE.md or AGENTS.md in the repo). The global rules in `~/.claude/CLAUDE.md` were followed.
3. **Routing is hand-rolled** (`useRoute` over `history`, about 40 lines), not react-router: five flat routes and no nested data loading.
4. **Icons: `lucide-react`**, as DESIGN.md §6 names Lucide.
5. **E2E: `@playwright/test` driving the installed Chrome** (`channel: "chrome"`, no browser download), with the API mocked at the network layer. The plan's "local stack" (API in single-user mode) does not exist: the API always requires a Google session, and faking one would mean touching `api/auth.py`, which is out of bounds. Run: `npm run e2e` in `web/`. It is not part of the Python suite.
6. **More is a sheet, not a route.** Items: My data, Language, Theme, Insights (opens https://forage-pantry.streamlit.app in a new tab, labelled as such), Install help, Sign out. Account (Phase 4.3) and Privacy and Terms (4.4) are left out until those phases, because Phase 4 is out of scope for this run.
7. **My data lives under More** (route `/data`), because the tab bar has exactly five items in DESIGN.md §6 and My data is not one of them.
8. **Theme** is dark by default, light by a toggle in More, saved per device in `localStorage` (`forage-theme`), applied as `data-theme` on `<html>` before the first paint.
9. **Screenshots** are written to `docs/ui-shots/` by `npm run shots` and are git-ignored, as the earlier `docs/ui-review/` ones were (commit f02e7d4: screenshots bloat the repo).
10. **Waking-up policy, as amended by the owner:** a 504 goes straight to the error state with Retry. A 503 `database_unavailable`, a network failure and any reply that is not JSON count as waking. After 3 s without an answer the "Waking up the kitchen…" state shows; the app retries every 3 s for up to 90 s, then shows "Still asleep. Try again".
