-- Core schema: catalog, positions, transactions, audit tables, RLS (2FA required), position codes.

create or replace function is_owner(row_owner uuid) returns boolean
language sql stable
as $$
  select row_owner = auth.uid() and coalesce(auth.jwt()->>'aal', '') = 'aal2'
$$;

create table catalog_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  kind text not null check (kind in ('person', 'purpose', 'platform', 'institution')),
  name text not null,
  unique (owner_id, kind, name)
);

create table positions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  code text not null,
  asset_type text not null check (asset_type in ('savings', 'cd', 'metal', 'fund_lot')),
  status text not null default 'open' check (status in ('open', 'closed')),
  parent_id uuid references positions (id),
  opened_on date not null,
  closed_on date,
  close_reason text check (close_reason in ('sold', 'split', 'corrected', 'rolled_over', 'transferred')),
  legal_owner_id uuid references catalog_items (id),
  real_owner_id uuid references catalog_items (id),
  manager_id uuid references catalog_items (id),
  purpose_id uuid references catalog_items (id),
  platform_id uuid references catalog_items (id),
  platform_txn_ref text,
  note text,
  amount numeric(18, 6) not null,    -- original VND principal or original quantity
  remaining numeric(18, 6) not null,
  cost numeric(18, 0) not null default 0,
  created_at timestamptz not null default now(),
  unique (owner_id, code)
);
create index positions_owner_status_idx on positions (owner_id, status);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  position_id uuid not null references positions (id),
  kind text not null check (kind in (
    'buy', 'sell', 'split_out', 'split_in', 'correct',
    'rollover_out', 'rollover_in', 'transfer_out', 'transfer_in', 'interest_prepaid')),
  occurred_on date not null,
  quantity numeric(18, 6) not null,
  cash numeric(18, 0) not null,      -- + money in, - money out
  fee numeric(18, 0) not null default 0,
  is_internal boolean not null default false,
  related_txn_id uuid references transactions (id),
  note text,
  created_at timestamptz not null default now()
);
create index transactions_position_idx on transactions (position_id);

create table login_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  at timestamptz not null default now(),
  user_agent text
);

create table job_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  job text not null,
  at timestamptz not null default now(),
  ok boolean not null,
  detail text
);

-- Append-only transactions (applies to every role, including superuser/service role).
create function transactions_append_only() returns trigger
language plpgsql
as $$
begin
  raise exception 'transactions are append-only';
end
$$;

create trigger transactions_append_only
  before update or delete on transactions
  for each row execute function transactions_append_only();

create trigger transactions_no_truncate
  before truncate on transactions
  for each statement execute function transactions_append_only();

-- RLS on every table: owner AND aal2.
do $$
declare t text;
begin
  foreach t in array array['catalog_items', 'positions', 'transactions', 'login_events', 'job_runs'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_aal2 on %I for all using (is_owner(owner_id)) with check (is_owner(owner_id))', t);
    execute format('revoke all on %I from anon, public', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end
$$;

-- Position codes: TK-0001 / CD-0001 / KL-0001 / CQ-0001, increasing per owner + asset type.
-- Single-user design: max(existing)+1 under RLS; unique(owner_id, code) is the backstop.
create function next_position_code(asset_type text) returns text
language plpgsql
as $$
declare
  prefix text;
  n int;
begin
  prefix := case asset_type
    when 'savings' then 'TK'
    when 'cd' then 'CD'
    when 'metal' then 'KL'
    when 'fund_lot' then 'CQ'
    else null
  end;
  if prefix is null then
    raise exception 'unknown asset type: %', asset_type;
  end if;
  select coalesce(max(substring(p.code from '[0-9]+$')::int), 0) + 1
    into n
    from positions p
    where p.owner_id = auth.uid() and p.code like prefix || '-%';
  return prefix || '-' || lpad(n::text, 4, '0');
end
$$;

-- Internal helper for later lifecycle RPCs (security invoker: RLS applies).
create function _insert_position(asset_type text, base jsonb, amount numeric, cost numeric)
returns positions
language plpgsql
as $$
declare
  r positions;
begin
  insert into positions (
    code, asset_type, status, opened_on, legal_owner_id, real_owner_id, manager_id,
    purpose_id, platform_id, platform_txn_ref, note, amount, remaining, cost)
  values (
    next_position_code(asset_type), asset_type, 'open',
    (base->>'opened_on')::date,
    (base->>'legal_owner_id')::uuid, (base->>'real_owner_id')::uuid, (base->>'manager_id')::uuid,
    (base->>'purpose_id')::uuid, (base->>'platform_id')::uuid,
    base->>'platform_txn_ref', base->>'note',
    amount, amount, cost)
  returning * into r;
  return r;
end
$$;

revoke execute on function is_owner(uuid), next_position_code(text),
  _insert_position(text, jsonb, numeric, numeric) from anon, public;
grant execute on function is_owner(uuid), next_position_code(text),
  _insert_position(text, jsonb, numeric, numeric) to authenticated;
