-- Quản lý dữ liệu tỷ giá ở khu Quản trị (victor duyệt 17/12/2026): xem từng dòng, sửa, thêm, xoá mềm, khôi phục,
-- sửa hàng loạt, hoàn tác một lần nạp. Chỉ thêm bảng và cột; dữ liệu đang có giữ nguyên.

-- Mỗi dòng số nhớ nó đến từ lần nạp nào (dòng cũ để trống)
alter table rate add column if not exists batch_id int references import_batch(id);
create index if not exists rate_batch on rate(batch_id) where batch_id is not null;

-- Lần nạp: chế độ, nguồn, lỗi bỏ qua, đã hoàn tác chưa. Một file chia nhiều phần vẫn là một lần nạp.
alter table import_batch add column if not exists mode text not null default 'overwrite';
alter table import_batch add column if not exists source text;
alter table import_batch add column if not exists user_id int references app_user(id);
alter table import_batch add column if not exists errors jsonb not null default '[]'::jsonb;
alter table import_batch add column if not exists undone_at timestamptz;
alter table import_batch add column if not exists undone_by text;
alter table import_batch add column if not exists undo_note text;

-- Số lịch sử cũ bị một lần nạp ghi đè: hoàn tác lần nạp thì trả lại đúng số này
create table if not exists import_overwrite (
  batch_id int not null references import_batch(id) on delete cascade,
  market_id text not null, kind text not null, d date not null,
  buy numeric, sell numeric, mid numeric not null, source text, prev_batch int,
  primary key (batch_id, market_id, kind, d)
);

-- Thùng rác: dòng bị xoá (xoá tay hoặc hoàn tác lần nạp) nằm đây, khôi phục được trong params.trashDays ngày
create table if not exists rate_trash (
  id bigserial primary key,
  market_id text not null, kind text not null, d date not null,
  buy numeric, sell numeric, mid numeric not null, flag text not null, source text, src_time text,
  bot_mid numeric, bot_src_time text, batch_id int, updated_at timestamptz, updated_by int,
  deleted_at timestamptz not null default now(), deleted_by int references app_user(id), deleted_by_name text not null, reason text not null
);
create index if not exists rate_trash_at on rate_trash(deleted_at desc);
create index if not exists rate_trash_key on rate_trash(market_id, kind, d);

-- Vết thao tác quản lý dữ liệu (sửa, thêm, xoá, khôi phục, sửa hàng loạt, hoàn tác lần nạp) để xem lịch sử từng dòng.
-- Thao tác một dòng ghi d; thao tác theo khoảng ghi d_from, d_to.
create table if not exists rate_change (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id int references app_user(id), user_name text not null,
  action text not null check (action in ('edit', 'add', 'delete', 'restore', 'scale', 'undo')),
  market_id text, kind text, d date, d_from date, d_to date,
  old jsonb, new jsonb, count int, reason text not null, batch_id int
);
create index if not exists rate_change_key on rate_change(market_id, kind, d);
