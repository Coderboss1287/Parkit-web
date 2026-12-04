-- =============================================================================
-- PARKIT — SECURITY HARDENING & ATOMIC BOOKING MIGRATION
-- Safe, idempotent script intended to be run in Supabase SQL Editor.
-- =============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "btree_gist";

-- =============================================================================
-- 1. NON-RECURSIVE ADMIN HELPER & PROFILE TRIGGER HARDENING
-- =============================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- Harden role escalation trigger with explicit search_path and safe admin/service check
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.role is distinct from old.role)
     and coalesce(auth.role(), '') != 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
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

-- Block client metadata from ever self-assigning 'admin' on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
  assigned_name text;
  assigned_phone text;
  legacy_rec record;
begin
  select * into legacy_rec
  from public.legacy_accounts
  where lower(email) = lower(new.email);

  if found then
    assigned_name := coalesce(legacy_rec.full_name, new.raw_user_meta_data->>'full_name', 'PARKIT User');
    assigned_phone := coalesce(legacy_rec.mobile_number, new.raw_user_meta_data->>'mobile_number');
    assigned_role := coalesce(legacy_rec.role, 'driver');
    if assigned_role not in ('driver', 'owner', 'admin') then
      assigned_role := 'driver';
    end if;

    update public.legacy_accounts
    set is_claimed = true,
        claimed_at = now(),
        claimed_by_uuid = new.id
    where legacy_id = legacy_rec.legacy_id;
  else
    assigned_name := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'PARKIT User');
    assigned_phone := new.raw_user_meta_data->>'mobile_number';
    assigned_role := coalesce(new.raw_user_meta_data->>'role', 'driver');
    -- Strictly restrict client self-registration to 'driver' or 'owner'
    if assigned_role not in ('driver', 'owner') then
      assigned_role := 'driver';
    end if;
  end if;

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

-- =============================================================================
-- 2. ROW LEVEL SECURITY HARDENING: LEGACY ACCOUNTS & PROFILES
-- =============================================================================

alter table public.legacy_accounts enable row level security;

drop policy if exists "Legacy accounts accessible only by service_role or admin" on public.legacy_accounts;
create policy "Legacy accounts accessible only by service_role or admin"
  on public.legacy_accounts
  for select
  using (
    auth.role() = 'service_role'
    or public.is_admin()
  );

alter table public.profiles enable row level security;

drop policy if exists "Profiles are publicly readable" on public.profiles;
drop policy if exists "Users view own profile or admin" on public.profiles;
create policy "Users view own profile or admin"
  on public.profiles
  for select
  using (
    auth.uid() = id
    or public.is_admin()
  );

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- =============================================================================
-- 3. LISTINGS RLS & URL SCHEME HARDENING
-- =============================================================================

alter table public.listings enable row level security;

alter table public.listings drop constraint if exists chk_listings_image_url_https;
alter table public.listings
  add constraint chk_listings_image_url_https
  check (image_url is null or image_url ~ '^(/|\./|https://)') not valid;

drop policy if exists "Authenticated users can insert listings" on public.listings;
drop policy if exists "Authenticated users insert own listings" on public.listings;
create policy "Authenticated users insert own listings"
  on public.listings
  for insert
  with check (
    auth.uid() is not null
    and coalesce(host_id, user_id) = auth.uid()
    and (host_id is null or host_id = auth.uid())
    and (user_id is null or user_id = auth.uid())
  );

drop policy if exists "Users can update own listings" on public.listings;
create policy "Users can update own listings"
  on public.listings
  for update
  using (
    auth.uid() = coalesce(host_id, user_id)
    or public.is_admin()
  )
  with check (
    auth.uid() = coalesce(host_id, user_id)
    or public.is_admin()
  );

drop policy if exists "Users can delete own listings" on public.listings;
create policy "Users can delete own listings"
  on public.listings
  for delete
  using (
    auth.uid() = coalesce(host_id, user_id)
    or public.is_admin()
  );

-- =============================================================================
-- 4. MESSAGES RLS HARDENING (PREVENT SENDER_ID NULL & OWNER IMPERSONATION)
-- =============================================================================

alter table public.messages enable row level security;

