-- Finance: money book (income/expense), salaries, payment reminders, and employee claims
-- (lunch allowance at a fixed daily rate + small out-of-pocket expenses).
-- Admins see and manage everything. Members see and submit only their own claims.

create table public.finance_settings (
  id int primary key default 1 check (id = 1),
  lunch_rate numeric(10, 2) not null default 0 check (lunch_rate >= 0),
  updated_at timestamptz not null default now()
);
insert into public.finance_settings (id) values (1) on conflict do nothing;

create table public.ledger (
  id uuid primary key default gen_random_uuid(),
  date date not null default current_date,
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount > 0),
  category text not null default '',
  project_id uuid references public.projects on delete set null,
  party text not null default '',          -- paid to / received from
  method text not null default '',         -- cash, bank, eSewa, Khalti…
  note text not null default '',
  source text not null default 'manual' check (source in ('manual', 'salary', 'claims', 'reminder')),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.ledger (date);
create index on public.ledger (project_id);

create table public.salaries (
  user_id uuid primary key references public.profiles on delete cascade,
  monthly_amount numeric(12, 2) not null default 0 check (monthly_amount >= 0),
  note text not null default '',
  updated_at timestamptz not null default now()
);

create table public.salary_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  bs_year int not null,
  bs_month int not null check (bs_month between 1 and 12),
  amount numeric(12, 2) not null check (amount > 0),
  paid_on date not null,
  ledger_id uuid references public.ledger on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, bs_year, bs_month)
);

create table public.payment_reminders (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  amount numeric(12, 2) check (amount is null or amount > 0),
  party text not null default '',
  category text not null default '',
  project_id uuid references public.projects on delete set null,
  due_date date not null,
  repeat_monthly boolean not null default false,
  note text not null default '',
  paid_on date,
  ledger_id uuid references public.ledger on delete set null,
  created_at timestamptz not null default now()
);
create index on public.payment_reminders (due_date) where paid_on is null;

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  date date not null default current_date,
  kind text not null default 'expense' check (kind in ('lunch', 'expense')),
  amount numeric(10, 2) not null check (amount > 0),
  description text not null default '',
  project_id uuid references public.projects on delete set null,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected', 'paid')),
  admin_note text not null default '',
  paid_on date,
  ledger_id uuid references public.ledger on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index claims_one_lunch_per_day on public.claims (user_id, date) where kind = 'lunch';
create index on public.claims (status, user_id);
create index on public.claims (user_id, date);

create trigger t_ledger before update on public.ledger for each row execute function private.touch_updated_at();
create trigger t_claims before update on public.claims for each row execute function private.touch_updated_at();
create trigger audit_ledger after insert or update or delete on public.ledger for each row execute function private.audit();
create trigger audit_claims after insert or update or delete on public.claims for each row execute function private.audit();

-- Lunch uses the admin's current rate (members cannot set their own). Members can only edit or
-- withdraw a claim while it is still 'submitted', and cannot change its status.
create or replace function private.guard_claim()
returns trigger language plpgsql security definer set search_path = '' as $$
declare rate numeric;
begin
  if tg_op = 'INSERT' then
    if new.kind = 'lunch' then
      select lunch_rate into rate from public.finance_settings where id = 1;
      if coalesce(rate, 0) <= 0 then raise exception 'The admin has not set a lunch rate yet'; end if;
      new.amount := rate;
      if new.description = '' then new.description := 'Lunch'; end if;
    end if;
    if not private.is_admin() then
      new.status := 'submitted'; new.paid_on := null; new.ledger_id := null; new.admin_note := '';
    end if;
    return new;
  end if;
  if not private.is_admin() then
    if old.status <> 'submitted' then raise exception 'This claim was already reviewed and can no longer be changed'; end if;
    if new.status <> old.status or new.user_id <> old.user_id or new.kind <> old.kind or new.paid_on is distinct from old.paid_on
       or new.ledger_id is distinct from old.ledger_id or new.admin_note <> old.admin_note
       or (old.kind = 'lunch' and new.amount <> old.amount) then
      raise exception 'Only an admin can review claims';
    end if;
  end if;
  return new;
end $$;
create trigger guard_claim before insert or update on public.claims for each row execute function private.guard_claim();

create or replace function private.guard_claim_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() and old.status <> 'submitted' then
    raise exception 'This claim was already reviewed and can no longer be removed';
  end if;
  return old;
end $$;
create trigger guard_claim_delete before delete on public.claims for each row execute function private.guard_claim_delete();
revoke execute on function private.guard_claim(), private.guard_claim_delete() from public, anon, authenticated;

-- ---------------------------------------------------------------- access
do $$
declare t text;
begin
  foreach t in array array['finance_settings', 'ledger', 'salaries', 'salary_payments', 'payment_reminders', 'claims'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy require_2fa on public.%I as restrictive for all to authenticated
                      using ((select auth.jwt()->>'aal') = 'aal2') with check ((select auth.jwt()->>'aal') = 'aal2')$p$, t);
    execute format($p$create policy require_active on public.%I as restrictive for all to authenticated
                      using ((select private.is_active())) with check ((select private.is_active()))$p$, t);
  end loop;
  foreach t in array array['ledger', 'salaries', 'salary_payments', 'payment_reminders'] loop
    execute format($p$create policy admin_only on public.%I for all to authenticated
                      using ((select private.is_admin())) with check ((select private.is_admin()))$p$, t);
  end loop;
