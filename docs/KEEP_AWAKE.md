# Keep the API awake, 7:00 to 23:00

Render's free plan puts the API to sleep after 15 minutes without a visit, and waking takes up to a minute. A free pinger
that visits every 10 minutes prevents that. `/api/health` never touches the database, so Neon still sleeps when nobody is
using the app; a test guards this.

1. Sign up at [cron-job.org](https://cron-job.org) (free) and choose **Create cronjob**.
2. **Title:** `FORAGE awake`. **URL:** `https://forage-api.onrender.com/api/health`
   Use this address and not the Vercel one: it goes straight to the API.
3. **Schedule:** Custom. Minutes `0, 10, 20, 30, 40, 50`; hours `7` to `22`; every day, every month.
   As a crontab line: `*/10 7-22 * * *`
4. **Time zone:** `Asia/Kolkata`. It is a setting of the job; the default is UTC, which would run it at the wrong hours.
5. Save, then press **Test run**. You should see `200` and `{"status":"ok"}`.

What to expect:

- The last visit is at 22:50, so the API stays awake until about 23:05.
- The 7:00 visit may show as **failed (timeout)**. The API takes longer to wake than the pinger waits. It still wakes, and the
  7:10 visit passes. If it bothers you, turn off failure emails for this job.
- It uses about 16 hours a day, or 500 of Render's 750 free hours a month, shared by every free service in the workspace. A
  second free service kept awake the same way would go over, and Render then suspends them all until the next month.

To stop it, disable the job. Nothing in FORAGE changes.
