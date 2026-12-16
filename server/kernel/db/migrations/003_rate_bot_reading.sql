-- Luật "số mới nhất thắng": bot được thay số nhập tay khi nguồn đã ra số mới sau lúc nhập.
-- Để biết "số mới", mỗi dòng giữ số bot đọc gần nhất (kể cả khi số đó không lên bảng điện).
-- Chỉ thêm cột; dòng cũ để trống nghĩa là bot chưa đọc được số cho ngày đó.
alter table rate add column if not exists bot_mid numeric;
alter table rate add column if not exists bot_src_time text;
