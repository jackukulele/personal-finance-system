# Đợt 1 – Lõi ghi chép: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Một web app PWA cho 1 người dùng, ghi chép đúng 4 loại tài sản (tiết kiệm, CCTG, vàng/bạc, CCQ) với toàn bộ vòng đời, khoản thu/chi dự kiến, danh bạ QR, import lịch sử từ 2016, xuất CSV, sao lưu + bản sao Google Sheet hằng ngày.

**Architecture:** SPA tĩnh (React + Vite) trên Cloudflare Pages, gọi Supabase (Postgres + Auth). Mọi thao tác thay đổi tài sản đi qua hàm Postgres (RPC) để ràng buộc được bảo đảm ở tầng DB; phép tính giá trị (lãi, bảng lãi CCTG, phân bổ sổ phụ, định giá) là hàm TypeScript thuần trong `src/domain/`, dùng chung cho giao diện và job hằng ngày. Job GitHub Actions hằng ngày: heartbeat, sao lưu Drive, chép Sheet.

**Tech Stack:** TypeScript, React, Vite, vite-plugin-pwa, React Router, TanStack Query, Tailwind CSS, zod, @supabase/supabase-js, `qrcode`, `papaparse`; test: Vitest, @testing-library/react, jsdom, @electric-sql/pglite; job: Node 20 + `googleapis`.

**Spec:** `docs/superpowers/specs/2026-11-28-personal-finance-system-design.md` (đọc kèm; plan này chỉ ghi các quyết định).

## Global Constraints

- Chi phí 0 đồng: chỉ dùng gói miễn phí Supabase, Cloudflare Pages, GitHub (repo **private**), Google Cloud.
- Tiền là VND, số nguyên (`numeric(18,0)` trong DB, `number` trong TS). Số lượng vàng/CCQ: `numeric(18,6)`.
- Ngày là chuỗi `YYYY-MM-DD` theo giờ `Asia/Ho_Chi_Minh`; không bao giờ lấy "hôm nay" theo UTC.
- 1 người dùng; mọi bảng có `owner_id uuid not null default auth.uid()` và RLS chỉ cho phép khi `auth.uid() = owner_id` **và** `auth.jwt()->>'aal' = 'aal2'` (đã qua 2FA).
- Bảng `transactions` chỉ được thêm (append-only); UPDATE/DELETE bị trigger chặn.
- Không bán / tách vượt số còn lại; tổng các phần tách = phần còn lại của entry cha — bảo đảm trong hàm Postgres.
- Sửa / tách / chuyển: entry cũ → `closed`, entry mới có `parent_id` trỏ về entry cũ, giữ `opened_on` gốc.
- Tái tục chỉ khi người dùng bấm; không có job nào tự tái tục.
- Không có khoá bí mật (service role, Google) trong mã giao diện; chỉ trong GitHub Secrets.
- Trường nhạy cảm (số tài khoản, số hợp đồng, mã giao dịch) hiển thị che `****` + 4 ký tự cuối cho tới khi bấm.
- Phiên tự đăng xuất sau 30 phút không thao tác.
- Giao diện tiếng Việt; dùng tốt ở bề rộng 375px.

## Review Focus

1. **Bấm 2 lần trên điện thoại khi bán** — lần thứ hai phải bị từ chối, không bán vượt. → test `sell twice full remaining` ở Task 7 (dùng `FOR UPDATE`).
2. **Số kiểu Việt Nam khi nhập/import** ("1.000.000", "1,5" chỉ) — phải hiểu đúng, không ra NaN hay 1. → test `parseVnd` / `parseQuantity` ở Task 3 và test import ở Task 16.
3. **Làm tròn khi tách / phân bổ** — tổng giá vốn các phần con phải bằng đúng giá vốn cha, tổng phân bổ sổ phụ bằng đúng giá trị sổ phụ. → test ở Task 4 và Task 7.
4. **"Hôm nay" lúc 23h–7h sáng giờ VN** — không được lệch một ngày do UTC. → test `todayVN` ở Task 3.
5. **Bảng lãi CCTG có khoảng trống hoặc chồng lấn** — phải báo lỗi rõ khi lưu/tính, không âm thầm dùng lãi 0. → test ở Task 5.

---

## Task 0 (thủ công, người dùng làm): Tạo tài khoản và vị trí repo

Claude không tạo tài khoản thay người dùng. Người dùng tự tạo/đăng nhập:
- [ ] Supabase (project mới, region Singapore), GitHub (repo private `personal-finance-system`), Cloudflare, Google Cloud (project mới).
- [ ] Chọn thư mục repo **ngoài Google Drive** (đề xuất `C:\Users\Lenovo\dev\personal-finance-system`) vì `node_modules` hàng chục nghìn file sẽ làm Drive đồng bộ chậm và dễ xung đột. Bản thiết kế + plan này được copy vào `docs/superpowers/` của repo mới.

---

### Task 1: Khung dự án + bộ test DB chạy không cần Docker

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `tailwind.config.ts`, `src/index.css`
- Create: `tests/db/auth-stubs.sql`, `tests/db/harness.ts`, `tests/db/harness.test.ts`
- Create: `supabase/migrations/` (rỗng), `.github/workflows/ci.yml`, `.gitignore`

**Interfaces:**
- Produces:
  - `createTestDb(): Promise<PGlite>` — tạo DB mới, chạy `auth-stubs.sql` rồi mọi file `supabase/migrations/*.sql` theo thứ tự tên.
  - `asUser<T>(db: PGlite, user: { sub: string; aal: 'aal1' | 'aal2' }, fn: (tx) => Promise<T>): Promise<T>` — trong một transaction: `set local role authenticated`, `set local request.jwt.claims = '{"sub":..., "aal":...}'`.
  - `asService<T>(db, fn)` — chạy với quyền superuser (dùng cho seed).
  - `auth-stubs.sql` tạo schema `auth`, các role `anon`, `authenticated`, `service_role`, hàm `auth.uid()` và `auth.jwt()` đọc từ `current_setting('request.jwt.claims', true)` giống Supabase.

- [ ] **Step 1:** Scaffold Vite React TS, cài dependencies ở Tech Stack (phiên bản stable mới nhất tại thời điểm làm, ghi chính xác vào `package.json`). Scripts: `dev`, `build`, `test` (`vitest run`), `typecheck` (`tsc --noEmit`).
- [ ] **Step 2: Viết test harness**

