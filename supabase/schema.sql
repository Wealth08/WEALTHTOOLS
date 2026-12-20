-- ============================================================================
-- WEALTHTOOLS SAAS & DIGITAL AGENCY PLATFORM
-- Complete Supabase PostgreSQL Schema, RBAC, Wallet Enforcement, & Storage Buckets
-- ============================================================================

-- Enable UUID extension
create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. ENUMS
-- ----------------------------------------------------------------------------
create type user_role as enum ('user', 'sub_admin', 'super_admin');
create type funding_status as enum ('pending', 'approved', 'rejected');
create type transaction_type as enum ('credit', 'debit');
create type order_status as enum ('pending', 'in_progress', 'completed', 'cancelled');
create type cargo_plan_type as enum ('single_use', 'custom_build');
create type cargo_status as enum ('created', 'in_transit', 'at_checkpoint', 'out_for_delivery', 'delivered', 'expired');

-- ----------------------------------------------------------------------------
-- 2. USERS & RBAC PROFILE TABLE (Linked to auth.users)
-- ----------------------------------------------------------------------------
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role user_role not null default 'user',
  -- Granular module permissions for Sub-Admins (e.g. ["funding", "receipts", "ai_video", "consignment_video", "cargo", "flight", "web_agency", "support", "picture_edit"])
  permissions jsonb not null default '[]'::jsonb,
  wallet_balance numeric(14, 2) not null default 0.00 check (wallet_balance >= 0),
  email_verified boolean not null default false,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. WALLET FUNDING REQUESTS (Manual Kuda Bank Flow)
-- ----------------------------------------------------------------------------
create table public.wallet_funding_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  bank_name text not null default 'Kuda Bank',
  account_number text not null default '2040850986',
  sender_reference text,
  status funding_status not null default 'pending',
  admin_note text,
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. TRANSACTIONS LEDGER (Immutable Audit Trail)
-- ----------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type transaction_type not null,
  amount numeric(14, 2) not null check (amount > 0),
  balance_before numeric(14, 2) not null,
  balance_after numeric(14, 2) not null,
  module text not null,
  reference_id uuid,
  description text not null,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 5. RECEIPT TEMPLATES (Admin Blank Templates + X/Y Coordinates)
-- ----------------------------------------------------------------------------
create table public.receipt_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  template_type text not null, -- 'binance' | 'cashapp' | 'trustwallet' | 'coinbase' | 'paypal' | 'venmo' | 'bank_transfer'
  storage_path text not null,  -- Path in 'receipt-templates' bucket
  canvas_width integer not null default 760,
  canvas_height integer not null default 1020,
  -- JSONB array of { key, label, x, y, fontSize, fontWeight, align, color }
  coordinate_map jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  uploaded_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 6. SERVICE ORDERS (All Active Platform Modules)
-- ----------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  module text not null, -- 'receipts' | 'ai_video' | 'consignment_video' | 'cargo' | 'flight' | 'web_agency' | 'support' | 'picture_edit'
  service_name text not null,
  amount_paid numeric(14, 2) not null check (amount_paid >= 0),
  status order_status not null default 'pending',
  input_payload jsonb not null default '{}'::jsonb,
  user_upload_path text,       -- Path in 'user-uploads' bucket
  admin_deliverable_path text, -- Path in 'admin-deliverables' bucket
  admin_notes text,
  fulfilled_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 7. CARGO & LOGISTICS TRACKING (Waybills, Waypoints & Coordinates)
