# Hệ thống record tài chính cá nhân — Bản thiết kế

- Ngày: 2026-11-28
- Brief gốc: `G:\My Drive\Note - Obsidian GoogleDrive\Hệ thống record tài chính cá nhân.md`
- Trạng thái: bản nháp chờ duyệt

## 1. Mục đích và lý do

Một ứng dụng cá nhân (1 người dùng) thay cho việc ghi chép thủ công, để quản lý toàn bộ vòng đời các tài sản tài chính (trừ bất động sản), dùng được trên cả điện thoại lẫn máy tính.

Painpoint hiện tại (từ brief):
1. Ghi tay dễ sai vì mọi loại tài sản dùng chung một template.
2. Không theo dõi được dòng tiền dịch chuyển theo thời gian.
3. Không theo dõi được giá trị tài sản hiện tại theo giá thị trường, theo thời gian.
4. Không có log mua, bán, rút tiền.
5. Không có giao diện đủ tốt để xem và tra cứu nhanh.

Thành công = mọi tài sản được ghi đúng theo schema của từng loại, hệ thống chặn được nhập sai, giá trị tự cập nhật theo thị trường mỗi ngày, và mở điện thoại lên là xem/tìm được ngay.

## 2. Mục tiêu, không phải mục tiêu, phản mục tiêu

**Mục tiêu**
- 4 loại tài sản với schema riêng: tiền gửi tiết kiệm, chứng chỉ tiền gửi (CCTG), chứng chỉ quỹ (CCQ), vàng/bạc.
- Vòng đời: mua → tách mục đích/chủ sở hữu → bán một phần → bán toàn bộ, có log đầy đủ.
- Tự động lấy giá thị trường hằng ngày, lưu lịch sử giá.
- Dashboard tuần/tháng/năm, % so với 6 tháng và 1 năm trước, CAGR cho kỳ > 1 năm.
- Lọc nhiều chiều, ghim view, tìm kiếm, xuất CSV và báo cáo.
- Chỉ người được cấp quyền (chính chủ) mới xem được dữ liệu.
- Chi phí vận hành 0 đồng.

**Không phải mục tiêu**
- Bất động sản, cổ phiếu lẻ, crypto.
- Nhiều người dùng / phân quyền theo chủ sở hữu (có thể mở rộng sau; người khác chỉ nhận báo cáo xuất ra).
- Tự động import giao dịch từ app ngân hàng / Fmarket / Dragon Capital (nhập tay giao dịch, chỉ giá là tự động).
- Quản lý chi tiêu hằng ngày, ngân sách, thuế.
- Ngoại tệ (toàn bộ tính bằng VND).

**Phản mục tiêu** (thất bại dù vẫn "chạy được")
- Dữ liệu xem được mà không cần đăng nhập + 2FA (ví dụ link công khai, file trơn chia sẻ).
- Số liệu sai mà không ai biết: giá cũ hiển thị như giá mới, bán vượt số còn lại, lãi tính sai lặng lẽ.
- Mất dữ liệu khi một nhà cung cấp ngừng dịch vụ.
- Phát sinh chi phí.

## 3. Ràng buộc

- Miễn phí hoàn toàn; dữ liệu ít (vài trăm giao dịch/năm).
- Dùng tốt trên điện thoại và máy tính.
- 1 người dùng.
- Giá phải được lấy kể cả khi mọi thiết bị của người dùng đều tắt → cần job chạy định kỳ trên cloud.

## 4. Các phương án đã cân nhắc

