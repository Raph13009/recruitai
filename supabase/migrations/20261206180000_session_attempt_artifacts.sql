-- One report / transcript stream per interview attempt on the same invitation link.

alter table public.reports
  add column if not exists attempt_number integer not null default 1
    check (attempt_number between 1 and 5);

alter table public.transcripts
  add column if not exists attempt_number integer not null default 1
    check (attempt_number between 1 and 5);

alter table public.reports drop constraint if exists reports_session_id_key;
create unique index if not exists reports_session_attempt_uidx
  on public.reports (session_id, attempt_number);

alter table public.transcripts drop constraint if exists transcripts_session_id_seq_key;
create unique index if not exists transcripts_session_attempt_seq_uidx
  on public.transcripts (session_id, attempt_number, seq);

-- Completed interviews that never incremented the counter (schema-cache / early return bug).
update public.sessions s
set attempts_used = greatest(
  s.attempts_used,
  coalesce((select max(r.attempt_number) from public.reports r where r.session_id = s.id), 0),
  case when s.status = 'completed' then 1 else 0 end
)
where s.attempts_used = 0
  and (s.status = 'completed' or exists (select 1 from public.reports r where r.session_id = s.id));

notify pgrst, 'reload schema';
