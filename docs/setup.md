# Hướng dẫn cài đặt và triển khai

Làm lần lượt từ trên xuống. Toàn bộ chạy trên gói miễn phí (Supabase, Cloudflare Pages, GitHub private, Google Cloud).

## 0. Giá trị nào là bí mật

| Giá trị | Bí mật? | Để ở đâu |
|---|---|---|
| `VITE_SUPABASE_URL` | Không | Cloudflare Pages (biến build) |
| `VITE_SUPABASE_ANON_KEY` | Không (công khai theo thiết kế, an toàn nhờ RLS + 2FA) | Cloudflare Pages (biến build) |
| `SUPABASE_SERVICE_ROLE_KEY` | **CÓ, bỏ qua mọi RLS** | **Chỉ** GitHub Secrets (và biến môi trường tạm khi chạy `job:restore`). KHÔNG BAO GIỜ đưa vào Cloudflare, `.env` của giao diện, hay mã nguồn |
| `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | **CÓ** | Chỉ GitHub Secrets |
| `GOOGLE_CLIENT_ID`, `SUPABASE_URL` | Nên coi là riêng tư | GitHub Secrets |
| `DRIVE_FOLDER_ID`, `SHEET_ID` | Riêng tư (không phải mật khẩu, nhưng đừng đăng) | GitHub Secrets |

Mọi biến `VITE_*` bị nhúng vào mã giao diện công khai. Vì vậy tuyệt đối không đặt khoá bí mật vào biến có tiền tố `VITE_`.

## 1. Supabase

1. Tạo project tại supabase.com (gói Free). Ghi lại **Project URL** và **anon key** (Settings, API), và **service_role key** (chỉ dùng ở bước 3).
2. Cài Supabase CLI, đăng nhập, liên kết và áp migration:
   ```
   supabase login
   supabase link --project-ref <PROJECT_REF>
   supabase db push
   ```
   Lệnh này áp toàn bộ `supabase/migrations/0001` đến `0012`. Không muốn cài CLI thì dùng `npx supabase ...` thay cho `supabase ...`.
3. **Tắt đăng ký mới**: Authentication, Sign In / Providers (hoặc Settings), tắt "Allow new users to sign up".
4. **Bật MFA TOTP**: Authentication, Multi-Factor (hoặc Settings, MFA), bật TOTP (Enroll + Verify).
5. **Tạo đúng 1 người dùng**: Authentication, Users, "Add user" với email + mật khẩu mạnh của bạn (tích auto-confirm). Không tạo thêm người thứ hai: job hằng ngày và `job:restore` đều từ chối chạy nếu số người dùng khác 1.
6. Lần đăng nhập đầu tiên trong app sẽ yêu cầu đăng ký TOTP (quét mã bằng app xác thực). Mọi bảng dữ liệu chỉ cho đọc/ghi khi phiên đạt `aal2` (đã qua 2FA).

## 2. Cloudflare (Workers, chỉ phục vụ file tĩnh)

Giao diện Cloudflare hiện tạo mọi app theo kiểu Worker. Repo đã có `wrangler.jsonc` để Cloudflare phục vụ thư mục `dist` và chuyển mọi đường dẫn lạ về `index.html` (cần cho `BrowserRouter`).

1. Cloudflare, Workers & Pages, **Create application**, From Git repository, Continue with GitHub. Chỉ cấp quyền cho repo `personal-finance-system`.
2. Cấu hình:
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy` (mặc định)
   - Advanced settings, **Build variables**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable/anon key). **Không** thêm service role / secret key.
3. Deploy, mở link `https://<ten>.<subdomain>.workers.dev`.
4. Quay lại Supabase, Authentication, URL Configuration: đặt Site URL là link ở trên.

Lưu ý: biến `VITE_*` phải nằm ở **Build variables** (dùng lúc build), không phải biến runtime của Worker.

Bản PWA: service worker chỉ lưu sẵn (precache) các file tĩnh của bản build. Không có quy tắc cache nào cho Supabase, nên dữ liệu tài chính không bao giờ nằm trong cache của trình duyệt.

## 3. GitHub Secrets

Repo, Settings, Secrets and variables, Actions, New repository secret. Job hằng ngày (`.github/workflows/daily.yml`, 08:00 giờ Việt Nam) cần:

| Secret | Lấy từ |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Settings, API, service_role |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Bước 4 |
| `GOOGLE_REFRESH_TOKEN` | Bước 4 (`npm run job:google-auth`) |
| `DRIVE_FOLDER_ID`, `SHEET_ID` | **Chưa tạo ở lần đầu**, xem bước 5 |

**Lưu ý:** GitHub không chấp nhận secret rỗng. Ở lần chạy đầu, **KHÔNG tạo** `DRIVE_FOLDER_ID` và `SHEET_ID`. Khi chưa có, `${{ secrets.X }}` trả về chuỗi rỗng và job tự hiểu là "chưa tạo".

