# Cấu trúc database (schema)

> Nguồn gốc: các file trong [`supabase/migrations/`](../supabase/migrations) (0001 → 0013). Khi thêm migration mới, cập nhật file này.
> Database: Supabase Postgres, project `dhixfzmgazetugocqmzu` (Tokyo).
>
> **Ký hiệu:** **PK** = khoá chính · **FK** = khoá ngoại (trỏ sang bảng khác) · **UQ** = không được trùng · *(bắt buộc)* = `not null`

---

## 1. Sơ đồ quan hệ

```mermaid
erDiagram
    catalog_items ||--o{ positions : "chủ sở hữu / người quản lý / mục đích / nền tảng"
    positions ||--o{ transactions : "lịch sử giao dịch"
    positions ||--o{ positions : "parent_id (tách / tái tục)"
    positions ||--o| savings_details : "nếu là tiết kiệm (TK)"
    positions ||--o| cd_details : "nếu là CCTG (CD)"
    positions ||--o| metal_details : "nếu là vàng/bạc (KL)"
    positions ||--o| fund_details : "nếu là lô quỹ (CQ)"
    positions ||--o{ subbook_contributions : "sổ phụ ← sổ nguồn"
    rate_tables ||--|{ rate_table_rows : "các bậc lãi"
    rate_tables ||--o{ cd_details : "CCTG dùng bảng lãi"
    fund_sub_accounts ||--o{ fund_details : "tiểu khoản chứa lô"
    catalog_items ||--o{ fund_sub_accounts : "nền tảng / chủ sở hữu"
    transactions ||--o{ lot_consumptions : "lệnh bán quỹ ăn vào lô nào"
    positions ||--o{ lot_consumptions : "lô bị trừ"
    transactions ||--o| transactions : "related_txn_id (cặp ra/vào)"
    catalog_items ||--o{ planned_cashflows : "người trả / nhận / mục đích"
    prices }o..o{ metal_details : "price_key (không phải FK)"
    prices }o..o{ fund_details : "price_key = fund_code (không phải FK)"
```

**Đọc sơ đồ:**
- `positions` là trung tâm. Mỗi tài sản (mỗi sổ, mỗi lô vàng, mỗi lô quỹ) là **một dòng** ở đây, kèm **đúng một** dòng chi tiết ở bảng `*_details` theo loại.
- `transactions` ghi mọi biến động (mua, bán, tách, sửa, tái tục). **Chỉ được thêm, không sửa/xoá** (trigger chặn).
- `catalog_items` là danh mục dùng chung: người, mục đích, nền tảng, tổ chức (ngân hàng, quỹ...).
- `prices` nối với tài sản qua **mã giá** (`price_key`), không phải khoá ngoại: vàng dùng `metal_details.price_key` (vd `SJC`), quỹ dùng `fund_details.fund_code` (vd `VESAF`).

---

## 2. Quy tắc chung cho mọi bảng

| Quy tắc | Ý nghĩa |
|---|---|
| Cột `owner_id uuid` *(bắt buộc)*, mặc định = người đang đăng nhập | Mỗi dòng thuộc về một người dùng |
| RLS `owner_aal2` | Chỉ đọc/ghi được dòng của chính mình **và** phải đăng nhập 2FA (`aal2`) |
| `anon` (chưa đăng nhập) bị thu hồi mọi quyền | Người lạ không đọc được gì |
| Tiền VND: `numeric(18,0)` | Số nguyên đồng, không có lẻ |
| Số lượng: `numeric(18,6)` | Tối đa 6 chữ số thập phân (vd 103.140000 CCQ) |
| Lãi suất: `numeric(7,5)` | Dạng thập phân: `0.046` = 4.6%/năm |
| Ngày: `date` | Theo giờ Việt Nam |

---

## 3. Chi tiết từng bảng

### 3.1 `catalog_items`: danh mục dùng chung
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| kind | text | `person` · `purpose` · `platform` · `institution` | Loại mục |
| name | text | *(bắt buộc)*; **UQ** (owner_id, kind, name) | Tên hiển thị |
| is_test | boolean | mặc định `false` | `true` → mọi tài sản dùng mục này là **dữ liệu test**, bị ẩn khỏi báo cáo |