| Phương án | Tóm tắt | Đánh đổi |
|---|---|---|
| **A. Web app (PWA) + Supabase + GitHub Actions** ✅ **đã chọn** | Giao diện tĩnh trên Cloudflare Pages; dữ liệu + đăng nhập/2FA trên Supabase (free); job hằng ngày trên GitHub Actions lấy giá, sao lưu, chép bản sao sang Google Sheet | Giao diện tự do, nhanh, ràng buộc dữ liệu kiểm tra ở tầng DB. Nhược: Supabase free tạm dừng nếu ít hoạt động 1 tuần (job hằng ngày giữ cho hoạt động; nếu dừng thì mở lại thủ công trong 90 ngày); free không có bản sao lưu tải về → tự sao lưu |
| B. Google Sheets + Apps Script | Dữ liệu trong Sheets, giao diện Apps Script web app, trigger hằng ngày lấy giá | Không bị tạm dừng, dữ liệu trong hệ Google. Nhược: giao diện chậm, khó mượt trên điện thoại; mở thẳng Sheet là sửa được → bỏ qua mọi quy tắc chặn nhập sai (đúng painpoint số 1) |
| Firebase | — | Loại: job định kỳ cần gói trả phí (gắn thẻ) |
| Plugin Obsidian / file mã hoá local | — | Loại: không tự lấy giá khi máy tắt, không có đăng nhập thật |

Người dùng chọn **A**, kèm **bản sao Google Sheet hằng ngày** làm đường lui sang B.

## 5. Kiến trúc

```
 Điện thoại / Máy tính ──(đăng nhập + 2FA)──▶ Cloudflare Pages (giao diện PWA, không chứa dữ liệu)
                                                      │
                                                      ▼
                                       Supabase (Postgres + Auth) ← nguồn dữ liệu gốc duy nhất
                                                      ▲
 GitHub Actions (hằng ngày) ──────────────────────────┘
   ├─ lấy giá vàng/bạc, NAV quỹ → ghi lịch sử giá
   ├─ sao lưu toàn bộ DB → thư mục Google Drive riêng
   ├─ chép bảng dữ liệu + giá trị đã tính → Google Sheet riêng (chỉ đọc, không chia sẻ link)
   └─ thất bại / không kết nối được Supabase → email cảnh báo
```

**Kế hoạch rủi ro khi một bên ngừng dịch vụ**

| Bên ngừng | Xử lý |
|---|---|
| Cloudflare Pages | Deploy lại file tĩnh lên Vercel / Netlify / GitHub Pages |
| GitHub Actions | Chạy cùng script qua lịch của Supabase hoặc trigger Apps Script; tạm nhập giá tay |
| Supabase | Nạp bản sao lưu vào Postgres miễn phí khác (vd Neon), hoặc dùng Google Sheet làm nơi lưu chính (chuyển sang B) |
| Một nguồn giá | Mỗi nguồn là một adapter độc lập, thay được riêng; trong lúc chờ thì nhập tay |

Yêu cầu để kế hoạch này khả thi: schema là Postgres chuẩn, logic nghiệp vụ không khoá chặt vào tính năng độc quyền của Supabase (trừ Auth), và bản sao Sheet chứa đủ cả dữ liệu thô lẫn giá trị đã tính.

## 6. Mô hình dữ liệu (khái niệm)

### 6.1 Thuộc tính chung của mọi entry
- ID duy nhất do hệ thống sinh (không dùng số hợp đồng làm khoá vì có thể trùng), kèm mã ngắn dễ đọc để tìm kiếm.
- Chủ sở hữu (pháp lý), Chủ sở hữu (thực tế), Người quản lý, Mục đích, Ghi chú.
- Nơi mua (app/kênh), Mã giao dịch của nơi mua (nếu có).
- Trạng thái: Mở / Đóng.
- Liên kết nguồn gốc (entry cha) khi entry được sinh ra do tách/sửa.

Danh sách Chủ sở hữu, Người quản lý, Mục đích, Nơi mua, Ngân hàng, Tổ chức phát hành, Tổ chức bảo chứng là danh mục quản lý được (chọn từ danh sách, thêm mới khi cần) để tránh gõ sai làm lệch bộ lọc.

