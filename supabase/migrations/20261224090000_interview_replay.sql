-- Interview replay: recordings, recording choices, timed transcript, text analysis.

create table if not exists public.interview_recordings (
  id               uuid primary key,
  agency_id        uuid not null references public.agencies (id) on delete cascade,
  session_id       uuid not null references public.sessions (id) on delete cascade,
  job_id           uuid not null references public.jobs (id) on delete cascade,
  attempt_number   integer not null check (attempt_number between 1 and 5),
  part             integer not null check (part >= 1),
  status           text not null
    check (status in ('recording', 'processing', 'ready', 'failed', 'deleting', 'deleted')),
  mime_type        text not null check (mime_type in ('video/mp4', 'video/webm')),
  incomplete       boolean not null default false,
  size_bytes       bigint,
  duration_seconds double precision,
  started_at       timestamptz,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null,
  deleted_at       timestamptz,
  deletion_reason  text check (deletion_reason in ('expired', 'job_closed', 'manual', 'session_deleted')),
  unique (session_id, attempt_number, part)
);
create index if not exists interview_recordings_job_idx on public.interview_recordings (job_id);
create index if not exists interview_recordings_agency_idx on public.interview_recordings (agency_id);
create index if not exists interview_recordings_status_expiry_idx
  on public.interview_recordings (status, expires_at);

create table if not exists public.recording_consents (
  session_id     uuid not null references public.sessions (id) on delete cascade,
  agency_id      uuid not null references public.agencies (id) on delete cascade,
  attempt_number integer not null check (attempt_number between 1 and 5),
  accepted       boolean not null,
  camera         boolean not null,
  text_version   text not null,
  decided_at     timestamptz not null default now(),
  primary key (session_id, attempt_number)
);

create table if not exists public.tavus_conversations (
  conversation_id        text primary key,
  session_id             uuid not null references public.sessions (id) on delete cascade,
  agency_id              uuid not null references public.agencies (id) on delete cascade,
  attempt_number         integer not null check (attempt_number between 1 and 5),
  created_at             timestamptz not null default now(),
  transcript_received_at timestamptz
);
create index if not exists tavus_conversations_session_idx
  on public.tavus_conversations (session_id, attempt_number);

alter table public.transcripts
  add column if not exists started_at timestamptz,
  add column if not exists duration_seconds double precision,
  add column if not exists conversation_id text;

alter table public.reports add column if not exists analysis jsonb;

-- Recruiters read inside their own agency. Writes come from the server with the service role.
alter table public.interview_recordings enable row level security;
alter table public.recording_consents   enable row level security;
alter table public.tavus_conversations  enable row level security;

create policy interview_recordings_select_own_agency on public.interview_recordings
  for select to authenticated using (agency_id = public.current_agency_id());
create policy recording_consents_select_own_agency on public.recording_consents
  for select to authenticated using (agency_id = public.current_agency_id());
create policy tavus_conversations_select_own_agency on public.tavus_conversations
  for select to authenticated using (agency_id = public.current_agency_id());

-- Swaps the turns of one attempt in a single transaction.
create or replace function public.replace_attempt_turns(
  p_session uuid, p_agency uuid, p_attempt integer, p_turns jsonb
) returns void
language plpgsql
set search_path = public
as $$
begin
  delete from public.transcripts
   where session_id = p_session and agency_id = p_agency and attempt_number = p_attempt;

  insert into public.transcripts
    (id, session_id, agency_id, attempt_number, seq, role, text, created_at,
     started_at, duration_seconds, conversation_id)
  select t.id, p_session, p_agency, p_attempt, t.seq, t.role, t.text, t.created_at,
         t.started_at, t.duration_seconds, t.conversation_id
    from jsonb_to_recordset(p_turns) as t(
      id uuid, seq integer, role text, text text, created_at timestamptz,
      started_at timestamptz, duration_seconds double precision, conversation_id text
    );
end;
$$;

revoke all on function public.replace_attempt_turns(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.replace_attempt_turns(uuid, uuid, integer, jsonb) to service_role;

-- The saved disclosure promised that no video is ever kept.
update public.interview_configs
   set ai_disclosure = replace(
     ai_disclosure,
     'Seul le texte de la conversation est conservé, jamais l''audio ni la vidéo.',
     'Le texte de la conversation est conservé. La vidéo n''est enregistrée que si vous l''acceptez.'
   )
 where ai_disclosure like '%jamais l''audio ni la vidéo%';

notify pgrst, 'reload schema';
