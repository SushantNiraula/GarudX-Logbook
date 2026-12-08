-- Shared team calendar. Everyone (active, 2FA) sees the same events; only admins change them.
-- Category is free text (festival, class, demo, meeting, …). People needed are linked per event.

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  category text not null default '',
  venue text not null default '',
  date date not null,
  end_date date,                       -- set for multi-day events (e.g. festivals); null = one day
  start_time time,                     -- null = all day
  end_time time,
  everyone boolean not null default false,
  notes text not null default '',
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= date)
);
create index on public.events (date);
create index on public.events (end_date);
create trigger t_events before update on public.events for each row execute function private.touch_updated_at();
create trigger audit_events after insert or update or delete on public.events for each row execute function private.audit();

create table public.event_people (
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (event_id, user_id)
);
create index on public.event_people (user_id);

do $$
declare t text;
begin
  foreach t in array array['events', 'event_people'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy require_2fa on public.%I as restrictive for all to authenticated
                      using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2')$p$, t);
    execute format($p$create policy require_active on public.%I as restrictive for all to authenticated
                      using ((select private.is_active())) with check ((select private.is_active()))$p$, t);
    execute format($p$create policy team_reads on public.%I for select to authenticated using (true)$p$, t);
    execute format($p$create policy admin_inserts on public.%I for insert to authenticated with check ((select private.is_admin()))$p$, t);
    execute format($p$create policy admin_updates on public.%I for update to authenticated
                      using ((select private.is_admin())) with check ((select private.is_admin()))$p$, t);
    execute format($p$create policy admin_deletes on public.%I for delete to authenticated using ((select private.is_admin()))$p$, t);
  end loop;
end $$;

-- Names of active teammates, so everyone can see who is needed at an event.
-- Returns names only (no email, role or status), and only to signed-in, active, 2FA users.
create or replace function public.team_directory()
returns table (id uuid, full_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1))
    from public.profiles p
   where p.active
     and coalesce((select auth.jwt()->>'aal'), '') = 'aal2'
     and private.is_active()
   order by 2
$$;
revoke all on function public.team_directory() from public, anon;
grant execute on function public.team_directory() to authenticated;