-- ----------------------------------------------------------------------------
create table public.cargo_tracking (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  user_id uuid not null references public.users(id) on delete cascade,
  tracking_code text not null unique,
  plan_type cargo_plan_type not null default 'single_use',
  company_name text not null,
  sender_name text not null,
  receiver_name text not null,
  origin_label text not null,
  origin_coords jsonb not null,      -- { "lat": 6.5244, "lng": 3.3792 }
  destination_label text not null,
  destination_coords jsonb not null, -- { "lat": 51.5074, "lng": -0.1278 }
  current_coords jsonb not null,     -- { "lat": 6.5244, "lng": 3.3792 }
  status cargo_status not null default 'created',
  -- JSONB array of chronological waypoint updates + mirrored relational table below
  waypoints jsonb not null default '[]'::jsonb,
  link_expired boolean not null default false,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cargo_waypoints (
  id uuid primary key default gen_random_uuid(),
  cargo_id uuid not null references public.cargo_tracking(id) on delete cascade,
  location_name text not null,
  lat double precision not null,
  lng double precision not null,
  status_text text not null,
  recorded_by uuid references public.users(id) on delete set null,
  recorded_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 8. ATOMIC WALLET FUNCTIONS (STRICT BALANCE VALIDATION)
-- ----------------------------------------------------------------------------
create or replace function public.debit_wallet(
  p_user_id uuid,
  p_cost numeric,
  p_module text,
  p_description text,
  p_reference_id uuid default null
) returns numeric
language plpgsql
security definer
as $$
declare
  v_balance numeric;
  v_new_balance numeric;
begin
  select wallet_balance into v_balance
  from public.users
  where id = p_user_id
  for update;

  if v_balance is null then
    raise exception 'User not found';
  end if;

  if v_balance < p_cost then
    raise exception 'Insufficient Funds: required %, available %', p_cost, v_balance;
  end if;

  v_new_balance := v_balance - p_cost;

  update public.users
  set wallet_balance = v_new_balance, updated_at = now()
  where id = p_user_id;

  insert into public.transactions (
    user_id, type, amount, balance_before, balance_after, module, reference_id, description
  ) values (
    p_user_id, 'debit', p_cost, v_balance, v_new_balance, p_module, p_reference_id, p_description
  );

  return v_new_balance;
end;
$$;

create or replace function public.approve_wallet_funding(
  p_request_id uuid,
  p_admin_id uuid
) returns numeric
language plpgsql
security definer
as $$
declare
  v_req public.wallet_funding_requests%rowtype;
  v_balance numeric;
  v_new_balance numeric;
begin
  select * into v_req
  from public.wallet_funding_requests
  where id = p_request_id
  for update;

  if v_req.id is null or v_req.status <> 'pending' then
    raise exception 'Pending funding request not found';
  end if;

  select wallet_balance into v_balance
  from public.users
  where id = v_req.user_id
  for update;

  v_new_balance := v_balance + v_req.amount;

  update public.users
  set wallet_balance = v_new_balance, updated_at = now()
  where id = v_req.user_id;

  update public.wallet_funding_requests
  set status = 'approved', reviewed_by = p_admin_id, reviewed_at = now()
  where id = p_request_id;

  insert into public.transactions (
    user_id, type, amount, balance_before, balance_after, module, reference_id, description
  ) values (
    v_req.user_id, 'credit', v_req.amount, v_balance, v_new_balance, 'wallet_funding', p_request_id, 'Approved Kuda Bank transfer'
  );

  return v_new_balance;
end;
$$;

-- ----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.wallet_funding_requests enable row level security;
alter table public.transactions enable row level security;
alter table public.receipt_templates enable row level security;
alter table public.orders enable row level security;
alter table public.cargo_tracking enable row level security;
alter table public.cargo_waypoints enable row level security;

-- Users can read own profile; Super Admins can read/update all
create policy "Users view own profile" on public.users
  for select using (auth.uid() = id);

create policy "Admins view all profiles" on public.users
  for select using (
    exists (select 1 from public.users u where u.id = auth.uid() and u.role in ('super_admin', 'sub_admin'))
  );

create policy "Users view own funding requests" on public.wallet_funding_requests
  for select using (auth.uid() = user_id);

create policy "Users create own funding requests" on public.wallet_funding_requests
  for insert with check (auth.uid() = user_id);

create policy "Users view own transactions" on public.transactions
  for select using (auth.uid() = user_id);

create policy "Users view own orders" on public.orders
  for select using (auth.uid() = user_id);

create policy "Active receipt templates readable" on public.receipt_templates
  for select using (is_active = true);

create policy "Public tracking link readable when not expired" on public.cargo_tracking
  for select using (link_expired = false or auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 10. STORAGE BUCKETS
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values
  ('user-uploads', 'user-uploads', false),
  ('admin-deliverables', 'admin-deliverables', false),
  ('receipt-templates', 'receipt-templates', true)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 11. FLUTTERWAVE PAYMENTS & FULL STATE PERSISTENCE SNAPSHOTS
-- ----------------------------------------------------------------------------
create table if not exists public.flutterwave_payments (
  id text primary key,
  tx_ref text not null unique,
  user_id text not null,
  supabase_user_id uuid references auth.users(id) on delete set null,
  user_email text not null,
  user_name text not null,
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null default 'NGN',
  status text not null default 'pending',
  flw_transaction_id text,
  payment_link text,
  credited_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.flutterwave_payments enable row level security;

drop policy if exists "Users view own flutterwave payments" on public.flutterwave_payments;
create policy "Users view own flutterwave payments" on public.flutterwave_payments
  for select using (auth.uid() = supabase_user_id);

-- Extended cargo tracking columns for detailed waybills & opaque share links
alter table public.cargo_tracking
  add column if not exists share_token text,
  add column if not exists cargo_description text,
  add column if not exists freight_mode text,
  add column if not exists customs_status text,
  add column if not exists security_seal_code text,
  add column if not exists estimated_delivery text,
  add column if not exists receiver_contact text,
  add column if not exists weight_kg numeric,
  add column if not exists pieces_count integer,
  add column if not exists dimensions text,
  add column if not exists declared_value text;

create unique index if not exists idx_cargo_tracking_share_token
  on public.cargo_tracking(share_token)
  where share_token is not null;

-- Server-only authoritative state persistence (survives restarts & redeploys)
-- RLS enabled with zero browser policies: accessible exclusively via SUPABASE_SERVICE_ROLE_KEY
create table if not exists public.wealthtools_state (
  id text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.wealthtools_state enable row level security;

