-- CPI Jobs, phase 2 (issue #95, docs/spec_cpi_jobs.md): job creation reported to CPI's History, and work
-- entries linked to jobs. An entry saved against a job moves the job to In Progress (and its CPI line to
-- Under Production, done by the server through CPI's API).

-- When the job's creation was recorded in CPI's History (null = not yet; retried on the next list load).
alter table public.cpi_jobs add column cpi_history_at timestamptz;

alter table public.cpi_jobs drop constraint cpi_jobs_job_status_check;
alter table public.cpi_jobs add constraint cpi_jobs_job_status_check check (job_status in ('Open', 'In Progress'));

-- The job a work entry was logged against (optional).
alter table public.logs add column job_id text references public.cpi_jobs (job_id) on update cascade on delete set null;
create index logs_job_idx on public.logs (job_id);
