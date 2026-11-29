-- Planned incoming / outgoing cashflows (khoản thu / chi dự kiến).
-- RPCs are security invoker (RLS applies); rows are locked with select ... for update.

create table planned_cashflows (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  direction text not null check (direction in ('in', 'out')),
  due_on date not null,
  amount numeric(18, 0) not null,
  purpose_id uuid references catalog_items (id),
  payer_id uuid references catalog_items (id),
  receiver_id uuid references catalog_items (id),
  executor_id uuid references catalog_items (id),
  status text not null default 'pending' check (status in ('pending', 'done', 'cancelled')),
  actual_on date,
  actual_amount numeric(18, 0),
  series_id uuid,
  note text
);

alter table planned_cashflows enable row level security;
create policy owner_aal2 on planned_cashflows
  for all using (is_owner(owner_id)) with check (is_owner(owner_id));
revoke all on planned_cashflows from anon, public;
grant select, insert, update, delete on planned_cashflows to authenticated;

-- p: direction ('in' | 'out'), due_on, amount (whole VND > 0), purpose_id, payer_id, receiver_id,
-- executor_id, note. monthly_count 1..120: row i is due at due_on + i months (month-end clamped,
-- same as expandMonthly in TS). series_id is null for a single row, else one shared uuid.
create function create_planned_cashflow(p jsonb, monthly_count int default 1)
returns uuid[]
language plpgsql
as $$
declare
  v_direction text := p->>'direction';
  v_due date := nullif(p->>'due_on', '')::date;
  v_amount numeric := nullif(p->>'amount', '')::numeric;
  v_purpose uuid := nullif(p->>'purpose_id', '')::uuid;
  v_payer uuid := nullif(p->>'payer_id', '')::uuid;
  v_receiver uuid := nullif(p->>'receiver_id', '')::uuid;
  v_executor uuid := nullif(p->>'executor_id', '')::uuid;
  v_series uuid;
  v_ids uuid[] := '{}';
  v_id uuid;
begin
  if v_direction is null or v_direction not in ('in', 'out') then
    raise exception 'direction must be in or out';
  end if;
  if v_due is null then
    raise exception 'due_on is required';
  end if;
  if v_amount is null or v_amount <> trunc(v_amount) then
    raise exception 'amount must be a whole number of VND';
  end if;
  if v_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if monthly_count is null or monthly_count < 1 or monthly_count > 120 then
    raise exception 'monthly_count must be between 1 and 120';
  end if;
  if v_direction = 'in' and (v_payer is null or v_receiver is null) then
    raise exception 'incoming cashflow requires payer and receiver';
  end if;
  if v_direction = 'out' and v_executor is null then
    raise exception 'outgoing cashflow requires executor';
  end if;

  if monthly_count > 1 then
    v_series := gen_random_uuid();
  end if;

  for i in 0 .. monthly_count - 1 loop
    insert into planned_cashflows (
      direction, due_on, amount, purpose_id, payer_id, receiver_id, executor_id,
      series_id, note)
    values (
      v_direction, (v_due + make_interval(months => i))::date, v_amount, v_purpose,
      v_payer, v_receiver, v_executor, v_series, p->>'note')
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;

  return v_ids;
end
$$;

create function complete_planned_cashflow(p_id uuid, p_actual_on date, p_actual_amount numeric)
returns void
language plpgsql
as $$
declare
  r planned_cashflows;
begin
  select * into r from planned_cashflows where id = p_id for update;
  if not found then
    raise exception 'cashflow not found';
  end if;
  if r.status <> 'pending' then
    raise exception 'cashflow is not pending';
  end if;
  if p_actual_on is null then
    raise exception 'actual_on is required';
  end if;
  if p_actual_amount is null or p_actual_amount <> trunc(p_actual_amount) then
    raise exception 'actual_amount must be a whole number of VND';
  end if;
  if p_actual_amount < 0 then
    raise exception 'actual_amount must not be negative';
  end if;

  update planned_cashflows
     set status = 'done', actual_on = p_actual_on, actual_amount = p_actual_amount
   where id = p_id;
end
$$;

create function cancel_planned_cashflow(p_id uuid)
returns void
language plpgsql
as $$
declare
  r planned_cashflows;
begin
  select * into r from planned_cashflows where id = p_id for update;
  if not found then
    raise exception 'cashflow not found';
  end if;
  if r.status <> 'pending' then
    raise exception 'cashflow is not pending';
  end if;

  update planned_cashflows set status = 'cancelled' where id = p_id;
end
$$;

revoke execute on function create_planned_cashflow(jsonb, int),
  complete_planned_cashflow(uuid, date, numeric), cancel_planned_cashflow(uuid) from anon, public;
grant execute on function create_planned_cashflow(jsonb, int),
  complete_planned_cashflow(uuid, date, numeric), cancel_planned_cashflow(uuid) to authenticated;