### 6.2 Tiền gửi tiết kiệm
Theo brief: ngày gửi, số tài khoản, nơi mua, mã giao dịch, ngân hàng nhận tiền gửi, có sổ giấy hay không, kỳ hạn, ngày đáo hạn, lãi suất năm, số tiền gửi, hình thức trả lãi (trả trước / trả sau), số tiền kỳ vọng khi đáo hạn.

- **Trả sau:** kỳ vọng = gốc + gốc × lãi suất × số ngày / 365.
- **Trả trước, tiền lãi mang ra dùng:** kỳ vọng khi đáo hạn = gốc. Tiền lãi trả trước được ghi nhận như dòng tiền ra tại ngày gửi.
- **Trả trước, tiền lãi gửi tiếp thành sổ phụ:** sổ phụ là một sổ tiết kiệm riêng, liên kết với các sổ nguồn kèm số tiền đóng góp của từng sổ. Lãi của sổ phụ được phân bổ ngược về các sổ nguồn theo tỷ lệ đóng góp (ví dụ brief: 5 sổ góp 100tr, sổ phụ lãi 10% → 110tr, phân bổ theo pro-rata). Một sổ phụ có thể nhận tiền từ nhiều sổ nguồn.
- **Giá trị tại ngày bất kỳ:** gốc + lãi dồn tích tuyến tính theo số ngày (không dùng lãi suất không kỳ hạn khi rút trước hạn, trừ khi người dùng nhập giá trị thực nhận lúc tất toán).
- **Rút / tất toán** = giao dịch Bán (xem 7.3), nhập số tiền thực nhận.
- **Tái tục:** không bao giờ tự động. Khi đến hạn, hệ thống nhắc; người dùng bấm "Tái tục" → sổ cũ Đóng, sinh sổ mới liên kết, với gốc mới (có/không cộng lãi) và lãi suất mới. Sau ngày đáo hạn mà chưa tất toán/tái tục, sổ hiển thị trạng thái "quá hạn chờ xử lý" và ngừng dồn lãi theo lãi suất cũ.
- **Sổ phụ trong tổng và bộ lọc:** sổ phụ có giá trị riêng (không cộng trùng vào sổ nguồn). Khi lọc theo chủ sở hữu/mục đích, giá trị sổ phụ được chia về chủ sở hữu/mục đích của các sổ nguồn theo tỷ lệ góp. Sổ nguồn tất toán sớm không làm đổi tỷ lệ.

### 6.3 Chứng chỉ tiền gửi (CCTG)
Theo brief: ngày thực hiện (dùng làm khoá theo dõi vì VPBank/TCB không có ID ổn định), số hợp đồng (có thể trùng), ngân hàng phát hành, nơi mua, mã giao dịch, số tiền gửi, kỳ hạn dự kiến, ngày đáo hạn, số tiền kỳ vọng khi đáo hạn, số tiền nhận được tại ngày hôm nay.

- **Bảng lãi suất** là danh mục riêng, nhập tay khi mua; nhiều CCTG mua gần ngày nhau có thể dùng chung một bảng. Mỗi dòng = một khoảng thời gian nắm giữ (ví dụ 0–7 ngày, 8–15 ngày…, đơn vị ngày hoặc tháng) → lãi suất năm.
- **Giá trị hôm nay** (hệ thống tự tính, không chép tay) = gốc + gốc × lãi suất của khoảng chứa số ngày đã nắm giữ × số ngày thực tế / 365 (lãi đơn). Khoảng tính bằng tháng quy đổi theo tháng lịch kể từ ngày mua. *(Công thức là đề xuất của Claude; người dùng chưa phản đối, cần đối chiếu với 1–2 CCTG thật khi build.)*

