-- Notice board: admins post to the whole team (text, images, PDFs); everyone reads.
-- notice_reads records who has seen each notice, so admins can check an instruction landed.

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  body text not null default '',
  pinned boolean not null default false,
  posted_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.notices (pinned desc, created_at desc);
create trigger t_notices before update on public.notices for each row execute function private.touch_updated_at();
create trigger audit_notices after insert or update or delete on public.notices for each row execute function private.audit();

create table public.notice_reads (
  notice_id uuid not null references public.notices on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notice_id, user_id)
);
create index on public.notice_reads (user_id);

do $$
declare t text;
begin
  foreach t in array array['notices', 'notice_reads'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format($p$create policy require_2fa on public.%I as restrictive for all to authenticated
                      using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2')$p$, t);
    execute format($p$create policy require_active on public.%I as restrictive for all to authenticated
                      using ((select private.is_active())) with check ((select private.is_active()))$p$, t);
  end loop;
end $$;

grant select, insert, update, delete on public.notices to authenticated;
create policy team_reads on public.notices for select to authenticated using (true);
create policy admin_inserts on public.notices for insert to authenticated with check ((select private.is_admin()));
create policy admin_updates on public.notices for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_deletes on public.notices for delete to authenticated using ((select private.is_admin()));

grant select, insert on public.notice_reads to authenticated;
create policy read_own_or_admin on public.notice_reads for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy mark_own on public.notice_reads for insert to authenticated with check (user_id = (select auth.uid()));

-- Attachments on notices: only admins attach; the whole team can open them.
alter table public.files add column notice_id uuid references public.notices on delete cascade;
create index on public.files (notice_id);
alter table public.files drop constraint files_check;
alter table public.files add constraint files_owner_check check (num_nonnulls(entry_id, issue_id, notice_id) = 1);

drop policy read_files on public.files;
create policy read_files on public.files for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()) or notice_id is not null
         or exists (select 1 from public.issues i where i.id = issue_id
                    and (i.reported_by = (select auth.uid()) or i.owner_id = (select auth.uid()))));
drop policy own_insert_files on public.files;
create policy own_insert_files on public.files for insert to authenticated
  with check (user_id = (select auth.uid()) and (notice_id is null or (select private.is_admin())));

drop policy files_read on storage.objects;
create policy files_read on storage.objects for select to authenticated
  using (bucket_id = 'files' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())
         or exists (select 1 from public.files f where f.path = objects.name and f.notice_id is not null)
         or exists (select 1 from public.files f join public.issues i on i.id = f.issue_id
                    where f.path = objects.name and (i.reported_by = (select auth.uid()) or i.owner_id = (select auth.uid())))));
