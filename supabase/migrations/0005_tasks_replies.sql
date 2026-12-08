-- Assigned tasks (admin → one person, with project and due date) and reply threads on log entries.

-- ---------------------------------------------------------------- tasks
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  details text not null default '',
  project_id uuid references public.projects on delete set null,
  assignee_id uuid not null references public.profiles on delete cascade,
  due_date date,
  status text not null default 'open' check (status in ('open', 'in_progress', 'done', 'cancelled')),
  done_at timestamptz,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.tasks (assignee_id, status);
create index on public.tasks (due_date);
create trigger t_tasks before update on public.tasks for each row execute function private.touch_updated_at();
create trigger audit_tasks after insert or update or delete on public.tasks for each row execute function private.audit();

-- Assignees may only move the status of their own task; everything else is admin-only.
create or replace function private.guard_task()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    if new.title <> old.title or new.details <> old.details or new.project_id is distinct from old.project_id
       or new.assignee_id <> old.assignee_id or new.due_date is distinct from old.due_date
       or new.created_by is distinct from old.created_by or new.status = 'cancelled' or old.status = 'cancelled' then
      raise exception 'Only an admin can change a task''s details';
    end if;
  end if;
  if new.status = 'done' and old.status <> 'done' then new.done_at := now(); end if;
  if new.status <> 'done' then new.done_at := null; end if;
  return new;
end $$;
create trigger guard_task before update on public.tasks for each row execute function private.guard_task();

-- Work logged against a task.
alter table public.entries add column task_id uuid references public.tasks on delete set null;
create index on public.entries (task_id);

-- ---------------------------------------------------------------- replies on entries
create table public.entry_comments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);
create index on public.entry_comments (entry_id, created_at);
create index on public.entry_comments (created_at desc);

-- When each person last cleared their "new replies" card.
alter table public.profiles add column replies_seen_at timestamptz not null default now();

-- ---------------------------------------------------------------- row level security
do $$
declare t text;
begin
  foreach t in array array['tasks', 'entry_comments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format($p$create policy require_2fa on public.%I as restrictive for all to authenticated
                      using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2')$p$, t);
    execute format($p$create policy require_active on public.%I as restrictive for all to authenticated
                      using ((select private.is_active())) with check ((select private.is_active()))$p$, t);
  end loop;
end $$;

grant select, insert, update, delete on public.tasks to authenticated;
create policy read_tasks on public.tasks for select to authenticated
  using (assignee_id = (select auth.uid()) or (select private.is_admin()));
create policy admin_inserts on public.tasks for insert to authenticated with check ((select private.is_admin()));
create policy update_tasks on public.tasks for update to authenticated
  using (assignee_id = (select auth.uid()) or (select private.is_admin()))
  with check (assignee_id = (select auth.uid()) or (select private.is_admin()));
create policy admin_deletes on public.tasks for delete to authenticated using ((select private.is_admin()));

-- Linking an entry to a task is allowed only for your own task (admins: any).
drop policy own_insert_entries on public.entries;
create policy own_insert_entries on public.entries for insert to authenticated
  with check (user_id = (select auth.uid()) and (task_id is null or (select private.is_admin())
              or exists (select 1 from public.tasks k where k.id = task_id and k.assignee_id = (select auth.uid()))));
drop policy own_update_entries on public.entries;
create policy own_update_entries on public.entries for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (task_id is null or (select private.is_admin())
              or exists (select 1 from public.tasks k where k.id = task_id and k.assignee_id = (select auth.uid()))));

grant select, insert, delete on public.entry_comments to authenticated;
-- Visible to the entry's owner and to admins.
create policy read_comments on public.entry_comments for select to authenticated
  using ((select private.is_admin())
         or exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid())));
create policy write_comments on public.entry_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and ((select private.is_admin())
              or exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid()))));
create policy delete_comments on public.entry_comments for delete to authenticated
  using (author_id = (select auth.uid()) or (select private.is_admin()));
