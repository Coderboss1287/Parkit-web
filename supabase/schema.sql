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

  -- 3. Link existing listings and bookings with matching email to new auth.uid()
  update public.listings
  set owner_id = new.id
  where (owner->>'email' = lower(new.email) or owner->>'name' = assigned_name)
    and owner_id is null;

  update public.bookings
  set user_id = new.id
  where lower(user_email) = lower(new.email)
    and user_id is null;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- =============================================================================
-- 2. LISTINGS TABLE (Verified Parking Spaces)
-- =============================================================================
create table if not exists public.listings (
  id text primary key,
  title text not null,
  category text not null default 'commercial',
  locality text not null,
  address text not null,
  lat double precision not null,
  lng double precision not null,
  hourly_price numeric not null default 50.0,
  daily_price numeric,
  monthly_price numeric,
  vehicle_types jsonb default '["four_wheeler"]'::jsonb,
  is_covered boolean default false,
  has_cctv boolean default false,
  has_security boolean default false,
  has_ev_charging boolean default false,
  has_valet boolean default false,
  is_available boolean default true,
  rating numeric default 5.0,
  review_count integer default 0,
  image text,
  schedule jsonb default '{"openTime": "08:00", "closeTime": "22:00", "recurringDays": [], "blockedDates": [], "blockedSlots": []}'::jsonb,
  owner jsonb default '{"name": "Verified Host", "phone": "+91 98200 •••••", "verified": true}'::jsonb,
  owner_id uuid references auth.users(id) on delete set null,
  description text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_listings_locality on public.listings(locality);
create index if not exists idx_listings_category on public.listings(category);
create index if not exists idx_listings_available on public.listings(is_available);
create index if not exists idx_listings_owner_id on public.listings(owner_id);

alter table public.listings enable row level security;

-- Public can view all listings
drop policy if exists "Listings viewable by everyone" on public.listings;
create policy "Listings viewable by everyone"
  on public.listings for select
  using (true);

-- Authenticated hosts can insert listings
drop policy if exists "Space owners can insert listings" on public.listings;
create policy "Space owners can insert listings"
  on public.listings for insert
  with check (auth.role() = 'authenticated');

-- Space owners can only update their own listings
drop policy if exists "Space owners can update own listings" on public.listings;
create policy "Space owners can update own listings"
  on public.listings for update
  using (
    auth.uid() = owner_id or 
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  )
  with check (
    auth.uid() = owner_id or 
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

-- Space owners can only delete their own listings
drop policy if exists "Space owners can delete own listings" on public.listings;
create policy "Space owners can delete own listings"
  on public.listings for delete
  using (
    auth.uid() = owner_id or 
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

-- =============================================================================
-- 3. BOOKINGS TABLE WITH ATOMIC CONFLICT PREVENTION
-- =============================================================================
create table if not exists public.bookings (
  id text primary key,
  user_email text not null,
  user_name text not null,
  user_id uuid references auth.users(id) on delete set null,
  listing_id text not null references public.listings(id) on delete cascade,
  listing_title text not null,
  category text,
  address text,
  date text not null,
  start_time text not null,
  end_time text not null,
  duration_hours numeric default 1.0,
  hourly_rate numeric default 50.0,
  rental_amount numeric default 50.0,
  platform_fee numeric default 0.0,
  gst_amount numeric default 0.0,
  total_amount numeric default 50.0,
  owner_earnings numeric default 0.0,
  status text not null default 'confirmed' check (status in ('confirmed', 'completed', 'cancelled')),
  payment_method text default 'pay_at_location',
  payment_status text default 'pending_at_gate' check (payment_status in ('paid', 'pending_at_gate', 'failed', 'refunded')),
  transaction_id text,
  vehicle_type text default 'four_wheeler',
  vehicle_number text,
  owner_name text,
  owner_phone text,
  pin_code text not null,
  qr_code text,
  created_at timestamptz not null default now()
);

-- Safe idempotent migration for existing databases adding payment tracking columns
alter table public.bookings add column if not exists gst_amount numeric default 0.0;
alter table public.bookings add column if not exists payment_method text default 'pay_at_location';
alter table public.bookings add column if not exists payment_status text default 'pending_at_gate';
alter table public.bookings add column if not exists transaction_id text;

create index if not exists idx_bookings_transaction_id on public.bookings(transaction_id);

create index if not exists idx_bookings_user_id on public.bookings(user_id);
create index if not exists idx_bookings_user_email on public.bookings(user_email);
create index if not exists idx_bookings_listing_date on public.bookings(listing_id, date);
create index if not exists idx_bookings_status on public.bookings(status);

alter table public.bookings enable row level security;

-- RLS: Drivers view their own bookings; space owners view bookings for listings they own
drop policy if exists "Users view relevant bookings" on public.bookings;
create policy "Users view relevant bookings"
  on public.bookings for select
  using (
    auth.uid() = user_id or
    lower(user_email) = lower(auth.jwt()->>'email') or
    listing_id in (select id from public.listings where owner_id = auth.uid()) or
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

-- RLS: Authenticated users can insert bookings
drop policy if exists "Authenticated users create bookings" on public.bookings;
create policy "Authenticated users create bookings"
  on public.bookings for insert
  with check (auth.role() = 'authenticated');

-- RLS: Only booking owner, space owner, or admin can update status
drop policy if exists "Authorized parties update booking" on public.bookings;
create policy "Authorized parties update booking"
  on public.bookings for update
  using (
    auth.uid() = user_id or
    lower(user_email) = lower(auth.jwt()->>'email') or
    listing_id in (select id from public.listings where owner_id = auth.uid()) or
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  )
  with check (
    auth.uid() = user_id or
    lower(user_email) = lower(auth.jwt()->>'email') or
    listing_id in (select id from public.listings where owner_id = auth.uid()) or
    exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

-- =============================================================================
-- TRANSACTIONAL CONCURRENCY FUNCTION: Atomic Booking Creation
-- =============================================================================
drop function if exists public.create_booking_atomic(text, text, text, text, numeric, text, text);
create or replace function public.create_booking_atomic(
  p_listing_id text,
  p_date text,
  p_start_time text,
  p_end_time text,
  p_duration_hours numeric,
  p_vehicle_type text,
  p_vehicle_number text,
  p_payment_method text default 'pay_at_location',
  p_payment_status text default 'pending_at_gate',
  p_transaction_id text default null,
  p_gst_amount numeric default null,
  p_hourly_rate numeric default null,
  p_rental_amount numeric default null,
  p_platform_fee numeric default null,
  p_total_amount numeric default null,
  p_owner_earnings numeric default null
)
returns public.bookings
language plpgsql
security definer set search_path = public
as $$
declare
  v_listing public.listings%rowtype;
  v_user_email text;
  v_user_name text;
  v_user_id uuid;
  v_hourly_rate numeric;
  v_rental_amount numeric;
  v_platform_fee numeric;
  v_gst_amount numeric;
  v_total_amount numeric;
  v_owner_earnings numeric;
  v_payment_method text;
  v_payment_status text;
  v_pin text;
  v_booking_id text;
  v_created_booking public.bookings%rowtype;
begin
  -- 1. Identify and authenticate caller
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required to create a reservation.' using errcode = '40100';
  end if;

  select email into v_user_email from auth.users where id = v_user_id;
  select full_name into v_user_name from public.profiles where id = v_user_id;
  v_user_name := coalesce(v_user_name, 'Customer');

  -- 2. Acquire row lock on listing for isolation
  select * into v_listing from public.listings where id = p_listing_id for update;
  if not found then
    raise exception 'Parking listing not found.' using errcode = 'P0002';
  end if;

  if not v_listing.is_available then
    raise exception 'This parking spot is currently marked unavailable by the space owner.' using errcode = 'P0001';
  end if;

  if p_start_time >= p_end_time then
    raise exception 'Start time must be before end time.' using errcode = '22000';
  end if;

  -- 3. Strict Concurrency Overlap Check
  if exists (
    select 1 from public.bookings
    where listing_id = p_listing_id
      and date = p_date
      and status != 'cancelled'
      and start_time < p_end_time
      and end_time > p_start_time
  ) then
    raise exception 'Double-booking conflict: This space is already reserved by another driver for this time window. Please pick another slot.'
      using errcode = '23P01';
  end if;

  -- 4. Calculate itemized pricing & validate payment metadata
  v_hourly_rate := coalesce(greatest(p_hourly_rate, 0), v_listing.hourly_price);
  v_rental_amount := coalesce(greatest(p_rental_amount, 0), round(v_hourly_rate * p_duration_hours, 2));
  v_platform_fee := coalesce(greatest(p_platform_fee, 0), round(v_rental_amount * 0.12, 2));
  v_gst_amount := coalesce(greatest(p_gst_amount, 0), greatest(1, round(v_platform_fee * 0.18, 0)));
  v_total_amount := coalesce(greatest(p_total_amount, 0), round(v_rental_amount + v_platform_fee + v_gst_amount, 2));
  v_owner_earnings := coalesce(greatest(p_owner_earnings, 0), round(v_rental_amount - v_platform_fee, 2));
  v_payment_method := case when p_payment_method in ('upi', 'card', 'pay_at_location') then p_payment_method else 'pay_at_location' end;
  v_payment_status := case when p_payment_status = 'paid' and v_payment_method in ('upi', 'card') then 'paid' else 'pending_at_gate' end;

  -- 5. Generate secure random PIN and ID
  v_pin := lpad(floor(random() * 10000)::text, 4, '0');
  v_booking_id := 'PKT-' || floor(1000 + random() * 9000)::text;

  -- 6. Insert booking
  insert into public.bookings (
    id,
    user_email,
    user_name,
    user_id,
    listing_id,
    listing_title,
    category,
    address,
    date,
    start_time,
    end_time,
    duration_hours,
    hourly_rate,
    rental_amount,
    platform_fee,
    gst_amount,
    total_amount,
    owner_earnings,
    status,
    payment_method,
    payment_status,
    transaction_id,
    vehicle_type,
    vehicle_number,
    owner_name,
    owner_phone,
    pin_code,
    qr_code,
    created_at
  )
  values (
    v_booking_id,
    v_user_email,
    v_user_name,
    v_user_id,
    v_listing.id,
    v_listing.title,
    v_listing.category,
    v_listing.address,
    p_date,
    p_start_time,
    p_end_time,
    p_duration_hours,
    v_hourly_rate,
    v_rental_amount,
    v_platform_fee,
    v_gst_amount,
    v_total_amount,
    v_owner_earnings,
    'confirmed',
    v_payment_method,
    v_payment_status,
    p_transaction_id,
    p_vehicle_type,
    p_vehicle_number,
    coalesce(v_listing.owner->>'name', 'Space Owner'),
    coalesce(v_listing.owner->>'phone', '+91 98200 •••••'),
    v_pin,
    v_booking_id || '-GATE-VERIFIED',
    now()
  )
  returning * into v_created_booking;

  return v_created_booking;
end;
$$;

-- =============================================================================
-- 4. MESSAGES TABLE WITH SENDER AUTHENTICATION
-- =============================================================================
create table if not exists public.messages (
  id text primary key,
  listing_id text not null references public.listings(id) on delete cascade,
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
    listing_id in (select id from public.listings where owner_id = auth.uid()) or
    listing_id in (select listing_id from public.bookings where user_id = auth.uid() or lower(user_email) = lower(auth.jwt()->>'email')) or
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