end $$;

-- Everyone may read the lunch rate (it is shown next to the Lunch tick); only admins change it.
create policy read_settings on public.finance_settings for select to authenticated using (true);
create policy admin_settings on public.finance_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
revoke insert, delete on public.finance_settings from authenticated;

create policy read_claims on public.claims for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy own_insert_claims on public.claims for insert to authenticated
  with check (user_id = (select auth.uid()) or (select private.is_admin()));
create policy update_claims on public.claims for update to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()))
  with check (user_id = (select auth.uid()) or (select private.is_admin()));
create policy delete_claims on public.claims for delete to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- ---------------------------------------------------------------- receipts
alter table public.files add column ledger_id uuid references public.ledger on delete cascade;
alter table public.files add column claim_id uuid references public.claims on delete cascade;
create index on public.files (ledger_id);
create index on public.files (claim_id);
alter table public.files drop constraint files_owner_check;
alter table public.files add constraint files_owner_check
  check (num_nonnulls(entry_id, issue_id, notice_id, ledger_id, claim_id) = 1);

drop policy own_insert_files on public.files;
create policy own_insert_files on public.files for insert to authenticated
  with check (user_id = (select auth.uid())
              and ((notice_id is null and ledger_id is null) or (select private.is_admin()))
              and (claim_id is null or (select private.is_admin())
                   or exists (select 1 from public.claims c where c.id = claim_id and c.user_id = (select auth.uid()))));

-- ---------------------------------------------------------------- paying (one transaction each)
-- These run as the caller, so the admin-only rules above still apply.
create or replace function public.pay_salary(p_user uuid, p_bs_year int, p_bs_month int, p_amount numeric, p_paid_on date, p_method text, p_name text)
returns uuid language plpgsql set search_path = '' as $$
declare lid uuid;
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  insert into public.ledger (date, kind, amount, category, party, method, note, source)
    values (p_paid_on, 'expense', p_amount, 'Salary', p_name, coalesce(p_method, ''),
            format('Salary %s-%s (BS)', p_bs_year, lpad(p_bs_month::text, 2, '0')), 'salary')
    returning id into lid;
  insert into public.salary_payments (user_id, bs_year, bs_month, amount, paid_on, ledger_id)
    values (p_user, p_bs_year, p_bs_month, p_amount, p_paid_on, lid);
  return lid;
end $$;

-- Pays approved claims of one person as a single money-book expense.
create or replace function public.pay_claims(p_ids uuid[], p_paid_on date, p_method text, p_name text)
returns uuid language plpgsql set search_path = '' as $$
declare lid uuid; total numeric; n int; users int; lunches int;
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  select sum(amount), count(*), count(distinct user_id), count(*) filter (where kind = 'lunch')
    into total, n, users, lunches
    from public.claims where id = any(p_ids) and status = 'approved';
  if n is null or n = 0 or n <> coalesce(array_length(p_ids, 1), 0) then raise exception 'Pick approved claims only'; end if;
  if users <> 1 then raise exception 'Pay one person at a time'; end if;
  insert into public.ledger (date, kind, amount, category, party, method, note, source)
    values (p_paid_on, 'expense', total,
            case when lunches = n then 'Lunch allowance' when lunches = 0 then 'Staff reimbursement' else 'Lunch + reimbursement' end,
            p_name, coalesce(p_method, ''), format('%s claim(s), %s lunch day(s)', n, lunches), 'claims')
    returning id into lid;
  update public.claims set status = 'paid', paid_on = p_paid_on, ledger_id = lid where id = any(p_ids);
  return lid;
end $$;

-- Marks a payment reminder paid, records it, and schedules next month's if it repeats.
create or replace function public.pay_reminder(p_id uuid, p_amount numeric, p_paid_on date, p_method text)
returns uuid language plpgsql set search_path = '' as $$
declare r public.payment_reminders; lid uuid;
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  select * into r from public.payment_reminders where id = p_id and paid_on is null;
  if not found then raise exception 'Reminder not found or already paid'; end if;
  insert into public.ledger (date, kind, amount, category, project_id, party, method, note, source)
    values (p_paid_on, 'expense', p_amount, r.category, r.project_id, r.party, coalesce(p_method, ''), r.title, 'reminder')
    returning id into lid;
  update public.payment_reminders set paid_on = p_paid_on, ledger_id = lid where id = p_id;
  if r.repeat_monthly then
    insert into public.payment_reminders (title, amount, party, category, project_id, due_date, repeat_monthly, note)
      values (r.title, r.amount, r.party, r.category, r.project_id, (r.due_date + interval '1 month')::date, true, r.note);
  end if;
  return lid;
end $$;

revoke all on function public.pay_salary(uuid, int, int, numeric, date, text, text), public.pay_claims(uuid[], date, text, text),
  public.pay_reminder(uuid, numeric, date, text) from public, anon;
grant execute on function public.pay_salary(uuid, int, int, numeric, date, text, text), public.pay_claims(uuid[], date, text, text),
  public.pay_reminder(uuid, numeric, date, text) to authenticated;
