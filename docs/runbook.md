# Runbook khôi phục

Nguồn dữ liệu gốc duy nhất là Postgres ở Supabase. Bản sao lưu hằng ngày nằm ở Google Drive (`backup-YYYY-MM-DD.json.gz`, giữ 30 bản), bản sao đọc được nằm ở Google Sheet. Mỗi kịch bản dưới đây cho biết dấu hiệu và cách xử lý.

Nhắc lại: `SUPABASE_SERVICE_ROLE_KEY` là khoá bí mật, chỉ gõ vào terminal cá nhân hoặc GitHub Secrets, không bao giờ vào Cloudflare/giao diện.

## 1. Cloudflare Pages ngừng

Dấu hiệu: link app không mở được; dữ liệu vẫn an toàn vì giao diện không chứa dữ liệu.

1. Trên máy: `npm ci`, rồi `VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... npm run build` (PowerShell: đặt `$env:...` trước).
2. Đưa thư mục `dist` lên một nơi lưu file tĩnh khác: Netlify (kéo thả `dist`), Vercel, hoặc GitHub Pages.
3. Phải có chuyển hướng SPA về `index.html`: Netlify cần file `_redirects` với dòng `/* /index.html 200`; Vercel cần `vercel.json` với rewrite `/(.*)` về `/index.html`; GitHub Pages cần sao `index.html` thành `404.html`.
4. Supabase, Authentication, URL Configuration: đổi Site URL (và Redirect URLs) sang địa chỉ mới.
5. Trên điện thoại gỡ biểu tượng cũ, mở link mới, "Thêm vào màn hình chính".

## 2. GitHub Actions ngừng

Dấu hiệu: không có email nhưng cũng không có dòng `heartbeat` mới trong `job_runs` (xem ở app hoặc Sheet); hoặc workflow bị khoá.

1. Chạy job thủ công trên máy cá nhân, cùng mã nguồn:
   ```
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... GOOGLE_REFRESH_TOKEN=... DRIVE_FOLDER_ID=... SHEET_ID=... npm run job:daily
   ```
2. Để chạy lại theo lịch: dùng Task Scheduler / cron trên một máy luôn bật, hoặc pg_cron + Edge Function của Supabase, hoặc Google Apps Script gọi cùng logic. (Đợt 2: lấy giá tự động cũng nằm trong job này.)
3. Trong lúc chờ: nhập giá vàng/bạc/NAV tay trong app (đánh dấu nguồn "thủ công"); sao lưu tay bằng cách chạy lệnh ở bước 1 mỗi tuần.
4. Nếu refresh token Google bị thu hồi: chạy lại `npm run job:google-auth` và cập nhật secret `GOOGLE_REFRESH_TOKEN`.

## 3. Supabase bị dừng hoặc ngừng

### 3a. Project bị tạm dừng (free tier không hoạt động 7 ngày)

Vào dashboard, bấm **Restore project**. Dữ liệu còn nguyên. Job hằng ngày (heartbeat) thường tránh được việc này; nếu hay bị dừng, kiểm tra workflow `daily` có đang chạy không.

### 3b. Mất project, hoặc cần chuyển nhà: khôi phục từ bản sao lưu

Chuẩn bị:
1. Tải bản mới nhất `backup-YYYY-MM-DD.json.gz` từ thư mục Drive (đăng nhập tài khoản Google 2FA của bạn). Để bản này an toàn: nó chứa số tài khoản dạng rõ.
2. Tạo project Supabase mới (gói Free). Cập nhật `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` ở Cloudflare và `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` ở GitHub Secrets.

Các bước (thứ tự quan trọng):
1. **Áp migration trước** để có đủ bảng, trigger, RLS:
   ```
   supabase link --project-ref <PROJECT_REF_MOI>
   supabase db push
   ```
