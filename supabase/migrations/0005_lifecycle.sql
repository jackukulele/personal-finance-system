-- Generic lifecycle RPCs: sell, split, correct, rollover (savings).
-- All are security invoker (RLS applies); each locks the source row first (select ... for update).

-- Cost basis of the part of the holding a transaction removed (sells).
alter table transactions add column cost_basis numeric(18, 0);

-- Copy the detail row of src into dst (owner_id keeps its default). Task 8 extends for fund lots.
create function _copy_details(src uuid, dst uuid) returns void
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
  else
    raise exception 'no detail copier for asset type %', t;
  end if;
end
$$;

-- Value at maturity of a savings position, computed on its remaining principal.
-- Same formula as src/domain/savings.ts expectedAtMaturity (exact numeric math).
create function _savings_expected(position_id uuid) returns numeric
language plpgsql
as $$
declare
  p positions;
  d savings_details;
  days int;
begin
  select * into p from positions where id = position_id;
  select * into d from savings_details where savings_details.position_id = _savings_expected.position_id;
  if p.id is null or d.position_id is null then
    raise exception 'not a savings position';
  end if;
  if d.interest_mode <> 'postpaid' then
    return p.remaining;
  end if;
  days := d.maturity_on - p.opened_on;
  return p.remaining + floor(p.remaining * round(d.annual_rate * 100000) * greatest(days, 0)
                             / (365 * 100000));
end
$$;

create function sell_position(
  position_id uuid, on_date date, quantity numeric, proceeds numeric, fee numeric default 0)
returns uuid
language plpgsql
as $$
declare
  p positions;
  new_rem numeric;
  sold_cost numeric;
  txn_id uuid;
begin
  select * into p from positions where id = position_id for update;
  if p.id is null then
    raise exception 'position not found';
  end if;
  if p.status <> 'open' then
    raise exception 'position is not open';
  end if;
  if p.asset_type = 'fund_lot' then
    raise exception 'use fund_sell for fund lots';
  end if;
  if quantity is null or quantity <= 0 then
    raise exception 'quantity must be positive';
  end if;
  if proceeds is null or proceeds < 0 or fee is null or fee < 0 then
    raise exception 'proceeds and fee must not be negative';
  end if;
  if proceeds <> trunc(proceeds) or fee <> trunc(fee) then
    raise exception 'amount must be a whole number of VND';
  end if;
  if p.asset_type in ('savings', 'cd') and quantity <> trunc(quantity) then
    raise exception 'amount must be a whole number of VND';
  end if;
  if quantity > p.remaining then
    raise exception 'cannot sell more than remaining';
  end if;

  new_rem := p.remaining - quantity;
  if new_rem = 0 then
    sold_cost := p.cost;
    update positions set remaining = 0, cost = 0, status = 'closed', close_reason = 'sold',
        closed_on = on_date
      where id = p.id;
  else
    sold_cost := floor(p.cost * quantity / p.remaining);
    update positions set remaining = new_rem, cost = p.cost - sold_cost where id = p.id;
  end if;

  insert into transactions (position_id, kind, occurred_on, quantity, cash, fee, cost_basis)
  values (p.id, 'sell', on_date, quantity, proceeds - fee, fee, sold_cost)
  returning id into txn_id;
  return txn_id;
end
$$;

-- parts: [{quantity, legal_owner_id?, real_owner_id?, manager_id?, purpose_id?, note?}]
create function split_position(position_id uuid, on_date date, parts jsonb)
returns uuid[]
language plpgsql
as $$
declare
  p positions;
  part jsonb;
  child positions;
  qty numeric;
  total numeric := 0;
  n int;
  i int := 0;
  qtys numeric[] := '{}';
  costs numeric[] := '{}';
  c numeric;
  cost_sum numeric := 0;
  ids uuid[] := '{}';
  prepaid numeric;
  expected numeric;
  prepaids numeric[] := '{}';
  expecteds numeric[] := '{}';
  pp_sum numeric := 0;
  ex_sum numeric := 0;
  out_id uuid;
  in_id uuid;
