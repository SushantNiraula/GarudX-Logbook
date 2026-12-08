-- GarudX Logbook — core schema
--
-- Security model
--   * Sign-up is closed. The only ways in: (a) the configured admin email, once, when no
--     profile exists yet; (b) a valid, unused, unexpired invite token for that exact email.
--   * Every table: rows are scoped by ownership or admin role, AND restrictive policies
--     require 2FA (aal2) and an active profile. Deactivated accounts see nothing.
--   * Employees see only their own entries, files and issues. The admin sees everything.
--   * Changes to entries, issues, projects, profiles and invites are written to audit_log.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.settings (
  id int primary key default 1 check (id = 1),
  admin_email text not null default '',
  org_name text not null default 'GarudX'
);
insert into private.settings (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------- tables
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'member' check (role in ('admin', 'member')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text not null default '',
  role text not null default 'member' check (role in ('admin', 'member')),
  token_hash text not null,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  revoked boolean not null default false
);
create index on public.invites (lower(email));

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null default '',
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'paused', 'done')),
  color text not null default '#c2412d',
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name)
);

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  date date not null,
  project_id uuid references public.projects on delete restrict,
  task text not null default '',
  what text not null default '',
  how text not null default '',
  proof text not null default '',
  proof_label text check (proof_label is null or proof_label in ('M', 'S', 'L', 'A')),
  hours numeric(4, 2) check (hours is null or (hours >= 0 and hours <= 24)),
  status text not null default 'done' check (status in ('done', 'in_progress', 'blocked')),
  blockers text not null default '',
  next text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.entries (user_id, date);
create index on public.entries (project_id, date);
create index on public.entries (date);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  no bigint generated always as identity,
  reported_by uuid not null default auth.uid() references public.profiles on delete cascade,
  project_id uuid references public.projects on delete set null,
  kind text not null default 'issue' check (kind in ('issue', 'incident', 'near_miss')),
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  title text not null default '',
  occurred_on date not null default current_date,
  description text not null default '',
  cause text not null default '',
  corrective_action text not null default '',
  status text not null default 'open' check (status in ('open', 'investigating', 'resolved', 'closed')),
  owner_id uuid references public.profiles on delete set null,
  closed_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.issues (status, severity);
create index on public.issues (reported_by);

create table public.files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  entry_id uuid references public.entries on delete cascade,
  issue_id uuid references public.issues on delete cascade,
  path text not null,
  name text not null default '',
  mime text not null default '',
  size int not null default 0,
  caption text not null default '',
  created_at timestamptz not null default now(),
  check (entry_id is not null or issue_id is not null)
);
create index on public.files (entry_id);
create index on public.files (issue_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  table_name text not null,
  row_id uuid,
  action text not null,
  changes jsonb
);
create index on public.audit_log (at desc);

-- ---------------------------------------------------------------- helpers
create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger t_projects before update on public.projects for each row execute function private.touch_updated_at();
create trigger t_entries before update on public.entries for each row execute function private.touch_updated_at();
create trigger t_issues before update on public.issues for each row execute function private.touch_updated_at();

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active)
$$;

create or replace function private.is_active()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and active)
$$;

grant usage on schema private to authenticated;
grant execute on function private.is_admin(), private.is_active() to authenticated;

-- ---------------------------------------------------------------- sign-up gate
create or replace function private.on_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  s private.settings;
  inv public.invites;
  tok text := new.raw_user_meta_data->>'invite_token';
begin
  select * into s from private.settings where id = 1;

  -- the configured admin email may create its account once, whether or not others joined first
  if s.admin_email <> '' and lower(new.email) = lower(s.admin_email)
     and not exists (select 1 from public.profiles where lower(email) = lower(s.admin_email)) then
    insert into public.profiles (id, email, full_name, role)
      values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''), 'admin');
    return new;
  end if;

  if tok is null or length(tok) < 32 then
    raise log 'garudx: sign-up without invite for %', new.email;
    raise exception 'Sign-ups are by invitation only';
  end if;

  select * into inv from public.invites
   where lower(email) = lower(new.email)
     and token_hash = encode(extensions.digest(tok, 'sha256'), 'hex')
     and used_at is null and not revoked and expires_at > now()
   limit 1;
  if not found then
    raise log 'garudx: invalid or expired invite for %', new.email;
    raise exception 'This invite link is invalid or has expired';
  end if;

  insert into public.profiles (id, email, full_name, role)
    values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), inv.full_name), inv.role);
  update public.invites set used_at = now() where id = inv.id;
  update auth.users set raw_user_meta_data = raw_user_meta_data - 'invite_token' where id = new.id;
  return new;
