# Reality check of the rebuild plan (14 Dec 2026)

Verdict: **NEEDS WORK, the normal state for a plan before its first spike.** The plan is coherent, but four of
its load-bearing assumptions are unmeasured. Rating: B- as a plan. 0% of the build exists, as intended.

## Evidence
- Free-tier limits read from the official docs on 14 Dec: Render ([free](https://render.com/docs/free),
  [compute plans](https://render.com/docs/compute-plans)) and Vercel ([Hobby](https://vercel.com/docs/plans/hobby),
  [limits](https://vercel.com/docs/limits), [terms §4](https://vercel.com/legal/terms)).
- Memory and time measured locally: peak 211 MB (see ARCHITECTURE §1). Not measured: 0.1 CPU speed and Tesseract's own memory.
- `pytest -m "not postgres" --collect-only`: 484 tests collected, matching the figure the plan uses.
- `src/store.py:161` read: `user_id_for` inserts on unknown email. This contradicted the plan's auth section, which is now fixed.
- Design preview: screenshots in dark and light at 390 and 1440 px (`docs/design-preview-shots/`). In-page contrast assertions are clean in both themes. Fraunces and Manrope load; there is no horizontal overflow at 390 px.

## Fixed during this check
1. `current_user` would have used `Store.user_id_for`, which recreates a deleted account. The plan now adds a
   read-only `Store.find_user_id` (BUILD_PLAN 1.5).
2. There was no cache rule for API responses; Vercel can cache rewrites, so one person's data could reach another.
   Now `Cache-Control: no-store, private` is on every route, with a test (1.5).
3. Light-theme neutral chart bars were 2.0:1; changed to `#8C7861` (3.7:1).
4. Chili `#C8442B` as given is 4.0:1 under an oat label and 3.1 to 3.75:1 as text on dark. It is kept as the decision of record; the build uses `#A8321C` for fills and `#E8705A` for text (DESIGN.md §2).

## Weakest assumptions, most dangerous first
1. **0.1 CPU is fast enough.** Imports took about 10 s and a classifier fit 2.6 s on a 12-thread desktop. At 0.1 CPU,
   a cold request could take Render's about 60 s wake plus 30 to 100 s of imports, which breaks Vercel's 120 s proxy
   timeout. Lazy imports help, but this is a guess until step 1.7 measures it. *If it fails:* $7 a month
   Render Starter (0.5 CPU, no spin-down), or a trimmed import path.
2. **Sign-in from the installed iPhone app works.** iOS standalone apps keep their own cookies, and OAuth leaves the
   app's scope. This is a known source of sign-in loops. Untested; step 1.8 now tests it on a real iPhone.
3. **OCR finishes within the proxy timeout on 0.1 CPU.** About 1.5 s here per fixture; perhaps 15 to 45 s there, plus a
   possible cold start. Vercel's request-body limit for rewrites is not documented where I looked. Step 3.1 measures both.
4. **Neon free compute holds with two apps.** During the parallel run, Streamlit and the API both keep Neon awake.
   I did not check Neon's current free compute-hour allowance. *Check before phase 8.*
5. **"Lift, don't fork" is cheap.** `services/pantry_view.py` and `services/overview.py` mix logic with
   Streamlit caching and reach into `services.personal`. Untangling them without changing a figure is the riskiest
   refactor in phase 0. The snapshot tests in 0.2 are the guard.
6. **Scope fits the time available.** Eight phases and about 45 steps for one person on a usage-limited plan, with
   no date attached. The plan has no deadline check. If there is a submission date, phases 5 and 6 are the ones to cut.

## What could make the rebuild fail
- Cold starts make the app feel broken on a phone, and people return to the Streamlit Kitchen. The "Waking up"
  state and an optional keep-alive are the mitigations; the real fix costs $7 a month.
- An isolation bug in a new route. Mitigated by the isolation suite that fails when a route has no case (1.6).
- Vercel pauses the Hobby project for 30 days after a limit breach, or treats the project as commercial. Low traffic makes a breach unlikely.
- Two code paths drift during the parallel run. Phase 0 makes both apps call the same `src/` functions, which prevents this.

## Re-check needed after
Step 1.7 (cold start, CPU and RAM numbers) and step 1.8 (iPhone PWA sign-in). The plan's go or no-go rests on those two.
