\set ON_ERROR_STOP 1
-- Test helpers ---------------------------------------------------------------
create schema t; grant usage on schema t to authenticated, anon;
create function t.as_user(p_uid uuid, p_anon boolean) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'is_anonymous', p_anon, 'role', 'authenticated')::text, false) $$;
create function t.ok(cond boolean, msg text) returns void language plpgsql as $$
  begin if cond is distinct from true then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
-- expect a statement to fail with an error containing `needle`
create function t.fails(stmt text, needle text, msg text) returns void language plpgsql as $$
  begin execute stmt; raise exception 'FAIL (no error): %', msg;
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
    if position(needle in sqlerrm) = 0 then raise exception 'FAIL: % (got "%")', msg, sqlerrm; end if;
    raise notice 'ok: % (%)', msg, sqlerrm;
  end $$;
grant execute on all functions in schema t to authenticated, anon;
create table t.v (k text primary key, v text); grant all on t.v to authenticated, anon;

insert into auth.users (id, is_anonymous) values
 ('00000000-0000-0000-0000-0000000000a1', false), ('00000000-0000-0000-0000-0000000000a2', false),
 ('00000000-0000-0000-0000-0000000000d1', true),  ('00000000-0000-0000-0000-0000000000d2', true),
 ('00000000-0000-0000-0000-0000000000d3', true);
\set T1 '''00000000-0000-0000-0000-0000000000a1'''
\set T2 '''00000000-0000-0000-0000-0000000000a2'''
\set D1 '''00000000-0000-0000-0000-0000000000d1'''
\set D2 '''00000000-0000-0000-0000-0000000000d2'''
\set D3 '''00000000-0000-0000-0000-0000000000d3'''

-- Teachers -------------------------------------------------------------------
set role authenticated;
select t.as_user(:T1, false);
insert into public.teachers (id, display_name) values (auth.uid(), 'Teacher One');
insert into public.classes (teacher_id, name) values (auth.uid(), 'Class A');
insert into t.v select 'codeA', join_code from public.classes where name = 'Class A';
insert into t.v select 'classA', id from public.classes where name = 'Class A';
select t.ok((select join_code ~ '^[A-HJ-NP-Z2-9]{6}$' from public.classes where name = 'Class A'), 'join code format');
select t.fails($$insert into public.classes (teacher_id, name) values ('00000000-0000-0000-0000-0000000000a2', 'stolen')$$, 'row-level security', 'teacher cannot create a class for someone else');

select t.as_user(:T2, false);
insert into public.teachers (id, display_name) values (auth.uid(), 'Teacher Two');
insert into public.classes (teacher_id, name) values (auth.uid(), 'Class B');
select t.ok((select count(*) from public.classes) = 1, 'teacher sees only own classes');

-- Students join --------------------------------------------------------------
select t.as_user(:D1, true);
select t.ok((public.join_class((select v from t.v where k='codeA'), 'Noa', '1234') ->> 'username') = 'Noa', 'student joins class');
insert into t.v select 'noa', public.my_student_id();
select t.as_user(:D2, true);
select t.fails($$select public.join_class((select v from t.v where k='codeA'), ' noa ', '9999')$$, 'username_taken', 'usernames unique per class (case/space-insensitive)');
select t.fails($$select public.join_class('ZZZZZZ', 'Omer', '1111')$$, 'class_not_found', 'unknown class code');
select t.fails($$select public.join_class((select v from t.v where k='codeA'), 'Omer', '12a4')$$, 'invalid_pin', 'PIN must be 4 digits');
select t.fails($$select public.join_class((select v from t.v where k='codeA'), 'x', '1234')$$, 'invalid_username', 'username length');
select public.join_class(lower((select v from t.v where k='codeA')), 'Omer', '1111');
insert into t.v select 'omer', public.my_student_id();

-- Student data isolation ------------------------------------------------------
select t.as_user(:D1, true);
insert into public.student_state (student_id, state, xp) values (public.my_student_id(), '{"v":2,"xp":40}', 40);
insert into public.attempts (client_id, student_id, item_id, exercise_type, result) values (gen_random_uuid(), public.my_student_id(), 'greet.hello', 'choose', 'wrong');
insert into public.lesson_results (client_id, student_id, unit_id, lesson, stars, seconds) values (gen_random_uuid(), public.my_student_id(), 'abc1', 0, 3, 120);
select t.fails($$insert into public.attempts (client_id, student_id, item_id, exercise_type, result) values (gen_random_uuid(), (select v::uuid from t.v where k='omer'), 'x', 'choose', 'wrong')$$, 'row-level security', 'student cannot write another student''s attempts');
select t.fails($$insert into public.student_state (student_id, state) values ((select v::uuid from t.v where k='omer'), '{}')$$, 'row-level security', 'student cannot write another student''s save');
select t.ok((select count(*) from public.students) = 1, 'student sees only own student row');
select t.ok((select count(*) from public.classes) = 1, 'student sees own class');
select t.fails($$select pin_hash from public.students$$, 'permission denied', 'PIN hash is not readable');
update public.students set accommodations = '{"hearts":true}' where id = public.my_student_id();
select t.ok((select accommodations = '{}' from public.students), 'student cannot change own accommodations');
select t.fails($$insert into public.teachers (id, display_name) values (auth.uid(), 'fake')$$, 'row-level security', 'anonymous device cannot become a teacher');
select t.fails($$insert into public.classes (teacher_id, name) values (auth.uid(), 'x')$$, 'row-level security', 'anonymous device cannot create classes');
select t.fails($$update public.student_state set xp = 9 where false; delete from public.attempts$$, 'permission denied', 'attempts are append-only');
select t.as_user(:D2, true);
select t.ok((select count(*) from public.student_state) = 0, 'other student cannot read Noa''s save');
select t.ok((select count(*) from public.attempts) = 0, 'other student cannot read Noa''s attempts');

