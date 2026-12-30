**Nothing you asked me to check is unfinished.** The redesign, bill reader and Reset/Delete are all built, merged and live. This swarm would fix daily annoyances instead. I changed no code and made no commits.

## Real state
- **Docs:** there's no `PROJECT.md`, Bible or `CLAUDE.md`. `graphify-out/` dates from 4 Dec, before the web app, so I trusted the code.
- **Git:** you're on `fix/choose-account`, already merged as PR #9. There are no unmerged branches or uncommitted work. Local `main` is behind GitHub.
- **Kitchen shelf, bill-photo reader, Reset/Delete:** done. Bill rows are always dated today. I didn't test Reset/Delete on the live site.
- **Tests today:** 830 Python, 316 web unit and 171 browser tests pass. I didn't run the 7 Postgres tests or the accessibility sweep.
- **Problem:** 4 bill-preview test cases hang. From the code, running them in `~/fds` can connect to the database in `secrets.toml`, possibly the live one. I ran them before spotting this. That path only reads, so I expect no data changed. Don't run the full suite there until it's fixed.

## What's left, by daily value

| # | Gap | Size | Main files |
|---|---|---|---|
| 1 | Slow wake-up: 23 s just now | S | None (outside pinger) |
| 2 | Can't add your own shopping items, such as salt | M | `api/shopping.py`, `ShopList.tsx` |
| 3 | Can't fix a food's name, type or shelf life, so "use today" can be wrong | M | `MyData.tsx`, new `FoodRows.tsx` |
| 4 | Bill date is ignored | M | `src/ocr.py`, `api/bills.py`, `BoughtBill.tsx` |
| 5 | Can't correct a purchase's date or unit | S | `DataRows.tsx` |
| 6 | Shopping makes two slow requests | S | `api/shopping.py`, `Shopping.tsx` |
| 7 | A lost reply can save a single purchase twice | S | `BoughtForm.tsx` |
| 8 | No Privacy or Terms links in the web app | S | `MoreSheet.tsx` |
| Later | Insights pages; retiring the Streamlit kitchen | L | `web/`, `views/` |

## Swarm: one agent first, then three in parallel

| Agent | Goal | Owns | Proof | Model, effort |
|---|---|---|---|---|
| **0. Foundation** (first, alone) | API for 2, 4 and 6; all new wording; item 8; the test fix; a separate test port per agent | `api/*`, API types, `src/i18n.py` and its JSON, `MoreSheet.tsx`, `main.tsx`, existing CSS plus 3 empty CSS files, `conftest.py`, API tests, Playwright config, shared e2e files | API, isolation and wording tests; the hanging test passes without `secrets.toml` | Opus, high |
| **A. Shopping** | 2, 6 | `Shopping.tsx`, `ShopList.tsx`, `shoppingMarks.ts`, their tests, `shopping.css` | Add, tick, remove, reload and share an item; one request | Sonnet, medium |
| **B. My data** | 3, 5 | `MyData.tsx`, `DataRows.tsx`, `FoodRows.tsx`, their tests, `foods.css` | Edit a food and a date; name clash refused | Sonnet, medium |
| **C. Buying** | 4, 7 | `BoughtBill.tsx`, `BoughtForm.tsx`, `src/ocr.py`, `test_ocr.py`, bill and bought tests, `bill.css` | Dates read from sample bills; a resend saves once | Opus, high |

- **Must not touch:** A, B and C stay out of Foundation's files, each other's files, `Home.tsx`, `Bought.tsx` and `src/store.py`. If they need a change there, they stop and ask.
- **Shared work:** no new design tokens or database tables are needed. Only the main chat edits `docs/`.
- **Safety:** each agent gets its own worktree, which won't contain `secrets.toml`.

## Merge order into `feature/daily-use`
1. **30 Dec:** Foundation, then start A, B and C from it.
2. **1 Jan:** B, then A.
3. **2 Jan:** C, then the accessibility sweep, screenshots and a reality check.

After every merge I'd review the diff and run the Python, web unit and browser tests. If time or usage runs short, C is dropped first. You do the push.

## Decisions I need

| Decision | My pick |
|---|---|
| Ping the API every 10 minutes to keep it awake? | **Yes**, if it's your only free Render service kept awake; it uses nearly all the free hours. You set it up. |
| Where do your own shopping items live? | **In your account**, in the existing settings table, so they show on every device. Reset clears them. |
| What if the bill's date is unclear? | **Use today**, always shown and editable before saving. |
| Who checks the new Hindi and Tamil? | **I draft it**, and a speaker checks before you push. |
| Leave Insights and the Streamlit switch until after 2 Jan? | **Yes** |

**Stay on Opus 5.6, high, for now.** I'll tell you to switch once Foundation is merged.

Shall I start: update local `main` from GitHub, create `feature/daily-use`, and run this swarm with my picks?