### 6.4 Chứng chỉ quỹ (CCQ)
- **Tiểu khoản (két sắt)** là đơn vị FIFO. Dragon Capital: mỗi tiểu khoản trên app = 1 tiểu khoản trong hệ thống (vd Family, Personal Investment). Fmarket: không có tiểu khoản trên app → cả tài khoản Fmarket = 1 tiểu khoản, phục vụ 1 mục đích.
- Chủ sở hữu và mục đích gắn ở cấp tiểu khoản; lô mua kế thừa.
- **Lô mua:** ngày thực hiện, quỹ, giá 1 CCQ, số lượng, tổng tiền, nơi mua, mã giao dịch, tổ chức phát hành.
- **Bán:** chọn tiểu khoản + quỹ + số lượng; hệ thống trừ lô cũ nhất trước (FIFO), tính giá vốn và lãi/lỗ, chặn bán quá số còn lại. Nhập số tiền thực nhận.
- **Chuyển két sắt** (đổi mục đích/chủ sở hữu): người dùng chọn 1 trong 2 kiểu mỗi lần chuyển:
  - *Chuyển trên sổ:* các lô được trừ theo FIFO ở tiểu khoản cũ và chuyển sang tiểu khoản mới **giữ nguyên ngày mua và giá vốn gốc**; không phát sinh dòng tiền.
  - *Bán thật rồi mua lại:* một lệnh bán (nhập tiền thực nhận, phí) + một lệnh mua mới (ngày và giá mới), liên kết với nhau.
- **Giá trị** = số lượng còn lại × NAV mới nhất.

### 6.5 Vàng / Bạc
Theo brief: ngày thực hiện, giá 1 chỉ ngày mua, số chỉ, tổng tiền, nơi mua (app, offline…), mã giao dịch, tổ chức bảo chứng (SJC, Bảo Tín Minh Châu, tiệm địa phương…), loại sản phẩm (vàng miếng, nhẫn, E-gold…).

- Đơn vị lưu nội bộ: chỉ (1 lượng = 10 chỉ). Bạc dùng đơn vị riêng theo nơi bán.
- **Giá trị** = số lượng × **giá mua vào** (giá nơi bán trả cho bạn) của nguồn giá tương ứng với tổ chức bảo chứng / loại sản phẩm. Tiệm địa phương không có giá online → ánh xạ sang một giá tham chiếu do người dùng chọn.
- Bán theo lô cụ thể (vàng vật chất phân biệt được lô), bán một phần được.

## 7. Vòng đời và nghiệp vụ

Mọi thay đổi được ghi thành **giao dịch** trong một log không xoá (append-only). Trạng thái hiện tại của entry là kết quả của log. Log chính là "lịch sử mua bán / rút tiền" mà painpoint số 4 cần.

### 7.1 Mua
Form nhập theo đúng schema của loại tài sản đã chọn (mỗi loại một form riêng, chỉ hiện trường liên quan, kiểm tra bắt buộc/định dạng).

### 7.2 Sửa đổi
- **Tách / đổi mục đích / đổi chủ sở hữu:** entry gốc chuyển sang Đóng, sinh ra 1 hoặc nhiều entry mới có liên kết về entry gốc. Tổng số lượng/số tiền các entry con phải bằng phần còn lại của entry gốc. Ngày mua và giá vốn gốc được giữ nguyên ở entry con (để tính lợi nhuận/CAGR đúng).
- **Sửa thông tin nhập sai:** theo brief, cũng đóng entry cũ và tạo entry mới thay thế, ghi rõ lý do "sửa lỗi". Báo cáo lịch sử coi entry thay thế như đã tồn tại từ ngày gốc (không tạo dòng tiền giả).

### 7.3 Bán / Rút
- Phải liên kết với một entry (hoặc tiểu khoản, với CCQ) đang Mở.
- Chặn bán vượt số còn lại.
- Bắt buộc nhập giá trị thực nhận.
- Bán toàn bộ → entry chuyển sang Đóng.

### 7.4 Nhãn theo thời gian
Báo cáo lịch sử dùng nhãn (chủ sở hữu, mục đích…) **tại thời điểm đó**: tài sản đổi mục đích X → Y vào tháng 6 thì vẫn thuộc X khi lọc giai đoạn trước tháng 6. Mô hình đóng entry cha / sinh entry con đã cho sẵn điều này. Riêng "sửa lỗi" thì áp dụng hồi tố.

