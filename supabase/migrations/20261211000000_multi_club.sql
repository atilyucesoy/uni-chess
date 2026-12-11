-- UniChess multi-club migration (lossless upgrade from legacy club_state id=1).
-- Never exposes private tables to anon or authenticated roles; accessed only by service_role.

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

-- Future email-based university verification table (optional per club via config.accessPolicy).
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

-- Lossless migration: copy existing single-club İTÜ row into clubs('itu') without touching club_state.
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'club_state'
  ) then
    insert into public.clubs (slug, config, revision, state)
    select
      'itu',
      jsonb_build_object(
        'slug', 'itu',
        'name', 'İTÜ Satranç Kulübü',
        'shortName', 'İTÜ Satranç',
        'brandPrefix', 'İTÜ',
        'brandAccent', 'SATRANÇ',
        'ratingLabel', 'İTÜ Elo',
        'gpLabel', 'İTÜ Grand Prix',
        'logoUrl', '/club-logo-gold.png',
        'palette', 'brown',
        'accessPolicy', jsonb_build_object('visibility', 'public')
      ),
      revision,
      state
    from public.club_state
    where id = 1
    on conflict (slug) do nothing;
  end if;
end;
$$;

-- Per-club atomic compare-and-swap save RPC.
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
