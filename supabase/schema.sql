-- Run once in the Supabase SQL editor for a fresh UniChess installation.
-- Never expose the service-role key to the browser.

create table if not exists public.clubs (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,31}$'),
  config jsonb not null,
  revision integer not null default 0,
  state jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.clubs enable row level security;
revoke all on public.clubs from public, anon, authenticated;
grant all on public.clubs to service_role;

-- Future email-based university verification table (disabled by default via club accessPolicy).
create table if not exists public.member_identities (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  club_slug text not null references public.clubs(slug) on delete cascade,
  verified_at timestamptz not null default now()
);

create index if not exists member_identities_club_slug_idx
  on public.member_identities (club_slug);

alter table public.member_identities enable row level security;
revoke all on public.member_identities from public, anon, authenticated;
grant all on public.member_identities to service_role;

insert into public.clubs (slug, config, revision, state)
values (
  'itu',
  '{"slug":"itu","name":"İTÜ Satranç Kulübü","shortName":"İTÜ Satranç","brandPrefix":"İTÜ","brandAccent":"SATRANÇ","ratingLabel":"İTÜ Elo","gpLabel":"İTÜ Grand Prix","logoUrl":"/club-logo-gold.png","palette":"brown","accessPolicy":{"visibility":"public"}}'::jsonb,
  0,
  '{"players":[],"tournaments":[],"overrides":[],"audit":[],"managers":[],"policy":{"reference":1500,"initialMethod":"performance","provisionalGames":30,"provisionalK":40,"establishedK":20}}'::jsonb
)
on conflict (slug) do nothing;

create or replace function public.save_club_state_by_slug(
  target_slug text,
  expected_revision integer,
  new_state jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.clubs
  set state = new_state,
      revision = revision + 1,
      updated_at = now()
  where slug = target_slug
    and revision = expected_revision;
  return found;
end;
$$;

revoke all on function public.save_club_state_by_slug(text, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_club_state_by_slug(text, integer, jsonb)
  to service_role;
