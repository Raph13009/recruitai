-- What a recruiter adds to the analysis of an attempt: levels they changed and personal notes.
-- Kept apart from reports.analysis, so the output of the AI is never modified.

create table if not exists public.interview_reviews (
  session_id     uuid not null references public.sessions (id) on delete cascade,
  agency_id      uuid not null references public.agencies (id) on delete cascade,
  attempt_number integer not null check (attempt_number between 1 and 5),
  criteria       jsonb not null default '{}'::jsonb check (jsonb_typeof(criteria) = 'object'),
  notes          text not null default '' check (char_length(notes) <= 5000),
  -- Grows with each save of the notes, so that nobody replaces notes they have not seen.
  notes_version  integer not null default 0,
  updated_by     uuid references public.recruiters (id) on delete set null,
  updated_at     timestamptz not null default now(),
  primary key (session_id, attempt_number)
);
create index if not exists interview_reviews_agency_idx on public.interview_reviews (agency_id);

-- Recruiters read inside their own agency. Writes come from the server with the service role.
alter table public.interview_reviews enable row level security;

create policy interview_reviews_select_own_agency on public.interview_reviews
  for select to authenticated using (agency_id = public.current_agency_id());

-- Changes one level and leaves the others: two recruiters can work at the same time. A null level removes it.
create or replace function public.set_review_level(
  p_session uuid, p_agency uuid, p_attempt integer, p_recruiter uuid, p_criterion text, p_level text
) returns void
language plpgsql
set search_path = public
as $$
begin
  insert into public.interview_reviews as r (session_id, agency_id, attempt_number, updated_by, criteria)
  values (p_session, p_agency, p_attempt, p_recruiter, jsonb_strip_nulls(jsonb_build_object(p_criterion, p_level)))
  on conflict (session_id, attempt_number) do update
     set criteria = jsonb_strip_nulls(r.criteria || jsonb_build_object(p_criterion, p_level)),
         updated_by = excluded.updated_by, updated_at = now()
   where r.agency_id = p_agency;
end;
$$;

-- Returns the new version, or null when the notes changed since p_loaded_version: nothing is saved then.
create or replace function public.save_review_notes(
  p_session uuid, p_agency uuid, p_attempt integer, p_recruiter uuid, p_notes text, p_loaded_version integer
) returns integer
language plpgsql
set search_path = public
as $$
declare
  saved integer;
begin
  insert into public.interview_reviews (session_id, agency_id, attempt_number, updated_by)
  values (p_session, p_agency, p_attempt, p_recruiter)
  on conflict (session_id, attempt_number) do nothing;

  update public.interview_reviews
     set notes = p_notes, notes_version = notes_version + 1, updated_by = p_recruiter, updated_at = now()
   where session_id = p_session and agency_id = p_agency and attempt_number = p_attempt
     and notes_version = p_loaded_version
  returning notes_version into saved;
  return saved;
end;
$$;

revoke all on function public.set_review_level(uuid, uuid, integer, uuid, text, text) from public, anon, authenticated;
revoke all on function public.save_review_notes(uuid, uuid, integer, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.set_review_level(uuid, uuid, integer, uuid, text, text) to service_role;
grant execute on function public.save_review_notes(uuid, uuid, integer, uuid, text, integer) to service_role;

-- The saved disclosure said that the AI does not evaluate anything. Answers now get a level per job criterion.
update public.interview_configs
   set ai_disclosure = replace(
     ai_disclosure,
     'Elle ne note pas, ne classe pas et ne décide rien : une personne de l''agence lit le compte rendu.',
     'Après l''entretien, une IA résume vos réponses pour le recruteur, avec une appréciation par critère du poste : ni note globale, ni classement, ni décision automatique, ni analyse des émotions, du visage ou du ton de la voix. Une personne de l''agence lit le compte rendu et décide.'
   )
 where ai_disclosure like '%Elle ne note pas, ne classe pas et ne décide rien : une personne de l''agence lit le compte rendu.%';

notify pgrst, 'reload schema';
