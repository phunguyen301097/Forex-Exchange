-- Kế hoạch theo mẫu "KH năm YYYY" của P.ĐTTC (victor duyệt 17/12):
-- name: tên phiên bản như trong file (vd "Ver 2_ Cập nhật Quý 2"), hiển thị đúng tên đó;
-- base: tỷ giá tháng 12 năm trước (gốc tính % tăng hàng tháng, lũy kế, mất giá cả năm);
-- buy, sell: tỷ giá mua, bán kế hoạch từng tháng (có thể trống khi chỉ nhập trung bình).
alter table plan_version add column if not exists name text;
alter table plan_version add column if not exists base numeric;
alter table plan_version add column if not exists buy numeric[];
alter table plan_version add column if not exists sell numeric[];

-- Mã đơn vị trong file kế hoạch làm tên khác của thị trường, để file tải lên tự khớp (sửa được ở Quản trị › Thị trường).
update market set aliases = trim(both ', ' from aliases || ', ' || x.code)
from (values ('vn', 'VTG HO'), ('la', 'STL'), ('bi', 'VTB'), ('tz', 'VTZ'), ('pe', 'VTP'), ('mz', 'MVT'), ('mm', 'MYN'), ('ht', 'NCM')) as x(id, code)
where market.id = x.id and position(lower(x.code) in lower(market.aliases)) = 0;
