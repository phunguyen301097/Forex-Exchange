-- Lược đồ ban đầu của hệ thống tỷ giá.
-- Quy ước: thời điểm lưu timestamptz (UTC); ngày tỷ giá lưu kiểu date theo giờ nước sở tại của thị trường.

create table app_user (
  id serial primary key,
  email text not null unique,
  name text not null,
  unit text not null default '',
  role text not null check (role in ('viewer', 'cv', 'admin')),
  pw_hash text,
  must_change boolean not null default true,
  active boolean not null default true,
  failed_count int not null default 0,
  locked_until timestamptz,
  last_login timestamptz,
  created_at timestamptz not null default now()
);

create table user_session (
  token_hash text primary key,
  user_id int not null references app_user(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ip text,
  ua text
);
create index user_session_user on user_session(user_id);

-- Nhật ký thao tác: chỉ ghi thêm, không sửa, không xoá (QT08)
create table audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id int references app_user(id),
  user_name text not null,
  type text not null,
  action text not null,
  detail jsonb,
  ip text
);
create index audit_log_at on audit_log(at desc);

create function audit_log_readonly() returns trigger language plpgsql as $$
begin
  raise exception 'Nhật ký thao tác chỉ được ghi thêm';
end
$$;
create trigger audit_log_ro before update or delete on audit_log for each row execute function audit_log_readonly();

create table setting (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by int references app_user(id)
);

create table market (
  id text primary key,
  ord int not null,
  name text not null,
  cur text not null,
  dec int not null default 2,
  tz text not null,
  i numeric,
  pi numeric,
  intra boolean not null default false,
  intra_note text,
  has_free boolean not null default false,
  rule text
);

create table source (
  id text primary key,
  market_id text not null references market(id),
  kind text not null check (kind in ('listed', 'free')),
  name text not null,
  url text not null,
  lvl text not null,
  reader text not null,
  rule text,
  run_at text not null,
  lag int not null default 0,
  retry int not null default 3,
  gap int not null default 10,
  fallback text not null default 'Nhập tay',
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table holiday (
  id serial primary key,
  md text,
  d date,
  markets text[] not null,
  note text not null,
  check ((md is null) <> (d is null))
);

create table rate (
  market_id text not null references market(id),
  kind text not null check (kind in ('listed', 'free')),
  d date not null,
  buy numeric,
  sell numeric,
  mid numeric not null,
  flag text not null check (flag in ('auto', 'manual', 'history')),
  source text,
  src_time text,
  updated_at timestamptz not null default now(),
  updated_by int references app_user(id),
  primary key (market_id, kind, d)
);
create index rate_d on rate(d);

-- Mỗi lần bot đọc được một số khác số trước: dùng cho chốt phiên trên Bảng điện và nến trong ngày
create table rate_tick (
  id bigserial primary key,
  market_id text not null references market(id),
  kind text not null,
  d date not null,
  at timestamptz not null default now(),
  buy numeric,
  sell numeric,
  mid numeric not null
);
create index rate_tick_md on rate_tick(market_id, kind, d, at);

-- Lịch sử sửa số liệu nghiệp vụ (nhập tay, nhập bù)
create table rate_edit (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id int references app_user(id),
  user_name text not null,
  market_id text not null references market(id),
  kind text not null,
  d date not null,
  old_buy numeric, old_sell numeric, old_mid numeric,
  new_buy numeric, new_sell numeric, new_mid numeric,
  reason text not null
);

create table bot_run (
  id bigserial primary key,
  kind text not null,
  trigger text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  user_id int references app_user(id),
  summary jsonb
);
create index bot_run_kind_at on bot_run(kind, started_at desc);

create table bot_result (
  id bigserial primary key,
  run_id bigint references bot_run(id) on delete cascade,
  source_id text not null,
  at timestamptz not null default now(),
  status text not null,
  reason text,
  http int,
  ms int,
  buy numeric,
  sell numeric,
  src_date date,
  src_time text,
  note text,
  url text
);
create index bot_result_src_at on bot_result(source_id, at desc);

create table alert (
  id serial primary key,
  market_id text not null references market(id),
  kind text not null,
  d date not null,
  level text not null,
  title text not null,
  detail text,
  action text,
  open boolean not null default true,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by int references app_user(id),
  closed_note text,
  unique (market_id, kind, d)
);

create table news_item (
  id bigserial primary key,
  market_id text not null references market(id),
  title text not null,
  url text not null unique,
  domain text,
  lang text,
  country text,
  published_at timestamptz,
  tags text[] not null default '{}',
  source text not null,
  fetched_at timestamptz not null default now()
);
create index news_item_pub on news_item(published_at desc);

create table plan_version (
  id serial primary key,
  market_id text not null references market(id),
  year int not null,
  v int not null,
  eff date not null,
  vals numeric[] not null,
  note text not null,
  by_name text not null,
  user_id int references app_user(id),
  draft boolean not null default false,
  created_at timestamptz not null default now(),
  unique (market_id, year, v)
);

create table forecast_version (
  id serial primary key,
  v int not null unique,
  at date not null,
  by_name text not null,
  how text not null,
  vals jsonb not null,
  created_at timestamptz not null default now()
);

create table forecast_run (
  id serial primary key,
  at timestamptz not null default now(),
  user_name text not null,
  ms int,
  scope text,
  horizon text
);

-- Số chuyên viên nhập tay song song với bot trong giai đoạn đối chiếu (ĐX2)
create table parallel_entry (
  market_id text not null references market(id),
  kind text not null,
  d date not null,
  buy numeric,
  sell numeric,
  mid numeric not null,
  user_id int references app_user(id),
  at timestamptz not null default now(),
  primary key (market_id, kind, d)
);

create table import_batch (
  id serial primary key,
  at timestamptz not null default now(),
  user_name text not null,
  file text,
  rows int not null,
  ok int not null,
  note text
);

create table job_lock (
  name text primary key,
  until timestamptz not null
);
