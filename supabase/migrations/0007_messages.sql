-- Private messages between a team member and one admin (or between admins).
-- Only the sender and the recipient can read a message: there is deliberately NO admin override,
-- and messages are NOT written to audit_log (which every admin can read).

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references public.profiles on delete cascade,
  recipient_id uuid not null references public.profiles on delete cascade,
  body text not null check (length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);
create index on public.messages (recipient_id, read_at);
create index on public.messages (sender_id, created_at desc);
create index on public.messages (recipient_id, created_at desc);

-- The recipient may only set read_at; nothing else about a message can change.
create or replace function private.guard_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.sender_id <> old.sender_id or new.recipient_id <> old.recipient_id or new.body <> old.body or new.created_at <> old.created_at then
    raise exception 'Messages cannot be edited';
  end if;
  return new;
end $$;
create trigger guard_message before update on public.messages for each row execute function private.guard_message();
revoke execute on function private.guard_message() from public, anon, authenticated;

-- Is this person an active admin? (callable inside policies)
create or replace function private.is_admin_id(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p and role = 'admin' and active)
$$;
create or replace function private.is_active_id(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p and active)
$$;
revoke execute on function private.is_admin_id(uuid), private.is_active_id(uuid) from public, anon;
grant execute on function private.is_admin_id(uuid), private.is_active_id(uuid) to authenticated;

alter table public.messages enable row level security;
alter table public.messages force row level security;
revoke all on public.messages from anon, public;
grant select, insert, update on public.messages to authenticated;

create policy require_2fa on public.messages as restrictive for all to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2');
create policy require_active on public.messages as restrictive for all to authenticated
  using ((select private.is_active())) with check ((select private.is_active()))
;
create policy participants_read on public.messages for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));
-- Members may write only to admins; admins may write to anyone active.
create policy send on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid())
              and private.is_active_id(recipient_id)
              and ((select private.is_admin()) or private.is_admin_id(recipient_id)));
create policy recipient_marks_read on public.messages for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

-- Names of active admins, so members can pick who to message.
create or replace function public.admin_directory()
returns table (id uuid, full_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1))
    from public.profiles p
   where p.active and p.role = 'admin'
     and coalesce((select auth.jwt()->>'aal'), '') = 'aal2'
     and private.is_active()
   order by 2
$$;
revoke all on function public.admin_directory() from public, anon;
grant execute on function public.admin_directory() to authenticated;
