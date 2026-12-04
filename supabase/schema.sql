-- Zero to Hero — database schema for student accounts and the teacher dashboard.
-- Run once in the Supabase SQL editor (Dashboard → SQL Editor → New query → paste → Run).
-- Safe to re-run: objects are created with IF NOT EXISTS / OR REPLACE where possible.
--
-- Security model (the publishable key is public, so every table has row-level security):
--   * Teachers sign in with email + password (non-anonymous Supabase users).
--   * Students never give an email. Each device signs in anonymously; the device is then linked
--     to a student by class code + username + 4-digit PIN (join_class / student_login RPCs).
--     One student can use several devices (student_devices).
--   * A student can read/write only their own data. A teacher can read their own classes'
--     students and progress, and edit accommodations, PINs and roster entries.
--   * PINs are stored as bcrypt hashes and are never readable. 5 wrong PINs lock the account
--     for 15 minutes.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- True for a signed-in, non-anonymous user (a teacher account).
create or replace function public.is_full_user() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

-- 6-character class code without look-alike characters (no 0/O, 1/I/L).
create or replace function public.new_join_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 6)
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.teachers (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  join_code text not null unique default public.new_join_code(),
  default_accommodations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists classes_teacher_idx on public.classes (teacher_id);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  username text not null check (char_length(btrim(username)) between 2 and 20 and username !~ '[[:cntrl:]]'),
  pin_hash text not null,
  failed_logins int not null default 0,
  locked_until timestamptz,
  accommodations jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  last_active timestamptz
);
create unique index if not exists students_class_username_idx on public.students (class_id, lower(btrim(username)));

