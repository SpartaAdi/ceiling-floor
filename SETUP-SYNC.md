# Sync your Mac and iPhone, and turn on notifications

Until you finish these steps the app keeps working exactly as before, and your data stays on each device.
About 20 minutes, once.

> **Privacy:** after setup, your routine data (including habit ticks) is stored in
> *your own* Supabase project: encrypted at rest, region of your choice, and locked by row-level security so
> only your login can read it. Notifications name your blocks, areas and habits, and they show on your lock screen:
> hide previews in the phone's settings if you want that private.

---

## 1. Create your Supabase project (5 min)
1. Go to **supabase.com** → sign up (free) → **New project**.
2. Name: `ceiling-floor` • Region: **South Asia (Mumbai)** • set a database password (keep it in your password manager).
3. When it's ready: **SQL Editor** → **New query** → paste everything from [`supabase/schema.sql`](supabase/schema.sql) → **Run**.
4. **Authentication → Sign In / Providers → Email**: keep it enabled.
   *Optional:* turn off **Confirm email** so you can sign in straight away.

## 2. Connect the app (5 min)
1. Supabase → **Project Settings → API**: you need the **Project URL** and the **anon / publishable key**.
   These are public by design (the database rules protect your data); the **service_role** key is secret: never put it in the app.
2. **Vercel** → your project → **Settings → Environment Variables** → add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = the anon key
3. **Deployments → ⋯ → Redeploy**.
4. On your Mac, open the app → **Plan → Settings** → **Create account** (email + a password you choose).
   Your existing history uploads automatically.

## 3. Install on iPhone + sign in (3 min)
1. On the iPhone, open your app link in **Safari** → **Share** → **Add to Home Screen** → open it **from the Home Screen icon**.
2. **Plan → Settings** → **Sign in** with the same email and password.
   Your Mac data appears within seconds; from now on both devices stay in sync (live, plus on every open).

## 4. Phone notifications (7 min)
Run these in Terminal on your Mac (they handle the secret keys locally; nothing secret is shown or committed):

```bash
export PATH=~/.local/node/bin:$PATH && cd ~/Desktop/Claude/ceiling-floor
```
```bash
npx supabase login
```
```bash
node scripts/setup-reminders.mjs YOUR_PROJECT_REF you@example.com
```
`YOUR_PROJECT_REF` is the id in your Supabase URL (`https://YOUR_PROJECT_REF.supabase.co`).

Then:
1. Supabase → **Integrations** → enable **Cron** and **pg_net**.
2. **SQL Editor** → paste `supabase/cron.local.sql` (created by the script) → **Run** → delete that file.
3. Vercel → add `VITE_VAPID_PUBLIC_KEY` (printed by the script) → **Redeploy**.
4. On the **iPhone Home Screen app**: **Plan → Settings → Turn on for this device** → **Allow** → **Send a test**.
   Do the same on the Mac in Chrome if you want notifications there too.

You get at most four a day, none after 10 pm, plus the habit times you set yourself (habits with the same time
come as one). Each one has a reason: what is
different about today, a block you tend to skip, a day that is losing its balance, a day not closed yet, the week in one
line. The same thing is not sent again the next day. Switches and times are in **Plan → Phone notifications**.

## 5. The coach with Gemini (3 min, optional)
Without it, tips and routine reviews come from the app's own rules. With it, Gemini also reads your notes.
1. [Google AI Studio](https://aistudio.google.com/apikey) → **Create API key**. On the free tier Google may use what it gets to improve its products.
2. Supabase → **Edge Functions → Secrets** → add `GEMINI_API_KEY`. Never put it in Vercel or in the app: there everyone could read it.
   `GEMINI_MODEL` is optional.
3. Deploy the function: `npx supabase functions deploy coach --no-verify-jwt`

It gets block names, times, reasons, notes and sleep; not your name or email. At most 20 questions a day.
Switch it off in **Plan → Settings → Coach**.

## Updating from the previous version
In this order, because the function needs the new table:
1. **SQL Editor** → run [`supabase/schema.sql`](supabase/schema.sql) again (safe to repeat; it adds `reminder_log`).
2. Deploy the function: `npx supabase functions deploy send-reminders --no-verify-jwt`. Keys, schedule and devices stay as they are.

---

### Troubleshooting
- **"Add to Home Screen"** on iPhone: notifications only work in the Home Screen app (iOS 16.4+), not a Safari tab.
- **No test notification:** iPhone **Settings → Notifications → Ceiling Floor** → Allow; also check Focus mode.
- **Always the app's own tips:** Supabase → **Edge Functions → coach → Logs**. `Gemini answered 503` or `429`: Google is busy or the free limit is used up, and the app asks again by itself. `400` or `403`: the key is wrong.
- **Sync error:** confirm both `VITE_SUPABASE_*` variables are set on Vercel and you redeployed; check that you ran `schema.sql`.