2. Tắt đăng ký mới, bật TOTP, tạo **đúng 1 người dùng** (xem `docs/setup.md` mục 1). Người dùng này có `id` mới; công cụ khôi phục tự ghi lại `owner_id` của mọi dòng theo id mới.
3. Nạp dữ liệu:
   ```
   SUPABASE_URL=https://<ref-moi>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<service-role-moi> npm run job:restore -- ./backup-YYYY-MM-DD.json.gz
   ```
   (PowerShell: `$env:SUPABASE_URL='...'; $env:SUPABASE_SERVICE_ROLE_KEY='...'; npm run job:restore -- .\backup-YYYY-MM-DD.json.gz`.)
   - Thứ tự nạp theo khoá ngoại: `catalog_items`, `positions` (cha trước con theo `parent_id`), `transactions` (theo `related_txn_id`), `login_events`, `job_runs`, `savings_details`, `subbook_contributions`, `rate_tables`, `rate_table_rows`, `cd_details`, `metal_details`, `fund_sub_accounts`, `fund_details`, `lot_consumptions`, `planned_cashflows`, `bank_accounts`, `prices`. Nạp theo lô 500 dòng.
   - Công cụ **từ chối chạy** nếu DB đích đã có dữ liệu ở bất kỳ bảng nào (trừ `job_runs`, `login_events`), trừ khi thêm `--force` (khi đó bỏ qua dòng đã có (ON CONFLICT DO NOTHING); dùng để chạy lại tiếp tục sau khi lỗi giữa chừng).
   - Công cụ không in nội dung dòng dữ liệu, chỉ in tên bảng và số dòng.
   - Trigger chặn sửa/xoá `transactions` (append-only) **không cản** việc nạp, vì nạp chỉ là INSERT. Đừng dùng `TRUNCATE`/`DELETE` trên `transactions`; nếu phải làm lại từ đầu, hãy tạo project mới hoặc chạy `supabase db reset` trên bản thử, không gỡ trigger trên bản thật.
4. Kiểm tra: số dòng mỗi bảng khớp log của lần chạy `job_runs` ở bản sao lưu; đăng nhập app (đăng ký lại TOTP), mở Dashboard, đối chiếu vài sổ với Google Sheet.
5. Chạy `daily` một lần (workflow_dispatch) để xác nhận sao lưu tiếp tục. Giữ nguyên `DRIVE_FOLDER_ID`, `SHEET_ID`.

### 3c. Chuyển sang Postgres khác (Neon, v.v.)

Schema là Postgres chuẩn (không có `owner_id` khoá ngoại tới `auth.users`), nhưng migration dùng `auth.uid()`/`auth.jwt()` của Supabase nên cần giữ Supabase Auth hoặc viết lại phần RLS. Cách tối thiểu để lấy lại dữ liệu: giải nén bản sao lưu (`gunzip -c backup-....json.gz > backup.json`), mỗi bảng là một mảng JSON trong khoá `tables`; nạp bằng `psql` với `jsonb_populate_recordset(null::<bang>, ...)` theo thứ tự ở 3b, trên một schema đã tạo bằng các file `supabase/migrations/*.sql` (đã bỏ phần phụ thuộc Supabase). Việc này làm tay, chỉ khi không thể dùng Supabase.

### 3d. Dùng Google Sheet làm nơi lưu chính (phương án cuối)

Sheet có đủ dữ liệu thô (một tab mỗi bảng) và giá trị đã tính ("Gia tri hien tai"), đọc được để tra cứu ngay cả khi app hỏng. Chỉ chuyển sang dùng Sheet làm nguồn chính khi đã thử 3b thất bại; khi đó cần xây lại giao diện (phương án B trong spec).

## 4. Mất một nguồn giá

Dấu hiệu: màn hình hiện "giá cũ" kèm ngày của giá gần nhất; hoặc `job_runs` báo lỗi bước lấy giá.

1. Mỗi nguồn giá là một adapter độc lập: chỉ thay adapter lỗi (vàng/bạc theo thương hiệu, NAV theo quỹ), các nguồn khác không bị ảnh hưởng.
2. Trong lúc chờ: nhập giá tay trong app (nguồn = thủ công), hoặc nhập hàng loạt bằng import CSV (mẫu `public/templates/prices.csv`).
3. Hệ thống giữ giá gần nhất và đánh dấu "giá cũ", nên giá trị tổng vẫn tính được nhưng cần đối chiếu.
4. Nếu nguồn bị chặn vì GitHub Actions chạy ở nước ngoài: chạy bước lấy giá từ máy trong nước (xem mục 2) hoặc đổi nguồn.

## 5. Khi nghi lộ khoá

- Service role key lộ: Supabase, Settings, API, tạo lại (rotate) JWT secret / key, cập nhật GitHub Secrets.
- Google client secret/refresh token lộ: thu hồi ở myaccount.google.com, Security, Third-party access; tạo OAuth client mới, chạy lại `npm run job:google-auth`, cập nhật Secrets.
- Mất thiết bị 2FA: vào dashboard Supabase xoá factor TOTP của user rồi đăng ký lại.
