-- KPI dashboard tables for the Finance Supabase project.
-- Public clients can read snapshots and job status; only the bounded RPC can enqueue work.
create table if not exists public.kpi_dashboard_snapshots (
  source text not null check (source in ('excel', 'hdc')),
  fiscal_year integer not null,
  payload jsonb not null,
  fetched_at timestamptz not null default now(),
  stale boolean not null default false,
  error_summary text,
  primary key (source, fiscal_year)
);

create table if not exists public.kpi_update_queue (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'manual' check (source in ('manual', 'scheduled')),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'partial', 'failed')),
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  error_summary text
);

create unique index if not exists kpi_update_queue_one_active_idx
  on public.kpi_update_queue ((true)) where status in ('queued', 'running');
create index if not exists kpi_update_queue_requested_idx
  on public.kpi_update_queue (requested_at desc);

alter table public.kpi_dashboard_snapshots enable row level security;
alter table public.kpi_update_queue enable row level security;

drop policy if exists "Public can read KPI snapshots" on public.kpi_dashboard_snapshots;
create policy "Public can read KPI snapshots"
  on public.kpi_dashboard_snapshots for select to anon, authenticated using (true);
drop policy if exists "Public can read KPI update status" on public.kpi_update_queue;
create policy "Public can read KPI update status"
  on public.kpi_update_queue for select to anon, authenticated using (true);

grant select on public.kpi_dashboard_snapshots, public.kpi_update_queue to anon, authenticated;
grant select, insert, update, delete on public.kpi_dashboard_snapshots, public.kpi_update_queue to service_role;

create or replace function public.request_kpi_dashboard_refresh()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kpi_dashboard_refresh'));
  select id into v_job_id from public.kpi_update_queue
  where status in ('queued', 'running') order by requested_at desc limit 1;
  if v_job_id is not null then return v_job_id; end if;

  select id into v_job_id from public.kpi_update_queue
  where status in ('succeeded', 'partial')
    and finished_at > pg_catalog.now() - interval '30 minutes'
  order by finished_at desc limit 1;
  if v_job_id is not null then return v_job_id; end if;

  insert into public.kpi_update_queue (source, status)
  values ('manual', 'queued') returning id into v_job_id;
  return v_job_id;
end;
$$;

revoke all on function public.request_kpi_dashboard_refresh() from public;
grant execute on function public.request_kpi_dashboard_refresh() to anon, authenticated, service_role;