end $$;

create trigger on_new_user after insert on auth.users
  for each row execute function private.on_new_user();

-- members may edit their own name only; role/active/email are admin-only
create or replace function private.guard_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() and (new.role <> old.role or new.active <> old.active or new.email <> old.email or new.id <> old.id) then
    raise exception 'Only the admin can change roles or deactivate accounts';
  end if;
  if old.id = (select auth.uid()) and (new.role <> 'admin' or not new.active) and old.role = 'admin'
     and (select count(*) from public.profiles where role = 'admin' and active) = 1 then
    raise exception 'You are the only admin; make someone else admin first';
  end if;
  return new;
end $$;
create trigger guard_profile before update on public.profiles for each row execute function private.guard_profile();

-- ---------------------------------------------------------------- audit
create or replace function private.audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rid uuid;
  diff jsonb;
begin
  if tg_op = 'DELETE' then
    rid := old.id;
    diff := to_jsonb(old) - 'token_hash';
  elsif tg_op = 'INSERT' then
    rid := new.id;
    diff := to_jsonb(new) - 'token_hash';
  else
    rid := new.id;
    select jsonb_object_agg(n.key, n.value) into diff
      from jsonb_each(to_jsonb(new) - 'token_hash' - 'updated_at') n
      left join jsonb_each(to_jsonb(old)) o on o.key = n.key
     where o.value is distinct from n.value;
    if diff is null then return new; end if;
  end if;
  insert into public.audit_log (actor, table_name, row_id, action, changes)
    values ((select auth.uid()), tg_table_name, rid, lower(tg_op), diff);
  return coalesce(new, old);
end $$;

create trigger audit_entries after insert or update or delete on public.entries for each row execute function private.audit();
create trigger audit_issues after insert or update or delete on public.issues for each row execute function private.audit();
create trigger audit_projects after insert or update or delete on public.projects for each row execute function private.audit();
create trigger audit_profiles after insert or update or delete on public.profiles for each row execute function private.audit();
create trigger audit_invites after insert or update or delete on public.invites for each row execute function private.audit();

-- ---------------------------------------------------------------- row level security
do $$
declare t text;
begin
  foreach t in array array['profiles', 'invites', 'projects', 'entries', 'issues', 'files', 'audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format($p$create policy require_2fa on public.%I as restrictive for all to authenticated
                      using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2')$p$, t);
    execute format($p$create policy require_active on public.%I as restrictive for all to authenticated
                      using ((select private.is_active())) with check ((select private.is_active()))$p$, t);
  end loop;
end $$;

grant select, update on public.profiles to authenticated;
create policy read_profiles on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy update_profiles on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()))
  with check (id = (select auth.uid()) or (select private.is_admin()));

grant select, update on public.invites to authenticated;
create policy admin_invites on public.invites for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant select, insert, update, delete on public.projects to authenticated;
create policy read_projects on public.projects for select to authenticated using (true);
create policy admin_write_projects on public.projects for insert to authenticated with check ((select private.is_admin()));
create policy admin_update_projects on public.projects for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_delete_projects on public.projects for delete to authenticated using ((select private.is_admin()));

grant select, insert, update, delete on public.entries to authenticated;
create policy read_entries on public.entries for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy own_insert_entries on public.entries for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update_entries on public.entries for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_delete_entries on public.entries for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.issues to authenticated;
create policy read_issues on public.issues for select to authenticated
  using (reported_by = (select auth.uid()) or owner_id = (select auth.uid()) or (select private.is_admin()));
create policy own_insert_issues on public.issues for insert to authenticated with check (reported_by = (select auth.uid()));
create policy update_issues on public.issues for update to authenticated
  using (reported_by = (select auth.uid()) or owner_id = (select auth.uid()) or (select private.is_admin()))
  with check (reported_by = (select auth.uid()) or owner_id = (select auth.uid()) or (select private.is_admin()));
create policy admin_delete_issues on public.issues for delete to authenticated using ((select private.is_admin()));

