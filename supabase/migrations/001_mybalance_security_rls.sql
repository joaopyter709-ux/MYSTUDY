-- ============================================================================
-- MYBALANCE — Security-Hardened Supabase / PostgreSQL Schema & RLS Policies
-- Status: READY FOR MIGRATION (NOT APPLIED TO A LIVE CLOUD DATABASE YET)
--
-- Security Design Principles:
-- 1. Strict separation between personal profile data and financial data.
-- 2. ZERO bank passwords, PINs, or login credentials anywhere in the schema.
-- 3. Encrypted Open Finance tokens isolated in a server-only table
--    (revoked completely from `anon` and `authenticated` roles).
-- 4. FORCE ROW LEVEL SECURITY + USING + WITH CHECK on every user-owned table.
-- 5. Append-only security_events audit log (no client updates/deletes).
-- 6. Explicit separation between account deletion and encrypted backups.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Personal Profile Data (separated from financial ledger)
create table if not exists public.profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  hide_balances_default boolean not null default false,
  inactivity_timeout_minutes integer not null default 15 check (inactivity_timeout_minutes between 1 and 120),
  mfa_enrolled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Institutions Catalog (read-only public reference)
create table if not exists public.institutions (
  id text primary key,
  compe_code text not null,
  name text not null,
  short_name text not null,
  accent_hex text not null
);

-- 3. Bank Accounts (no bank passwords or credential fields!)
create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  institution_id text not null references public.institutions(id),
  custom_institution_name text,
  nickname text not null check (char_length(nickname) between 1 and 80),
  account_type text not null check (account_type in ('checking', 'savings', 'investment', 'wallet')),
  balance numeric(14, 2) not null default 0,
  currency char(3) not null default 'BRL' check (currency = 'BRL'),
  include_in_net_worth boolean not null default true,
  sync_source text not null default 'manual' check (sync_source in ('manual', 'open_finance', 'statement_import')),
  notes text,
  last_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_bank_accounts_owner on public.bank_accounts(owner_id);

-- 4. Financial Transactions
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null references public.bank_accounts(id) on delete cascade,
  tx_type text not null check (tx_type in ('income', 'expense', 'saving')),
  category text not null check (char_length(category) between 1 and 60),
  description text not null check (char_length(description) between 1 and 140),
  amount numeric(14, 2) not null check (amount > 0),
  occurred_on date not null,
  source text not null default 'manual' check (source in ('manual', 'open_finance', 'statement_import')),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_owner_date on public.transactions(owner_id, occurred_on desc);

-- 5. Savings Goals
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid references public.bank_accounts(id) on delete set null,
  name text not null check (char_length(name) between 1 and 80),
  target_amount numeric(14, 2) not null check (target_amount > 0),
  current_amount numeric(14, 2) not null default 0 check (current_amount >= 0),
  target_date date not null,
  category text not null default 'Objetivo',
  created_at timestamptz not null default now()
);

create index if not exists idx_savings_goals_owner on public.savings_goals(owner_id);

-- 6. Monthly Net Worth Snapshots
create table if not exists public.balance_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  month_key char(7) not null check (month_key ~ '^\d{4}-\d{2}$'),
  total_net_worth numeric(14, 2) not null,
  checking_total numeric(14, 2) not null,
  savings_total numeric(14, 2) not null,
  investment_total numeric(14, 2) not null,
  income numeric(14, 2) not null default 0,
  expense numeric(14, 2) not null default 0,
  saved numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (owner_id, month_key)
);

-- 7. Encrypted Open Finance Token Vault (SERVER-ONLY via service_role)
-- Client roles (anon/authenticated) CANNOT read or write encrypted provider tokens.
create table if not exists public.open_finance_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('pluggy')),
  institution_id text not null references public.institutions(id),
  provider_item_id text not null unique,
  encrypted_access_token text not null, -- AES-256-GCM ciphertext produced only on backend
  consent_status text not null check (consent_status in ('pending', 'active', 'expired', 'revoked', 'error')),
  consent_expires_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on public.open_finance_connections from anon, authenticated;

-- 8. Security Audit Events (append-only from server, read-only for owner)
-- Never store balances, account numbers, tokens, passwords, or raw secrets here.
create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  severity text not null check (severity in ('info', 'warning', 'high')),
  client_ref text not null,
  route text not null,
  status_code integer not null,
  summary text not null check (char_length(summary) <= 200),
  created_at timestamptz not null default now()
);

revoke insert, update, delete on public.security_events from anon, authenticated;

-- ============================================================================
-- Enable and FORCE Row Level Security (RLS) across all tables
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.institutions enable row level security;
alter table public.institutions force row level security;

alter table public.bank_accounts enable row level security;
alter table public.bank_accounts force row level security;

alter table public.transactions enable row level security;
alter table public.transactions force row level security;

alter table public.savings_goals enable row level security;
alter table public.savings_goals force row level security;

alter table public.balance_snapshots enable row level security;
alter table public.balance_snapshots force row level security;

alter table public.open_finance_connections enable row level security;
alter table public.open_finance_connections force row level security;

alter table public.security_events enable row level security;
alter table public.security_events force row level security;

-- Institutions: read-only for authenticated users
create policy institutions_read_authenticated
  on public.institutions for select
  to authenticated
  using (true);

-- Profiles: strict owner isolation
create policy profiles_owner_select on public.profiles
  for select to authenticated using (auth.uid() = owner_id);
create policy profiles_owner_insert on public.profiles
  for insert to authenticated with check (auth.uid() = owner_id);
create policy profiles_owner_update on public.profiles
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy profiles_owner_delete on public.profiles
  for delete to authenticated using (auth.uid() = owner_id);

-- Bank Accounts: strict owner isolation
create policy accounts_owner_all on public.bank_accounts
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Transactions: strict owner isolation AND account ownership check
create policy transactions_owner_all on public.transactions
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (
    auth.uid() = owner_id
    and exists (
      select 1 from public.bank_accounts a
      where a.id = account_id and a.owner_id = auth.uid()
    )
  );

-- Savings Goals: strict owner isolation
create policy goals_owner_all on public.savings_goals
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (
    auth.uid() = owner_id
    and (
      account_id is null
      or exists (
        select 1 from public.bank_accounts a
        where a.id = account_id and a.owner_id = auth.uid()
      )
    )
  );

-- Balance Snapshots: strict owner isolation
create policy snapshots_owner_all on public.balance_snapshots
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Security Events: owner may read their own sanitized events only
create policy security_events_owner_select on public.security_events
  for select to authenticated
  using (auth.uid() = owner_id);

-- Note on Encrypted Backups vs. Account Deletion:
-- Deleting a user in auth.users cascades immediately through all live tables above.
-- Rolling encrypted database backups (e.g., 30-day AES-256 backups managed in cloud
-- storage with restricted IAM) are NOT erased retroactively on row deletion; they
-- expire naturally according to the retention policy and must never be restored into
-- an active account without re-running deletion tombstones.
