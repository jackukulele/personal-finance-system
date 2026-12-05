-- Edit a fund sub-account and keep its lots in step: a fund lot's owner / purpose / platform
-- fields mirror its sub-account (see correct_position), so editing the sub-account updates
-- every lot that belongs to it, in one transaction. Security invoker: RLS applies.
create function update_fund_sub_account(
  sub_id uuid,
  new_name text,
  new_platform_id uuid,
  new_legal_owner_id uuid,
  new_real_owner_id uuid,
  new_manager_id uuid,
  new_purpose_id uuid
) returns void
language plpgsql
as $$
begin
  if new_name is null or btrim(new_name) = '' then
    raise exception 'name is required';
  end if;
  update fund_sub_accounts
     set name = btrim(new_name),
         platform_id = new_platform_id,
         legal_owner_id = new_legal_owner_id,
         real_owner_id = new_real_owner_id,
         manager_id = new_manager_id,
         purpose_id = new_purpose_id
   where id = sub_id;
  if not found then
    raise exception 'sub-account not found';
  end if;
  update positions p
     set platform_id = new_platform_id,
         legal_owner_id = new_legal_owner_id,
         real_owner_id = new_real_owner_id,
         manager_id = new_manager_id,
         purpose_id = new_purpose_id
    from fund_details d
   where d.position_id = p.id and d.sub_account_id = sub_id;
end
$$;

revoke execute on function update_fund_sub_account(uuid, text, uuid, uuid, uuid, uuid, uuid) from anon, public;
grant execute on function update_fund_sub_account(uuid, text, uuid, uuid, uuid, uuid, uuid) to authenticated;