### 3.2 `positions`: mỗi tài sản một dòng (trung tâm)
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| code | text | **UQ** (owner_id, code) | Mã hiển thị: `TK-0001`, `CD-0001`, `KL-0001`, `CQ-0001` |
| asset_type | text | `savings` · `cd` · `metal` · `fund_lot` | Loại tài sản → quyết định bảng chi tiết |
| status | text | `open` · `closed` (mặc định `open`) | |
| parent_id | uuid | **FK** → positions.id | Tài sản gốc (khi tách, sửa, tái tục) |
| opened_on | date | *(bắt buộc)* | Ngày mở / mua |
| closed_on | date | | Ngày đóng |
| close_reason | text | `sold` · `split` · `corrected` · `rolled_over` · `transferred` | Lý do đóng |
| legal_owner_id | uuid | **FK** → catalog_items | Chủ sở hữu đứng tên |
| real_owner_id | uuid | **FK** → catalog_items | Chủ sở hữu thực |
| manager_id | uuid | **FK** → catalog_items | Người quản lý |
| purpose_id | uuid | **FK** → catalog_items | Mục đích |
| platform_id | uuid | **FK** → catalog_items | Nền tảng (vd F-market) |
| platform_txn_ref | text | | Mã giao dịch trên nền tảng |
| note | text | | Ghi chú |
| amount | numeric(18,6) | *(bắt buộc)* | Số ban đầu: tiền gốc VND (TK/CD) hoặc số lượng (KL/CQ) |
| remaining | numeric(18,6) | *(bắt buộc)* | Số còn lại sau khi bán/rút một phần |
| cost | numeric(18,0) | mặc định 0 | Giá vốn còn lại (VND) |
| created_at | timestamptz | mặc định now() | |

### 3.3 `transactions`: lịch sử giao dịch (chỉ thêm, không sửa/xoá)
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| position_id | uuid | **FK** → positions *(bắt buộc)* | Tài sản liên quan |
| kind | text | `buy` · `sell` · `split_out` · `split_in` · `correct` · `rollover_out` · `rollover_in` · `transfer_out` · `transfer_in` · `interest_prepaid` | Loại giao dịch |
| occurred_on | date | *(bắt buộc)* | Ngày giao dịch |
| quantity | numeric(18,6) | *(bắt buộc)* | Số lượng / tiền gốc thay đổi |
| cash | numeric(18,0) | *(bắt buộc)* | Dòng tiền: **+ tiền vào, − tiền ra** |
| fee | numeric(18,0) | mặc định 0 | Phí |
| cost_basis | numeric(18,0) | | Giá vốn của phần đã bán (để tính lãi/lỗ) |
| is_internal | boolean | mặc định false | Giao dịch nội bộ (chuyển giữa tài sản của mình, không phải tiền thật ra/vào) |
| related_txn_id | uuid | **FK** → transactions | Giao dịch đối ứng (vd `split_out` ↔ `split_in`) |
| note | text | | |
| created_at | timestamptz | mặc định now() | |

### 3.4 `savings_details`: chi tiết tiết kiệm (TK)
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| position_id | uuid | **PK**, **FK** → positions | 1–1 với positions |
| owner_id | uuid | *(bắt buộc)* | |
| account_no | text | | Số tài khoản / số sổ (không bắt buộc) |
| bank_id | uuid | **FK** → catalog_items (institution) | Ngân hàng |
| has_paper_book | boolean | mặc định false | Có sổ giấy |
| term_months | int | > 0 | Kỳ hạn (tháng) |
| maturity_on | date | *(bắt buộc)*, sau ngày mở | Ngày đáo hạn |
| annual_rate | numeric(7,5) | ≥ 0 | Lãi suất năm |
| interest_mode | text | `postpaid` · `prepaid_spent` · `prepaid_subbook` | Lãi cuối kỳ / lãi trả trước tiêu luôn / lãi trả trước gửi sổ phụ |
| prepaid_interest | numeric(18,0) | bắt buộc nếu lãi trả trước | Tiền lãi nhận trước |

### 3.5 `subbook_contributions`: sổ phụ được gửi từ lãi của sổ nào
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| subbook_id | uuid | **PK** (cùng source_id), **FK** → positions | Sổ phụ |
| source_id | uuid | **PK**, **FK** → positions | Sổ nguồn (lãi trả trước) |
| owner_id | uuid | *(bắt buộc)* | |
| amount | numeric(18,0) | > 0 | Số tiền sổ nguồn góp vào |