```ts
test('auth.uid() returns the sub of the current user', async () => {
  const db = await createTestDb();
  const r = await asUser(db, { sub: U1, aal: 'aal2' }, tx => tx.query('select auth.uid() as id'));
  expect(r.rows[0].id).toBe(U1);
});
test('authenticated role cannot bypass RLS', async () => {
  // tạo bảng tạm có RLS, policy using (false); as user select → 0 rows
});
```

- [ ] **Step 3:** `npm test` → FAIL (chưa có harness). Viết `harness.ts` + `auth-stubs.sql`. `npm test` → PASS.
- [ ] **Step 4: Kiểm chứng rủi ro.** Nếu PGlite không hỗ trợ `SET ROLE`/RLS (test thứ hai không đạt), chuyển sang pgTAP với `supabase start` (cần Docker Desktop) và ghi lại quyết định vào `docs/decisions.md`; các task sau giữ nguyên tên test, chỉ đổi cách chạy.
- [ ] **Step 5:** `ci.yml` chạy `npm ci && npm run typecheck && npm test` trên push.
- [ ] **Step 6: Commit** `chore: scaffold app and pglite db test harness`

---

### Task 2: Schema lõi + RLS + mã entry

**Files:**
- Create: `supabase/migrations/0001_core.sql`
- Test: `tests/db/core.test.ts`

**Interfaces:**
- Produces (bảng):
  - `catalog_items(id uuid pk, owner_id, kind text check in ('person','purpose','platform','institution'), name text, unique(owner_id, kind, name))`
  - `positions(id uuid pk, owner_id, code text unique, asset_type text check in ('savings','cd','metal','fund_lot'), status text check in ('open','closed') default 'open', parent_id uuid null → positions, opened_on date, closed_on date null, close_reason text null check in ('sold','split','corrected','rolled_over','transferred'), legal_owner_id, real_owner_id, manager_id, purpose_id, platform_id uuid null → catalog_items, platform_txn_ref text, note text, amount numeric(18,6) /* gốc VND hoặc số lượng ban đầu */, remaining numeric(18,6), cost numeric(18,0), created_at timestamptz)`
  - `transactions(id uuid pk, owner_id, position_id → positions, kind text check in ('buy','sell','split_out','split_in','correct','rollover_out','rollover_in','transfer_out','transfer_in','interest_prepaid'), occurred_on date, quantity numeric(18,6), cash numeric(18,0) /* + tiền về, - tiền ra */, fee numeric(18,0) default 0, is_internal boolean default false, related_txn_id uuid null, note text, created_at)`
  - `login_events(id, owner_id, at timestamptz default now(), user_agent text)`, `job_runs(id, owner_id, job text, at timestamptz, ok boolean, detail text)`
- Produces (hàm):
  - `is_owner(row_owner uuid) returns boolean` = `row_owner = auth.uid() and coalesce(auth.jwt()->>'aal','') = 'aal2'`
  - `next_position_code(asset_type text) returns text` — tiền tố `TK` (savings), `CD` (cd), `KL` (metal), `CQ` (fund_lot), dạng `TK-0001`, tăng dần theo owner + loại.
  - `_insert_position(asset_type text, base jsonb, amount numeric, cost numeric) returns positions` — nội bộ, dùng ở các task sau; `base` có các khoá: `opened_on, legal_owner_id, real_owner_id, manager_id, purpose_id, platform_id, platform_txn_ref, note`.
  - Trigger `transactions_append_only` raise `'transactions are append-only'`.

- [ ] **Step 1: Viết test**

```ts
test('aal1 session sees no rows and cannot insert');          // select → 0 rows; insert → lỗi RLS
test('aal2 owner sees own rows, other user sees none');
test('updating or deleting a transaction raises');            // message 'transactions are append-only'
test('codes increment per asset type');                       // TK-0001, TK-0002, CD-0001
```

- [ ] **Step 2:** `npm test tests/db/core.test.ts` → FAIL.
- [ ] **Step 3:** Viết `0001_core.sql`: bảng, index (`positions(owner_id, status)`, `transactions(position_id)`), bật RLS mọi bảng với policy `using (is_owner(owner_id)) with check (is_owner(owner_id))`, grant cho `authenticated`.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5: Commit** `feat(db): core schema, rls requiring 2fa, append-only transactions`

---

### Task 3: Tiện ích ngày & tiền

**Files:**
- Create: `src/domain/dates.ts`, `src/domain/money.ts`
- Test: `src/domain/dates.test.ts`, `src/domain/money.test.ts`

**Interfaces:**
- Produces:
  - `todayVN(now?: Date): string`
  - `daysBetween(from: string, to: string): number` (to − from, số ngày lịch)
  - `addMonths(date: string, n: number): string` (kẹp về cuối tháng)
  - `parseVnd(s: string): number` — bỏ `.`, `,`, khoảng trắng, `đ`, `VND`; lỗi → throw `Error('Số tiền không hợp lệ: ' + s)`
  - `parseQuantity(s: string): number` — `,` là dấu thập phân, `.` là phân cách nghìn
  - `formatVnd(n: number): string` (`1.000.000 ₫`), `toNum(v: string | number | null): number`

- [ ] **Step 1: Viết test**

```ts
expect(todayVN(new Date('2026-11-28T18:30:00Z'))).toBe('2026-11-29'); // 01:30 sáng VN
expect(todayVN(new Date('2026-11-28T16:59:00Z'))).toBe('2026-11-28');
expect(daysBetween('2026-01-01', '2026-07-01')).toBe(181);
expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
expect(parseVnd('1.000.000')).toBe(1_000_000);
expect(parseVnd('1,000,000 đ')).toBe(1_000_000);
expect(() => parseVnd('abc')).toThrow('Số tiền không hợp lệ');
expect(parseQuantity('1,5')).toBe(1.5);
expect(parseQuantity('1.234,25')).toBe(1234.25);
expect(formatVnd(1500000)).toBe('1.500.000 ₫');
expect(toNum('100000000')).toBe(100_000_000);
```

- [ ] **Step 2:** Chạy → FAIL. **Step 3:** Implement. **Step 4:** Chạy → PASS.
- [ ] **Step 5: Commit** `feat(domain): vn dates and money parsing`

---

### Task 4: Tiết kiệm (gồm trả trước và sổ phụ)

**Files:**
- Create: `supabase/migrations/0002_savings.sql`, `src/domain/savings.ts`, `src/domain/subbook.ts`
- Test: `tests/db/savings.test.ts`, `src/domain/savings.test.ts`, `src/domain/subbook.test.ts`

