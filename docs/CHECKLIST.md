# Checklist dự án (file cố định, xem lại thường xuyên)

> **Cách dùng:** mỗi lần quay lại dự án, mở file này trước.
> - `[x]` = xong · `[ ]` = chưa làm · **👤** = bạn tự làm · **🤖** = Claude làm
> - Khi xong một mục, đánh `[x]` và ghi ngày. Claude cập nhật file này sau mỗi phiên làm việc.
>
> **Cập nhật lần cuối:** 05/12/2026

---

## 📍 Đang ở đâu?

**Phase 1:** code xong, app đang chạy thật. **Còn 3 việc để chốt Phase 1**, xem mục B bên dưới.

**Việc tiếp theo ngay bây giờ:** B1, đối chiếu số liệu test trên app.

- Link app: https://personal-finance-system.ngoccuong-des.workers.dev
- Repo: https://github.com/jackukulele/personal-finance-system

---

## A. Phase 1 — đã xong ✅

- [x] Xây toàn bộ app: tiết kiệm, CCTG, vàng/bạc, quỹ; mua / tách / bán / sửa / tái tục; dòng tiền dự kiến; danh bạ QR; giá nhập tay; import CSV
- [x] Database Supabase (Singapore), bắt buộc 2FA, người lạ không đọc được dữ liệu (đã kiểm tra)
- [x] Deploy lên Cloudflare, đăng nhập + 2FA chạy trên máy thật
- [x] Sao lưu hằng ngày 08:00 lên Google Drive + chép sang Google Sheet (đã chạy thành công 2 lần)
- [x] App không lưu dữ liệu tài chính trong bộ nhớ đệm trình duyệt (đã kiểm tra)
- [x] Sửa sau khi dùng thử: nhập số `28.37`, sửa tiểu khoản quỹ, sửa danh bạ QR, nền tảng CCQ, hiển thị số kiểu quốc tế
- [x] Dữ liệu test (giá thị trường thật), tự ẩn khỏi báo cáo (05/12/2026)

---

## B. Phase 1 — còn lại để chốt 🔜

### B1. 👤 Đối chiếu số liệu test (QUAN TRỌNG NHẤT)
- [ ] Vào **Tài sản › Bộ lọc › Dữ liệu test → "Chỉ dữ liệu test"**, so từng dòng với bảng dưới (lệch tối đa 1 ₫ do làm tròn):

| Mã | Tài sản | App phải hiện (05/12/2026) |
|---|---|---|
| TK-0001 | Tiết kiệm VCB 12 tháng 4.6%, còn 250tr | 261,342,465 ₫ |
| TK-0002 | Tiết kiệm VCB 6 tháng 3.5%, 100tr, "Quá hạn chờ xử lý" | 101,754,794 ₫ |
| CD-0001 | CCTG VPBank, 200tr, mới giữ 4 tháng (lãi 0.5%) | 200,353,424 ₫ |
| KL-0001 | 1.5 lượng SJC | 197,250,000 ₫ |
| KL-0002 | 1 lượng SJC | 131,500,000 ₫ |
| CQ-0002 | VESAF 103.14 CCQ | 3,013,519 ₫ |
| CQ-0003 | VESAF 150.12 CCQ | 4,386,169 ₫ |
| CQ-0004 | DCBF 340.98 CCQ | 10,600,083 ₫ |
| | **Tổng** | **910,200,454 ₫** |

- [ ] Chế độ "Ẩn dữ liệu test": chỉ còn DCDS thật = 2,460,344 ₫
- [ ] Nếu có số lệch: chụp màn hình gửi Claude

> Lưu ý: số trên thay đổi theo ngày (lãi cộng dồn, giá mới). Bảng này đúng cho ngày 05/12/2026.

### B2. 👤 Thử trên điện thoại
- [ ] Thêm app vào màn hình chính (iPhone: Safari › Chia sẻ › Thêm vào MH chính)
- [ ] Làm 1 thao tác thật qua giao diện, ví dụ rút một phần sổ TK-0001
- [ ] Để yên 30 phút → app tự đăng xuất

### B3. 👤🤖 Nhập dữ liệu thật từ 2016
- [ ] 👤 Gửi Claude file dữ liệu đang có (Excel / Google Sheet)
- [ ] 🤖 Chuyển sang định dạng import và kiểm tra
- [ ] 👤🤖 Chạy import, đối chiếu tổng với sổ sách của bạn

### B4. 👤🤖 Thử khôi phục từ bản sao lưu
- [ ] 👤 Tạo thêm 1 project Supabase miễn phí (để thử, không phải project thật)
- [ ] 🤖 Khôi phục bản sao lưu vào đó, kiểm tra đủ dữ liệu

**Xong B1 → B4 = chốt Phase 1.** 🎉

---

## C. Nên làm (không chặn Phase 1)

- [ ] 🤖 **QR:** app ngân hàng không quét được, chỉ Zalo quét được → có thể mã QR sai chuẩn VietQR, cần điều tra
- [ ] 🤖 **Chặn ghi thẳng vào database:** hiện tài khoản đăng nhập có thể bỏ qua các hàm kiểm tra
- [ ] 🤖 **Import CSV:** nhận file Excel tiếng Việt dùng dấu `;`; quyết định đọc số kiểu Việt hay quốc tế
- [ ] 🤖 **Xuất CSV:** chống chèn công thức Excel
- [ ] 👤 Xoá dữ liệu test khi không cần nữa (hoặc giữ lại để kiểm tra sau mỗi lần sửa công thức)

---

## D. Phase 2 — để sau

- [ ] Job tự lấy giá vàng SJC và NAV quỹ hằng ngày (hiện phải nhập tay ở **Khác › Giá nhập tay**)
- [ ] Báo cáo lãi/lỗ đã thực hiện
- [ ] Theo dõi nguồn gốc sổ phụ (sub-book) qua các lần tái tục
- [ ] Lịch sử giá trị tài sản theo thời gian (biểu đồ)

---

## Ghi chú vận hành (tra cứu nhanh)

| Việc | Ở đâu |
|---|---|
| Deploy lại app | Claude chạy `npm run build` + `wrangler deploy` từ máy bạn (không tự chạy khi đẩy code) |
| Xem job sao lưu | GitHub › Actions › `daily` |
| Thêm giá vàng / NAV | App › Khác › Giá nhập tay |
| Đánh dấu dữ liệu test | App › Khác › Danh mục › "Đánh dấu test" |
| Hướng dẫn cài đặt đầy đủ | [docs/setup.md](setup.md) |
| Xử lý sự cố, khôi phục | [docs/runbook.md](runbook.md) |
