-- Giờ chạy thứ hai mỗi ngày cho từng nguồn (bot chạy 2 lần/ngày theo giờ công bố của từng nước).
-- Tương thích dữ liệu đang có: chỉ thêm cột, và chỉ đổi giờ của nguồn còn giữ giờ mặc định ban đầu (Quản trị đã sửa thì giữ nguyên).
alter table source add column if not exists run_at2 text;

-- Giờ chính thức đã tra được
-- Banco de Moçambique công bố tỷ giá tham chiếu lúc 12h30 và 15h30
update source set run_at = '12:45', run_at2 = '15:45' where id = 'mz' and run_at = '15:00' and run_at2 is null;
-- NH Trung ương Myanmar công bố tỷ giá tham chiếu lúc 16:00
update source set run_at = '16:15', run_at2 = '18:00' where id = 'mm' and run_at = '14:00' and run_at2 is null;

-- Chưa tìm được giờ chính thức: giữ giờ chạy 1 như cũ, thêm lần 2 sau đó
update source set run_at2 = '18:00' where id = 'vn' and run_at2 is null;
update source set run_at2 = '18:30' where id = 'la' and run_at2 is null;
update source set run_at2 = '12:00' where id = 'pe' and run_at2 is null;
update source set run_at2 = '17:00' where id in ('bi', 'tz') and run_at2 is null;
update source set run_at2 = '19:00' where id = 'do' and run_at2 is null;

-- Haiti: trang Unibank có lớp chống bot nên không đọc thẳng. BRH (ngân hàng trung ương) đăng công khai giá mua, bán
-- mà từng ngân hàng niêm yết, trong đó có Unibank, ở trang "Taux affichés par les banques". Đọc cùng số Unibank từ trang BRH.
update source set reader = 'brh_unibank', url = 'brh.ht', lvl = 'Đọc trang web',
  rule = 'Giá Unibank niêm yết, đọc từ bảng "Taux affichés par les banques" của BRH',
  run_at = '09:30', run_at2 = '13:00'
  where id = 'ht' and reader = 'unibank';
