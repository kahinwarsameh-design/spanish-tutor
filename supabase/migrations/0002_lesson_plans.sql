-- Structured lesson sessions: a generated plan the tutor must follow,
-- with a step pointer advanced by code (not model discretion).

alter table public.sessions add column if not exists plan jsonb;
alter table public.sessions add column if not exists plan_step int not null default 0;

-- Allow the new 'lesson' mode.
alter table public.sessions drop constraint if exists sessions_mode_check;
alter table public.sessions add constraint sessions_mode_check
  check (mode in ('lesson', 'controlled', 'review', 'scenario'));