## 4. Google OAuth (scope `drive.file`)

Job chỉ động tới file do chính nó tạo (scope `drive.file`), nên thư mục/Sheet phải do job tạo ra, không tạo tay.

1. console.cloud.google.com, tạo project, bật **Google Drive API** và **Google Sheets API**.
2. Google Auth Platform (OAuth consent screen): loại External, thêm scope `.../auth/drive.file`, rồi bấm **Publish app** để trạng thái là **"In production"**. (Nếu để "Testing", refresh token hết hạn sau 7 ngày và sao lưu sẽ ngừng.) Không cần xác minh vì chỉ bạn dùng.
3. Credentials, Create credentials, OAuth client ID, loại **Desktop app**. Ghi lại Client ID và Client secret.
4. Chạy trên máy cá nhân, một lần:
   ```
   GOOGLE_CLIENT_ID=<id> GOOGLE_CLIENT_SECRET=<secret> npm run job:google-auth
   ```
   (PowerShell: `$env:GOOGLE_CLIENT_ID='<id>'; $env:GOOGLE_CLIENT_SECRET='<secret>'; npm run job:google-auth`.) Mở link in ra, đồng ý, và chép **refresh token** in ở terminal vào secret `GOOGLE_REFRESH_TOKEN`. Script không ghi token vào file nào. Đăng nhập bằng tài khoản Google có bật 2FA.
5. Thêm 5 secret đầu tiên của bảng ở bước 3.

## 5. Chạy lần đầu của job hằng ngày

1. Actions, workflow `daily`, **Run workflow** (workflow_dispatch). Lúc này `DRIVE_FOLDER_ID` và `SHEET_ID` chưa tồn tại.
2. Mở log của lần chạy: job in `Đã tạo thư mục Drive. Hãy lưu DRIVE_FOLDER_ID=...` và `Đã tạo Google Sheet. Hãy lưu SHEET_ID=...`. Hai ID này cũng được lưu trong bảng `job_runs` (cột `detail`).
3. **Lập tức** thêm hai secret `DRIVE_FOLDER_ID` và `SHEET_ID` với đúng các ID vừa in.
4. **KHÔNG chạy lại trước khi lưu xong hai ID**, vì mỗi lần chạy khi chưa có ID sẽ tạo thêm thư mục và Sheet trùng.
5. Chạy lại `daily` lần nữa để kiểm tra: lần này dùng lại đúng thư mục và Sheet.
6. Kiểm tra: Drive có `backup-YYYY-MM-DD.json.gz`; Sheet có một tab cho mỗi bảng và tab "Gia tri hien tai"; `job_runs` có các dòng `heartbeat`, `read_tables`, `backup`, `mirror_sheet` đều `ok`. Không chia sẻ link Sheet/thư mục cho ai.

Job lỗi làm workflow đỏ và GitHub gửi email cảnh báo. Hãy bật thông báo Actions trong Settings tài khoản GitHub.

## 6. Danh sách nghiệm thu (làm thủ công, đánh dấu từng mục)

> Trạng thái hiện tại của dự án và việc cần làm tiếp: xem [CHECKLIST.md](CHECKLIST.md).

- [ ] 1. `npm run build` thành công và `dist/` có `manifest.webmanifest`, `sw.js`.
- [ ] 2. Deploy xong. Trên điện thoại: mở link, "Thêm vào màn hình chính", mở từ biểu tượng (chạy toàn màn hình), đăng nhập + 2FA, tạo 1 sổ tiết kiệm, bán một phần, thấy cả hai trong danh sách.
- [ ] 3. Mở link bằng trình duyệt ẩn danh khi chưa đăng nhập: không thấy dữ liệu. Gọi REST Supabase chỉ với anon key, không có phiên (ví dụ `curl "<SUPABASE_URL>/rest/v1/positions?select=*" -H "apikey: <ANON_KEY>" -H "Authorization: Bearer <ANON_KEY>"`): kết quả là lỗi quyền hoặc `[]`, 0 dòng. Lặp lại với bảng `bank_accounts` và `transactions`.
- [ ] 4. Quét một mã QR trong danh bạ ngân hàng của app bằng app ngân hàng thật: hiện đúng người nhận (và số tiền nếu có).
- [ ] 5. Đối chiếu `cdValueOn` với 1 đến 2 chứng chỉ tiền gửi thật trong app ngân hàng. Nếu lệch, ghi lại số liệu và sửa công thức trước khi coi Đợt 1 là xong.
- [ ] 6. Để yên 30 phút: app tự đăng xuất. Trong DevTools, Application, Cache Storage: không có phản hồi nào của Supabase.
- [ ] 7. Job `daily` chạy xong ở bước 5 phía trên; thử khôi phục theo `docs/runbook.md` mục 3 vào một project Supabase thử để chắc rằng bản sao lưu dùng được.