### 7.5 Nhập dữ liệu lịch sử
Người dùng sẽ nhập toàn bộ lịch sử **từ năm 2016**, gồm cả tài sản đã bán/đã đóng, với ngày gốc. Cần chức năng **import CSV theo mẫu cho từng loại tài sản** (kiểm tra cùng các ràng buộc như nhập tay, báo lỗi theo dòng), ngoài form nhập từng dòng.

## 8. Định giá và lấy giá tự động

- GitHub Actions chạy mỗi ngày (giờ chạy do builder chọn, sau khi các nguồn đã công bố giá trong ngày).
- Mỗi nguồn giá là một adapter: vàng/bạc theo từng thương hiệu cần dùng; NAV theo từng quỹ đang nắm giữ (Fmarket, Dragon Capital).
- Mỗi lần lấy giá lưu thành một mốc trong bảng lịch sử giá (ngày, mã, giá mua vào, giá bán ra nếu có, nguồn).
- Lỗi nguồn → giữ giá gần nhất, đánh dấu **"giá cũ"** kèm ngày của giá đó trên mọi màn hình; cho phép nhập giá tay (đánh dấu nguồn = thủ công).
- **Rủi ro cần kiểm chứng trước:** một số trang giá Việt Nam có thể chặn truy cập từ máy chủ nước ngoài (GitHub Actions chạy ở Mỹ). Làm spike kiểm tra các nguồn giá ngay đầu Đợt 2; nếu bị chặn, cân nhắc nguồn thay thế hoặc API tổng hợp.
- Tiết kiệm và CCTG không cần nguồn giá ngoài (tính theo công thức ở 6.2, 6.3).
- **Nạp ngược giá lịch sử từ 2016** cho vàng/bạc và NAV các quỹ đang/đã nắm giữ. Nếu nguồn chỉ có dữ liệu thưa, chấp nhận mỗi tháng một mốc; nếu không có nguồn, cho phép import CSV giá lịch sử. Giữa hai mốc giá, dùng mốc gần nhất trước đó.

## 9. Dashboard và báo cáo

- **Tổng giá trị tài sản theo thời gian**, view tuần / tháng / năm. Giá trị tại mỗi mốc = tổng giá trị các entry đang nắm giữ tại mốc đó, định giá theo giá thị trường tại mốc đó (ví dụ brief: mua 1 chỉ 14tr ngày 13/4/2026, ngày 14/5/2026 giá thị trường 14,5tr → giá trị 14,5tr).
- **% thay đổi so với 6 tháng trước và 1 năm trước.** Kỳ so sánh > 1 năm → hiển thị CAGR.
- Tách được giá trị tăng do **nộp thêm / rút ra** với giá trị tăng do **lợi nhuận**, để % tăng không bị méo khi có dòng tiền mới (đây là cách hiểu painpoint "tiền dịch chuyển theo thời gian").
- **Bộ lọc:** loại tài sản, chủ sở hữu (pháp lý / thực tế), người quản lý, mục đích, nơi mua, tiểu khoản, trạng thái, khoảng thời gian. **Ghim view** (lưu bộ lọc thành view có tên).
- **Tìm kiếm nhanh** trên mọi trường văn bản (mã, số hợp đồng, số tài khoản, ghi chú…).
- **Xuất:** CSV đầy đủ trường theo view hiện tại; báo cáo dạng trang in/PDF để gửi cho người xem. Khi xuất, app nhắc rằng file nằm ngoài vùng bảo vệ.
- Cảnh báo sắp đáo hạn (Đợt 3).
- **Lịch (calendar)** các hoạt động: thu, chi, mua, bán, đáo hạn, khoản thu/chi dự kiến. Xem theo tháng/tuần, dùng chung bộ lọc. Sự kiện quá khứ lấy từ log giao dịch; sự kiện tương lai lấy từ ngày đáo hạn và các khoản thu/chi dự kiến.
- **Dự báo dòng tiền / đối chiếu đủ tiền chi** (xem mục 9A).

