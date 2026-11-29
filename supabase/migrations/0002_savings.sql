-- Savings deposits: details, sub-book contributions, create_savings RPC.

create table savings_details (
  position_id uuid primary key references positions (id),
  owner_id uuid not null default auth.uid(),
  account_no text,
  bank_id uuid references catalog_items (id),
  has_paper_book boolean not null default false,
  term_months int not null check (term_months > 0),
  maturity_on date not null,
  annual_rate numeric(7, 5) not null check (annual_rate >= 0),
  interest_mode text not null check (interest_mode in ('postpaid', 'prepaid_spent', 'prepaid_subbook')),
  prepaid_interest numeric(18, 0)
);

create table subbook_contributions (
  subbook_id uuid not null references positions (id),
  source_id uuid not null references positions (id),
  owner_id uuid not null default auth.uid(),
  amount numeric(18, 0) not null check (amount > 0),
  primary key (subbook_id, source_id)
);

do $$
declare t text;
begin
  foreach t in array array['savings_details', 'subbook_contributions'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_aal2 on %I for all using (is_owner(owner_id)) with check (is_owner(owner_id))', t);
    execute format('revoke all on %I from anon, public', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end
$$;

-- base: _insert_position fields + "principal" (VND integer). detail: savings_details fields.
-- sources: null, or [{source_id, amount}] when the new savings is a sub-book.
create function create_savings(base jsonb, detail jsonb, sources jsonb default null)
returns uuid
language plpgsql
as $$
declare
  principal numeric := (base->>'principal')::numeric;
  mode text := detail->>'interest_mode';
  prepaid numeric := (detail->>'prepaid_interest')::numeric;
  opened date := (base->>'opened_on')::date;
  pos positions;
  src jsonb;
  src_ok boolean;
  total numeric := 0;
begin
  if principal is null or principal <= 0 then
    raise exception 'principal must be positive';
  end if;
  if mode is null or mode not in ('postpaid', 'prepaid_spent', 'prepaid_subbook') then
    raise exception 'invalid interest_mode';
  end if;
  if mode like 'prepaid%' and (prepaid is null or prepaid <= 0) then
    raise exception 'prepaid savings requires prepaid_interest > 0';
  end if;
  if mode = 'postpaid' and prepaid is not null then
    raise exception 'postpaid savings must not have prepaid_interest';
  end if;
  if (detail->>'maturity_on')::date <= opened then
    raise exception 'maturity_on must be after opened_on';
  end if;

  if sources is not null then
    if jsonb_typeof(sources) <> 'array' or jsonb_array_length(sources) = 0 then
      raise exception 'subbook contributions must equal principal';
    end if;
    for src in select * from jsonb_array_elements(sources) loop
      select exists (
        select 1
        from positions p
        join savings_details d on d.position_id = p.id
        where p.id = (src->>'source_id')::uuid
          and p.owner_id = auth.uid()
          and p.status = 'open'
          and p.asset_type = 'savings'
          and d.interest_mode = 'prepaid_subbook'
      ) into src_ok;
      if not src_ok then
        raise exception 'subbook source must be an open prepaid_subbook savings';
      end if;
      total := total + (src->>'amount')::numeric;
    end loop;
    if total <> principal then
      raise exception 'subbook contributions must equal principal';
    end if;
  end if;

  pos := _insert_position('savings', base, principal, principal);

  insert into savings_details (
    position_id, account_no, bank_id, has_paper_book, term_months, maturity_on,
    annual_rate, interest_mode, prepaid_interest)
  values (
    pos.id, detail->>'account_no', (detail->>'bank_id')::uuid,
    coalesce((detail->>'has_paper_book')::boolean, false),
    (detail->>'term_months')::int, (detail->>'maturity_on')::date,
    (detail->>'annual_rate')::numeric, mode, prepaid);

  insert into transactions (position_id, kind, occurred_on, quantity, cash, is_internal)
  values (pos.id, 'buy', opened, principal, -principal, sources is not null);

  if mode like 'prepaid%' then
    insert into transactions (position_id, kind, occurred_on, quantity, cash)
    values (pos.id, 'interest_prepaid', opened, 0, prepaid);
  end if;

  if sources is not null then
    for src in select * from jsonb_array_elements(sources) loop
      insert into subbook_contributions (subbook_id, source_id, amount)
      values (pos.id, (src->>'source_id')::uuid, (src->>'amount')::numeric);
    end loop;
  end if;

  return pos.id;
end
$$;

revoke execute on function create_savings(jsonb, jsonb, jsonb) from anon, public;
grant execute on function create_savings(jsonb, jsonb, jsonb) to authenticated;
