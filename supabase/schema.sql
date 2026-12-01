-- ============================================================
--  DataBase Form — Supabase schema
-- ------------------------------------------------------------
--  Run this once in:
--     Supabase Dashboard → SQL Editor → New query → Run
--
--  It creates:
--     profiles   one row per signed-up user (name, college, role)
--     questions  the survey questions
--     responses  the answers each user submits
--
--  It also sets up Row Level Security (RLS) so:
--     • users can only see/edit their own answers
--     • only users with role = 'admin' can see everyone's
--  Safe to re-run: it uses IF NOT EXISTS / OR REPLACE.
-- ============================================================


-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------

-- One profile row per auth user.
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null default '',
  college    text not null default '',
  role       text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The survey questions. `kind` controls how the question is drawn:
--   short_text | long_text | choice | rating | yes_no | number | date
-- `options` is a JSON array, only used by `choice`.
-- `validation` names an extra rule enforced by the browser:
--   age | dob | student_id
create table if not exists public.questions (
  id          int generated always as identity primary key,
  position    int not null unique,
  prompt      text not null,
  kind        text not null default 'short_text'
                check (kind in ('short_text','long_text','choice','rating','yes_no','number','date')),
  options     jsonb,
  validation  text,
  required    boolean not null default true,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Upgrade an older `questions` table: add `validation`, and widen the
-- `kind` check so it accepts the newer question types. (The DO block
-- finds whatever the check constraint happens to be called.)
alter table public.questions add column if not exists validation text;

do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.questions'::regclass
      and contype = 'check'
      and pg_get_constraintdef(oid) like '%kind%'
  loop
    execute format('alter table public.questions drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.questions
  add constraint questions_kind_check
  check (kind in ('short_text','long_text','choice','rating','yes_no','number','date'));

-- One row per (user, question) answer.
-- The unique constraint lets us "upsert" so re-submitting updates an answer
-- instead of creating a duplicate.
create table if not exists public.responses (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  question_id  int  not null references public.questions (id) on delete cascade,
  answer       text not null default '',
  submitted_at timestamptz not null default now(),
  unique (user_id, question_id)
);


-- ------------------------------------------------------------
-- 2. HELPER: is_admin()
--    security definer so the RLS policies below can call it without
--    recursing into the profiles policy.
-- ------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;


-- ------------------------------------------------------------
-- 3. TRIGGER: make a profile row automatically on sign-up
--    (name + college are passed as user metadata from signup.html)
-- ------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, college)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    coalesce(new.raw_user_meta_data ->> 'college', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- ------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ------------------------------------------------------------
alter table public.profiles  enable row level security;
alter table public.questions enable row level security;
alter table public.responses enable row level security;

-- profiles: you can see your own; admins see everyone.
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- The role guard matters: without it any signed-in user could promote
-- themselves to 'admin' with a plain UPDATE.
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check (id = auth.uid() and (role = 'student' or public.is_admin()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and (role = 'student' or public.is_admin()));

-- questions: everyone signed in sees active questions; admins manage them all.
drop policy if exists "questions_select_active" on public.questions;
create policy "questions_select_active" on public.questions
  for select to authenticated
  using (active = true or public.is_admin());

drop policy if exists "questions_admin_write" on public.questions;
create policy "questions_admin_write" on public.questions
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- responses: you see/insert/update your own; admins see all and can delete.
drop policy if exists "responses_select_own_or_admin" on public.responses;
create policy "responses_select_own_or_admin" on public.responses
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "responses_insert_own" on public.responses;
create policy "responses_insert_own" on public.responses
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "responses_update_own" on public.responses;
create policy "responses_update_own" on public.responses
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "responses_delete_admin" on public.responses;
create policy "responses_delete_admin" on public.responses
  for delete to authenticated
  using (public.is_admin());


-- ------------------------------------------------------------
-- 5. SEED: the survey questions
--    `on conflict (position) do nothing` makes this safe to re-run.
-- ------------------------------------------------------------
insert into public.questions (position, prompt, kind, options, required) values
  ( 1, 'What course are you studying?',                                 'short_text', null, true),
  ( 2, 'What year group are you in?',                                   'choice',     '["Year 1", "Year 2", "Year 3", "Other"]', true),
  ( 3, 'Which campus do you mainly attend?',                            'choice',     '["Dartford", "Gravesend", "Tonbridge", "Other"]', true),
  ( 4, 'How would you rate your overall experience at college so far?', 'rating',     null, true),
  ( 5, 'How would you rate the quality of teaching on your course?',    'rating',     null, true),
  ( 6, 'How would you rate the facilities (classrooms, equipment, IT)?','rating',     null, true),
  ( 7, 'How well do you feel supported by your tutors?',                'rating',     null, true),
  ( 8, 'What do you enjoy most about your course?',                     'long_text',  null, false),
  ( 9, 'What one thing would you improve about your college experience?', 'long_text', null, false),
  (10, 'Would you recommend North Kent College to a friend?',           'yes_no',     null, true)
on conflict (position) do nothing;

-- Extra questions added later: age, date of birth and Student ID.
-- `validation` links each one to a rule enforced by questions.js.
insert into public.questions (position, prompt, kind, options, validation, required) values
  (11, 'What is your age?',                                            'number',     null, 'age',        true),
  (12, 'What is your date of birth?',                                  'date',       null, 'dob',        true),
  (13, 'What is your Student ID?',                                     'short_text', null, 'student_id', true)
on conflict (position) do nothing;


-- ------------------------------------------------------------
-- 6. MAKE YOURSELF AN ADMIN
--    Replace the email below with the address you sign up with,
--    then run this statement again (on its own) afterwards.
-- ------------------------------------------------------------
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = '00072416@nkc.ac.uk');


-- ------------------------------------------------------------
-- 7. PRIVILEGES
--    Supabase normally grants anon / authenticated / service_role
--    access to tables in `public` automatically. On some projects
--    that doesn't happen, and every role then gets:
--        permission denied for table questions
--    These explicit grants fix it, and the DEFAULT PRIVILEGES lines
--    stop it happening to tables you create later.
-- ------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;