## 9A. Khoản thu dự kiến, khoản chi dự kiến, dự báo dòng tiền

**Khoản thu dự kiến** (tiền cho vay, tiền thuê nhà…): ngày tiền về, số tiền, mục đích (nếu có), người nhận tiền, người trả tiền (khách thuê, người nợ…), trạng thái (Chờ / Đã nhận / Huỷ). Khi đánh dấu Đã nhận, nhập ngày và số tiền thực nhận.

**Khoản chi dự kiến (nghĩa vụ tương lai):** ngày thực hiện, số tiền, mục đích, người thực hiện chi trả (người cầm tiền đi chi), trạng thái (Chờ / Đã chi / Huỷ).

- Mục đích dùng chung một danh mục với tài sản.
- Hỗ trợ lặp lại định kỳ (vd tiền thuê nhà hằng tháng) — *đề xuất của Claude*, sinh từng kỳ thành dòng riêng để đánh dấu được từng kỳ.

**Dự báo dòng tiền:** dòng thời gian tương lai cộng dồn
- tiền vào = số tiền kỳ vọng của tiết kiệm/CCTG đáo hạn + khoản thu dự kiến,
- tiền ra = khoản chi dự kiến,
và **cảnh báo những ngày/tháng mà tổng chi vượt tổng tiền vào tính đến ngày đó**. Lọc được theo mục đích và theo người thực hiện chi trả. Hệ thống không theo dõi số dư tài khoản thanh toán; người dùng có thể nhập tay một "số dư tiền mặt hiện có" làm điểm xuất phát (*đề xuất của Claude*).

**Khoản cho vay trong tổng tài sản** (*quyết định của Claude*): các khoản thu dự kiến không cộng vào tổng giá trị tài sản đầu tư; hiển thị thành dòng riêng "Khoản phải thu" để không làm méo % tăng trưởng và CAGR.

## 9B. QR tài khoản ngân hàng

Danh bạ tài khoản nhận tiền: biệt danh, ngân hàng, tên chủ tài khoản, số tài khoản. Lọc và tìm kiếm theo chủ tài khoản / biệt danh / ngân hàng.

- **Mã QR** tạo ngay trên thiết bị theo chuẩn VietQR (NAPAS/EMVCo), không gửi dữ liệu ra dịch vụ ngoài. Mọi app ngân hàng quét được. Có nút lưu ảnh QR (để quét từ thư viện ảnh khi chỉ có 1 điện thoại) và sao chép số tài khoản một chạm.
- **Bấm để mở app ngân hàng với thông tin điền sẵn** (như Zalo):
  - Zalo làm được nhờ ký hợp tác tích hợp deeplink riêng với ~24 ngân hàng — cách này không dành cho app cá nhân.
  - Hướng khả thi: dịch vụ deeplink công khai của VietQR.io (Casso), dạng `dl.vietqr.io/pay?app=<app ngân hàng>&ba=<số TK>@<mã NH>&am=<số tiền>&tn=<nội dung>`. Theo nguồn cộng đồng, chỉ một số app tự điền thông tin (MB, VietinBank iPay, BIDV, ACB, OCB); app khác chỉ được mở lên, người dùng phải dán số tài khoản (hệ thống tự sao chép vào clipboard trước khi mở).
  - Ghi chú quan trọng: khả năng tự điền phụ thuộc vào **app ngân hàng dùng để chuyển đi**, không phải ngân hàng của người nhận.
  - Dùng deeplink này nghĩa là số tài khoản người nhận đi qua máy chủ VietQR.io; chấp nhận được vì đó là thông tin tài khoản nhận tiền, nhưng hiển thị rõ cho người dùng biết.
  - Cần spike kiểm tra với đúng các app ngân hàng người dùng hay dùng để chuyển tiền.

