-- In-app support tickets (recruiter → platform inbox).
create table if not exists public.support_tickets (
  id               uuid primary key default gen_random_uuid(),
  agency_id        uuid not null references public.agencies (id) on delete cascade,
  recruiter_id     uuid not null references public.recruiters (id) on delete cascade,
  category         text not null check (category in ('bug', 'access', 'question', 'other')),
  subject          text not null,
  message          text not null,
  status           text not null default 'open' check (status in ('open', 'closed')),
  created_at       timestamptz not null default now(),
  closed_at        timestamptz,
  closure_message  text
);

create index if not exists support_tickets_agency_idx on public.support_tickets (agency_id);
create index if not exists support_tickets_recruiter_idx on public.support_tickets (recruiter_id);
create index if not exists support_tickets_status_created_idx
  on public.support_tickets (status, created_at desc);

alter table public.support_tickets enable row level security;