grant select, insert, update, delete on public.files to authenticated;
create policy read_files on public.files for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin())
         or exists (select 1 from public.issues i where i.id = issue_id
                    and (i.reported_by = (select auth.uid()) or i.owner_id = (select auth.uid()))));
create policy own_insert_files on public.files for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update_files on public.files for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy delete_files on public.files for delete to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

grant select on public.audit_log to authenticated;
create policy admin_read_audit on public.audit_log for select to authenticated using ((select private.is_admin()));

grant usage on all sequences in schema public to authenticated;

-- ---------------------------------------------------------------- invite functions
create or replace function public.create_invite(p_email text, p_name text default '', p_role text default 'member')
returns text language plpgsql security definer set search_path = '' as $$
declare tok text;
begin
  if not private.is_admin() or coalesce((select auth.jwt()->>'aal'), '') <> 'aal2' then
    raise exception 'Only the admin can invite people';
  end if;
  if p_role not in ('admin', 'member') then raise exception 'Bad role'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That does not look like an email address'; end if;
  if exists (select 1 from public.profiles where lower(email) = lower(trim(p_email))) then
    raise exception 'That person already has an account';
  end if;
  update public.invites set revoked = true where lower(email) = lower(trim(p_email)) and used_at is null and not revoked;
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.invites (email, full_name, role, token_hash, created_by)
    values (lower(trim(p_email)), coalesce(p_name, ''), p_role, encode(extensions.digest(tok, 'sha256'), 'hex'), (select auth.uid()));
  return tok;
end $$;
revoke all on function public.create_invite(text, text, text) from public, anon;
grant execute on function public.create_invite(text, text, text) to authenticated;

-- What the join page may know about a token: only the invited email and name, and whether it is usable.
create or replace function public.invite_info(p_token text)
returns table (email text, full_name text, usable boolean)
language sql stable security definer set search_path = '' as $$
  select i.email, i.full_name, (i.used_at is null and not i.revoked and i.expires_at > now())
    from public.invites i
   where length(coalesce(p_token, '')) >= 32
     and i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
   limit 1
$$;
revoke all on function public.invite_info(text) from public;
grant execute on function public.invite_info(text) to anon, authenticated;


-- Admin: clear someone's authenticator after a lost phone. They enrol a new one at next sign-in.
create or replace function public.admin_reset_2fa(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() or coalesce((select auth.jwt()->>'aal'), '') <> 'aal2' then
    raise exception 'Only the admin can reset two-factor login';
  end if;
  if p_user = (select auth.uid()) then raise exception 'You cannot reset your own two-factor login'; end if;
  delete from auth.mfa_factors where user_id = p_user;
  insert into public.audit_log (actor, table_name, row_id, action, changes)
    values ((select auth.uid()), 'auth.mfa_factors', p_user, 'reset_2fa', null);
end $$;
revoke all on function public.admin_reset_2fa(uuid) from public, anon;
grant execute on function public.admin_reset_2fa(uuid) to authenticated;

-- ---------------------------------------------------------------- keep-alive
create table private.heartbeat (id int primary key default 1, at timestamptz not null default now(), check (id = 1));
create or replace function public.heartbeat()
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare t timestamptz;
begin
  insert into private.heartbeat (id, at) values (1, now())
    on conflict (id) do update set at = excluded.at returning at into t;
  return t;
end $$;
revoke all on function public.heartbeat() from public;
grant execute on function public.heartbeat() to anon, authenticated;

-- ---------------------------------------------------------------- file storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 20971520,
        array['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/gif', 'application/pdf',
              'text/plain', 'text/csv', 'application/zip', 'application/octet-stream'])
on conflict (id) do nothing;

create policy files_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy files_read on storage.objects for select to authenticated
  using (bucket_id = 'files' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())
         or exists (select 1 from public.files f join public.issues i on i.id = f.issue_id
                    where f.path = objects.name and (i.reported_by = (select auth.uid()) or i.owner_id = (select auth.uid())))));
create policy files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'files' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));
create policy files_require_2fa on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'files' or ((select auth.jwt()->>'aal') = 'aal2' and (select private.is_active())))
  with check (bucket_id <> 'files' or ((select auth.jwt()->>'aal') = 'aal2' and (select private.is_active())));

-- ---------------------------------------------------------------- lock down the private schema
-- Postgres grants EXECUTE on new functions to PUBLIC by default; take that back and allow only
-- the two role checks that the policies above call as the signed-in user.
revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_active() to authenticated;