## 10. Bảo mật

Mối đe doạ chính: người không được uỷ quyền xem được dữ liệu. (Không cần bảo vệ trước chính nhà cung cấp cloud.)

- Chỉ 1 tài khoản; tắt đăng ký mới.
- Đăng nhập bắt buộc + **2FA (TOTP)**. Quyền truy cập dữ liệu ở tầng DB yêu cầu phiên đã qua 2FA. Mọi bảng bật Row Level Security.
- Phiên tự hết hạn sau một khoảng thời gian không dùng (builder chọn mức hợp lý, mặc định đề xuất 30 phút).
- Trên điện thoại: mở khoá nhanh bằng sinh trắc học nếu nền tảng hỗ trợ (passkey/WebAuthn); nếu không khả thi trên free tier thì bỏ, không bắt buộc.
- Che trường nhạy cảm khi hiển thị (số tài khoản, số hợp đồng, mã giao dịch → `****1234`), bấm để xem.
- Nhật ký đăng nhập xem được trong app.
- Khoá bí mật (service key, khoá Google) chỉ nằm trong GitHub Secrets, không bao giờ ở giao diện.
- Bản sao lưu và Google Sheet nằm trong tài khoản Google có 2FA của người dùng, không chia sẻ bằng link.

## 11. Sao lưu và giám sát
- Sao lưu toàn bộ DB hằng ngày sang thư mục Google Drive riêng, giữ ít nhất 30 bản gần nhất.
- Chép bản sao sang Google Sheet hằng ngày (mỗi bảng một tab + tab giá trị đã tính).
- Job thất bại hoặc không kết nối được Supabase → email cảnh báo.
- Có hướng dẫn khôi phục (runbook) cho từng kịch bản ở mục 5.

## 12. Lộ trình

1. **Đợt 1 – Lõi ghi chép:** đăng nhập + 2FA; 4 loại tài sản; mua / tách / sửa / bán / tái tục với ràng buộc; tiết kiệm có trả trước và sổ phụ; CCQ theo tiểu khoản + FIFO + 2 kiểu chuyển két; CCTG với danh mục bảng lãi suất; import CSV lịch sử từ 2016; khoản thu / chi dự kiến; danh bạ tài khoản + QR VietQR (chưa có deeplink); tìm kiếm; xuất CSV; sao lưu + bản sao Google Sheet; nhập giá tay.
2. **Đợt 2 – Giá tự động + dashboard:** spike nguồn giá (gồm cả dữ liệu lịch sử từ 2016); adapter giá vàng/bạc và NAV; nạp ngược giá; dashboard tuần/tháng/năm, % 6 tháng / 1 năm, CAGR; lịch hoạt động; dự báo dòng tiền + cảnh báo thiếu tiền; email cảnh báo.
3. **Đợt 3 – Tiện ích:** ghim view, xuất báo cáo cho người xem, cảnh báo đáo hạn, spike + tích hợp deeplink mở app ngân hàng.

## 13. Để builder quyết định
- Framework giao diện và thư viện biểu đồ (yêu cầu: SPA tĩnh, PWA, responsive tốt trên điện thoại).
- Schema chi tiết, cách sinh mã ngắn.
- Giờ chạy job, định dạng file sao lưu, cấu trúc Google Sheet.
- Logic nghiệp vụ đặt ở DB (function/constraint) hay ở giao diện, miễn là các ràng buộc "không bán quá số còn lại" và "tổng entry con = phần còn lại của entry cha" được bảo đảm ở tầng DB.
- Định dạng chi tiết các mẫu CSV import.

## 14. Còn chờ người dùng cung cấp (không chặn Đợt 1)
- Danh sách loại vàng/bạc và các quỹ đang/đã nắm giữ → phạm vi adapter giá (đầu Đợt 2).
- Các app ngân hàng người dùng hay dùng để chuyển tiền → phạm vi spike deeplink (Đợt 3).