drop policy if exists "Participants read messages" on public.messages;
create policy "Participants read messages"
  on public.messages
  for select
  using (
    auth.uid() = sender_id
    or listing_id in (select id::text from public.listings where coalesce(host_id, user_id) = auth.uid())
    or listing_id in (select coalesce(spot_id, listing_id) from public.bookings where user_id = auth.uid())
    or public.is_admin()
  );

drop policy if exists "Authenticated users send messages" on public.messages;
drop policy if exists "Authenticated participants send messages" on public.messages;
create policy "Authenticated participants send messages"
  on public.messages
  for insert
  with check (
    auth.uid() is not null
    and sender_id = auth.uid()
    and (
      sender = 'customer'
      or (
        sender = 'owner'
        and exists (
          select 1
          from public.listings l
          where l.id::text = listing_id
            and coalesce(l.host_id, l.user_id) = auth.uid()
        )
      )
    )
  );

-- =============================================================================
-- 5. BOOKINGS SCHEMA ALIGNMENT, RLS HARDENING & ATOMIC BOOKING RPC
-- =============================================================================

alter table public.bookings add column if not exists spot_id text;
alter table public.bookings add column if not exists spot_title text;
alter table public.bookings add column if not exists rental_plan text;
alter table public.bookings add column if not exists end_time text;
alter table public.bookings add column if not exists license_plate text;
alter table public.bookings add column if not exists gate_pin text;
alter table public.bookings add column if not exists hourly_rate numeric;
alter table public.bookings add column if not exists rental_amount numeric;
alter table public.bookings add column if not exists platform_fee numeric default 0;
alter table public.bookings add column if not exists gst_amount numeric default 0;
alter table public.bookings add column if not exists owner_earnings numeric default 0;
alter table public.bookings add column if not exists checked_in_at timestamptz;
alter table public.bookings add column if not exists checked_in_by uuid references auth.users(id) on delete set null;
alter table public.bookings add column if not exists pin_attempts integer not null default 0;

create index if not exists idx_bookings_spot_date
  on public.bookings ((coalesce(spot_id, listing_id)), booking_date)
  where status != 'cancelled';

alter table public.bookings enable row level security;

-- Strictly limit direct bookings SELECT (including raw gate_pin) to the booking driver or admin.
-- Hosts retrieve incoming reservations via get_host_bookings(), which omits gate_pin.
drop policy if exists "Users can view own bookings" on public.bookings;
drop policy if exists "Users and listing hosts view relevant bookings" on public.bookings;
create policy "Users view own bookings or admin"
  on public.bookings
  for select
  using (
    auth.uid() = user_id
    or public.is_admin()
  );

drop policy if exists "Users can insert own bookings" on public.bookings;
create policy "Users can insert own bookings"
  on public.bookings
  for insert
  with check (
    auth.uid() = user_id
    and coalesce(payment_status, 'pending_at_gate') in ('pending_at_gate', 'pending_verification', 'unpaid')
    and total_amount >= 0
  );

drop policy if exists "Users can update own bookings" on public.bookings;
create policy "Users can update own bookings"
  on public.bookings
  for update
  using (
    auth.uid() = user_id
    or public.is_admin()
  )
  with check (
    public.is_admin()
    or (auth.uid() = user_id and status = 'cancelled')
  );