**Interfaces:**
- Consumes: `_insert_position`, `next_position_code` (Task 2); `daysBetween` (Task 3).
- Produces:
  - Bảng `savings_details(position_id pk → positions, account_no text, bank_id uuid → catalog_items, has_paper_book boolean, term_months int, maturity_on date, annual_rate numeric(7,5), interest_mode text check in ('postpaid','prepaid_spent','prepaid_subbook'), prepaid_interest numeric(18,0) null)`
  - Bảng `subbook_contributions(subbook_id → positions, source_id → positions, amount numeric(18,0), primary key(subbook_id, source_id))`
  - RPC `create_savings(base jsonb, detail jsonb, sources jsonb default null) returns uuid` — insert position (amount = remaining = cost = principal), detail, txn `buy` (cash = −principal). Nếu `interest_mode` là `prepaid_*`: thêm txn `interest_prepaid` (cash = +prepaid_interest) cùng ngày. Nếu `sources` khác null (đây là sổ phụ): mỗi source phải là savings `prepaid_subbook` đang mở, tổng `amount` = principal, không thì raise `'subbook contributions must equal principal'`; buy txn của sổ phụ `is_internal = true`.
  - TS `type Savings = { principal: number; openedOn: string; maturityOn: string; annualRate: number; interestMode: 'postpaid'|'prepaid_spent'|'prepaid_subbook' }`
  - `accruedSimple(principal: number, annualRate: number, from: string, to: string): number` = `Math.floor(principal * annualRate * days / 365)`, days ≥ 0
  - `expectedAtMaturity(s: Savings): number`
  - `savingsValueOn(s: Savings, date: string): number` — postpaid: gốc + lãi dồn tới `min(date, maturityOn)` (sau đáo hạn ngừng dồn lãi); prepaid: = gốc
  - `savingsStatusLabel(status: 'open'|'closed', maturityOn: string, today: string): 'open'|'overdue'|'closed'`
  - `allocateSubbook(value: number, contributions: { sourceId: string; amount: number }[]): { sourceId: string; value: number }[]` — pro-rata, floor, phần dư cộng lần lượt cho các phần có phần lẻ lớn nhất.

- [ ] **Step 1: Viết test domain**

```ts
const s = { principal: 100_000_000, openedOn: '2026-01-01', maturityOn: '2026-07-01', annualRate: 0.06, interestMode: 'postpaid' };
expect(expectedAtMaturity(s)).toBe(102_975_342);
expect(savingsValueOn(s, '2026-04-01')).toBe(101_479_452);
expect(savingsValueOn(s, '2026-08-01')).toBe(102_975_342);
expect(savingsValueOn({ ...s, interestMode: 'prepaid_spent' }, '2026-04-01')).toBe(100_000_000);
expect(expectedAtMaturity({ ...s, interestMode: 'prepaid_spent' })).toBe(100_000_000);
expect(savingsStatusLabel('open', '2026-07-01', '2026-07-02')).toBe('overdue');
// ví dụ trong brief: 5 sổ góp 100tr, sổ phụ thành 110tr
expect(allocateSubbook(110_000_000, [10,20,30,20,20].map((m,i)=>({sourceId:'s'+i, amount:m*1e6}))).map(x=>x.value))
  .toEqual([11e6, 22e6, 33e6, 22e6, 22e6]);
expect(allocateSubbook(100, [{sourceId:'a',amount:1},{sourceId:'b',amount:1},{sourceId:'c',amount:1}]).map(x=>x.value).reduce((a,b)=>a+b)).toBe(100);
```

- [ ] **Step 2: Viết test DB**

```ts
test('create_savings creates TK code, remaining = principal, buy txn cash = -principal');
test('prepaid savings records interest_prepaid txn with +prepaid_interest');
test('subbook with sources summing to principal links contributions');
test('subbook with wrong sum raises "subbook contributions must equal principal"');
test('subbook source that is not prepaid_subbook is rejected');
```

- [ ] **Step 3:** Chạy → FAIL. **Step 4:** Implement migration + domain. **Step 5:** Chạy → PASS.
- [ ] **Step 6: Commit** `feat: savings with prepaid interest and sub-book allocation`

---

### Task 5: Chứng chỉ tiền gửi + bảng lãi suất

**Files:**
- Create: `supabase/migrations/0003_cd.sql`, `src/domain/cd.ts`
- Test: `tests/db/cd.test.ts`, `src/domain/cd.test.ts`

**Interfaces:**
- Consumes: `_insert_position` (Task 2); `daysBetween`, `addMonths` (Task 3).
- Produces:
  - Bảng `rate_tables(id, owner_id, name text)`, `rate_table_rows(id, table_id → rate_tables, unit text check in ('day','month'), from_n int, to_n int, annual_rate numeric(7,5), check (from_n <= to_n))`
  - Bảng `cd_details(position_id pk, contract_no text, issuer_id → catalog_items, maturity_on date, rate_table_id → rate_tables, expected_at_maturity numeric(18,0))`
  - RPC `save_rate_table(name text, rows jsonb, table_id uuid default null) returns uuid` — thay toàn bộ dòng; raise `'rate table rows overlap'` khi hai dòng **cùng đơn vị** chồng khoảng.
  - RPC `create_cd(base jsonb, detail jsonb) returns uuid` — principal = `amount`; buy txn cash = −principal.
  - TS `type RateRow = { unit: 'day'|'month'; fromN: number; toN: number; annualRate: number }`
  - `validateRateRows(rows: RateRow[]): string[]` — trả danh sách lỗi tiếng Việt (chồng lấn, from > to); dùng ở form.
  - `class RateTableGapError extends Error` (message `'Bảng lãi suất không có dòng cho thời gian nắm giữ này'`)
  - `cdRateFor(rows: RateRow[], openedOn: string, onDate: string): number` — số đơn vị nắm giữ: ngày = `daysBetween`; tháng = số tháng lịch trọn vẹn (`addMonths(openedOn, m) <= onDate`). Dòng khớp khi `fromN <= count <= toN`. Không dòng nào khớp → `RateTableGapError`; nhiều dòng khớp → dòng đơn vị `day` thắng.
  - `cdValueOn(cd: { principal: number; openedOn: string; maturityOn: string; rows: RateRow[] }, onDate: string): number` = gốc + `accruedSimple(gốc, cdRateFor(rows, openedOn, min(onDate, maturityOn)), openedOn, min(onDate, maturityOn))`

- [ ] **Step 1: Viết test domain**

