-- Certificates of deposit (CCTG): shared rate tables, cd_details, save_rate_table / create_cd RPCs.

create table rate_tables (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null
);

create table rate_table_rows (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  table_id uuid not null references rate_tables (id) on delete cascade,
  unit text not null check (unit in ('day', 'month')),
  from_n int not null check (from_n >= 0),
  to_n int not null,
  annual_rate numeric(7, 5) not null check (annual_rate >= 0),
  check (from_n <= to_n)
);

create index rate_table_rows_table_idx on rate_table_rows (table_id);

create table cd_details (
  position_id uuid primary key references positions (id),
  owner_id uuid not null default auth.uid(),
  contract_no text,
  issuer_id uuid references catalog_items (id),
  maturity_on date not null,
  rate_table_id uuid not null references rate_tables (id),
  expected_at_maturity numeric(18, 0)
);

do $$
declare t text;
begin
  foreach t in array array['rate_tables', 'rate_table_rows', 'cd_details'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_aal2 on %I for all using (is_owner(owner_id)) with check (is_owner(owner_id))', t);
    execute format('revoke all on %I from anon, public', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end
$$;

-- rows: [{unit, from_n, to_n, annual_rate}]. Inserts a new table, or (table_id given) renames it
-- and replaces all of its rows, in one transaction.
create function save_rate_table(name text, rows jsonb, table_id uuid default null)
returns uuid
language plpgsql
as $$
declare
  tid uuid := table_id;
  tname text := name;
begin
  if tname is null or btrim(tname) = '' then
    raise exception 'rate table name is required';
  end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) = 0 then
    raise exception 'rate table must have rows';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(rows) as r(unit text, from_n int, to_n int, annual_rate numeric)
    where r.unit is null or r.unit not in ('day', 'month')
       or r.from_n is null or r.to_n is null or r.annual_rate is null
       or r.from_n < 0 or r.from_n > r.to_n or r.annual_rate < 0
  ) then
    raise exception 'invalid rate table row';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(rows) as a(unit text, from_n int, to_n int)
    cross join lateral jsonb_to_recordset(rows) as b(unit text, from_n int, to_n int)
    where a.unit = b.unit
      and (a.from_n, a.to_n) is distinct from (b.from_n, b.to_n)
      and a.from_n <= b.to_n and b.from_n <= a.to_n
  ) or exists (
    -- identical ranges in the same unit also overlap: detect duplicates
    select 1
    from jsonb_to_recordset(rows) as r(unit text, from_n int, to_n int)
    group by r.unit, r.from_n, r.to_n
    having count(*) > 1
  ) then
    raise exception 'rate table rows overlap';
  end if;

  if tid is null then
    insert into rate_tables (name) values (tname) returning id into tid;
  else
    update rate_tables t set name = tname where t.id = tid and t.owner_id = auth.uid();
    if not found then
      raise exception 'rate table not found';
    end if;
    delete from rate_table_rows r where r.table_id = tid;
  end if;

  insert into rate_table_rows (table_id, unit, from_n, to_n, annual_rate)
  select tid, r.unit, r.from_n, r.to_n, r.annual_rate
  from jsonb_to_recordset(rows) as r(unit text, from_n int, to_n int, annual_rate numeric);

  return tid;
end
$$;

-- base: _insert_position fields + "principal" (VND integer). detail: cd_details fields.
create function create_cd(base jsonb, detail jsonb)
returns uuid
language plpgsql
as $$
declare
  principal numeric := (base->>'principal')::numeric;
  opened date := (base->>'opened_on')::date;
  tid uuid := (detail->>'rate_table_id')::uuid;
  pos positions;
begin
  if principal is null or principal <= 0 then
    raise exception 'principal must be positive';
  end if;
  if (detail->>'maturity_on')::date is null or (detail->>'maturity_on')::date <= opened then
    raise exception 'maturity_on must be after opened_on';
  end if;
  if tid is null or not exists (
    select 1 from rate_tables t where t.id = tid and t.owner_id = auth.uid()
  ) then
    raise exception 'rate table not found';
  end if;

  pos := _insert_position('cd', base, principal, principal);

  insert into cd_details (
    position_id, contract_no, issuer_id, maturity_on, rate_table_id, expected_at_maturity)
  values (
    pos.id, detail->>'contract_no', (detail->>'issuer_id')::uuid,
    (detail->>'maturity_on')::date, tid, (detail->>'expected_at_maturity')::numeric);

  insert into transactions (position_id, kind, occurred_on, quantity, cash)
  values (pos.id, 'buy', opened, principal, -principal);

  return pos.id;
end
$$;

revoke execute on function save_rate_table(text, jsonb, uuid), create_cd(jsonb, jsonb)
  from anon, public;
grant execute on function save_rate_table(text, jsonb, uuid), create_cd(jsonb, jsonb)
  to authenticated;
