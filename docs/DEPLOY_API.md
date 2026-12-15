# Deploying the API for the step 1.7 measurement

> **Region first.** Render cannot move a service to another region after it is created; a wrong region means
> deleting the service and starting again. The Neon **test** branch is in **Ohio** (`us-east-2`, from its host
> name), so choose Render's **Ohio** region, after checking in the Neon console that production is in the same
> region (section 1). Distance is what makes the database slow from here: this PC is about 235 ms from Ohio, and
> a new connection needs about nine round trips, so each one takes about 2.1 s. From Render in Ohio it should
> take a small fraction of that; part e of section 5 measures it.

Use this to put the new API on Render and the test page on Vercel, measure them, and send the numbers back. It
changes nothing in the live Streamlit app: that deploys from `main`, and all of this runs from the
`feature/forage-rebuild` branch. Phase 2 starts only after we have looked at the numbers together.

Values never go into the repo. Every value below is typed into the Render dashboard; this file names them only.

## 1. Find the Neon region first

In the Neon console, open the project and check **Settings > General > Region**. The host in the connection URL
also shows it (`ep-...<region>.aws.neon.tech`). The test branch's host ends in `us-east-2.aws.neon.tech`:
Ohio. A branch of the same Neon project is always in the project's region. Pick the Render region closest to it:

| Neon region | Render region |
| --- | --- |
| `aws-ap-south-1` (Mumbai), `aws-ap-southeast-1` (Singapore) | Singapore |
| `aws-eu-central-1` (Frankfurt), `aws-eu-west-2` (London) | Frankfurt |
| `aws-us-east-1` (N. Virginia) | Virginia |
| `aws-us-east-2` (Ohio) | Ohio |
| `aws-us-west-2` (Oregon) | Oregon |

Write the region down: you choose it in section 3.

## 2. Choose the Vercel project name

The name sets three values, so fix it before anything else is created. For example, if the name is
`forage-kitchen`:

| Value | Example |
| --- | --- |
| The app's address | `https://forage-kitchen.vercel.app` |
| `PUBLIC_ORIGIN` on Render | `https://forage-kitchen.vercel.app` (no trailing slash) |
| Google redirect URI | `https://forage-kitchen.vercel.app/api/auth/callback` |

Add the redirect URI in **Google Cloud Console > APIs & Services > Credentials**. Open the OAuth client the
Streamlit app already uses, add the URI under **Authorized redirect URIs**, and leave the Streamlit one in place.
No JavaScript origin is needed, because the API makes the Google calls.

## 3. Create the Render service

1. Push the branch: `git push -u origin feature/forage-rebuild`. Render can only build what is on GitHub. Pushing
   a branch other than `main` does not touch the live Streamlit app.
2. In Render: **New > Web Service**, connect the repository, and set:
   - Branch: `feature/forage-rebuild`
   - Language: **Docker**
   - Region: from section 1
   - Instance type: **Free**
   - Advanced > Dockerfile Path: `./Dockerfile` (Docker Build Context Directory: `.`, the repository root)
   - Advanced > Health Check Path: `/api/health`
3. Add six environment variables:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | For this measurement, the Neon **test** branch's pooled URL (the one in `[connections.sql_test]`), so production data stays untouched. Production comes at cutover. |
| `GOOGLE_CLIENT_ID` | The same as `client_id` under `[auth]` in the Streamlit secrets |
| `GOOGLE_CLIENT_SECRET` | The same as `client_secret` under `[auth]` |
| `SESSION_SECRET` | A new value, not the Streamlit cookie secret. Make one with `python -c "import secrets; print(secrets.token_hex(32))"` |
| `ALLOWED_EMAILS` | The same people as the Streamlit allowlist, separated by commas |
| `PUBLIC_ORIGIN` | From section 2 |

4. Create the service. This is the image's **first build**, because Docker is not installed on the development
   PC. If it fails, send me the build log. If the API stops at start-up, its log names the missing or invalid
   variable, never a value.
5. Note the service address, for example `https://forage-api-xxxx.onrender.com`.

## 4. Create the Vercel project