### 3.6 `rate_tables` + `rate_table_rows`: bảng lãi CCTG
**rate_tables**
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| name | text | *(bắt buộc)* | Tên bảng lãi |

**rate_table_rows**
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| table_id | uuid | **FK** → rate_tables (xoá bảng thì xoá dòng) | |
| unit | text | `day` · `month` | Đơn vị thời gian giữ |
| from_n / to_n | int | 0 ≤ from_n ≤ to_n; không chồng lấn | Khoảng thời gian giữ |
| annual_rate | numeric(7,5) | ≥ 0 | Lãi suất áp dụng khi rút trong khoảng này |

### 3.7 `cd_details`: chi tiết CCTG (CD)
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| position_id | uuid | **PK**, **FK** → positions | 1–1 |
| owner_id | uuid | *(bắt buộc)* | |
| contract_no | text | | Số hợp đồng (không bắt buộc) |
| issuer_id | uuid | **FK** → catalog_items | Tổ chức phát hành |
| maturity_on | date | *(bắt buộc)* | Ngày đáo hạn |
| rate_table_id | uuid | **FK** → rate_tables *(bắt buộc)* | Bảng lãi theo thời gian giữ |
| expected_at_maturity | numeric(18,0) | | Số tiền dự kiến nhận khi đáo hạn |

### 3.8 `metal_details`: chi tiết vàng/bạc (KL)
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| position_id | uuid | **PK**, **FK** → positions | 1–1 |
| owner_id | uuid | *(bắt buộc)* | |
| metal | text | `gold` · `silver` | |
| product | text | | Tên sản phẩm (vd "Vàng miếng SJC") |
| guarantor_id | uuid | **FK** → catalog_items | Đơn vị bảo chứng |
| unit | text | `chi` · `luong` · `gram` · `kg` | Đơn vị số lượng |
| unit_price | numeric(18,0) | | Giá mua mỗi đơn vị |
| price_key | text | *(bắt buộc)* | Mã giá để tra bảng `prices` (vd `SJC`) |

### 3.9 `fund_sub_accounts`: tiểu khoản quỹ
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| platform_id | uuid | **FK** → catalog_items | Nền tảng |
| name | text | *(bắt buộc)* | Tên tiểu khoản |
| legal_owner_id / real_owner_id / manager_id / purpose_id | uuid | **FK** → catalog_items | Các lô quỹ trong tiểu khoản **lấy theo** các trường này |
| note | text | | |

### 3.10 `fund_details`: chi tiết lô quỹ (CQ)
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| position_id | uuid | **PK**, **FK** → positions | 1–1 |
| owner_id | uuid | *(bắt buộc)* | |
| sub_account_id | uuid | **FK** → fund_sub_accounts *(bắt buộc)* | Lô thuộc tiểu khoản nào |
| fund_code | text | *(bắt buộc)* | Mã quỹ (vd `VESAF`), cũng là mã giá trong `prices` |
| issuer_id | uuid | **FK** → catalog_items | Công ty quản lý quỹ |
| unit_price | numeric(18,4) | | Giá mua mỗi CCQ |

### 3.11 `lot_consumptions`: lệnh bán quỹ trừ vào lô nào (FIFO)
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| txn_id | uuid | **FK** → transactions *(bắt buộc)* | Giao dịch bán |
| position_id | uuid | **FK** → positions *(bắt buộc)* | Lô bị trừ |
| units | numeric(18,6) | *(bắt buộc)* | Số CCQ trừ từ lô này |
| cost | numeric(18,0) | *(bắt buộc)* | Giá vốn tương ứng |

### 3.12 `prices` + view `latest_prices`: lịch sử giá
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| price_key | text | không rỗng | `SJC`, `VESAF`, `DCBF`... |
| on_date | date | *(bắt buộc)* | Ngày của giá |
| unit | text | `luong` · `chi` · `gram` · `kg` · `unit` | `unit` = 1 CCQ |
| buy_price | numeric(18,4) | > 0 | Giá mua vào (vàng) / NAV (quỹ) |
| sell_price | numeric(18,4) | > 0 hoặc trống | Giá bán ra (vàng) |
| source | text | mặc định `manual` | Nguồn giá |
| | | **UQ** (owner_id, price_key, on_date, source) | Mỗi mã, mỗi ngày, mỗi nguồn một giá |

