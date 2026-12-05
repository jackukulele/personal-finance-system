-- Dữ liệu test: một mục danh mục (người / mục đích / nền tảng / tổ chức) có is_test = true
-- đánh dấu mọi tài sản dùng nó là tài sản test. Báo cáo (danh sách, xuất CSV, tab
-- "Gia tri hien tai" của Sheet) mặc định loại các tài sản này ra. Sao lưu vẫn giữ tất cả.
alter table catalog_items add column is_test boolean not null default false;
