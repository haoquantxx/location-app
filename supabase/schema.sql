-- GeoTeleport Supabase Schema (matches music-migrate & photo-migrate RLS conventions)

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text not null default 'inactive',
  updated_at timestamptz not null default now()
);

create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  latitude double precision not null,
  longitude double precision not null,
  created_at timestamptz not null default now()
);

create table if not exists public.location_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  action text not null,
  latitude double precision,
  longitude double precision,
  status text not null default 'queued',
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  title text not null,
  description text not null,
  page text not null default '/dashboard.html',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.subscriptions enable row level security;
alter table public.subscriptions force row level security;
alter table public.favorites enable row level security;
alter table public.favorites force row level security;
alter table public.location_jobs enable row level security;
alter table public.location_jobs force row level security;
alter table public.bug_reports enable row level security;
alter table public.bug_reports force row level security;

create policy "profiles_own_select" on public.profiles for select using (auth.uid() = id);
create policy "subscriptions_own_select" on public.subscriptions for select using (auth.uid() = user_id);
create policy "favorites_own_all" on public.favorites for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "location_jobs_own_all" on public.location_jobs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "bug_reports_own_insert" on public.bug_reports for insert with check (auth.uid() = user_id or user_id is null);
create policy "bug_reports_own_select" on public.bug_reports for select using (auth.uid() = user_id);
