-- Fund certificates (CCQ): sub-accounts, fund lots, FIFO sell, book / real transfers.
-- All RPCs are security invoker (RLS applies); lots are locked with select ... for update.

create table fund_sub_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  platform_id uuid references catalog_items (id),
  name text not null,
  legal_owner_id uuid references catalog_items (id),
  real_owner_id uuid references catalog_items (id),
  manager_id uuid references catalog_items (id),
  purpose_id uuid references catalog_items (id),
  note text
);

create table fund_details (
  position_id uuid primary key references positions (id),
  owner_id uuid not null default auth.uid(),
  sub_account_id uuid not null references fund_sub_accounts (id),
  fund_code text not null,
  issuer_id uuid references catalog_items (id),
  unit_price numeric(18, 4)
);
create index fund_details_sub_fund_idx on fund_details (sub_account_id, fund_code);

create table lot_consumptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  txn_id uuid not null references transactions (id),
  position_id uuid not null references positions (id),
  units numeric(18, 6) not null,
  cost numeric(18, 0) not null
);

do $$
declare t text;
begin
  foreach t in array array['fund_sub_accounts', 'fund_details', 'lot_consumptions'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_aal2 on %I for all using (is_owner(owner_id)) with check (is_owner(owner_id))', t);
    execute format('revoke all on %I from anon, public', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end
$$;

-- Complete the detail copier for fund lots (same behaviour as before for other asset types).
create or replace function _copy_details(src uuid, dst uuid) returns void
language plpgsql
as $$
declare
  t text;
begin
  select asset_type into t from positions where id = src;
  if t = 'savings' then
    insert into savings_details (
      position_id, account_no, bank_id, has_paper_book, term_months, maturity_on,
      annual_rate, interest_mode, prepaid_interest)
    select dst, account_no, bank_id, has_paper_book, term_months, maturity_on,
           annual_rate, interest_mode, prepaid_interest
    from savings_details where position_id = src;
  elsif t = 'cd' then
    insert into cd_details (
      position_id, contract_no, issuer_id, maturity_on, rate_table_id, expected_at_maturity)
    select dst, contract_no, issuer_id, maturity_on, rate_table_id, expected_at_maturity
    from cd_details where position_id = src;
  elsif t = 'metal' then
    insert into metal_details (
      position_id, metal, product, guarantor_id, unit, unit_price, price_key)
    select dst, metal, product, guarantor_id, unit, unit_price, price_key
    from metal_details where position_id = src;
  elsif t = 'fund_lot' then
    insert into fund_details (position_id, sub_account_id, fund_code, issuer_id, unit_price)
    select dst, sub_account_id, fund_code, issuer_id, unit_price
    from fund_details where position_id = src;
  else
    raise exception 'no detail copier for asset type %', t;
  end if;
end
$$;

-- Internal: buy a lot; returns the position and its buy txn. related = txn to link to (or null).
create function _fund_buy(
  sub_account_id uuid, on_date date, fund_code text, units numeric, unit_price numeric,
  total numeric, platform_txn_ref text, issuer_id uuid, related uuid)
returns uuid[]
language plpgsql
as $$
declare
  s fund_sub_accounts;
  pos positions;
  txn_id uuid;
begin
  if units is null or units <= 0 then
    raise exception 'quantity must be positive';
  end if;
  if unit_price is null or unit_price <= 0 then
    raise exception 'unit price must be positive';
  end if;
  if total is null or total <= 0 then
    raise exception 'total must be positive';
  end if;
  if total <> trunc(total) then
    raise exception 'amount must be a whole number of VND';
  end if;
  if fund_code is null or btrim(fund_code) = '' then
    raise exception 'fund_code is required';
  end if;
  select * into s from fund_sub_accounts fs where fs.id = sub_account_id;
  if s.id is null then
    raise exception 'sub-account not found';
  end if;

  pos := _insert_position('fund_lot', jsonb_build_object(
    'opened_on', on_date,
    'legal_owner_id', s.legal_owner_id, 'real_owner_id', s.real_owner_id,
    'manager_id', s.manager_id, 'purpose_id', s.purpose_id, 'platform_id', s.platform_id,
    'platform_txn_ref', platform_txn_ref), units, total);

  insert into fund_details (position_id, sub_account_id, fund_code, issuer_id, unit_price)
  values (pos.id, s.id, fund_code, issuer_id, unit_price);

  insert into transactions (position_id, kind, occurred_on, quantity, cash, related_txn_id)
  values (pos.id, 'buy', on_date, units, -total, related)
  returning id into txn_id;

  return array[pos.id, txn_id];
end
$$;

create function fund_buy(
  sub_account_id uuid, on_date date, fund_code text, units numeric, unit_price numeric,
  total numeric, platform_txn_ref text default null, issuer_id uuid default null)
returns uuid
language sql
as $$
  select (_fund_buy(sub_account_id, on_date, fund_code, units, unit_price, total,
                    platform_txn_ref, issuer_id, null))[1]
$$;

-- Internal FIFO consumer shared by sell and book transfer.
-- mode 'sell': returns the per-lot sell txn ids. mode 'book': returns the new destination lot ids.
-- Sell cash is allocated pro-rata by units (floor, leftover to the first lot), so the per-lot
-- txns sum exactly to proceeds - fee.
create function _fund_take(
  from_sub uuid, to_sub uuid, fund_code text, on_date date, units numeric,
  proceeds numeric, fee numeric, mode text)
returns uuid[]
language plpgsql
as $$
declare
  total_rem numeric;
  left_units numeric := units;
  lot record;
  taken numeric;
  consumed numeric;
  takes numeric[] := '{}';
  p_alloc numeric[] := '{}';
  f_alloc numeric[] := '{}';
  p_sum numeric := 0;
  f_sum numeric := 0;
  n int;
  i int := 0;
  txn uuid;
  dest positions;
  d fund_sub_accounts;
  result uuid[] := '{}';
begin
  if mode is null or mode not in ('sell', 'book') then
    raise exception 'invalid mode';
  end if;
  if units is null or units <= 0 then
    raise exception 'quantity must be positive';
  end if;
  if mode = 'sell' then
    if proceeds is null or proceeds < 0 or fee is null or fee < 0 then
      raise exception 'proceeds and fee must not be negative';
    end if;
    if proceeds <> trunc(proceeds) or fee <> trunc(fee) then
      raise exception 'amount must be a whole number of VND';
    end if;
    if fee > proceeds then
      raise exception 'fee must not exceed proceeds';
    end if;
  end if;
  if mode = 'book' then
    select * into d from fund_sub_accounts fs where fs.id = to_sub;
    if d.id is null then
      raise exception 'sub-account not found';
    end if;
  end if;

  select coalesce(sum(s.remaining), 0) into total_rem from (
    select p.remaining
    from positions p join fund_details f on f.position_id = p.id
    where p.status = 'open' and p.asset_type = 'fund_lot'
      and f.sub_account_id = from_sub and f.fund_code = _fund_take.fund_code
    for update of p) s;
  if units > total_rem then
    raise exception 'cannot sell more than remaining';
  end if;

  -- pass 1: how many units come from each lot (FIFO)
  for lot in
    select p.remaining from positions p join fund_details f on f.position_id = p.id
    where p.status = 'open' and p.asset_type = 'fund_lot'
      and f.sub_account_id = from_sub and f.fund_code = _fund_take.fund_code
    order by p.opened_on, p.created_at, p.code
  loop
    exit when left_units = 0;
    taken := least(lot.remaining, left_units);
    left_units := left_units - taken;
    takes := takes || taken;
  end loop;
  n := coalesce(array_length(takes, 1), 0);

  if mode = 'sell' then
    -- net (proceeds - fee) and fee are each split pro-rata by units (floor, leftover to the
    -- first lot); splitting the net keeps every lot's cash >= 0 because fee <= proceeds.
    for i in 1..n loop
      p_alloc := p_alloc || floor((proceeds - fee) * takes[i] / units);
      f_alloc := f_alloc || floor(fee * takes[i] / units);
      p_sum := p_sum + p_alloc[i];
      f_sum := f_sum + f_alloc[i];
    end loop;
    p_alloc[1] := p_alloc[1] + ((proceeds - fee) - p_sum);
    f_alloc[1] := f_alloc[1] + (fee - f_sum);
  end if;

  -- pass 2: consume
  i := 0;
  for lot in
    select p.* from positions p join fund_details f on f.position_id = p.id
    where p.status = 'open' and p.asset_type = 'fund_lot'
      and f.sub_account_id = from_sub and f.fund_code = _fund_take.fund_code
    order by p.opened_on, p.created_at, p.code
    for update of p
  loop
    i := i + 1;
    exit when i > n;
    taken := takes[i];
    if taken = lot.remaining then
      consumed := lot.cost;
      update positions set remaining = 0, cost = 0, status = 'closed',
          close_reason = case when mode = 'book' then 'transferred' else 'sold' end,
          closed_on = on_date
        where id = lot.id;
    else
      consumed := floor(lot.cost * taken / lot.remaining);
      update positions set remaining = lot.remaining - taken, cost = lot.cost - consumed
        where id = lot.id;
    end if;

    if mode = 'sell' then
      insert into transactions (position_id, kind, occurred_on, quantity, cash, fee, cost_basis)
      values (lot.id, 'sell', on_date, taken, p_alloc[i], f_alloc[i], consumed)
      returning id into txn;
      result := result || txn;
    else
      insert into transactions (
        position_id, kind, occurred_on, quantity, cash, is_internal, cost_basis)
      values (lot.id, 'transfer_out', on_date, taken, 0, true, consumed)
      returning id into txn;
    end if;
    insert into lot_consumptions (txn_id, position_id, units, cost)
    values (txn, lot.id, taken, consumed);

    if mode = 'book' then
      dest := _insert_position('fund_lot', jsonb_build_object(
        'opened_on', lot.opened_on,
        'legal_owner_id', d.legal_owner_id, 'real_owner_id', d.real_owner_id,
        'manager_id', d.manager_id, 'purpose_id', d.purpose_id, 'platform_id', d.platform_id,
        'platform_txn_ref', lot.platform_txn_ref, 'note', lot.note), taken, consumed);
      update positions set parent_id = lot.id where id = dest.id;
      perform _copy_details(lot.id, dest.id);
      update fund_details set sub_account_id = to_sub where position_id = dest.id;
      insert into transactions (
        position_id, kind, occurred_on, quantity, cash, is_internal, related_txn_id)
      values (dest.id, 'transfer_in', on_date, taken, 0, true, txn);
      result := result || dest.id;
    end if;
  end loop;

  return result;
end
$$;

create function fund_sell(
  sub_account_id uuid, fund_code text, on_date date, units numeric, proceeds numeric,
  fee numeric default 0)
returns uuid
language plpgsql
as $$
declare
  ids uuid[];
begin
  if units is null or units <= 0 then
    raise exception 'quantity must be positive';
  end if;
  if proceeds is null or proceeds < 0 or fee is null or fee < 0 then
    raise exception 'proceeds and fee must not be negative';
  end if;
  if proceeds <> trunc(proceeds) or fee <> trunc(fee) then
    raise exception 'amount must be a whole number of VND';
  end if;
  if fee > proceeds then
    raise exception 'fee must not exceed proceeds';
  end if;
  perform 1 from fund_sub_accounts fs where fs.id = sub_account_id;
  if not found then
    raise exception 'sub-account not found';
  end if;
  ids := _fund_take(sub_account_id, null, fund_code, on_date, units, proceeds, fee, 'sell');
  return ids[1];
end
$$;

-- book: returns the new destination lot ids (FIFO order); real: returns [sell txn id, new lot id].
create function fund_transfer(
  from_sub uuid, to_sub uuid, fund_code text, on_date date, units numeric, mode text,
  proceeds numeric default null, fee numeric default 0, buy_unit_price numeric default null,
  buy_units numeric default null)
returns uuid[]
language plpgsql
as $$
declare
  sell_txn uuid;
  b uuid[];
  iss uuid;
begin
  if mode is null or mode not in ('book', 'real') then
    raise exception 'mode must be book or real';
  end if;
  if from_sub = to_sub then
    raise exception 'cannot transfer to the same sub-account';
  end if;
  if units is null or units <= 0 then
    raise exception 'quantity must be positive';
  end if;
  perform 1 from fund_sub_accounts fs where fs.id = from_sub;
  if not found then
    raise exception 'sub-account not found';
  end if;
  perform 1 from fund_sub_accounts fs where fs.id = to_sub;
  if not found then
    raise exception 'sub-account not found';
  end if;

  if mode = 'book' then
    return _fund_take(from_sub, to_sub, fund_code, on_date, units, 0, 0, 'book');
  end if;

  if proceeds is null then
    raise exception 'proceeds is required for real transfer';
  end if;
  if buy_units is null or buy_units <= 0 then
    raise exception 'quantity must be positive';
  end if;
  if buy_unit_price is null or buy_unit_price <= 0 then
    raise exception 'unit price must be positive';
  end if;
  select f.issuer_id into iss
    from fund_details f join positions p on p.id = f.position_id
    where f.sub_account_id = from_sub and f.fund_code = fund_transfer.fund_code
    order by p.opened_on, p.created_at, p.code limit 1;

  sell_txn := fund_sell(from_sub, fund_code, on_date, units, proceeds, fee);
  b := _fund_buy(to_sub, on_date, fund_code, buy_units, buy_unit_price, proceeds - fee,
                 null, iss, sell_txn);
  return array[sell_txn, b[1]];
end
$$;

revoke execute on function
  _copy_details(uuid, uuid),
  _fund_buy(uuid, date, text, numeric, numeric, numeric, text, uuid, uuid),
  fund_buy(uuid, date, text, numeric, numeric, numeric, text, uuid),
  _fund_take(uuid, uuid, text, date, numeric, numeric, numeric, text),
  fund_sell(uuid, text, date, numeric, numeric, numeric),
  fund_transfer(uuid, uuid, text, date, numeric, text, numeric, numeric, numeric, numeric)
  from anon, public;
grant execute on function
  _copy_details(uuid, uuid),
  _fund_buy(uuid, date, text, numeric, numeric, numeric, text, uuid, uuid),
  fund_buy(uuid, date, text, numeric, numeric, numeric, text, uuid),
  _fund_take(uuid, uuid, text, date, numeric, numeric, numeric, text),
  fund_sell(uuid, text, date, numeric, numeric, numeric),
  fund_transfer(uuid, uuid, text, date, numeric, text, numeric, numeric, numeric, numeric)
  to authenticated;

-- correct_position: same as 0005 plus fund lots (fund_details; owner/sub-account fields locked).
-- platform_txn_ref, note, amount, cost. detail_patch: existing columns of the detail table.
create or replace function correct_position(
  position_id uuid, base_patch jsonb, detail_patch jsonb, reason text)
returns uuid
language plpgsql
as $$
declare
  p positions;
  k text;
  v jsonb;
  new_amount numeric;
  new_cost numeric;
  new_open date;
  nb jsonb;
  child positions;
  dtable text;
  cash_delta numeric;
  occurred date;
  new_txn_id uuid;
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  select * into p from positions where id = position_id for update;
  if p.id is null then
    raise exception 'position not found';
  end if;
  if p.status <> 'open' then
    raise exception 'position is not open';
  end if;
  base_patch := coalesce(base_patch, '{}'::jsonb);
  detail_patch := coalesce(detail_patch, '{}'::jsonb);

  for k in select jsonb_object_keys(base_patch) loop
    if k not in ('opened_on', 'legal_owner_id', 'real_owner_id', 'manager_id', 'purpose_id',
                 'platform_id', 'platform_txn_ref', 'note', 'amount', 'cost') then
      raise exception 'unknown field %', k;
    end if;
  end loop;

  dtable := case p.asset_type
    when 'savings' then 'savings_details'
    when 'cd' then 'cd_details'
    when 'metal' then 'metal_details'
    when 'fund_lot' then 'fund_details'
    else null end;
  if dtable is null then
    raise exception 'no detail copier for asset type %', p.asset_type;
  end if;
  if p.asset_type = 'fund_lot' then
    -- owner / purpose / platform fields mirror the sub-account; moving them is a transfer
    if base_patch ?| array['legal_owner_id', 'real_owner_id', 'manager_id', 'purpose_id', 'platform_id']
       or detail_patch ?| array['sub_account_id', 'fund_code'] then
      raise exception 'use fund_transfer to change sub-account or owner';
    end if;
  end if;
  for k in select jsonb_object_keys(detail_patch) loop
    if k in ('position_id', 'owner_id') or not exists (
      select 1 from pg_attribute
      where attrelid = dtable::regclass and attname = k and attnum > 0 and not attisdropped) then
      raise exception 'unknown field %', k;
    end if;
  end loop;

  if base_patch ? 'amount' and p.remaining <> p.amount then
    raise exception 'cannot correct amount after partial sell';
  end if;

  if base_patch ? 'amount' then
    new_amount := (base_patch->>'amount')::numeric;
    if new_amount is null or new_amount <= 0 then
      raise exception 'quantity must be positive';
    end if;
    if p.asset_type in ('savings', 'cd') and new_amount <> trunc(new_amount) then
      raise exception 'amount must be a whole number of VND';
    end if;
  end if;
  if base_patch ? 'cost' then
    new_cost := (base_patch->>'cost')::numeric;
    if new_cost is null or new_cost < 0 then
      raise exception 'cost must not be negative';
    end if;
    if new_cost <> trunc(new_cost) then
      raise exception 'amount must be a whole number of VND';
    end if;
  end if;

  new_amount := coalesce(new_amount, p.remaining);
  new_cost := coalesce(new_cost, p.cost);
  new_open := coalesce((base_patch->>'opened_on')::date, p.opened_on);

  nb := jsonb_build_object(
    'opened_on', p.opened_on,
    'legal_owner_id', p.legal_owner_id, 'real_owner_id', p.real_owner_id,
    'manager_id', p.manager_id, 'purpose_id', p.purpose_id, 'platform_id', p.platform_id,
    'platform_txn_ref', p.platform_txn_ref, 'note', p.note)
    || (base_patch - 'amount' - 'cost');

  child := _insert_position(p.asset_type, nb, new_amount, new_cost);
  update positions set parent_id = p.id where id = child.id;
  perform _copy_details(p.id, child.id);

  for k, v in select * from jsonb_each(detail_patch) loop
    execute format(
      'update %1$I set %2$I = (jsonb_populate_record(null::%1$I, jsonb_build_object(%2$L, %3$L::jsonb))).%2$I where position_id = %4$L',
      dtable, k, v::text, child.id);
  end loop;

  update positions set status = 'closed', close_reason = 'corrected', remaining = 0,
      closed_on = today
    where id = p.id;

  cash_delta := -(new_cost - p.cost);
  occurred := case when new_cost <> p.cost then new_open
                   else today end;
  insert into transactions (position_id, kind, occurred_on, quantity, cash, note)
  values (child.id, 'correct', occurred, new_amount, cash_delta, reason)
  returning id into new_txn_id;
  insert into transactions (
    position_id, kind, occurred_on, quantity, cash, is_internal, related_txn_id, note)
  values (p.id, 'correct', today, p.remaining, 0, true, new_txn_id, reason);

  return child.id;
end
$$;
