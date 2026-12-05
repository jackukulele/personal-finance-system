-- Danh bạ tài khoản ngân hàng (bank account directory) for VietQR payments.
-- Plain CRUD table; RLS owner + aal2 like the other tables.

create table bank_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  nickname text not null,
  bank_bin text not null check (bank_bin ~ '^[0-9]{6}$'),
  holder_name text,
  account_no text not null check (account_no ~ '^[0-9]+$'),
  note text
);

alter table bank_accounts enable row level security;
create policy owner_aal2 on bank_accounts
  for all using (is_owner(owner_id)) with check (is_owner(owner_id));
revoke all on bank_accounts from anon, public;
grant select, insert, update, delete on bank_accounts to authenticated;
