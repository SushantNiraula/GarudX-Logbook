\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t; grant usage on schema t to anon, authenticated;
create table t.results (n serial, label text, pass bool, detail text);
grant insert on t.results to anon, authenticated; grant usage on sequence t.results_n_seq to anon, authenticated;
-- expect the statement to succeed and return `want` as text (null = don't care)
create function t.yes(label text, q text, want text default null) returns void language plpgsql as $$
declare got text; begin
  execute q into got;
  insert into t.results(label, pass, detail) values (label, want is null or got = want, 'got '||coalesce(got,'∅'));
exception when others then insert into t.results(label, pass, detail) values (label, false, 'ERR '||sqlerrm); end $$;
create function t.no(label text, q text) returns void language plpgsql as $$
begin execute q; insert into t.results(label, pass, detail) values (label, false, 'unexpectedly succeeded');
exception when others then insert into t.results(label, pass, detail) values (label, true, sqlerrm); end $$;
grant execute on all functions in schema t to anon, authenticated;
create table t.ids (k text primary key, v text); grant select on t.ids to anon, authenticated;
create function t.id(k text) returns text language sql stable security definer as $$ select v from t.ids where ids.k = $1 $$;
grant execute on function t.id(text) to anon, authenticated;

update private.settings set admin_email = 'Boss@GarudX.com';

-- sign-up gate (runs as the auth service, i.e. postgres here)
select t.no('stranger cannot sign up', $$insert into auth.users(email) values ('random@gmail.com')$$);
select t.no('invite token too short rejected', $$insert into auth.users(email, raw_user_meta_data) values ('x@y.com', '{"invite_token":"abc"}')$$);
insert into auth.users(email) values ('boss@garudx.com');
select t.yes('admin email bootstraps (case-insensitive)', $$select p.role from auth.users u join public.profiles p on p.id = u.id where u.email='boss@garudx.com'$$, 'admin');
insert into t.ids select 'boss', id from auth.users where email='boss@garudx.com';
select t.no('admin email cannot bootstrap twice', $$insert into auth.users(email) values ('BOSS@garudx.com')$$);

-- act as someone
create function t.act(who text, aal text default 'aal2') returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', t.id(who), 'role','authenticated','aal',aal)::text, false); end $$;
grant execute on function t.act(text, text) to anon, authenticated;

-- admin invites two people
select t.act('boss'); set role authenticated;
select t.yes('admin creates invite A', $$select length(public.create_invite('alice@garudx.com','Alice'))::text$$, '48');
reset role;
-- capture real tokens (we can't read them back, so create via a privileged wrapper that mimics the RPC)
delete from public.invites;
select t.act('boss');
set role authenticated;
create temp table tok as select public.create_invite('alice@garudx.com','Alice') a, public.create_invite('bob@garudx.com','Bob') b;
reset role;
grant select on tok to anon, authenticated;
insert into t.ids select 'tokA', a from tok; insert into t.ids select 'tokB', b from tok;
select t.yes('invites store only hashes', $$select count(*)::text from public.invites where token_hash in (select a from tok union select b from tok)$$, '0');

set role anon;
select t.yes('anon invite_info shows email', $$select email from public.invite_info(t.id('tokA'))$$, 'alice@garudx.com');
select t.yes('anon invite_info junk -> nothing', $$select count(*)::text from public.invite_info(repeat('0',48))$$, '0');
select t.no('anon cannot read invites table', $$select count(*) from public.invites$$);
select t.no('anon cannot read entries', $$select count(*) from public.entries$$);
select t.no('anon cannot create invite', $$select public.create_invite('evil@x.com')$$);
select t.yes('anon heartbeat ok', $$select (public.heartbeat() is not null)::text$$, 'true');
reset role;

select t.no('wrong token rejected', format($$insert into auth.users(email, raw_user_meta_data) values ('alice@garudx.com', '{"invite_token":"%s"}')$$, t.id('tokB')));
insert into auth.users(email, raw_user_meta_data) select 'Alice@garudx.com', json_build_object('invite_token', t.id('tokA'), 'full_name', 'Alice S')::jsonb;
select t.yes('alice joins with her token', $$select p.role||'/'||p.full_name from auth.users u join public.profiles p on p.id=u.id where u.email='Alice@garudx.com'$$, 'member/Alice S');
select t.yes('alice invite marked used', $$select (used_at is not null)::text from public.invites where email='alice@garudx.com'$$, 'true');
select t.yes('token removed from user metadata', $$select (raw_user_meta_data ? 'invite_token')::text from auth.users where email='Alice@garudx.com'$$, 'false');
select t.no('token cannot be reused', format($$insert into auth.users(email, raw_user_meta_data) values ('alice@garudx.com', '{"invite_token":"%s"}')$$, t.id('tokA')));
insert into auth.users(email, raw_user_meta_data) select 'bob@garudx.com', json_build_object('invite_token', t.id('tokB'))::jsonb;
insert into t.ids select 'alice', id from auth.users where email='Alice@garudx.com';
insert into t.ids select 'bob', id from auth.users where email='bob@garudx.com';
insert into auth.mfa_factors(user_id) select v::uuid from t.ids where k in ('alice','bob');

-- admin sets up a project
select t.act('boss'); set role authenticated;
select t.yes('admin creates project', $$with p as (insert into public.projects(name, code) values ('VTOL Mk2','VT2') returning id) select count(*)::text from p$$, '1');
select t.yes('admin creates 2nd project', $$with p as (insert into public.projects(name) values ('Agri drone') returning id) select count(*)::text from p$$, '1');
reset role;
insert into t.ids select 'p1', id from public.projects where code='VT2';
insert into t.ids select 'p2', id from public.projects where name='Agri drone';

-- Alice works
select t.act('alice'); set role authenticated;
select t.yes('alice logs entry 1', format($$with e as (insert into public.entries(date, project_id, task, hours) values ('2026-12-08','%s','Servo wiring',3) returning id) select count(*)::text from e$$, t.id('p1')), '1');
select t.yes('alice logs entry 2 same day other project', format($$with e as (insert into public.entries(date, project_id, task, hours, status) values ('2026-12-08','%s','Spray test',2,'blocked') returning id) select count(*)::text from e$$, t.id('p2')), '1');
select t.no('alice cannot log as bob', format($$insert into public.entries(user_id, date, task) values ('%s','2026-12-08','fake')$$, t.id('bob')));
select t.yes('alice sees projects', $$select count(*)::text from public.projects$$, '2');
select t.no('alice cannot create project', $$insert into public.projects(name) values ('mine')$$);
select t.yes('alice cannot rename project (0 rows)', $$with u as (update public.projects set name='x' returning 1) select count(*)::text from u$$, '0');
select t.yes('alice sees only her profile', $$select count(*)::text from public.profiles$$, '1');
select t.no('alice cannot make herself admin', $$update public.profiles set role='admin' where id = auth.uid()$$);
select t.yes('alice can rename herself', $$with u as (update public.profiles set full_name='Alice Sharma' where id=auth.uid() returning 1) select count(*)::text from u$$, '1');
select t.no('alice cannot invite', $$select public.create_invite('friend@x.com')$$);
select t.yes('alice cannot read invites (0 rows)', $$select count(*)::text from public.invites$$, '0');
select t.yes('alice cannot read audit (0 rows)', $$select count(*)::text from public.audit_log$$, '0');
select t.no('alice cannot reset 2FA', format($$select public.admin_reset_2fa('%s')$$, t.id('bob')));
select t.yes('alice reports issue', format($$with i as (insert into public.issues(title, severity, project_id) values ('ESC hot','high','%s') returning id) select count(*)::text from i$$, t.id('p1')), '1');
select t.yes('alice storage own folder ok', format($$with o as (insert into storage.objects(bucket_id, name) values ('files','%s/2026/a.jpg') returning 1) select count(*)::text from o$$, t.id('alice')), '1');
select t.no('alice storage in bob folder refused', format($$insert into storage.objects(bucket_id, name) values ('files','%s/2026/x.jpg')$$, t.id('bob')));
reset role;
insert into t.ids select 'e1', id from public.entries where task='Servo wiring';
insert into t.ids select 'i1', id from public.issues where title='ESC hot';

-- Alice without 2FA
select t.act('alice','aal1'); set role authenticated;
select t.yes('aal1: alice sees no entries', $$select count(*)::text from public.entries$$, '0');
select t.no('aal1: alice cannot insert', $$insert into public.entries(date, task) values ('2026-12-08','x')$$);
select t.yes('aal1: no storage reads', $$select count(*)::text from storage.objects$$, '0');
reset role;

-- Bob: cannot see Alice's work
select t.act('bob'); set role authenticated;
select t.yes('bob sees 0 entries', $$select count(*)::text from public.entries$$, '0');
select t.yes('bob cannot edit alice entry (0 rows)', format($$with u as (update public.entries set what='hack' where id='%s' returning 1) select count(*)::text from u$$, t.id('e1')), '0');
select t.yes('bob cannot delete alice entry (0 rows)', format($$with u as (delete from public.entries where id='%s' returning 1) select count(*)::text from u$$, t.id('e1')), '0');
select t.yes('bob sees 0 issues', $$select count(*)::text from public.issues$$, '0');
select t.yes('bob sees 0 of alice files', $$select count(*)::text from storage.objects$$, '0');
select t.yes('bob sees only himself', $$select count(*)::text from public.profiles$$, '1');
insert into public.entries(date, task) values ('2026-12-08','bob work');
select t.no('bob cannot hand his entry to alice', format($$update public.entries set user_id='%s' where user_id=auth.uid()$$, t.id('alice')));
reset role;

-- Admin sees all
select t.act('boss'); set role authenticated;
select t.yes('admin sees all entries', $$select count(*)::text from public.entries$$, '3');
select t.yes('admin sees all profiles', $$select count(*)::text from public.profiles$$, '3');
select t.yes('admin sees alice files', $$select count(*)::text from storage.objects$$, '1');
select t.yes('admin cannot write entries as alice (0 rows)', format($$with u as (update public.entries set what='x' where id='%s' returning 1) select count(*)::text from u$$, t.id('e1')), '0');
select t.yes('admin assigns issue to bob', format($$with u as (update public.issues set owner_id='%s' where id='%s' returning 1) select count(*)::text from u$$, t.id('bob'), t.id('i1')), '1');
select t.yes('admin reads audit', $$select (count(*) > 5)::text from public.audit_log$$, 'true');
select t.no('admin cannot demote self as only admin', $$update public.profiles set role='member' where id=auth.uid()$$);
select t.yes('admin deactivates bob', format($$with u as (update public.profiles set active=false where id='%s' returning 1) select count(*)::text from u$$, t.id('bob')), '1');
select t.yes('admin resets alice 2FA', format($$select public.admin_reset_2fa('%s')::text$$, t.id('alice')), '');
select t.no('admin cannot reset own 2FA', $$select public.admin_reset_2fa(auth.uid())$$);
select t.no('admin cannot invite existing member', $$select public.create_invite('alice@garudx.com')$$);
reset role;
select t.yes('alice factors gone', format($$select count(*)::text from auth.mfa_factors where user_id='%s'$$, t.id('alice')), '0');

-- Deactivated Bob
select t.act('bob'); set role authenticated;
select t.yes('inactive bob sees nothing (issue assigned)', $$select count(*)::text from public.issues$$, '0');
select t.no('inactive bob cannot insert', $$insert into public.entries(date, task) values ('2026-12-08','x')$$);
select t.yes('inactive bob cannot reactivate himself (0 rows)', $$with u as (update public.profiles set active=true where id=auth.uid() returning 1) select count(*)::text from u$$, '0');
reset role;
select t.act('alice'); set role authenticated;
select t.yes('alice attaches issue photo', format($$with o as (insert into storage.objects(bucket_id, name) values ('files','%1$s/2026/issue.jpg') returning 1), f as (insert into public.files(issue_id, path, name) values ('%2$s','%1$s/2026/issue.jpg','issue.jpg') returning 1) select (select count(*) from o)+(select count(*) from f)||''$$, t.id('alice'), t.id('i1')), '2');
reset role;
select t.act('boss'); set role authenticated;
select t.yes('admin reactivates bob', format($$with u as (update public.profiles set active=true where id='%s' returning 1) select count(*)::text from u$$, t.id('bob')), '1');
reset role;
select t.act('bob'); set role authenticated;
select t.yes('owner bob sees assigned issue', $$select count(*)::text from public.issues$$, '1');
select t.yes('owner bob sees alice issue photo in storage', $$select count(*)::text from storage.objects where name like '%/issue.jpg'$$, '1');
select t.yes('owner bob cannot see alice entry photo', $$select count(*)::text from storage.objects where name like '%/a.jpg'$$, '0');
select t.yes('owner bob updates status', format($$with u as (update public.issues set status='investigating' where id='%s' returning 1) select count(*)::text from u$$, t.id('i1')), '1');
select t.yes('bob sees no profiles but his', $$select count(*)::text from public.profiles$$, '1');
reset role;

-- calendar
select t.act('boss'); set role authenticated;
select t.yes('admin creates event', $$with e as (insert into public.events(title, category, venue, date, start_time) values ('Flight demo','Demo','Field A','2026-12-10','10:00') returning id) select count(*)::text from e$$, '1');
reset role;
insert into t.ids select 'ev1', id from public.events where title='Flight demo';
select t.act('boss'); set role authenticated;
select t.yes('admin adds bob to event', format($$with x as (insert into public.event_people values ('%s','%s') returning 1) select count(*)::text from x$$, t.id('ev1'), t.id('bob')), '1');
reset role;
select t.act('alice'); set role authenticated;
select t.yes('member sees event', $$select count(*)::text from public.events$$, '1');
select t.yes('member sees who is needed', $$select count(*)::text from public.event_people$$, '1');
select t.no('member cannot create event', $$insert into public.events(title, date) values ('x','2026-12-11')$$);
select t.yes('member cannot edit event (0 rows)', $$with u as (update public.events set title='x' returning 1) select count(*)::text from u$$, '0');
select t.yes('member cannot delete event (0 rows)', $$with u as (delete from public.events returning 1) select count(*)::text from u$$, '0');
select t.no('member cannot add people', format($$insert into public.event_people values ('%s','%s')$$, t.id('ev1'), t.id('alice')));
select t.yes('member team_directory has names', $$select count(*)::text from public.team_directory()$$, '3');
select t.yes('team_directory has no emails', $$select (count(*) filter (where full_name like '%@%'))::text from public.team_directory()$$, '0');
reset role;
select t.act('alice','aal1'); set role authenticated;
select t.yes('aal1 sees no events', $$select count(*)::text from public.events$$, '0');
select t.yes('aal1 team_directory empty', $$select count(*)::text from public.team_directory()$$, '0');
reset role;
set role anon;
select t.no('anon cannot read events', $$select count(*) from public.events$$);
select t.no('anon cannot call team_directory', $$select count(*) from public.team_directory()$$);
reset role;
select t.act('boss'); set role authenticated;
select t.yes('admin edits event', format($$with u as (update public.events set venue='Field B' where id='%s' returning 1) select count(*)::text from u$$, t.id('ev1')), '1');
reset role;

-- notices
select t.act('boss'); set role authenticated;
select t.yes('admin posts notice', $$with n as (insert into public.notices(title, body) values ('Tomorrow','Bring batteries') returning id) select count(*)::text from n$$, '1');
reset role;
insert into t.ids select 'n1', id from public.notices where title='Tomorrow';
select t.act('boss'); set role authenticated;
select t.yes('admin attaches photo to notice', format($$with o as (insert into storage.objects(bucket_id, name) values ('files','%1$s/2026/plan.jpg') returning 1), f as (insert into public.files(notice_id, path, name) values ('%2$s','%1$s/2026/plan.jpg','plan.jpg') returning 1) select (select count(*) from o)+(select count(*) from f)||''$$, t.id('boss'), t.id('n1')), '2');
reset role;
select t.act('alice'); set role authenticated;
select t.yes('member reads notice', $$select count(*)::text from public.notices$$, '1');
select t.yes('member sees notice file row', $$select count(*)::text from public.files where notice_id is not null$$, '1');
select t.yes('member can open notice photo', $$select count(*)::text from storage.objects where name like '%/plan.jpg'$$, '1');
select t.no('member cannot post notice', $$insert into public.notices(title) values ('x')$$);
select t.yes('member cannot edit notice (0 rows)', $$with u as (update public.notices set body='x' returning 1) select count(*)::text from u$$, '0');
select t.yes('member cannot delete notice (0 rows)', $$with u as (delete from public.notices returning 1) select count(*)::text from u$$, '0');
select t.no('member cannot attach to notice', format($$insert into public.files(notice_id, path, name) values ('%s','%s/2026/x.jpg','x')$$, t.id('n1'), t.id('alice')));
select t.yes('member marks read', format($$with r as (insert into public.notice_reads(notice_id) values ('%s') returning 1) select count(*)::text from r$$, t.id('n1')), '1');
select t.no('member cannot mark read for bob', format($$insert into public.notice_reads(notice_id, user_id) values ('%s','%s')$$, t.id('n1'), t.id('bob')));
reset role;
select t.act('bob'); set role authenticated;
select t.yes('bob cannot see alice read receipt', $$select count(*)::text from public.notice_reads$$, '0');
select t.yes('bob still cannot open alice entry photo', $$select count(*)::text from storage.objects where name like '%/a.jpg'$$, '0');
reset role;
select t.act('boss'); set role authenticated;
select t.yes('admin sees read receipts', $$select count(*)::text from public.notice_reads$$, '1');
reset role;
select t.act('alice','aal1'); set role authenticated;
select t.yes('aal1 sees no notices', $$select count(*)::text from public.notices$$, '0');
reset role;

-- tasks
select t.act('boss'); set role authenticated;
select t.yes('admin assigns task to alice', format($$with k as (insert into public.tasks(title, assignee_id, project_id, due_date) values ('Charge packs','%s','%s','2026-12-10') returning id) select count(*)::text from k$$, t.id('alice'), t.id('p1')), '1');
select t.yes('admin assigns task to bob', format($$with k as (insert into public.tasks(title, assignee_id) values ('Bob job','%s') returning id) select count(*)::text from k$$, t.id('bob')), '1');
reset role;
insert into t.ids select 'k1', id from public.tasks where title='Charge packs';
insert into t.ids select 'k2', id from public.tasks where title='Bob job';
select t.act('alice'); set role authenticated;
select t.yes('alice sees only her task', $$select count(*)::text from public.tasks$$, '1');
select t.no('alice cannot create task', format($$insert into public.tasks(title, assignee_id) values ('x','%s')$$, t.id('alice')));
select t.yes('alice starts her task', format($$with u as (update public.tasks set status='in_progress' where id='%s' returning 1) select count(*)::text from u$$, t.id('k1')), '1');
select t.no('alice cannot change due date', format($$update public.tasks set due_date='2027-01-01' where id='%s'$$, t.id('k1')));
select t.no('alice cannot reassign', format($$update public.tasks set assignee_id='%s' where id='%s'$$, t.id('bob'), t.id('k1')));
select t.no('alice cannot cancel', format($$update public.tasks set status='cancelled' where id='%s'$$, t.id('k1')));
select t.yes('alice cannot touch bob task (0 rows)', format($$with u as (update public.tasks set status='done' where id='%s' returning 1) select count(*)::text from u$$, t.id('k2')), '0');
select t.yes('alice logs work on her task', format($$with e as (insert into public.entries(date, task, task_id) values ('2026-12-09','Charge packs','%s') returning 1) select count(*)::text from e$$, t.id('k1')), '1');
select t.no('alice cannot log on bob task', format($$insert into public.entries(date, task, task_id) values ('2026-12-09','x','%s')$$, t.id('k2')));
select t.yes('alice finishes task, done_at set', format($$with u as (update public.tasks set status='done' where id='%s' returning done_at) select (done_at is not null)::text from u$$, t.id('k1')), 'true');
select t.yes('alice cannot delete task (0 rows)', $$with u as (delete from public.tasks returning 1) select count(*)::text from u$$, '0');
reset role;
select t.act('boss'); set role authenticated;
select t.yes('admin sees all tasks', $$select count(*)::text from public.tasks$$, '2');
reset role;

-- replies
select t.act('boss'); set role authenticated;
select t.yes('admin replies on alice entry', format($$with c as (insert into public.entry_comments(entry_id, body) values ('%s','Use the new charger') returning 1) select count(*)::text from c$$, t.id('e1')), '1');
reset role;
select t.act('alice'); set role authenticated;
select t.yes('alice sees reply', $$select count(*)::text from public.entry_comments$$, '1');
select t.yes('alice answers', format($$with c as (insert into public.entry_comments(entry_id, body) values ('%s','Ok') returning 1) select count(*)::text from c$$, t.id('e1')), '1');
select t.yes('alice clears replies', $$with u as (update public.profiles set replies_seen_at=now() where id=auth.uid() returning 1) select count(*)::text from u$$, '1');
reset role;
select t.act('bob'); set role authenticated;
select t.yes('bob cannot read alice thread', $$select count(*)::text from public.entry_comments$$, '0');
select t.no('bob cannot comment on alice entry', format($$insert into public.entry_comments(entry_id, body) values ('%s','hi')$$, t.id('e1')));
select t.yes('bob cannot delete alice comment (0 rows)', $$with u as (delete from public.entry_comments returning 1) select count(*)::text from u$$, '0');
reset role;
select t.act('alice','aal1'); set role authenticated;
select t.yes('aal1 no tasks', $$select count(*)::text from public.tasks$$, '0');
select t.yes('aal1 no replies', $$select count(*)::text from public.entry_comments$$, '0');
reset role;

-- private messages
select t.act('alice'); set role authenticated;
select t.yes('member sees admin list', $$select count(*)::text from public.admin_directory()$$, '1');
select t.yes('member messages admin', format($$with m as (insert into public.messages(recipient_id, body) values ('%s','Can I take the Hydra wiring?') returning 1) select count(*)::text from m$$, t.id('boss')), '1');
select t.no('member cannot message member', format($$insert into public.messages(recipient_id, body) values ('%s','hey')$$, t.id('bob')));
select t.no('cannot send as someone else', format($$insert into public.messages(sender_id, recipient_id, body) values ('%s','%s','fake')$$, t.id('bob'), t.id('boss')));
select t.no('empty message refused', format($$insert into public.messages(recipient_id, body) values ('%s','   ')$$, t.id('boss')));
select t.yes('sender cannot mark own as read (0 rows)', $$with u as (update public.messages set read_at=now() returning 1) select count(*)::text from u$$, '0');
reset role;
select t.act('boss'); set role authenticated;
select t.yes('admin reads it', $$select count(*)::text from public.messages$$, '1');
select t.yes('admin marks read', $$with u as (update public.messages set read_at=now() where recipient_id=auth.uid() returning 1) select count(*)::text from u$$, '1');
select t.no('admin cannot edit body', $$update public.messages set body='changed' where recipient_id=auth.uid()$$);
select t.yes('admin replies', format($$with m as (insert into public.messages(recipient_id, body) values ('%s','Yes, start tomorrow') returning 1) select count(*)::text from m$$, t.id('alice')), '1');
select t.no('no delete for anyone', $$delete from public.messages$$);
reset role;
-- make bob a second admin: he must NOT see alice<->boss
select t.act('boss');
update public.profiles set role='admin' where id = t.id('bob')::uuid;
select t.act('bob'); set role authenticated;
select t.yes('other admin cannot read the conversation', $$select count(*)::text from public.messages$$, '0');
select t.yes('messages not in audit log', $$select count(*)::text from public.audit_log where table_name='messages'$$, '0');
reset role;
select t.act('alice'); set role authenticated;
select t.yes('member can now message second admin', format($$with m as (insert into public.messages(recipient_id, body) values ('%s','hi') returning 1) select count(*)::text from m$$, t.id('bob')), '1');
select t.yes('member sees both admins', $$select count(*)::text from public.admin_directory()$$, '2');
reset role;
select t.act('boss'); set role authenticated;
select t.yes('boss cannot read alice->bob', $$select count(*)::text from public.messages where recipient_id <> auth.uid() and sender_id <> auth.uid()$$, '0');
reset role;
select t.act('alice','aal1'); set role authenticated;
select t.yes('aal1 no messages', $$select count(*)::text from public.messages$$, '0');
reset role;
set role anon;
select t.no('anon cannot read messages', $$select count(*) from public.messages$$);
reset role;

-- finance (bob back to member for these checks)
select t.act('boss');
update public.profiles set role='member' where id = t.id('bob')::uuid;
select t.act('alice'); set role authenticated;
select t.no('lunch refused before rate is set', $$insert into public.claims(kind, amount, date) values ('lunch', 1, '2026-12-09')$$);
reset role;
select t.act('boss'); set role authenticated;
select t.yes('admin sets lunch rate', $$with u as (update public.finance_settings set lunch_rate=150 returning 1) select count(*)::text from u$$, '1');
select t.yes('admin adds expense', format($$with l as (insert into public.ledger(kind, amount, category, project_id, date) values ('expense', 5000, 'Office rent', null, '2026-12-01') returning 1) select count(*)::text from l$$), '1');
select t.yes('admin adds project expense', format($$with l as (insert into public.ledger(kind, amount, category, project_id, date) values ('expense', 1200, 'Components', '%s', '2026-12-02') returning 1) select count(*)::text from l$$, t.id('p1')), '1');
select t.yes('admin adds income', $$with l as (insert into public.ledger(kind, amount, category, date) values ('income', 90000, 'Client payment', '2026-12-03') returning 1) select count(*)::text from l$$, '1');
select t.no('negative amount refused', $$insert into public.ledger(kind, amount) values ('expense', -5)$$);
select t.yes('admin sets salary', format($$with s as (insert into public.salaries(user_id, monthly_amount) values ('%s', 40000) returning 1) select count(*)::text from s$$, t.id('alice')), '1');
select t.yes('admin pays salary', format($$select (public.pay_salary('%s', 2083, 8, 40000, '2026-12-14', 'bank', 'Alice') is not null)::text$$, t.id('alice')), 'true');
select t.no('salary cannot be paid twice for a month', format($$select public.pay_salary('%s', 2083, 8, 40000, '2026-12-14', 'bank', 'Alice')$$, t.id('alice')));
select t.yes('admin adds repeating bill', $$with r as (insert into public.payment_reminders(title, amount, due_date, repeat_monthly, category) values ('Internet', 2000, '2027-01-31', true, 'Internet') returning 1) select count(*)::text from r$$, '1');
reset role;
insert into t.ids select 'rem1', id from public.payment_reminders where title='Internet';
select t.act('boss'); set role authenticated;
select t.yes('pay bill schedules next month', format($$select (public.pay_reminder('%s', 2000, '2027-01-30', 'eSewa') is not null)::text$$, t.id('rem1')), 'true');
select t.yes('next bill due end of Feb', $$select due_date::text from public.payment_reminders where title='Internet' and paid_on is null$$, '2027-02-28');
reset role;

select t.act('alice'); set role authenticated;
select t.yes('member ticks lunch, rate applied', $$with c as (insert into public.claims(kind, amount, date) values ('lunch', 9999, '2026-12-09') returning amount) select amount::text from c$$, '150.00');
select t.no('only one lunch per day', $$insert into public.claims(kind, amount, date) values ('lunch', 1, '2026-12-09')$$);
select t.yes('member claims expense', format($$with c as (insert into public.claims(kind, amount, description, project_id, date, status) values ('expense', 450, 'Taxi to field', '%s', '2026-12-09', 'paid') returning status) select status from c$$, t.id('p1')), 'submitted');
select t.yes('member sees own claims', $$select count(*)::text from public.claims$$, '2');
select t.no('member cannot approve own claim', $$update public.claims set status='approved' where kind='expense'$$);
select t.no('member cannot raise lunch amount', $$update public.claims set amount=500 where kind='lunch'$$);
select t.yes('member edits pending expense', $$with u as (update public.claims set amount=400 where kind='expense' returning 1) select count(*)::text from u$$, '1');
select t.yes('member cannot read money book', $$select count(*)::text from public.ledger$$, '0');
select t.yes('member cannot read salaries', $$select count(*)::text from public.salaries$$, '0');
select t.yes('member cannot read salary payments', $$select count(*)::text from public.salary_payments$$, '0');
select t.yes('member cannot read bills', $$select count(*)::text from public.payment_reminders$$, '0');
select t.no('member cannot add to money book', $$insert into public.ledger(kind, amount) values ('income', 1)$$);
select t.yes('member cannot change lunch rate (0 rows)', $$with u as (update public.finance_settings set lunch_rate=999 returning 1) select count(*)::text from u$$, '0');
select t.yes('member reads lunch rate', $$select lunch_rate::text from public.finance_settings$$, '150.00');
select t.no('member cannot run pay_claims', $$select public.pay_claims(array(select id from public.claims), current_date, 'cash', 'x')$$);
select t.no('member cannot run pay_salary', format($$select public.pay_salary('%s', 2083, 9, 1, current_date, 'x', 'x')$$, t.id('alice')));
reset role;
select t.act('bob'); set role authenticated;
select t.yes('bob cannot see alice claims', $$select count(*)::text from public.claims$$, '0');
reset role;
select t.act('boss'); set role authenticated;
select t.yes('admin sees claims', $$select count(*)::text from public.claims where status='submitted'$$, '2');
select t.yes('admin approves', $$with u as (update public.claims set status='approved' returning 1) select count(*)::text from u$$, '2');
select t.yes('admin pays alice claims in one go', $$select (public.pay_claims(array(select id from public.claims where status='approved'), '2026-12-14', 'cash', 'Alice') is not null)::text$$, 'true');
select t.yes('claims marked paid', $$select count(*)::text from public.claims where status='paid' and ledger_id is not null$$, '2');
select t.yes('one ledger line for 550', $$select amount::text from public.ledger where source='claims'$$, '550.00');
reset role;
select t.act('alice'); set role authenticated;
select t.no('paid claim locked for member', $$update public.claims set description='x' where kind='expense'$$);
select t.no('paid claim cannot be deleted by member', $$delete from public.claims where kind='expense'$$);
reset role;
select t.act('boss','aal1'); set role authenticated;
select t.yes('aal1 admin sees no money', $$select count(*)::text from public.ledger$$, '0');
reset role;

select '';
select (case when pass then 'PASS ' else 'FAIL ' end) || label || '  — ' || left(detail, 90) from t.results order by n;
select '';
select count(*) filter (where pass) || ' / ' || count(*) || ' passed' from t.results;
