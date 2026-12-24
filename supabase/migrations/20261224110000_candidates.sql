-- Candidates (S4): one record per person and agency, their CVs, and one application per job.
--
-- This file can be run again. Run it once more right after the deployment: it then links the interviews that the
-- previous version of the site created in the meantime.

create table if not exists public.candidates (
  id              uuid primary key,
  agency_id       uuid not null references public.agencies (id) on delete cascade,
  -- Lower case. null while the recruiter has not completed the record.
  email           text check (email = lower(email) and char_length(email) between 3 and 254),
  civility        text check (civility in ('madame', 'monsieur')),
  first_name      text check (char_length(first_name) <= 60),
  last_name       text check (char_length(last_name) <= 60),
  phone           text check (char_length(phone) <= 30),
  created_at      timestamptz not null default now(),
  -- Starts the two years after which the record is erased.
  last_contact_at timestamptz not null default now(),
  archived_at     timestamptz,
  -- Set when the erasure starts: nothing is added to the record any more, and the daily job finishes the work.
  erasing_at      timestamptz,
  unique (agency_id, email)
);
create index if not exists candidates_last_contact_idx on public.candidates (last_contact_at);

create table if not exists public.candidate_cvs (
  id           uuid primary key,
  agency_id    uuid not null references public.agencies (id) on delete cascade,
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  filename     text not null check (char_length(filename) <= 200),
  size_bytes   integer not null,
  -- null when no file storage is configured: only the extracted profile is kept.
  file_key     text,
  -- The name read in the CV, which can differ from the record. It is hidden from the matching.
  first_name   text check (char_length(first_name) <= 60),
  last_name    text check (char_length(last_name) <= 60),
  profile      jsonb not null,
  created_at   timestamptz not null default now()
);
create index if not exists candidate_cvs_candidate_idx on public.candidate_cvs (candidate_id, created_at desc);

create index if not exists candidate_cvs_file_idx on public.candidate_cvs (file_key);

create table if not exists public.applications (
  id               uuid primary key,
  agency_id        uuid not null references public.agencies (id) on delete cascade,
  candidate_id     uuid not null references public.candidates (id) on delete cascade,
  -- Deleting a job never deletes a candidate: the application keeps the title of the job.
  job_id           uuid references public.jobs (id) on delete set null,
  -- null with job_id null: spontaneous application.
  job_title        text,
  stage            text not null default 'to_qualify'
    check (stage in ('to_qualify', 'interview_sent', 'interview_done', 'selected', 'rejected')),
  match            jsonb,
  -- Set while a match is computed. Too old: the computation died.
  match_started_at timestamptz,
  created_at       timestamptz not null default now(),
  stage_changed_at timestamptz not null default now(),
  unique (candidate_id, job_id)
);
create index if not exists applications_job_idx on public.applications (agency_id, job_id);
create unique index if not exists applications_one_spontaneous_idx
  on public.applications (candidate_id) where job_id is null and job_title is null;

alter table public.sessions
  add column if not exists application_id uuid references public.applications (id) on delete set null,
  -- null: links created before this migration do not expire.
  add column if not exists expires_at timestamptz,
  add column if not exists revoked_at timestamptz;
create index if not exists sessions_application_idx on public.sessions (application_id);

-- Recruiters read inside their own agency. Writes come from the server with the service role.
alter table public.candidates    enable row level security;
alter table public.candidate_cvs enable row level security;
alter table public.applications  enable row level security;
drop policy if exists candidates_select_own_agency on public.candidates;
create policy candidates_select_own_agency on public.candidates
  for select to authenticated using (agency_id = public.current_agency_id());
drop policy if exists candidate_cvs_select_own_agency on public.candidate_cvs;
create policy candidate_cvs_select_own_agency on public.candidate_cvs
  for select to authenticated using (agency_id = public.current_agency_id());
drop policy if exists applications_select_own_agency on public.applications;
create policy applications_select_own_agency on public.applications
  for select to authenticated using (agency_id = public.current_agency_id());

-- Candidates already invited by e-mail. Only the interviews that no application holds yet: an erased person does not
-- come back, and a decision of a recruiter is not undone.
insert into public.candidates (id, agency_id, email, civility, first_name, last_name, created_at, last_contact_at)
select gen_random_uuid(), agency_id, lower(candidate_email),
       (array_agg(candidate_civility   order by created_at desc) filter (where candidate_civility   is not null))[1],
       (array_agg(candidate_first_name order by created_at desc) filter (where candidate_first_name is not null))[1],
       (array_agg(candidate_last_name  order by created_at desc) filter (where candidate_last_name  is not null))[1],
       min(created_at), max(greatest(created_at, started_at, completed_at))
  from public.sessions
 where candidate_email is not null and application_id is null
 group by agency_id, lower(candidate_email)
on conflict (agency_id, email) do update
   set last_contact_at = greatest(candidates.last_contact_at, excluded.last_contact_at);

-- « Non retenu » on the latest interview is a refusal. The other review statuses (to_recontact, to_deepen, waiting)
-- are not decisions.
insert into public.applications (id, agency_id, candidate_id, job_id, job_title, stage, created_at)
select gen_random_uuid(), s.agency_id, c.id, s.job_id, max(j.title),
       case when (array_agg(s.recruiter_status order by s.created_at desc))[1] = 'not_selected' then 'rejected'
            when bool_or(s.status = 'completed') then 'interview_done'
            else 'interview_sent' end,
       min(s.created_at)
  from public.sessions s
  join public.candidates c on c.agency_id = s.agency_id and c.email = lower(s.candidate_email)
  join public.jobs j on j.id = s.job_id
 where s.application_id is null
 group by s.agency_id, c.id, s.job_id
on conflict (candidate_id, job_id) do update
   set stage = excluded.stage, stage_changed_at = now()
 where applications.stage = 'to_qualify'
    or (applications.stage = 'interview_sent' and excluded.stage in ('interview_done', 'rejected'))
    or (applications.stage = 'interview_done' and excluded.stage = 'rejected');

update public.sessions s
   set application_id = a.id
  from public.candidates c
  join public.applications a on a.candidate_id = c.id
 where c.agency_id = s.agency_id and c.email = lower(s.candidate_email) and a.job_id = s.job_id
   and s.application_id is null;

notify pgrst, 'reload schema';
