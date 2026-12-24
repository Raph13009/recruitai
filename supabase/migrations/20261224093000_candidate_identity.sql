-- How the interviewer addresses the candidate: « Bonjour Monsieur Dupont ». Typed by the recruiter, never guessed.
alter table public.sessions
  add column candidate_civility   text check (candidate_civility in ('madame', 'monsieur')),
  add column candidate_first_name text check (char_length(candidate_first_name) <= 60),
  add column candidate_last_name  text check (char_length(candidate_last_name) <= 60);
