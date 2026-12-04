# Supabase setup (one time)

Student accounts and the teacher dashboard use the Supabase project in `js/config.js`.

> **Status:** done for the project in `js/config.js` (December 2026): steps 1–4 were applied through the Supabase Management API and checked with a rolled-back end-to-end test on the live database. Keep these steps for a new project, and re-run `supabase/schema.sql` after changing it.

Do these steps once in the [Supabase dashboard](https://supabase.com/dashboard). Menu names can shift slightly between Supabase versions.

## 1. Create the database tables and security rules

1. Open **SQL Editor → New query**.
2. Paste the whole of [`supabase/schema.sql`](../supabase/schema.sql) and click **Run**.
3. It should finish with "Success. No rows returned". Running it again later is safe.

## 2. Allow students to sign in without email

**Authentication → Sign In / Providers** (or **Authentication → Settings**): turn on **Allow anonymous sign-ins**.

Students never see this: each phone gets an anonymous session, which is linked to the student by class code, username and a 4-digit PIN.

## 3. Raise the sign-in rate limit for classrooms

**Authentication → Rate Limits**: raise **anonymous sign-ins per hour**. The default is low and counts per IP address, and a whole class on the school Wi-Fi shares one IP. A value of about **300** fits a few classes.

## 4. Teacher email links

**Authentication → URL Configuration**:

- **Site URL:** `https://niplon.github.io/eng-z2h/teacher.html`
- **Redirect URLs:** add `https://niplon.github.io/eng-z2h/**`

Teachers get a confirmation email when they sign up, and a reset link if they forget their password. The links come back to the dashboard.

Supabase's built-in email sender only allows a few emails per hour. That's fine for a handful of teachers. For more, set up your own SMTP under **Authentication → Emails → SMTP Settings**.

## 5. Try it

1. Open `https://niplon.github.io/eng-z2h/teacher.html`, sign up, confirm the email, and create a class.
2. On a phone, open the class's join link (the **🔗 Share join link** button), choose a name and PIN, and play a lesson.
3. Back in the dashboard, the student appears in the roster with their progress.

## Security notes

- The key in `js/config.js` is the **publishable** key. It's designed to be public. Every table has row-level security, tested in `supabase/tests/`.
- Never commit the **secret / service-role** key.
- PINs are stored as bcrypt hashes and can't be read through the API. Five wrong PINs lock a student for 15 minutes, or until the teacher sets a new PIN.
- Teachers see only their own classes. Students see only their own data. Signed-out visitors see nothing.

## Testing the database rules locally

With Postgres 16 running locally:

```bash
PGHOST=/path/to/socket PGPORT=5432 supabase/tests/run.sh
```

It prints one `ok:` line per check (41 checks) and stops at the first failure.
