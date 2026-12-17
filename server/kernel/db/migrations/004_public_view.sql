-- Chế độ xem không cần đăng nhập: đếm lượt gọi theo phút và theo khách (mã băm IP đổi theo ngày, không lưu IP)
-- để giới hạn tần suất và thống kê lượt xem ẩn danh. Dữ liệu cũ dọn theo tham số publicView.keepDays.
create table if not exists public_hit (
  minute timestamptz not null,
  visitor text not null,
  n int not null default 0,
  opens int not null default 0,
  limited int not null default 0,
  primary key (minute, visitor)
);
create index if not exists public_hit_minute on public_hit (minute);