```ts
const rows = [
  { unit:'day', fromN:0, toN:7, annualRate:0.005 },
  { unit:'day', fromN:8, toN:15, annualRate:0.01 },
  { unit:'day', fromN:16, toN:30, annualRate:0.03 },
  { unit:'month', fromN:1, toN:6, annualRate:0.05 },
];
const cd = { principal: 100_000_000, openedOn: '2026-03-01', maturityOn: '2026-09-01', rows };
expect(cdValueOn(cd, '2026-03-11')).toBe(100_027_397); // 10 ngày @1%
expect(cdValueOn(cd, '2026-03-08')).toBe(100_009_589); // 7 ngày @0,5%
expect(cdValueOn(cd, '2026-03-01')).toBe(100_000_000);
expect(cdRateFor(rows, '2026-03-01', '2026-04-15')).toBe(0.05); // 45 ngày, 1 tháng trọn
expect(() => cdRateFor(rows.slice(0,2), '2026-03-01', '2026-03-20')).toThrow(RateTableGapError);
expect(validateRateRows([{unit:'day',fromN:0,toN:7,annualRate:0.01},{unit:'day',fromN:5,toN:10,annualRate:0.02}])).toHaveLength(1);
```

- [ ] **Step 2: Viết test DB**

```ts
test('save_rate_table rejects overlapping rows of same unit');
test('one rate table can be referenced by several CDs');
test('create_cd creates CD code with buy txn');
```

- [ ] **Step 3:** Chạy → FAIL. **Step 4:** Implement. **Step 5:** Chạy → PASS.
- [ ] **Step 6: Commit** `feat: certificates of deposit with shared rate tables`

---

### Task 6: Vàng / Bạc + quy đổi đơn vị

**Files:**
- Create: `supabase/migrations/0004_metal.sql`, `src/domain/units.ts`
- Test: `tests/db/metal.test.ts`, `src/domain/units.test.ts`

**Interfaces:**
- Consumes: `_insert_position` (Task 2).
- Produces:
  - Bảng `metal_details(position_id pk, metal text check in ('gold','silver'), product text, guarantor_id → catalog_items, unit text check in ('chi','luong','gram','kg'), unit_price numeric(18,0), price_key text)` — `price_key` là mã nguồn giá tham chiếu (vd `SJC_BAR`, `BTMC_RING`), người dùng chọn.
  - RPC `create_metal(base jsonb, detail jsonb) returns uuid` — `amount` = số lượng theo `unit`, `cost` = tổng tiền.
  - TS `type MetalUnit = 'chi'|'luong'|'gram'|'kg'`; `convertQty(qty: number, from: MetalUnit, to: MetalUnit): number` với 1 lượng = 10 chỉ = 37,5 g; 1 kg = 1000 g.

- [ ] **Step 1: Viết test**

```ts
expect(convertQty(1, 'luong', 'chi')).toBe(10);
expect(convertQty(1, 'chi', 'gram')).toBeCloseTo(3.75);
expect(convertQty(2, 'kg', 'luong')).toBeCloseTo(53.333333, 5);
test('create_metal stores quantity, unit and price_key, code KL-0001');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat: gold and silver lots with unit conversion`

---

### Task 7: Vòng đời chung: bán, tách, sửa, tái tục

**Files:**
- Create: `supabase/migrations/0005_lifecycle.sql`
- Test: `tests/db/lifecycle.test.ts`

**Interfaces:**
- Consumes: bảng và `_insert_position` (Task 2, 4, 5, 6).
- Produces (mọi hàm `select ... for update` entry nguồn; entry không `open` → raise `'position is not open'`):
  - `sell_position(position_id uuid, on_date date, quantity numeric, proceeds numeric, fee numeric default 0) returns uuid` — `quantity` là số lượng (metal) hoặc số tiền gốc rút (savings/cd); `quantity > remaining` → raise `'cannot sell more than remaining'`; giảm `remaining`; về 0 → `closed`, `close_reason='sold'`, `closed_on=on_date`. Txn `sell` cash = +proceeds − fee. Không dùng cho `fund_lot` (raise `'use fund_sell for fund lots'`).
  - `split_position(position_id uuid, on_date date, parts jsonb) returns uuid[]` — mỗi part: `{ quantity, legal_owner_id?, real_owner_id?, manager_id?, purpose_id?, note? }` (thiếu → kế thừa). Tổng `quantity` ≠ `remaining` → raise `'split parts must sum to remaining'`. Entry con: cùng `asset_type`, `opened_on` gốc, `parent_id`, `amount = remaining = quantity`, `cost` chia theo tỷ lệ (floor, phần dư cộng vào part đầu), detail được copy. Nguồn `closed`, `close_reason='split'`. Txn `split_out`/`split_in` `is_internal = true`, cash 0.
  - `correct_position(position_id uuid, base_patch jsonb, detail_patch jsonb, reason text) returns uuid` — tạo bản sao đã sửa (giữ `opened_on` trừ khi patch), nguồn `closed` với `close_reason='corrected'`, txn `correct` cash 0. Trả id mới.
  - `rollover_savings(position_id uuid, on_date date, new_principal numeric, new_annual_rate numeric, new_maturity_on date, new_term_months int) returns uuid` — chỉ savings; `on_date < maturity_on` → raise `'not matured yet'`. Sổ cũ: txn `rollover_out` cash = +giá trị đáo hạn (`expected` tính trong SQL theo cùng công thức Task 4), `closed`, `close_reason='rolled_over'`. Sổ mới (parent_id = cũ, `opened_on = on_date`): txn `rollover_in` cash = −new_principal. Phần chênh (lãi rút ra) là dòng tiền thật; phần gốc chuyển tiếp đánh dấu `is_internal`.
  - Hàm nội bộ `_copy_details(src uuid, dst uuid)` copy dòng detail theo `asset_type`.

- [ ] **Step 1: Viết test**

```ts
test('partial sell of 2 of 5 chi leaves 3 and position open');
test('selling all closes with reason sold and closed_on');
test('oversell raises "cannot sell more than remaining"');
test('sell twice full remaining: second raises "position is not open"');
test('split 100tr into 60tr/40tr: parent closed split, children keep opened_on, details copied');
test('split with wrong sum raises');
test('split cost rounding: cost 10_000_001 over 3 equal parts sums to 10_000_001');
test('correct_position closes old as corrected and links new via parent_id');
test('rollover before maturity raises "not matured yet"');
test('rollover creates linked new savings with new rate and closes old as rolled_over');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat(db): sell, split, correct, rollover with invariants`

---

### Task 8: Chứng chỉ quỹ: tiểu khoản, FIFO, chuyển két

**Files:**
- Create: `supabase/migrations/0006_funds.sql`
- Test: `tests/db/funds.test.ts`

