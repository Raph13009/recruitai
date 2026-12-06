-- How many times a candidate may take the interview on one invitation link (1–5).
alter table public.sessions
  add column if not exists max_attempts integer not null default 1
    check (max_attempts between 1 and 5);

alter table public.sessions
  add column if not exists attempts_used integer not null default 0
    check (attempts_used between 0 and 5);