begin
  select * into p from positions where id = position_id for update;
  if p.id is null then
    raise exception 'position not found';
  end if;
  if p.status <> 'open' then
    raise exception 'position is not open';
  end if;
  if p.asset_type = 'fund_lot' then
    raise exception 'use fund_transfer for fund lots';
  end if;
  if parts is null or jsonb_typeof(parts) <> 'array' or jsonb_array_length(parts) = 0 then
    raise exception 'split parts must sum to remaining';
  end if;

  for part in select * from jsonb_array_elements(parts) loop
    qty := (part->>'quantity')::numeric;
    if qty is null or qty <= 0 then
      raise exception 'quantity must be positive';
    end if;
    if p.asset_type in ('savings', 'cd') and qty <> trunc(qty) then
      raise exception 'amount must be a whole number of VND';
    end if;
    qtys := qtys || qty;
    total := total + qty;
  end loop;
  if total <> p.remaining then
    raise exception 'split parts must sum to remaining';
  end if;
  n := array_length(qtys, 1);

  for i in 1..n loop
    c := floor(p.cost * qtys[i] / p.remaining);
    costs := costs || c;
    cost_sum := cost_sum + c;
  end loop;
  costs[1] := costs[1] + (p.cost - cost_sum);

  -- Absolute amounts stored in details are prorated by part quantity (floor, leftover to part 1).
  if p.asset_type = 'savings' then
    select prepaid_interest into prepaid from savings_details sd where sd.position_id = p.id;
  elsif p.asset_type = 'cd' then
    select expected_at_maturity into expected from cd_details cd where cd.position_id = p.id;
  end if;
  for i in 1..n loop
    if prepaid is not null then
      c := floor(prepaid * qtys[i] / p.remaining);
      prepaids := prepaids || c;
      pp_sum := pp_sum + c;
    end if;
    if expected is not null then
      c := floor(expected * qtys[i] / p.remaining);
      expecteds := expecteds || c;
      ex_sum := ex_sum + c;
    end if;
  end loop;
  if prepaid is not null then
    prepaids[1] := prepaids[1] + (prepaid - pp_sum);
  end if;
  if expected is not null then
    expecteds[1] := expecteds[1] + (expected - ex_sum);
  end if;

  update positions set status = 'closed', close_reason = 'split', closed_on = on_date, remaining = 0
    where id = p.id;
  insert into transactions (position_id, kind, occurred_on, quantity, cash, is_internal)
  values (p.id, 'split_out', on_date, p.remaining, 0, true)
  returning id into out_id;

  i := 0;
  for part in select * from jsonb_array_elements(parts) loop
    i := i + 1;
    child := _insert_position(p.asset_type, jsonb_build_object(
      'opened_on', p.opened_on,
      'legal_owner_id', coalesce(part->>'legal_owner_id', p.legal_owner_id::text),
      'real_owner_id', coalesce(part->>'real_owner_id', p.real_owner_id::text),
      'manager_id', coalesce(part->>'manager_id', p.manager_id::text),
      'purpose_id', coalesce(part->>'purpose_id', p.purpose_id::text),
      'platform_id', p.platform_id,
      'platform_txn_ref', p.platform_txn_ref,
      'note', coalesce(part->>'note', p.note)), qtys[i], costs[i]);
    update positions set parent_id = p.id where id = child.id;
    perform _copy_details(p.id, child.id);
    if prepaid is not null then
      update savings_details sd set prepaid_interest = prepaids[i] where sd.position_id = child.id;
    end if;
    if expected is not null then
      update cd_details cd set expected_at_maturity = expecteds[i] where cd.position_id = child.id;
    end if;
    insert into transactions (position_id, kind, occurred_on, quantity, cash, is_internal, related_txn_id)
    values (child.id, 'split_in', on_date, qtys[i], 0, true, out_id);
    ids := ids || child.id;
  end loop;

  return ids;