-- Teacher views ---------------------------------------------------------------
select t.as_user(:T1, false);
select t.ok((select count(*) from public.students) = 2, 'teacher sees own class roster');
select t.ok((select xp from public.student_state) = 40, 'teacher reads student save');
select t.ok((select count(*) from public.attempts) = 1 and (select count(*) from public.lesson_results) = 1, 'teacher reads attempts and lesson results');
select t.ok((select last_active is not null from public.students where username = 'Noa'), 'last_active updated by save');
update public.students set accommodations = '{"readAloud":true,"hearts":false}' where username = 'Noa';
select t.ok((select accommodations ->> 'readAloud' = 'true' from public.students where username = 'Noa'), 'teacher sets accommodations');
select t.fails($$insert into public.attempts (client_id, student_id, item_id, exercise_type, result) values (gen_random_uuid(), (select v::uuid from t.v where k='noa'), 'x', 'choose', 'correct')$$, 'row-level security', 'teacher cannot fake student attempts');
select t.as_user(:T2, false);
select t.ok((select count(*) from public.students) = 0 and (select count(*) from public.student_state) = 0, 'other teacher sees nothing');
select t.fails($$select public.reset_student_pin((select v::uuid from t.v where k='noa'), '0000')$$, 'forbidden', 'other teacher cannot reset PIN');
select t.fails($$select public.regenerate_join_code((select v::uuid from t.v where k='classA'))$$, 'forbidden', 'other teacher cannot change another class''s code');
select public.regenerate_join_code(id) from public.classes;  -- own class: allowed
update public.students set username = 'hacked';
select t.as_user(:T1, false);
select t.ok((select count(*) from public.students where username = 'hacked') = 0, 'other teacher cannot rename students');

-- Login on a second device + lockout --------------------------------------------
select t.as_user(:D3, true);
select t.ok((public.student_login((select v from t.v where k='codeA'), 'NOA', '0000') ->> 'error') = 'login_failed', 'wrong PIN rejected');
select public.student_login((select v from t.v where k='codeA'), 'noa', '0000') from generate_series(1, 4);
select t.fails($$select public.student_login((select v from t.v where k='codeA'), 'noa', '1234')$$, 'locked', 'locked after 5 wrong PINs, even with the right PIN');
select t.ok(public.my_student_id() is null, 'locked device not linked');
select t.as_user(:T1, false);
select public.reset_student_pin((select v::uuid from t.v where k='noa'), '4321');
select t.as_user(:D3, true);
select t.ok((public.student_login((select v from t.v where k='codeA'), 'noa', '4321') ->> 'username') = 'Noa', 'teacher reset unlocks; new PIN works');
select t.ok((select xp from public.student_state) = 40, 'second device sees the same save');
select t.as_user(:D1, true);
select t.ok(public.my_student_id() is not null, 'first device still signed in (multi-device)');
select t.fails($$select public.student_login((select v from t.v where k='codeA'), 'ghost', '1234')$$, 'login_failed', 'unknown username: generic error');

-- Sign out removes only this device's link
delete from public.student_devices where auth_uid = auth.uid();
select t.ok(public.my_student_id() is null, 'sign-out unlinks this device');
select t.as_user(:D3, true);
select t.ok(public.my_student_id() is not null, 'other device unaffected');

-- Signed-out visitors ----------------------------------------------------------
reset role; select set_config('request.jwt.claims', '', false); set role anon;
select t.fails($$select * from public.classes$$, 'permission denied', 'anon cannot read classes');
select t.fails($$select public.join_class('AAAAAA', 'x1', '1234')$$, 'permission denied', 'anon cannot call join_class');

-- Teacher deletes a student: data cascades ------------------------------------------
reset role; set role authenticated; select t.as_user(:T1, false);
delete from public.students where username = 'Noa';
reset role;
select t.ok((select count(*) from public.student_state) = 0 and (select count(*) from public.attempts) = 0 and (select count(*) from public.student_devices where student_id = (select v::uuid from t.v where k='noa')) = 0, 'deleting a student removes their data');
