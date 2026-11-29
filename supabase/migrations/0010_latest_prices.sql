-- Latest quote per (owner, price_key); RLS of `prices` applies to the caller (security_invoker).
create view latest_prices with (security_invoker = true) as
  select distinct on (owner_id, price_key) *
  from prices
  order by owner_id, price_key, on_date desc, source;

revoke all on latest_prices from anon, public;
grant select on latest_prices to authenticated;