**Interfaces:**
- Consumes: Task 2, `_copy_details` (Task 7).
- Produces:
  - Bảng `fund_sub_accounts(id, owner_id, platform_id, name, legal_owner_id, real_owner_id, manager_id, purpose_id, note)` — Fmarket: 1 tiểu khoản cho cả tài khoản.
  - Bảng `fund_details(position_id pk, sub_account_id → fund_sub_accounts, fund_code text, issuer_id → catalog_items, unit_price numeric(18,4))`
  - Bảng `lot_consumptions(txn_id → transactions, position_id → positions, units numeric(18,6), cost numeric(18,0))`
  - RPC `fund_buy(sub_account_id uuid, on_date date, fund_code text, units numeric, unit_price numeric, total numeric, platform_txn_ref text, issuer_id uuid) returns uuid` — chủ sở hữu/mục đích copy từ tiểu khoản.
  - RPC `fund_sell(sub_account_id uuid, fund_code text, on_date date, units numeric, proceeds numeric, fee numeric default 0) returns uuid` — khoá các lô mở cùng tiểu khoản + quỹ, xếp `opened_on, created_at`; trừ dần; ghi `lot_consumptions` (cost theo tỷ lệ, floor, phần dư vào lô cuối được trừ); vượt tổng → raise `'cannot sell more than remaining'`.
  - RPC `fund_transfer(from_sub uuid, to_sub uuid, fund_code text, on_date date, units numeric, mode text check in ('book','real'), proceeds numeric default null, fee numeric default 0, buy_unit_price numeric default null, buy_units numeric default null) returns uuid[]` —
    - `book`: trừ FIFO như `fund_sell`, mỗi phần tạo lô mới ở `to_sub` giữ `opened_on` + cost gốc, `parent_id` = lô nguồn, lô nguồn trừ hết thì `close_reason='transferred'`; txn `transfer_out/in` `is_internal = true`, cash 0.
    - `real`: gọi `fund_sell` (proceeds, fee) rồi `fund_buy` ở `to_sub` ngày `on_date` với `buy_units`, `buy_unit_price`; hai txn liên kết `related_txn_id`.

- [ ] **Step 1: Viết test** (lô L1 2020-01-01: 10 CCQ, cost 100.000; L2 2021-01-01: 10 CCQ, cost 200.000)

```ts
test('fund_sell 15 consumes L1 fully then 5 of L2; consumptions (10,100000),(5,100000)');
test('fund_sell 25 raises "cannot sell more than remaining"');
test('fund_sell only touches lots of the given sub-account and fund');
test('fund_transfer book 15 creates lots in target with original opened_on and cost, owner from target');
test('fund_transfer book creates no external cash (is_internal)');
test('fund_transfer real records sell with proceeds and a new lot dated on_date');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat(db): fund sub-accounts with fifo sell and two transfer modes`

---

### Task 9: Khoản thu / chi dự kiến

**Files:**
- Create: `supabase/migrations/0007_planned_cashflows.sql`, `src/domain/recurrence.ts`
- Test: `tests/db/cashflows.test.ts`, `src/domain/recurrence.test.ts`

**Interfaces:**
- Consumes: `addMonths` (Task 3).
- Produces:
  - Bảng `planned_cashflows(id, owner_id, direction text check in ('in','out'), due_on date, amount numeric(18,0), purpose_id null, payer_id null, receiver_id null, executor_id null, status text check in ('pending','done','cancelled') default 'pending', actual_on date null, actual_amount numeric(18,0) null, series_id uuid null, note text)` — `in`: payer (người trả) + receiver (người nhận); `out`: executor (người cầm tiền chi).
  - RPC `create_planned_cashflow(p jsonb, monthly_count int default 1) returns uuid[]` — `monthly_count > 1` sinh nhiều dòng cùng `series_id`, ngày theo `expandMonthly`.
  - RPC `complete_planned_cashflow(id uuid, actual_on date, actual_amount numeric)`, `cancel_planned_cashflow(id uuid)`
  - TS `expandMonthly(startOn: string, count: number): string[]` — giữ ngày neo, kẹp cuối tháng.

- [ ] **Step 1: Viết test**

```ts
expect(expandMonthly('2026-01-31', 3)).toEqual(['2026-01-31','2026-02-28','2026-03-31']);
test('monthly_count 12 creates 12 rows sharing series_id');
test('complete sets status done with actual values');
```

- [ ] **Step 2–5:** FAIL → implement (SQL sinh ngày tương đương `expandMonthly`) → PASS.
- [ ] **Step 6: Commit** `feat: planned incoming and outgoing cashflows`

---

### Task 10: Danh bạ tài khoản + mã VietQR

**Files:**
- Create: `supabase/migrations/0008_bank_accounts.sql`, `src/domain/vietqr.ts`, `src/domain/banks.ts`
- Test: `src/domain/vietqr.test.ts`

**Interfaces:**
- Produces:
  - Bảng `bank_accounts(id, owner_id, nickname text, bank_bin text, holder_name text, account_no text, note text)`
  - `BANKS: { bin: string; short: string; name: string }[]` — tối thiểu: VCB 970436, TCB 970407, VPB 970432, HDB 970437, MB 970422, ACB 970416, BIDV 970418, ICB (VietinBank) 970415, VBA (Agribank) 970405, OCB 970448, TPB 970423, STB 970403, VIB 970441.
  - `crc16ccitt(s: string): string` — poly 0x1021, init 0xFFFF, 4 ký tự hex in hoa.
  - `buildVietQrPayload(p: { bankBin: string; accountNo: string; amount?: number; message?: string }): string` — TLV EMVCo: `00`=`01`; `01`=`11` (không số tiền) / `12` (có số tiền); `38` = {`00`=`A000000727`, `01`={`00`=bin, `01`=accountNo}, `02`=`QRIBFTTA`}; `53`=`704`; `54`=amount (nếu có); `58`=`VN`; `62`={`08`=message} (nếu có); `63`=CRC của toàn chuỗi trước đó kèm `6304`.

- [ ] **Step 1: Viết test**

```ts
expect(crc16ccitt('123456789')).toBe('29B1');
const p = buildVietQrPayload({ bankBin: '970407', accountNo: '19031234567890' });
expect(p.startsWith('000201010211')).toBe(true);
expect(p).toContain('0010A000000727');
expect(p).toContain('0006970407');
expect(p).toContain('0208QRIBFTTA');
expect(p).toContain('5303704');
expect(p).toContain('5802VN');
expect(p.slice(-8, -4)).toBe('6304');
expect(p.slice(-4)).toBe(crc16ccitt(p.slice(0, -4)));
const q = buildVietQrPayload({ bankBin: '970407', accountNo: '1903', amount: 50000, message: 'thue nha' });
expect(q).toContain('010212');
expect(q).toContain('540550000');
expect(q).toContain('0808thue nha');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat: bank account directory and local vietqr payload`

