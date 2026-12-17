-- Danh mục thị trường dùng chung, Quản trị tự thêm, sửa, xoá (victor duyệt 17/12).
-- aliases: các tên khác của thị trường (tên sheet trong file Input, tên trong file kế hoạch, mã tiền), cách nhau bằng dấu phẩy.
-- active = false: đã xoá khỏi danh mục; dữ liệu tỷ giá cũ giữ lại để khôi phục được.
alter table market add column if not exists aliases text not null default '';
alter table market add column if not exists active boolean not null default true;
update market set aliases = 'Viet Nam, Vietnam, VN' where id = 'vn' and aliases = '';
update market set aliases = 'Lao, Laos, LA' where id = 'la' and aliases = '';
update market set aliases = 'PE' where id = 'pe' and aliases = '';
update market set aliases = 'BI' where id = 'bi' and aliases = '';
update market set aliases = 'TZ' where id = 'tz' and aliases = '';
update market set aliases = 'HT' where id = 'ht' and aliases = '';
update market set aliases = 'Mozambic, Mozambique, MZ, Movitel' where id = 'mz' and aliases = '';
update market set aliases = 'Myanmar, Mytel, MM' where id = 'mm' and aliases = '';
update market set aliases = 'Dominica, Dominican, Dominicana, DO' where id = 'do' and aliases = '';
