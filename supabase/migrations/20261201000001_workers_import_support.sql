-- =====================================================================
-- Support for the consolidated workers file (schema only; no personal data here)
--  * the operation team has no branch: an assignment may have no branch
--  * which branches each operation-team member supervises
--  * salary and IBAN: admin only
--  * a "Supervisor" job title
-- =====================================================================

-- an open assignment without a branch = operation team (visible to admins only,
-- because can_see_worker matches supervisors through the branch)
alter table public.worker_assignments alter column branch_id drop not null;

-- which branches an operation-team member supervises
create table if not exists public.operation_branches (
  worker_id  bigint not null references public.workers(id) on delete cascade,
  branch_id  bigint not null references public.branches(id) on delete cascade,
  primary key (worker_id, branch_id)
);
create index if not exists operation_branches_branch_idx on public.operation_branches (branch_id);
alter table public.operation_branches enable row level security;
drop policy if exists operation_branches_read on public.operation_branches;
create policy operation_branches_read on public.operation_branches for select to authenticated
  using (public.app_role() in ('admin','supervisor'));
drop policy if exists operation_branches_admin on public.operation_branches;
create policy operation_branches_admin on public.operation_branches for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- salary and IBAN: admin only (same rule as worker_documents)
create table if not exists public.worker_pay (
  worker_id   bigint primary key references public.workers(id) on delete cascade,
  salary      numeric(10,2) check (salary is null or salary >= 0),
  iban        text,
  updated_at  timestamptz not null default now()
);
alter table public.worker_pay enable row level security;
drop policy if exists worker_pay_admin on public.worker_pay;
create policy worker_pay_admin on public.worker_pay for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop trigger if exists trg_worker_pay_updated on public.worker_pay;
create trigger trg_worker_pay_updated before update on public.worker_pay
  for each row execute function public.set_updated_at();

-- total salaries of a branch, for admins only (a number, not the individual salaries)
create or replace function public.branch_payroll(p_branch_id bigint) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then
    (select coalesce(sum(p.salary), 0)
       from public.worker_assignments a
       join public.workers w on w.id = a.worker_id and w.status <> 'terminated'
       join public.worker_pay p on p.worker_id = a.worker_id
      where a.branch_id = p_branch_id and a.end_date is null)
  end
$$;
revoke execute on function public.branch_payroll(bigint) from public, anon;
grant execute on function public.branch_payroll(bigint) to authenticated;

insert into public.job_titles (name_ar, name_en, uniform_color, sort)
select 'مشرف', 'Supervisor', 'Formal', 9
where not exists (select 1 from public.job_titles where name_en = 'Supervisor');