---

### Task 11: Giá nhập tay + định giá hiện tại

**Files:**
- Create: `supabase/migrations/0009_prices.sql`, `src/domain/valuation.ts`
- Test: `src/domain/valuation.test.ts`, `tests/db/prices.test.ts`

**Interfaces:**
- Consumes: `savingsValueOn` (Task 4), `cdValueOn` (Task 5), `convertQty` (Task 6).
- Produces:
  - Bảng `prices(id, owner_id, price_key text, on_date date, unit text /* 'luong','chi','gram','kg','unit' */, buy_price numeric(18,4), sell_price numeric(18,4) null, source text default 'manual', unique(owner_id, price_key, on_date, source))` — với quỹ, `price_key` = `fund_code`, `unit='unit'`.
  - RPC `upsert_manual_price(price_key text, on_date date, unit text, buy_price numeric, sell_price numeric default null)`
  - TS `type Quote = { priceKey: string; onDate: string; unit: string; buyPrice: number }`
  - `priceOn(quotes: Quote[], key: string, date: string): Quote | null` — mốc mới nhất ≤ date
  - `STALE_DAYS = { metal: 3, fund_lot: 8 }`
  - `type PositionForValuation` = union theo `assetType` với các trường cần thiết (savings → `Savings`; cd → tham số `cdValueOn`; metal → `{ remaining, unit, priceKey }`; fund_lot → `{ remaining, fundCode }`)
  - `positionValueOn(p: PositionForValuation, date: string, quotes: Quote[]): { value: number; priceDate: string | null; stale: boolean }` — metal: `floor(convertQty(remaining, unit, quote.unit) × buyPrice)`; fund: `floor(remaining × buyPrice)`; không có giá → `value = cost`, `priceDate = null`, `stale = true`.

- [ ] **Step 1: Viết test**

```ts
const quotes = [{ priceKey:'SJC_BAR', onDate:'2026-11-20', unit:'luong', buyPrice:150_000_000 }];
expect(positionValueOn({ assetType:'metal', remaining:2, unit:'chi', priceKey:'SJC_BAR', cost:28e6 }, '2026-11-21', quotes))
  .toEqual({ value: 30_000_000, priceDate:'2026-11-20', stale:false });
expect(positionValueOn({ assetType:'metal', remaining:2, unit:'chi', priceKey:'SJC_BAR', cost:28e6 }, '2026-11-28', quotes).stale).toBe(true);
expect(positionValueOn({ assetType:'metal', remaining:2, unit:'chi', priceKey:'NONE', cost:28e6 }, '2026-11-28', quotes))
  .toEqual({ value: 28e6, priceDate: null, stale: true });
test('upsert_manual_price replaces same key/date/source');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat: manual prices and current valuation`

---

### Task 12: Đăng nhập, 2FA, tự đăng xuất, nhật ký đăng nhập

**Files:**
- Create: `src/lib/supabase.ts`, `src/lib/api.ts`, `src/features/auth/LoginPage.tsx`, `src/features/auth/MfaEnrollPage.tsx`, `src/features/auth/MfaVerifyPage.tsx`, `src/features/auth/RequireAal2.tsx`, `src/features/auth/useIdleLogout.ts`, `src/app/routes.tsx`, `src/app/Layout.tsx`
- Test: `src/features/auth/useIdleLogout.test.ts`, `src/features/auth/RequireAal2.test.tsx`