-- Devices (anonymous auth users) currently signed in as a student.
create table if not exists public.student_devices (
  auth_uid uuid primary key references auth.users (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists student_devices_student_idx on public.student_devices (student_id);

-- The game's full save (same JSON the app keeps on the device) + summary columns for the roster.
create table if not exists public.student_state (
  student_id uuid primary key references public.students (id) on delete cascade,
  state jsonb not null,
  xp int not null default 0,
  streak int not null default 0,
  words_known int not null default 0,
  lessons_done int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.lesson_results (
  id bigint generated always as identity primary key,
  client_id uuid not null unique,              -- idempotent offline retries
  student_id uuid not null references public.students (id) on delete cascade,
  unit_id text,                                -- null for review sessions
  lesson int,
  review boolean not null default false,
  stars int check (stars between 0 and 3),
  steps int,
  mistakes int,
  seconds int check (seconds >= 0),
  at timestamptz not null default now()
);
create index if not exists lesson_results_student_idx on public.lesson_results (student_id, at desc);

create table if not exists public.attempts (
  id bigint generated always as identity primary key,
  client_id uuid not null unique,
  student_id uuid not null references public.students (id) on delete cascade,
  item_id text not null,
  exercise_type text not null,
  skill text,
  result text not null check (result in ('correct', 'typo', 'wrong', 'soft')),
  error_tag text,                              -- Hebrew-interference tag (Phase 4)
  at timestamptz not null default now()
);
create index if not exists attempts_student_idx on public.attempts (student_id, at desc);

-- ---------------------------------------------------------------------------
-- Ownership helpers (security definer so RLS policies stay simple and non-recursive)
-- ---------------------------------------------------------------------------

create or replace function public.my_student_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select student_id from public.student_devices where auth_uid = auth.uid()
$$;

create or replace function public.teaches_class(p_class uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_full_user() and exists (
    select 1 from public.classes c where c.id = p_class and c.teacher_id = auth.uid())
$$;

create or replace function public.teaches_student(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_full_user() and exists (
    select 1 from public.students s join public.classes c on c.id = s.class_id
    where s.id = p_student and c.teacher_id = auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.teachers        enable row level security;
alter table public.classes         enable row level security;
alter table public.students        enable row level security;
alter table public.student_devices enable row level security;
alter table public.student_state   enable row level security;
alter table public.lesson_results  enable row level security;
alter table public.attempts        enable row level security;

-- Nothing is visible to signed-out visitors.
revoke all on all tables in schema public from anon;

-- teachers: a teacher manages only their own row.
-- Every table gets explicit grants: newer Supabase projects don't grant new tables to the API roles.
revoke all on public.teachers, public.classes, public.student_state from authenticated;
grant select, insert, update on public.teachers to authenticated;
grant select, insert, update, delete on public.classes to authenticated;
grant select, insert, update on public.student_state to authenticated;
drop policy if exists teachers_self on public.teachers;
create policy teachers_self on public.teachers for all to authenticated
  using (id = auth.uid() and public.is_full_user())
  with check (id = auth.uid() and public.is_full_user());

-- classes: teachers manage their own classes; a student can read their class (name only matters).
drop policy if exists classes_teacher on public.classes;
create policy classes_teacher on public.classes for all to authenticated
  using (teacher_id = auth.uid() and public.is_full_user())
  with check (teacher_id = auth.uid() and public.is_full_user());
drop policy if exists classes_student_read on public.classes;
create policy classes_student_read on public.classes for select to authenticated
  using (id = (select s.class_id from public.students s where s.id = public.my_student_id()));

-- students: PIN columns are never readable or writable from the API (column privileges);
-- inserts happen only through join_class(). Teachers may rename, set accommodations, delete.
revoke all on public.students from authenticated;
grant select (id, class_id, username, accommodations, created_at, last_active) on public.students to authenticated;
grant update (username, accommodations) on public.students to authenticated;
grant delete on public.students to authenticated;
drop policy if exists students_read on public.students;
create policy students_read on public.students for select to authenticated
  using (id = public.my_student_id() or public.teaches_class(class_id));
drop policy if exists students_teacher_update on public.students;
create policy students_teacher_update on public.students for update to authenticated
  using (public.teaches_class(class_id)) with check (public.teaches_class(class_id));
drop policy if exists students_teacher_delete on public.students;
create policy students_teacher_delete on public.students for delete to authenticated
  using (public.teaches_class(class_id));

-- student_devices: a device can see and remove (sign out) its own link; links are made by RPCs.
revoke all on public.student_devices from authenticated;
grant select, delete on public.student_devices to authenticated;
drop policy if exists devices_self on public.student_devices;
create policy devices_self on public.student_devices for select to authenticated using (auth_uid = auth.uid());
drop policy if exists devices_self_delete on public.student_devices;
create policy devices_self_delete on public.student_devices for delete to authenticated using (auth_uid = auth.uid());

-- student_state: the student reads/writes their own save; their teacher can read it.
drop policy if exists state_student on public.student_state;
create policy state_student on public.student_state for all to authenticated
  using (student_id = public.my_student_id()) with check (student_id = public.my_student_id());
drop policy if exists state_teacher_read on public.student_state;
create policy state_teacher_read on public.student_state for select to authenticated
  using (public.teaches_student(student_id));

-- lesson_results / attempts: append-only for the student, readable by the student and teacher.
revoke all on public.lesson_results, public.attempts from authenticated;
grant select, insert on public.lesson_results, public.attempts to authenticated;
drop policy if exists results_student_insert on public.lesson_results;
create policy results_student_insert on public.lesson_results for insert to authenticated
  with check (student_id = public.my_student_id());
drop policy if exists results_read on public.lesson_results;
create policy results_read on public.lesson_results for select to authenticated
  using (student_id = public.my_student_id() or public.teaches_student(student_id));
drop policy if exists attempts_student_insert on public.attempts;
create policy attempts_student_insert on public.attempts for insert to authenticated
  with check (student_id = public.my_student_id());
drop policy if exists attempts_read on public.attempts;
create policy attempts_read on public.attempts for select to authenticated
  using (student_id = public.my_student_id() or public.teaches_student(student_id));

-- Keep students.last_active fresh whenever a save is uploaded.
create or replace function public.touch_last_active() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.students set last_active = now() where id = new.student_id;
  return new;
end $$;
drop trigger if exists student_state_touch on public.student_state;
create trigger student_state_touch after insert or update on public.student_state
  for each row execute function public.touch_last_active();

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Student: create an account in a class and link this device to it.
create or replace function public.join_class(p_code text, p_username text, p_pin text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_class public.classes;
  v_student public.students;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception 'invalid_pin'; end if;
  if char_length(btrim(coalesce(p_username, ''))) not between 2 and 20 then raise exception 'invalid_username'; end if;
  select * into v_class from public.classes where join_code = upper(btrim(p_code));
  if not found then raise exception 'class_not_found'; end if;
  begin
    insert into public.students (class_id, username, pin_hash, accommodations)
    values (v_class.id, btrim(p_username), extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), v_class.default_accommodations)
    returning * into v_student;
  exception when unique_violation then
    raise exception 'username_taken';
  end;
  insert into public.student_devices (auth_uid, student_id) values (auth.uid(), v_student.id)
  on conflict (auth_uid) do update set student_id = excluded.student_id, created_at = now();
  return json_build_object('student_id', v_student.id, 'username', v_student.username,
    'class_id', v_class.id, 'class_name', v_class.name, 'class_code', v_class.join_code,
    'accommodations', v_student.accommodations);
end $$;

-- Student: sign in on a (new) device. Same generic error for unknown name and wrong PIN.
create or replace function public.student_login(p_code text, p_username text, p_pin text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_class public.classes;
  v_student public.students;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into v_class from public.classes where join_code = upper(btrim(p_code));
  if not found then raise exception 'class_not_found'; end if;
  select * into v_student from public.students
  where class_id = v_class.id and lower(btrim(username)) = lower(btrim(p_username));
  if not found then raise exception 'login_failed'; end if;
  if v_student.locked_until is not null and v_student.locked_until > now() then raise exception 'locked'; end if;
  if v_student.pin_hash <> extensions.crypt(coalesce(p_pin, ''), v_student.pin_hash) then
    update public.students
       set failed_logins = failed_logins + 1,
           locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' else locked_until end
     where id = v_student.id;
    return json_build_object('error', 'login_failed');  -- returned (not raised) so the counter update is kept
  end if;
  update public.students set failed_logins = 0, locked_until = null where id = v_student.id;
  insert into public.student_devices (auth_uid, student_id) values (auth.uid(), v_student.id)
  on conflict (auth_uid) do update set student_id = excluded.student_id, created_at = now();
  return json_build_object('student_id', v_student.id, 'username', v_student.username,
    'class_id', v_class.id, 'class_name', v_class.name, 'class_code', v_class.join_code,
    'accommodations', v_student.accommodations);
end $$;

-- Teacher: set a new PIN for a student and clear any lock.
create or replace function public.reset_student_pin(p_student uuid, p_pin text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.teaches_student(p_student) then raise exception 'forbidden'; end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception 'invalid_pin'; end if;
  update public.students
     set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), failed_logins = 0, locked_until = null
   where id = p_student;
end $$;

-- Teacher: give a class a new join code (e.g. if the old one leaked).
create or replace function public.regenerate_join_code(p_class uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if not public.teaches_class(p_class) then raise exception 'forbidden'; end if;
  loop
    v_code := public.new_join_code();
    begin
      update public.classes set join_code = v_code where id = p_class;
      return v_code;
    exception when unique_violation then
      -- try another code
    end;
  end loop;
end $$;

revoke execute on function public.join_class(text, text, text), public.student_login(text, text, text),
  public.reset_student_pin(uuid, text), public.regenerate_join_code(uuid) from public, anon;
grant execute on function public.join_class(text, text, text), public.student_login(text, text, text),
  public.reset_student_pin(uuid, text), public.regenerate_join_code(uuid) to authenticated;