create or replace function public.create_atomic_booking(
  p_spot_id text,
  p_spot_title text default null,
  p_spot_address text default null,
  p_rental_plan text default 'hourly',
  p_booking_date text default null,
  p_start_time text default '10:00',
  p_end_time text default '12:00',
  p_duration_hours numeric default 1,
  p_vehicle_type text default 'four_wheeler',
  p_license_plate text default '',
  p_payment_method text default 'pay_at_location',
  p_fallback_hourly_rate numeric default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_spot_id text;
  v_plan text;
  v_booking_date text;
  v_start_time text;
  v_end_time text;
  v_duration numeric;
  v_vehicle_type text;
  v_plate text;
  v_payment_method text;
  v_payment_status text;
  v_listing record;
  v_multiplier numeric := 1.0;
  v_base_hourly numeric := 50;
  v_effective_hourly numeric := 50;
  v_rental_amount numeric := 50;
  v_platform_fee numeric := 0;
  v_gst_amount numeric := 0;
  v_total_amount numeric := 50;
  v_owner_earnings numeric := 0;
  v_rand_bytes bytea;
  v_gate_pin text;
  v_inserted public.bookings;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required to confirm a booking.'
      using errcode = '42501';
  end if;

  v_spot_id := trim(coalesce(p_spot_id, ''));
  if v_spot_id = '' or length(v_spot_id) > 96 then
    raise exception 'Valid parking space ID is required.'
      using errcode = '22023';
  end if;

  v_booking_date := trim(coalesce(p_booking_date, ''));
  if v_booking_date !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Booking date must be formatted as YYYY-MM-DD.'
      using errcode = '22023';
  end if;

  v_start_time := trim(coalesce(p_start_time, '10:00'));
  v_end_time := trim(coalesce(p_end_time, '12:00'));
  if v_start_time !~ '^\d{2}:\d{2}$' or v_end_time !~ '^\d{2}:\d{2}$' or v_start_time >= v_end_time then
    raise exception 'Invalid start/end time window.'
      using errcode = '22023';
  end if;

  v_duration := greatest(0.5, least(720, coalesce(p_duration_hours, 1)));
  v_plan := case
    when lower(coalesce(p_rental_plan, 'hourly')) in ('hourly', 'daily', 'monthly')
      then lower(p_rental_plan)
    else 'hourly'
  end;

  v_vehicle_type := case
    when coalesce(p_vehicle_type, 'four_wheeler') in ('four_wheeler', 'suv', 'two_wheeler', 'ev')
      then p_vehicle_type
    else 'four_wheeler'
  end;

  v_multiplier := case v_vehicle_type
    when 'suv' then 1.25
    when 'two_wheeler' then 0.45
    when 'ev' then 1.15
    else 1.0
  end;

  v_plate := left(upper(regexp_replace(coalesce(p_license_plate, ''), '[^A-Za-z0-9\s-]', '', 'g')), 15);
  if length(trim(v_plate)) < 4 then
    raise exception 'Valid vehicle license plate is required.'
      using errcode = '22023';
  end if;

  v_payment_method := case
    when coalesce(p_payment_method, 'pay_at_location') in ('upi', 'pay_at_location')
      then p_payment_method
    else 'pay_at_location'
  end;
  -- Never accept pre-paid confirmation directly from client; payment status starts pending until server verification
  v_payment_status := case
    when v_payment_method = 'upi' then 'pending_verification'
    else 'pending_at_gate'
  end;

  -- Serialize concurrent bookings for the same spot and date
  perform pg_advisory_xact_lock(hashtext(v_spot_id || ':' || v_booking_date));

  select title, address, hourly_rate, daily_rate, monthly_rate, is_available, status
  into v_listing
  from public.listings
  where id::text = v_spot_id
  limit 1;

  if found then
    if coalesce(v_listing.is_available, true) = false or coalesce(v_listing.status, 'active') = 'inactive' then
      raise exception 'This parking space is currently unavailable.'
        using errcode = 'P0001';
    end if;
    v_base_hourly := greatest(20, least(50000, coalesce(v_listing.hourly_rate, 50)));
  else
    v_base_hourly := greatest(20, least(50000, coalesce(p_fallback_hourly_rate, 50)));
  end if;

  v_effective_hourly := round(v_base_hourly * v_multiplier);
  if found and v_plan = 'daily' and v_listing.daily_rate is not null then
    v_rental_amount := round(greatest(20, v_listing.daily_rate));
  elsif found and v_plan = 'monthly' and v_listing.monthly_rate is not null then
    v_rental_amount := round(greatest(20, v_listing.monthly_rate));
  else
    v_rental_amount := round(v_effective_hourly * v_duration);
  end if;

  v_platform_fee := round(v_rental_amount * 0.12);
  v_gst_amount := case when v_platform_fee > 0 then greatest(1, round(v_platform_fee * 0.18)) else 0 end;
  v_total_amount := v_rental_amount + v_platform_fee + v_gst_amount;
  v_owner_earnings := v_rental_amount - v_platform_fee;

  if exists (
    select 1
    from public.bookings b
    where coalesce(b.spot_id, b.listing_id) = v_spot_id
      and b.booking_date = v_booking_date
      and coalesce(b.status, 'confirmed') != 'cancelled'
      and b.start_time < v_end_time
      and coalesce(b.end_time, '23:59') > v_start_time
  ) then
    raise exception 'Double-booking prevented: This slot is already booked for this time window. Please pick another time slot.'
      using errcode = '23P01';
  end if;

  -- Cryptographically secure 4-digit Gate PIN via pgcrypto
  v_rand_bytes := gen_random_bytes(2);
  v_gate_pin := lpad((1000 + (((get_byte(v_rand_bytes, 0) * 256) + get_byte(v_rand_bytes, 1)) % 9000))::text, 4, '0');

  insert into public.bookings (
    user_id,
    listing_id,
    spot_id,
    spot_name,
    spot_title,
    spot_address,
    rental_mode,
    rental_plan,
    booking_date,
    start_time,
    end_time,
    duration_hours,
    hourly_rate,
    rental_amount,
    platform_fee,
    gst_amount,
    owner_earnings,
    total_amount,
    vehicle_type,
    vehicle_number,
    license_plate,
    payment_method,
    payment_status,
    gate_pin,
    status
  )
  values (
    v_user_id,
    v_spot_id,
    v_spot_id,
    left(coalesce(v_listing.title, p_spot_title, 'Parking Space'), 140),
    left(coalesce(v_listing.title, p_spot_title, 'Parking Space'), 140),
    left(coalesce(v_listing.address, p_spot_address, 'India'), 240),
    v_plan,
    v_plan,
    v_booking_date,
    v_start_time,
    v_end_time,
    v_duration,
    v_effective_hourly,
    v_rental_amount,
    v_platform_fee,
    v_gst_amount,
    v_owner_earnings,
    v_total_amount,
    v_vehicle_type,
    v_plate,
    v_plate,
    v_payment_method,
    v_payment_status,
    v_gate_pin,
    'confirmed'
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

revoke all on function public.create_atomic_booking(text, text, text, text, text, text, text, numeric, text, text, text, numeric) from public;
grant execute on function public.create_atomic_booking(text, text, text, text, text, text, text, numeric, text, text, text, numeric) to authenticated;

-- Host booking view RPC: returns reservations for listings owned by auth.uid() WITHOUT exposing raw gate_pin
create or replace function public.get_host_bookings()
returns table (
  id uuid,
  user_id uuid,
  listing_id text,
  spot_id text,
  spot_name text,
  spot_title text,
  spot_address text,
  rental_mode text,
  rental_plan text,
  booking_date text,
  start_time text,
  end_time text,
  duration_hours numeric,
  hourly_rate numeric,
  rental_amount numeric,
  platform_fee numeric,
  gst_amount numeric,
  owner_earnings numeric,
  total_amount numeric,
  status text,
  payment_method text,
  payment_status text,
  transaction_id text,
  vehicle_type text,
  vehicle_number text,
  license_plate text,
  checked_in_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_caller_id uuid;
begin
  v_caller_id := auth.uid();
  if v_caller_id is null then
    return;
  end if;

  return query
  select
    b.id,
    b.user_id,
    b.listing_id,
    b.spot_id,
    b.spot_name,
    b.spot_title,
    b.spot_address,
    b.rental_mode,
    b.rental_plan,
    b.booking_date,
    b.start_time,
    b.end_time,
    b.duration_hours,
    b.hourly_rate,
    b.rental_amount,
    b.platform_fee,
    b.gst_amount,
    b.owner_earnings,
    b.total_amount,
    b.status,
    b.payment_method,
    b.payment_status,
    b.transaction_id,
    b.vehicle_type,
    b.vehicle_number,
    b.license_plate,
    b.checked_in_at,
    b.created_at
  from public.bookings b
  where public.is_admin()
     or exists (
       select 1
       from public.listings l
       where l.id::text = coalesce(b.spot_id, b.listing_id)
         and coalesce(l.host_id, l.user_id) = v_caller_id
     )
  order by b.created_at desc;
end;
$$;

revoke all on function public.get_host_bookings() from public;
grant execute on function public.get_host_bookings() to authenticated;

-- Host Gate PIN / OTP Check-In verification RPC (never reveals raw gate_pin to the host)
create or replace function public.verify_booking_pin(
  p_booking_id uuid,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid;
  v_pin text;
  v_booking public.bookings;
  v_updated public.bookings;
  v_is_host boolean := false;
  v_new_payment_status text;
begin
  v_caller_id := auth.uid();
  if v_caller_id is null then
    raise exception 'Authentication required.'
      using errcode = '42501';
  end if;

  v_pin := trim(coalesce(p_pin, ''));
  if v_pin !~ '^\d{4}$' then
    return jsonb_build_object(
      'verified', false,
      'message', 'Invalid Gate PIN'
    );
  end if;

  select *
  into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'Booking not found.'
      using errcode = 'P0002';
  end if;

  select exists (
    select 1
    from public.listings l
    where l.id::text = coalesce(v_booking.spot_id, v_booking.listing_id)
      and coalesce(l.host_id, l.user_id) = v_caller_id
  ) into v_is_host;

  if not v_is_host and not public.is_admin() then
    raise exception 'Unauthorized: Only the space host can check in this booking.'
      using errcode = '42501';
  end if;

  if coalesce(v_booking.status, '') = 'cancelled' then
    return jsonb_build_object(
      'verified', false,
      'message', 'Cannot check in a cancelled booking'
    );
  end if;

  if coalesce(v_booking.status, '') = 'checked_in' then
    return jsonb_build_object(
      'verified', true,
      'message', 'Verified • Driver Checked In',
      'booking', to_jsonb(v_booking) - 'gate_pin'
    );
  end if;

  if coalesce(v_booking.pin_attempts, 0) >= 10 then
    return jsonb_build_object(
      'verified', false,
      'message', 'Too many invalid PIN attempts. Please contact support.'
    );
  end if;

  if v_pin is distinct from trim(coalesce(v_booking.gate_pin, '')) then
    update public.bookings
    set pin_attempts = coalesce(pin_attempts, 0) + 1
    where id = p_booking_id;

    return jsonb_build_object(
      'verified', false,
      'message', 'Invalid Gate PIN'
    );
  end if;

  v_new_payment_status := 'paid';

  update public.bookings
  set status = 'checked_in',
      checked_in_at = now(),
      checked_in_by = v_caller_id,
      payment_status = v_new_payment_status
  where id = p_booking_id
  returning * into v_updated;

  return jsonb_build_object(
    'verified', true,
    'message', 'Verified • Checked In',
    'booking', to_jsonb(v_updated) - 'gate_pin'
  );
end;
$$;

revoke all on function public.verify_booking_pin(uuid, text) from public;
grant execute on function public.verify_booking_pin(uuid, text) to authenticated;

-- Top Quick Check-In RPC: checks all active incoming host bookings by 4-digit PIN
create or replace function public.verify_host_gate_pin(
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid;
  v_pin text;
  v_booking public.bookings;
  v_updated public.bookings;
begin
  v_caller_id := auth.uid();
  if v_caller_id is null then
    raise exception 'Authentication required.'
      using errcode = '42501';
  end if;

  v_pin := trim(coalesce(p_pin, ''));
  if v_pin !~ '^\d{4}$' then
    return jsonb_build_object(
      'verified', false,
      'message', 'No active booking matches that PIN'
    );
  end if;

  select b.*
  into v_booking
  from public.bookings b
  join public.listings l
    on l.id::text = coalesce(b.spot_id, b.listing_id)
  where (coalesce(l.host_id, l.user_id) = v_caller_id or public.is_admin())
    and lower(coalesce(b.status, 'confirmed')) not in ('checked_in', 'cancelled')
    and trim(coalesce(b.gate_pin, '')) = v_pin
  order by b.booking_date desc, b.created_at desc
  limit 1
  for update of b;

  if not found then
    return jsonb_build_object(
      'verified', false,
      'message', 'No active booking matches that PIN'
    );
  end if;

  update public.bookings
  set status = 'checked_in',
      checked_in_at = now(),
      checked_in_by = v_caller_id,
      payment_status = 'paid'
  where id = v_booking.id
  returning * into v_updated;

  return jsonb_build_object(
    'verified', true,
    'message', 'Verified • Checked In',
    'booking', to_jsonb(v_updated) - 'gate_pin'
  );
end;
$$;

revoke all on function public.verify_host_gate_pin(text) from public;
grant execute on function public.verify_host_gate_pin(text) to authenticated;

notify pgrst, 'reload schema';
