-- Giá nhập tay (manual prices) for metals (per unit) and funds (price_key = fund_code, unit 'unit').

create table prices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  price_key text not null check (btrim(price_key) <> ''),
  on_date date not null,
  unit text not null check (unit in ('luong','chi','gram','kg','unit')),
  buy_price numeric(18,4) not null check (buy_price > 0),
  sell_price numeric(18,4) check (sell_price is null or sell_price > 0),
  source text not null default 'manual',
  unique (owner_id, price_key, on_date, source)
);

alter table prices enable row level security;
create policy owner_aal2 on prices
  for all using (is_owner(owner_id)) with check (is_owner(owner_id));
revoke all on prices from anon, public;
grant select, insert, update, delete on prices to authenticated;

create function upsert_manual_price(
  price_key text, on_date date, unit text, buy_price numeric, sell_price numeric default null)
returns uuid
language plpgsql
security invoker
as $$
#variable_conflict use_column
declare
  pid uuid;
begin
  if price_key is null or btrim(price_key) = '' then
    raise exception 'price_key is required';
  end if;
  if unit is null or unit not in ('luong','chi','gram','kg','unit') then
    raise exception 'invalid unit';
  end if;
  if buy_price is null or buy_price <= 0 then
    raise exception 'buy_price must be positive';
  end if;
  if sell_price is not null and sell_price <= 0 then
    raise exception 'sell_price must be positive';
  end if;
  insert into prices as p (price_key, on_date, unit, buy_price, sell_price, source)
  values (btrim(price_key), on_date, unit, buy_price, sell_price, 'manual')
  on conflict (owner_id, price_key, on_date, source) do update
    set unit = excluded.unit, buy_price = excluded.buy_price, sell_price = excluded.sell_price
  returning p.id into pid;
  return pid;
end;
$$;

revoke execute on function upsert_manual_price(text, date, text, numeric, numeric) from anon, public;
grant execute on function upsert_manual_price(text, date, text, numeric, numeric) to authenticated;