`latest_prices` (view): giá **mới nhất** của mỗi `price_key`. App dùng view này để tính giá trị hiện tại.

### 3.13 `planned_cashflows`: dòng tiền dự kiến
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| direction | text | `in` · `out` | Tiền vào / ra |
| due_on | date | *(bắt buộc)* | Ngày dự kiến |
| amount | numeric(18,0) | *(bắt buộc)* | Số tiền dự kiến |
| purpose_id / payer_id / receiver_id / executor_id | uuid | **FK** → catalog_items | Mục đích / người trả / người nhận / người thực hiện |
| status | text | `pending` · `done` · `cancelled` | |
| actual_on / actual_amount | date / numeric(18,0) | | Ngày và số tiền thực tế khi hoàn thành |
| series_id | uuid | | Nhóm các khoản lặp hằng tháng |
| note | text | | |

### 3.14 `bank_accounts`: danh bạ QR
| Cột | Kiểu | Khoá / ràng buộc | Ý nghĩa |
|---|---|---|---|
| id | uuid | **PK** | |
| owner_id | uuid | *(bắt buộc)* | |
| nickname | text | *(bắt buộc)* | Tên gợi nhớ |
| bank_bin | text | đúng 6 chữ số | Mã ngân hàng theo VietQR |
| holder_name | text | | Tên chủ tài khoản |
| account_no | text | chỉ chữ số | Số tài khoản |
| note | text | | |

### 3.15 Bảng hệ thống
| Bảng | Cột | Ý nghĩa |
|---|---|---|
| `login_events` | id **PK**, owner_id, at (timestamptz), user_agent | Nhật ký đăng nhập |
| `job_runs` | id **PK**, owner_id, job, at, ok (boolean), detail | Nhật ký job sao lưu hằng ngày |

---

## 4. Cách tính giá trị (app tính, database không lưu)

| Loại | Giá trị hiện tại |
|---|---|
| Tiết kiệm (TK) | `remaining × annual_rate × số ngày / 365`, cộng gốc (làm tròn xuống) |
| CCTG (CD) | Như trên, lãi suất lấy từ `rate_table_rows` theo **số tháng đã giữ** |
| Vàng/bạc (KL) | `remaining × giá mua vào mới nhất` (`latest_prices`). Giá quá 3 ngày → cảnh báo cũ |
| Quỹ (CQ) | `remaining × NAV mới nhất`. Quá 8 ngày → cảnh báo cũ |

---

## 5. Hàm ghi dữ liệu (RPC): app luôn ghi qua các hàm này

Mỗi hàm chạy trong **một giao dịch**: hoặc ghi đủ cả `positions` + `*_details` + `transactions`, hoặc không ghi gì.

| Hàm | Làm gì |
|---|---|
| `create_savings` / `create_cd` / `create_metal` | Tạo tài sản mới + dòng chi tiết + giao dịch `buy` |
| `save_rate_table` | Tạo / sửa bảng lãi CCTG (kiểm tra không chồng lấn) |
| `sell_position` | Bán / rút một phần hoặc toàn bộ |
| `split_position` | Tách một tài sản thành nhiều phần |
| `correct_position` | Sửa thông tin: đóng dòng cũ (`corrected`), tạo dòng mới, ghi giao dịch `correct` |
| `rollover_savings` | Tái tục sổ tiết kiệm |
| `fund_buy` / `fund_sell` / `fund_transfer` | Mua, bán (FIFO), chuyển CCQ giữa tiểu khoản |
| `update_fund_sub_account` | Sửa tiểu khoản và cập nhật luôn các lô trong đó |
| `create_planned_cashflow` / `complete_planned_cashflow` / `cancel_planned_cashflow` | Dòng tiền dự kiến |
| `upsert_manual_price` | Thêm / sửa giá nhập tay |
| `next_position_code` | Sinh mã `TK-0001`... |

> ⚠️ Tài khoản đăng nhập hiện vẫn ghi thẳng được vào bảng (trừ `transactions`), bỏ qua các hàm trên. Xem mục C "Chặn ghi thẳng vào database" trong [CHECKLIST.md](CHECKLIST.md).