**Interfaces:**
- Consumes: mọi RPC ở Task 2–11.
- Produces:
  - `supabase` client từ `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
  - `api.ts`: một hàm typed cho mỗi RPC (vd `api.sellPosition(args): Promise<string>`), chuyển `numeric` string → number bằng `toNum`; lỗi Postgres → `Error` với message tiếng Việt qua bảng dịch `ERROR_VI` (vd `'cannot sell more than remaining'` → `'Không được bán vượt số còn lại'`).
  - `useIdleLogout(timeoutMs = 30 * 60 * 1000)` — reset theo `pointerdown`, `keydown`, `visibilitychange`; hết giờ gọi `supabase.auth.signOut()`.
  - `<RequireAal2>` — chưa đăng nhập → `/login`; aal1 có factor → `/mfa`; aal1 chưa có factor → `/mfa/enroll`.
  - Đăng nhập thành công qua 2FA → insert `login_events` (user_agent).
  - Layout có điều hướng dưới (mobile) / bên trái (desktop): Tài sản, Thêm, Thu/Chi, Danh bạ QR, Khác (danh mục, bảng lãi, giá, import/export, nhật ký đăng nhập).

- [ ] **Step 1: Viết test**

```ts
test('signs out after 30 minutes idle', /* vi.useFakeTimers; advance 30min; expect signOut called */);
test('activity resets idle timer', /* advance 29min, pointerdown, advance 29min → not called */);
test('RequireAal2 redirects aal1 session with factor to /mfa');
test('RequireAal2 renders children for aal2');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat(ui): login with totp 2fa, idle logout, login log`

---

### Task 13: Màn hình danh mục, bảng lãi suất, giá nhập tay, nhật ký đăng nhập

**Files:**
- Create: `src/features/catalogs/CatalogsPage.tsx`, `src/features/cd/RateTablesPage.tsx`, `src/features/prices/ManualPricesPage.tsx`, `src/features/auth/LoginEventsPage.tsx`, `src/components/CatalogSelect.tsx`
- Test: `src/features/cd/RateTablesPage.test.tsx`, `src/components/CatalogSelect.test.tsx`

**Interfaces:**
- Consumes: `validateRateRows` (Task 5), `api` (Task 12).
- Produces: `<CatalogSelect kind="person|purpose|platform|institution" value onChange allowCreate />` — chọn từ danh sách, gõ tên mới → tạo ngay. Dùng ở mọi form sau.

- [ ] **Step 1: Viết test**

```ts
test('rate table editor shows overlap error and disables save');
test('CatalogSelect creates a new item when typed name does not exist');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat(ui): catalogs, rate tables, manual prices, login log`

---

### Task 14: Form nhập tài sản + hộp thoại thao tác

**Files:**
- Create: `src/features/assets/schemas.ts`, `src/features/assets/NewAssetPage.tsx`, `src/features/assets/forms/SavingsForm.tsx`, `CdForm.tsx`, `MetalForm.tsx`, `FundBuyForm.tsx`, `src/features/assets/actions/SellDialog.tsx`, `SplitDialog.tsx`, `CorrectDialog.tsx`, `RolloverDialog.tsx`, `FundSellDialog.tsx`, `FundTransferDialog.tsx`, `src/features/funds/SubAccountsPage.tsx`
- Test: `src/features/assets/schemas.test.ts`, `src/features/assets/actions/SplitDialog.test.tsx`

**Interfaces:**
- Consumes: `api`, `CatalogSelect`, `parseVnd`, `parseQuantity`, `expectedAtMaturity`.
- Produces: zod `savingsSchema`, `cdSchema`, `metalSchema`, `fundBuySchema`, `splitSchema(remaining: number)`. Form chỉ hiện trường của loại đã chọn; hiển thị số tiền kỳ vọng khi đáo hạn tính trực tiếp. Mỗi hộp thoại khoá nút gửi khi đang gửi (chống bấm 2 lần ở giao diện, ngoài khoá ở DB).

- [ ] **Step 1: Viết test**

```ts
expect(savingsSchema.safeParse({ ...valid, maturityOn: '2025-12-31', openedOn: '2026-01-01' }).success).toBe(false);
expect(savingsSchema.safeParse({ ...valid, interestMode: 'prepaid_spent', prepaidInterest: undefined }).success).toBe(false);
expect(splitSchema(100e6).safeParse({ parts: [{ quantity: 60e6 }, { quantity: 30e6 }] }).success).toBe(false);
test('SplitDialog shows remaining difference and disables submit until sums match');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat(ui): asset entry forms and lifecycle dialogs`

---

### Task 15: Danh sách, tìm kiếm, chi tiết, che trường nhạy cảm, xuất CSV

**Files:**
- Create: `src/features/assets/AssetsPage.tsx`, `src/features/assets/AssetDetailPage.tsx`, `src/features/assets/filters.ts`, `src/components/MaskedField.tsx`, `src/domain/search.ts`, `src/domain/csvExport.ts`
- Test: `src/domain/search.test.ts`, `src/domain/csvExport.test.ts`, `src/components/MaskedField.test.tsx`

**Interfaces:**
- Consumes: `positionValueOn`, `savingsStatusLabel`, `api`.
- Produces:
  - `normalizeVi(s: string): string` (bỏ dấu, lowercase, `đ`→`d`); `matchesSearch(row: Record<string, unknown>, q: string): boolean` — đúng khi **mọi từ** của `q` (sau `normalizeVi`, tách theo khoảng trắng) đều xuất hiện trong chuỗi gộp đã chuẩn hoá của các trường: code, account_no, contract_no, platform_txn_ref, note, tên chủ sở hữu/người quản lý/mục đích/nơi mua, fund_code, product.
  - `type AssetFilter = { assetTypes?; legalOwnerIds?; realOwnerIds?; managerIds?; purposeIds?; platformIds?; subAccountIds?; status?: 'open'|'closed'|'all' }`; `applyFilter(rows, f)`.
  - `toCsv(rows: Record<string, unknown>[], columns: { key: string; header: string }[]): string` — bắt đầu bằng BOM `\uFEFF`, escape `"`/`,`/xuống dòng theo RFC 4180.
  - `<MaskedField value />` hiển thị `****` + 4 ký tự cuối, bấm để hiện.
  - Trang chi tiết: chuỗi nguồn gốc (cha → con), log giao dịch, giá trị hiện tại + ngày giá + nhãn "giá cũ", các nút thao tác (Task 14). Xuất CSV: theo bộ lọc hiện tại, có hộp xác nhận "File này nằm ngoài vùng bảo vệ của app".

- [ ] **Step 1: Viết test**

```ts
expect(matchesSearch({ note: 'Tiết kiệm cho Đức' }, 'tiet kiem duc')).toBe(true);
expect(matchesSearch({ note: 'Tiết kiệm cho Đức' }, 'vang')).toBe(false);
expect(toCsv([{ a: 'x,"y"' }], [{ key: 'a', header: 'A' }])).toBe('\uFEFFA\r\n"x,""y"""\r\n');
test('MaskedField shows ****7890 then full value after click');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat(ui): asset list, search, detail, masking, csv export`

---

### Task 16: Import CSV lịch sử (từ 2016) + giá lịch sử

**Files:**
- Create: `src/domain/csvImport.ts`, `src/features/import/ImportPage.tsx`, `public/templates/savings.csv`, `cd.csv`, `metal.csv`, `fund_ops.csv`, `prices.csv`
- Test: `src/domain/csvImport.test.ts`

**Interfaces:**
- Consumes: `parseVnd`, `parseQuantity`, `api` (create_*, sell_position, rollover không import — chuỗi tái tục nhập thành các dòng riêng với `parent_import_key`), `fund_buy`, `fund_sell`, `upsert_manual_price`.
- Produces:
  - Mẫu cột (ngày dạng `DD/MM/YYYY` hoặc `YYYY-MM-DD`; tên danh mục bằng chữ):
    - `savings.csv`: `import_key, opened_on, account_no, platform, bank, has_paper_book, term_months, maturity_on, annual_rate_pct, principal, interest_mode, prepaid_interest, legal_owner, real_owner, manager, purpose, platform_txn_ref, note, parent_import_key, closed_on, proceeds`
    - `cd.csv`: tương tự + `contract_no, issuer, rate_table_name`
    - `metal.csv`: `import_key, opened_on, metal, product, guarantor, unit, quantity, unit_price, total, price_key, platform, …owners…, sold_on, sold_quantity, proceeds`
    - `fund_ops.csv`: `op (buy|sell), date, sub_account, fund_code, units, unit_price, total, proceeds, fee, platform_txn_ref`
    - `prices.csv`: `price_key, date, unit, buy_price, sell_price`
  - `type ImportOp = { line: number; date: string; kind: string; payload: unknown }`
  - `parseImport(type: 'savings'|'cd'|'metal'|'fund_ops'|'prices', csv: string, catalogs: CatalogIndex): { ops: ImportOp[]; errors: { line: number; message: string }[]; unknownNames: { kind: string; name: string }[] }`
  - `orderOps(ops: ImportOp[]): ImportOp[]` — theo ngày, cùng ngày giữ thứ tự file; bán/đóng sau mua.
  - Trang import: chọn loại → tải file → xem trước lỗi theo dòng + tên danh mục chưa có (nút "tạo các mục còn thiếu") → chạy tuần tự, dừng ở dòng lỗi đầu tiên và báo đã nhập tới dòng nào.

