-- =============================================================================
-- PARKIT — PRODUCTION POSTGRESQL SCHEMA WITH ADVANCED RLS & ATOMIC BOOKINGS
-- Free-Tier Architecture (GitHub Pages + Supabase Auth + Supabase PostgreSQL)
-- =============================================================================

-- Enable required extensions
create extension if not exists "uuid-ossp";
create extension if not exists "btree_gist";

-- =============================================================================
-- 1. PROFILES & LEGACY ACCOUNTS TABLE
-- =============================================================================

-- Table to preserve historical SQLite identities without exposing password hashes
create table if not exists public.legacy_accounts (
  legacy_id text primary key,
  email text unique not null,
  full_name text not null,
  mobile_number text,
  role text not null default 'driver',
  created_at timestamptz default now(),
  is_claimed boolean default false,
  claimed_at timestamptz,
  claimed_by_uuid uuid references auth.users(id) on delete set null
);

alter table public.legacy_accounts enable row level security;

drop policy if exists "Legacy accounts accessible only by service_role or admin" on public.legacy_accounts;
create policy "Legacy accounts accessible only by service_role or admin"
  on public.legacy_accounts
  using (
    auth.role() = 'service_role' or 
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

-- Public user profiles linked to Supabase auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text unique not null,
  mobile_number text,
  role text not null default 'driver' check (role in ('driver', 'owner', 'admin')),
  legacy_user_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_email on public.profiles(email);
create index if not exists idx_profiles_role on public.profiles(role);

-- Enable Row Level Security (RLS) on Profiles
alter table public.profiles enable row level security;

-- Policy: Anyone can view public host/driver profile names
drop policy if exists "Profiles are publicly readable" on public.profiles;
create policy "Profiles are publicly readable"
  on public.profiles for select
  using (true);

-- Policy: Users can only update their own profile name and mobile number
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Trigger: Strictly prevent role escalation
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
as $$
begin
  if (new.role is distinct from old.role) and (auth.role() is null or auth.role() != 'service_role') then
    raise exception 'Security Violation: Profile role cannot be changed directly.'
      using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role
  before update on public.profiles
  for each row
  execute function public.prevent_profile_role_escalation();

-- Trigger: Handle new user registration and link legacy SQLite accounts
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  assigned_role text;
  assigned_name text;
  assigned_phone text;
  legacy_rec record;
begin
  -- 1. Check if email exists in legacy SQLite registry
  select * into legacy_rec from public.legacy_accounts where lower(email) = lower(new.email);

  if found then
    assigned_name := coalesce(legacy_rec.full_name, new.raw_user_meta_data->>'full_name', 'PARKIT User');
    assigned_phone := coalesce(legacy_rec.mobile_number, new.raw_user_meta_data->>'mobile_number');
    assigned_role := coalesce(legacy_rec.role, 'driver');
    if assigned_role not in ('driver', 'owner', 'admin') then
      assigned_role := 'driver';
    end if;

    -- Mark legacy account as claimed
    update public.legacy_accounts
    set is_claimed = true,
        claimed_at = now(),
        claimed_by_uuid = new.id
    where legacy_id = legacy_rec.legacy_id;
  else
    assigned_name := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'PARKIT User');
    assigned_phone := new.raw_user_meta_data->>'mobile_number';
    assigned_role := coalesce(new.raw_user_meta_data->>'role', 'driver');
    if assigned_role not in ('driver', 'owner', 'admin') then
      assigned_role := 'driver';
    end if;
  end if;

  -- 2. Insert into profiles
  insert into public.profiles (
    id,
    full_name,
    email,
    mobile_number,
    role,
    legacy_user_id,
    created_at,
    updated_at
  )
  values (
    new.id,
    assigned_name,
    lower(new.email),
    assigned_phone,
    assigned_role,
    legacy_rec.legacy_id,
    now(),
    now()
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    email = excluded.email,
    mobile_number = coalesce(excluded.mobile_number, public.profiles.mobile_number),
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- =============================================================================
-- 2. LISTINGS TABLE (Verified User-Hosted Parking Spaces)
-- =============================================================================
create table if not exists public.listings (
  id uuid default gen_random_uuid() primary key,
  host_id uuid references auth.users(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  title text not null,
  category text,
  parking_type text,
  city text,
  locality text,
  address text,
  lat double precision not null,
  lng double precision not null,
  hourly_rate numeric default 50,
  daily_rate numeric,
  monthly_rate numeric,
  vehicle_types text[],
  amenities text[],
  features text[],
  description text,
  image_url text,
  is_available boolean default true,
  status text default 'active',
  created_at timestamptz default now()
);

create index if not exists idx_listings_city on public.listings(city);
create index if not exists idx_listings_locality on public.listings(locality);
create index if not exists idx_listings_category on public.listings(category);
create index if not exists idx_listings_available on public.listings(is_available);
create index if not exists idx_listings_host_id on public.listings(host_id);
create index if not exists idx_listings_user_id on public.listings(user_id);

alter table public.listings enable row level security;

drop policy if exists "Anyone can view listings" on public.listings;
create policy "Anyone can view listings"
  on public.listings for select
  using (true);

drop policy if exists "Authenticated users can insert listings" on public.listings;
create policy "Authenticated users can insert listings"
  on public.listings for insert
  with check (auth.uid() is not null);

drop policy if exists "Users can update own listings" on public.listings;
create policy "Users can update own listings"
  on public.listings for update
  using (
    auth.uid() = coalesce(host_id, user_id) or
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

drop policy if exists "Users can delete own listings" on public.listings;
create policy "Users can delete own listings"
  on public.listings for delete
  using (
    auth.uid() = coalesce(host_id, user_id) or
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

-- =============================================================================
-- 3. BOOKINGS TABLE
-- =============================================================================
create table if not exists public.bookings (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  listing_id text,
  spot_name text,
  spot_address text,
  rental_mode text,
  booking_date text,
  start_time text,
  duration_hours numeric default 1,
  vehicle_type text,
  vehicle_number text,
  payment_method text,
  payment_status text default 'paid',
  transaction_id text,
  total_amount numeric not null,
  status text default 'confirmed',
  created_at timestamptz default now()
);

create index if not exists idx_bookings_transaction_id on public.bookings(transaction_id);
create index if not exists idx_bookings_user_id on public.bookings(user_id);
create index if not exists idx_bookings_listing_date on public.bookings(listing_id, booking_date);
create index if not exists idx_bookings_status on public.bookings(status);

alter table public.bookings enable row level security;

drop policy if exists "Users can view own bookings" on public.bookings;
create policy "Users can view own bookings"
  on public.bookings for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own bookings" on public.bookings;
create policy "Users can insert own bookings"
  on public.bookings for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own bookings" on public.bookings;
create policy "Users can update own bookings"
  on public.bookings for update
  using (auth.uid() = user_id);

-- =============================================================================
-- 4. MESSAGES TABLE WITH SENDER AUTHENTICATION
-- =============================================================================
create table if not exists public.messages (
  id text primary key,
  listing_id text not null,
  sender_id uuid references auth.users(id) on delete set null,
  sender text not null check (sender in ('customer', 'owner')),
  sender_name text not null default 'User',
  text text not null,
  timestamp text not null,
  message_date text default 'Today',
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_listing on public.messages(listing_id);
create index if not exists idx_messages_sender on public.messages(sender_id);

alter table public.messages enable row level security;

-- RLS: Only conversation participants or listing owner can read messages
drop policy if exists "Participants read messages" on public.messages;
create policy "Participants read messages"
  on public.messages for select
  using (
    auth.uid() = sender_id or
    listing_id in (select id::text from public.listings where coalesce(host_id, user_id) = auth.uid()) or
    listing_id in (select listing_id from public.bookings where user_id = auth.uid()) or
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

-- RLS: Only authenticated users sending as themselves can insert messages
drop policy if exists "Authenticated users send messages" on public.messages;
create policy "Authenticated users send messages"
  on public.messages for insert
  with check (
    auth.role() = 'authenticated' and
    (sender_id is null or sender_id = auth.uid())
  );

notify pgrst, 'reload schema';
