-- Gold / silver lots (KL): metal_details table and create_metal RPC.

create table metal_details (
  position_id uuid primary key references positions (id),
  owner_id uuid not null default auth.uid(),
  metal text not null check (metal in ('gold', 'silver')),
  product text,
  guarantor_id uuid references catalog_items (id),
  unit text not null check (unit in ('chi', 'luong', 'gram', 'kg')),
  unit_price numeric(18, 0),
  price_key text not null
);

alter table metal_details enable row level security;
create policy owner_aal2 on metal_details
  for all using (is_owner(owner_id)) with check (is_owner(owner_id));
revoke all on metal_details from anon, public;
grant select, insert, update, delete on metal_details to authenticated;

-- base: _insert_position fields + "quantity" (in detail unit, > 0) + "total" (VND integer, > 0).
-- detail: metal, product, guarantor_id, unit, unit_price, price_key (non-empty reference source code).
create function create_metal(base jsonb, detail jsonb)
returns uuid
language plpgsql
as $$
declare
  v_qty numeric := (base->>'quantity')::numeric;
  v_total numeric := (base->>'total')::numeric;
  v_metal text := detail->>'metal';
  v_unit text := detail->>'unit';
  v_price_key text := btrim(coalesce(detail->>'price_key', ''));
  pos positions;
begin
  if v_qty is null or v_qty <= 0 then
    raise exception 'quantity must be positive';
  end if;
  if v_total is null or v_total <= 0 then
    raise exception 'total must be positive';
  end if;
  if v_metal is null or v_metal not in ('gold', 'silver') then
    raise exception 'metal must be gold or silver';
  end if;
  if v_unit is null or v_unit not in ('chi', 'luong', 'gram', 'kg') then
    raise exception 'unit must be chi, luong, gram or kg';
  end if;
  if v_price_key = '' then
    raise exception 'price_key is required';
  end if;

  pos := _insert_position('metal', base, v_qty, v_total);

  insert into metal_details (
    position_id, metal, product, guarantor_id, unit, unit_price, price_key)
  values (
    pos.id, v_metal, detail->>'product', (detail->>'guarantor_id')::uuid,
    v_unit, (detail->>'unit_price')::numeric, v_price_key);

  insert into transactions (position_id, kind, occurred_on, quantity, cash)
  values (pos.id, 'buy', (base->>'opened_on')::date, v_qty, -v_total);

  return pos.id;
end
$$;

revoke execute on function create_metal(jsonb, jsonb) from anon, public;
grant execute on function create_metal(jsonb, jsonb) to authenticated;