- [ ] **Step 1: Viết test**

```ts
test('parses VN number formats: "100.000.000" and annual_rate_pct "6,5" → 0.065');
test('reports unknown purpose name with line number');
test('row with closed_on and proceeds yields create then sell ops');
test('fund_ops are ordered by date so FIFO sees buys before sells');
test('missing required column produces a single header error');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat: csv import for historical assets and prices`

---

### Task 17: Màn hình Thu/Chi dự kiến + Danh bạ QR

**Files:**
- Create: `src/features/cashflows/PlannedCashflowsPage.tsx`, `src/features/cashflows/PlannedCashflowForm.tsx`, `src/features/bank/BankAccountsPage.tsx`, `src/features/bank/QrCard.tsx`
- Test: `src/features/bank/QrCard.test.tsx`, `src/features/cashflows/PlannedCashflowForm.test.tsx`

**Interfaces:**
- Consumes: `buildVietQrPayload`, `BANKS`, `matchesSearch`, `api`.
- Produces: `<QrCard account amount? message? />` — vẽ QR bằng `qrcode` (canvas), nút "Sao chép số TK", nút "Lưu ảnh QR", nhập số tiền/nội dung tuỳ chọn. Danh sách thu/chi: lọc theo hướng, trạng thái, mục đích, người; đánh dấu đã nhận/đã chi; tạo lặp hằng tháng.

- [ ] **Step 1: Viết test**

```ts
test('QrCard renders a canvas whose payload contains the account number');
test('copy button writes account number to clipboard');
test('incoming form requires payer and receiver; outgoing requires executor');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** `feat(ui): planned cashflows and bank qr directory`

---

### Task 18: Job hằng ngày: heartbeat, sao lưu Drive, bản sao Google Sheet

**Files:**
- Create: `jobs/daily.ts`, `jobs/lib/supabaseAdmin.ts`, `jobs/lib/google.ts`, `jobs/backup.ts`, `jobs/mirrorSheet.ts`, `jobs/google-auth-setup.ts`, `.github/workflows/daily.yml`
- Test: `jobs/backup.test.ts`, `jobs/mirrorSheet.test.ts`

**Interfaces:**
- Consumes: `positionValueOn`, `todayVN` (domain dùng chung).
- Produces:
  - Google: OAuth client loại Desktop, scope **chỉ** `https://www.googleapis.com/auth/drive.file`; app ở trạng thái "In production" (tránh refresh token hết hạn sau 7 ngày). `google-auth-setup.ts` chạy 1 lần trên máy để lấy refresh token. Job tự tạo thư mục sao lưu và file Sheet ở lần chạy đầu và in ra ID.
  - Secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `DRIVE_FOLDER_ID`, `SHEET_ID`.
  - `daily.ts`: (1) insert `job_runs` (heartbeat, giữ Supabase không bị dừng); (2) `backup()` → `backup-YYYY-MM-DD.json.gz` (mọi bảng) lên Drive; (3) `mirrorSheet()` → mỗi bảng một tab + tab `Gia tri hien tai` (mỗi entry mở: mã, loại, chủ sở hữu, mục đích, giá trị, ngày giá, giá cũ?). Bước nào lỗi → ghi `job_runs.ok=false` rồi `process.exit(1)` (GitHub gửi email khi workflow lỗi).
  - `selectBackupsToDelete(files: { id: string; name: string }[], keep = 30): string[]` — giữ 30 bản mới nhất theo ngày trong tên.
  - `tableToSheetValues(rows: Record<string, unknown>[]): (string | number)[][]` — hàng đầu là header.
  - `daily.yml`: `cron: '0 1 * * *'` (08:00 giờ VN) + `workflow_dispatch`.

- [ ] **Step 1: Viết test**

```ts
const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10); // 2026-01-01 … 2026-02-01
expect(selectBackupsToDelete(Array.from({length:32},(_,i)=>({id:String(i), name:`backup-${day(i)}.json.gz`})).reverse()))
  .toEqual(['1','0']);
expect(tableToSheetValues([{ a: 1, b: 'x' }])).toEqual([['a','b'],[1,'x']]);
test('daily exits with code 1 and records job_runs.ok=false when supabase is unreachable');
```

- [ ] **Step 2–5:** FAIL → implement → PASS.
- [ ] **Step 6: Kiểm chứng thật:** chạy `workflow_dispatch` một lần; thấy file sao lưu trong Drive, Sheet có dữ liệu, `job_runs` có dòng mới.
- [ ] **Step 7: Commit** `feat(jobs): daily heartbeat, drive backup, sheet mirror`

---

### Task 19: Triển khai, PWA, runbook

**Files:**
- Modify: `vite.config.ts` (vite-plugin-pwa: manifest tên "Tài chính cá nhân", icon 192/512, `display: standalone`)
- Create: `public/icons/*`, `docs/runbook.md`, `docs/setup.md`

**Interfaces:**
- Consumes: toàn bộ.
- Produces: `docs/setup.md` (từng bước: Supabase — áp migration bằng `supabase db push`, **tắt đăng ký mới**, bật MFA TOTP, tạo đúng 1 user; Cloudflare Pages — build `npm run build`, output `dist`, env `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; GitHub Secrets; Google OAuth). `docs/runbook.md`: khôi phục cho từng kịch bản ở spec mục 5 (Cloudflare, GitHub, Supabase bị dừng/ngừng, mất nguồn giá) gồm lệnh nạp bản sao lưu vào Postgres mới.

- [ ] **Step 1:** `npm run build` → thành công, có `manifest.webmanifest` và service worker trong `dist`.
- [ ] **Step 2:** Deploy; trên điện thoại: mở link, "Thêm vào màn hình chính", đăng nhập + 2FA, tạo 1 sổ tiết kiệm, bán một phần, thấy trong danh sách.
- [ ] **Step 3:** Mở link ở trình duyệt ẩn danh khi chưa đăng nhập → không thấy dữ liệu; gọi REST Supabase bằng anon key không có phiên → 0 dòng.
- [ ] **Step 4:** Quét một mã QR trong danh bạ bằng app ngân hàng thật → hiện đúng người nhận (và số tiền nếu có).
- [ ] **Step 5:** Đối chiếu `cdValueOn` với 1–2 CCTG thật trong app ngân hàng; lệch thì ghi lại và sửa công thức trước khi coi Đợt 1 là xong.
- [ ] **Step 6: Commit** `chore: pwa manifest, deployment and recovery docs`