end
$$;

-- base_patch keys: opened_on, legal_owner_id, real_owner_id, manager_id, purpose_id, platform_id,
-- platform_txn_ref, note, amount, cost. detail_patch: existing columns of the detail table.
create function correct_position(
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
    else null end;
  if dtable is null then
    raise exception 'no detail copier for asset type %', p.asset_type;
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

create function rollover_savings(
  position_id uuid, on_date date, new_principal numeric, new_annual_rate numeric,
  new_maturity_on date, new_term_months int)
returns uuid
language plpgsql
as $$
declare
  p positions;
  d savings_details;
  m numeric;
  keep numeric;
  child positions;
begin
  select * into p from positions where id = position_id for update;
  if p.id is null then
    raise exception 'position not found';
  end if;
  if p.status <> 'open' then
    raise exception 'position is not open';
  end if;
  if p.asset_type <> 'savings' then
    raise exception 'rollover only supports savings';
  end if;
  select * into d from savings_details sd where sd.position_id = p.id;
  if d.interest_mode <> 'postpaid' then
    raise exception 'rollover only supports postpaid savings';
  end if;
  if on_date < d.maturity_on then
    raise exception 'not matured yet';
  end if;
  if new_principal is null or new_principal <= 0 then
    raise exception 'principal must be positive';
  end if;
  if new_principal <> trunc(new_principal) then
    raise exception 'amount must be a whole number of VND';
  end if;
  if new_maturity_on <= on_date then
    raise exception 'maturity_on must be after opened_on';
  end if;

  m := _savings_expected(p.id);
  keep := least(m, new_principal);

  update positions set status = 'closed', close_reason = 'rolled_over', closed_on = on_date,
      remaining = 0
    where id = p.id;
  insert into transactions (position_id, kind, occurred_on, quantity, cash, is_internal)
  values (p.id, 'rollover_out', on_date, p.remaining, keep, true);
  if m > new_principal then
    insert into transactions (position_id, kind, occurred_on, quantity, cash, is_internal)
    values (p.id, 'rollover_out', on_date, 0, m - new_principal, false);
  end if;

  child := _insert_position('savings', jsonb_build_object(
    'opened_on', on_date,
    'legal_owner_id', p.legal_owner_id, 'real_owner_id', p.real_owner_id,
    'manager_id', p.manager_id, 'purpose_id', p.purpose_id, 'platform_id', p.platform_id,
    'platform_txn_ref', p.platform_txn_ref, 'note', p.note), new_principal, new_principal);
  update positions set parent_id = p.id where id = child.id;
  perform _copy_details(p.id, child.id);
  update savings_details
    set annual_rate = new_annual_rate, maturity_on = new_maturity_on, term_months = new_term_months
    where savings_details.position_id = child.id;

  insert into transactions (position_id, kind, occurred_on, quantity, cash, is_internal)
  values (child.id, 'rollover_in', on_date, new_principal, -keep, true);
  if new_principal > m then
    insert into transactions (position_id, kind, occurred_on, quantity, cash, is_internal)
    values (child.id, 'rollover_in', on_date, 0, -(new_principal - m), false);
  end if;

  return child.id;
end
$$;

revoke execute on function
  _copy_details(uuid, uuid),
  _savings_expected(uuid),
  sell_position(uuid, date, numeric, numeric, numeric),
  split_position(uuid, date, jsonb),
  correct_position(uuid, jsonb, jsonb, text),
  rollover_savings(uuid, date, numeric, numeric, date, int)
  from anon, public;
grant execute on function
  _copy_details(uuid, uuid),
  _savings_expected(uuid),
  sell_position(uuid, date, numeric, numeric, numeric),
  split_position(uuid, date, jsonb),
  correct_position(uuid, jsonb, jsonb, text),
  rollover_savings(uuid, date, numeric, numeric, date, int)
  to authenticated;
