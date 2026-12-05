-- correct_position: same as 0006, plus savings / cd keep cost == remaining.
-- Correcting the principal of a savings or CD position sets the child's cost to the new principal;
-- an explicit cost patch that differs from the (new) principal is rejected.
-- create or replace keeps the existing grants (authenticated only, see 0005).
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
  -- savings / cd: cost always equals the principal still held (cost == remaining)
  if p.asset_type in ('savings', 'cd') then
    if base_patch ? 'cost' and new_cost <> new_amount then
      raise exception 'cost must equal principal for savings and cd';
    end if;
    new_cost := new_amount;
  end if;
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