1. Put the Render address into `web/vercel.json` in place of
   `https://REPLACE-WITH-THE-RENDER-SERVICE-URL.invalid`, keeping `/api/:path*` at the end. Send me the address
   if you would like me to make that edit. Until it is replaced, the rewrite points nowhere, on purpose: a
   wrong `onrender.com` name could belong to someone else and would receive your sign-in.
2. Commit and push.
3. In Vercel: **Add New > Project**, import the repository, and set:
   - Project name: from section 2
   - Root Directory: `web`
   - Framework Preset: **Other**, with no build command
   - Production branch: `feature/forage-rebuild` (Settings > Git, if Vercel defaults to `main`)
4. Open the address. The page should show `/api/health 200` and `/api/me 401` with timings.

## 5. Measure

Render's free service sleeps after 15 minutes without requests, so a cold start means waiting **at least
16 minutes** with no traffic: close the test page, and do not open the address elsewhere.

Do each part three times, on three separate quiet spells.

| # | How | Record |
| --- | --- | --- |
| a | Render build log, first build | build minutes, and any error |
| b | Cold, straight to Render: `curl.exe -s -o NUL -w "%{http_code} %{content_type} %{time_total}\n" https://<render-address>/api/health`, then run it once more at once | the cold time, then the warm time; the type should be `application/json` (`text/html` means Render's own loading page answered) |
| c | Cold, through Vercel: the same command with `https://<vercel-address>/api/health` | the time, the status code and the type (a 504 means Vercel's 120 s limit was hit) |
| d | Sign in: open the Vercel address on the laptop, select **Sign in with Google**, and come back to the page. Then select **Sign out** | that `/api/me` shows 200 with your email, and its time; after Sign out, that it shows 401 (if it stays 200, Vercel changed the `Origin` header and the API refused the sign-out: send the Render log) |
| e | Signed in, cold: after a quiet spell, open the page while still signed in | the times for `/api/health` and `/api/me`; the second includes Neon waking |
| f | Phone: repeat d in Safari or Chrome on the phone (not installed to the home screen yet) | whether sign-in comes back signed in |
| g | Render dashboard > the service > **Metrics** | peak memory over all of the above |
| h | Render > **Logs** | any line with `ERROR` or a traceback |

**Stop rule from the plan:** a cold request over **90 s**, or memory over **400 MB**, stops the rebuild for a
review before Phase 2.

What these Render numbers cover: the API as it is now (sign-in, the session, the purchases, checks and foods
routes), in an image that already holds the libraries later phases need. The heavy work (the bill reader and the
waste-risk models) has no route yet. Its cost at 0.1 CPU comes from the local measurement in
`docs/progress-rebuild.md`, and it is measured on Render in step 3.1, when the bill-reader route exists.

## 6. Send back

Copy this, filled in:

```text
Neon region:            Render region:
Build: minutes          errors:
b  cold direct (s):     /     /       warm direct (s):
c  cold via Vercel (s): /     /       status codes:
d  sign-in on laptop:   ok / failed (?signin=...)   /api/me time:
e  cold signed in:      health s / me s, three times
f  sign-in on phone:    ok / failed
g  peak memory (MB):
h  errors in logs:
```

## 7. Only if cold starts are too slow: keep the API awake

Not set up now (DECISIONS 20): the cold start is measured first. If the numbers in section 6 say waking is too
slow:

- Create a free monitor with an external pinger (for example UptimeRobot or cron-job.org; check that its free
  plan allows a 10-minute interval) that requests `https://<render-address>/api/health` every **10 minutes**.
  That is under Render's 15-minute idle limit, so the service never spins down.
- First check Render's current terms for free services (render.com/docs/free); they can change.
- Hours: Render gives each workspace 750 free instance hours per calendar month, shared by all its free
  services, and an awake service uses them all the time. One service kept awake uses 720 to 744 of them, so it
  must be the only free service kept awake. If the hours run out, Render suspends every free web service in the
  workspace until the next month.
- `/api/health` does not touch the database, so Neon's free compute still goes to sleep when idle. The first data
  request after a quiet spell still waits for Neon to wake.
- To stop, pause the monitor. Nothing in the repo changes.
