# DataBase Form — Supabase login + survey

A static HTML/CSS/JS site with a Supabase backend. Sign up → log in → answer a
college/course survey → an admin page shows every answer in an Excel-style
table (with a CSV download).

## Pages

| File             | What it does                                              |
| ---------------- | --------------------------------------------------------- |
| `index.html`     | Log in (email + password). Links to sign up.              |
| `signup.html`    | Sign up (name, college, email, password). Mirrors login.  |
| `questions.html` | The survey. Questions are loaded from Supabase.           |
| `admin.html`     | Admin-only results grid + CSV export.                     |
| `script.js`      | Shared Supabase client + helpers.                         |
| `login.js` / `signup.js` / `questions.js` / `admin.js` | Page logic.        |
| `supabase/schema.sql` | Tables, trigger, Row Level Security, seed questions. |

## One-time Supabase setup

1. **Create the tables.** In the Supabase dashboard go to **SQL Editor → New
   query**, paste in the contents of `supabase/schema.sql`, and click **Run**.
   It is safe to run more than once.

2. **Turn off the confirmation email (recommended).** This project currently
   has **Confirm email** switched on, so a new user must click the link in
   their inbox before they can log in. To let people straight in:
   **Authentication → Sign In / Providers → Email →** turn off
   **Confirm email**. (If you leave it on, the sign-up page will tell the user
   to check their inbox instead.)

3. **Make yourself an admin.** Sign up once in the site, then in the SQL
   editor run (replace the email with the one you signed up with):

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@northkent.ac.uk');
   ```

   Only `role = 'admin'` can open `admin.html`.

## Run the site

Opening `index.html` by double-clicking sometimes breaks `localStorage`, so it
is easier to serve the folder:

```powershell
cd "C:\Users\00072416\OneDrive - North Kent College\Projects\Web\DataBase Form"
python -m http.server 8000
```

Then visit <http://localhost:8000>. (Any static server works.)

## How it hangs together

- `signup.html` calls `supabase.auth.signUp({ email, password, options: { data: { name, college } } })`.
  A Postgres trigger (`handle_new_user`) copies `name`/`college` into the
  `profiles` table, so you never have to write that insert by hand.
- `questions.html` reads the `questions` table and draws a fieldset per
  question (`short_text`, `long_text`, `choice`, `rating`, `yes_no`, `number`,
  `date`). The `validation` column adds an extra rule enforced in the browser:
  `age` (whole number 1–100), `dob` (a real date, not in the future) and
  `student_id` (`000` followed by exactly 5 digits). The age and date of birth
  answers are checked against each other, so the two must agree.
- Answers are upserted into `responses` on `(user_id, question_id)`, so
  re-submitting updates an answer instead of duplicating it.
- Row Level Security means a normal user can only ever see their own answers;
  the admin page's "everyone" reads only work because `is_admin()` is true.

## Security notes

- The **publishable** key in `script.js` is meant to be in the browser. It can't
  read or write anything that Row Level Security doesn't allow.
- The **secret** key in `.env` bypasses Row Level Security completely. A static
  site cannot read `.env`, so nothing here uses it — keep it that way. Never
  copy it into a `.js`/`.html` file, and add `.env` to `.gitignore` if you use
  Git. If it ever leaks, rotate it in **API settings**.

## Changing the questions

Edit the `questions` table (SQL editor → Table editor, or re-run an `insert`).
`position` controls the order, `active = false` hides one, and `kind` controls
the input type. To change the wording:

```sql
update public.questions
set prompt = 'Your new question text'
where position = 1;
```
