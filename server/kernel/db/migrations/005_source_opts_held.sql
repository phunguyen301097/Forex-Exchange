-- Góp ý P.ĐTTC 16/12 (victor duyệt 17/12):
-- 1) Tham số riêng của bộ đọc (dòng, cột, hệ số) và hạn nhập bù cho từng nguồn, sửa ở Quản trị › Nguồn.
-- 2) Loại số mới "held": giữ số ngày gần nhất khi đóng cảnh báo hoặc quá hạn nhập bù; bot hoặc chuyên viên thay khi có số.
-- 3) Sửa một lần dữ liệu đã lưu theo quy tắc mới: Myanmar mua bán theo hệ số, Peru lùi một ngày (số công bố ngày n+1 dùng cho ngày n).
alter table source add column if not exists opts jsonb not null default '{}'::jsonb;
alter table source add column if not exists deadline text not null default '17:30';

alter table rate drop constraint if exists rate_flag_check;
alter table rate add constraint rate_flag_check check (flag in ('auto', 'manual', 'history', 'held'));

update source set opts = '{"row": "50-100", "buyCol": "BILL"}'::jsonb, rule = 'Dòng USD 50-100: Mua = cột BILL, Bán = Sell Rates' where reader = 'bcel';
update source set opts = '{"buyPct": 99.7, "sellPct": 100.3}'::jsonb, rule = 'Giá CBM là trung bình; Mua = TB × 99,7%, Bán = TB × 100,3%' where reader = 'cbm';
update source set opts = '{"rows": 10}'::jsonb where reader = 'binance';
update source set rule = 'Số công bố ngày n+1 dùng cho ngày n' where reader = 'sunat';

-- Myanmar: các dòng bot đã lưu tính lại theo hệ số (trung bình giữ nguyên)
update rate set buy = mid * 0.997, sell = mid * 1.003
where market_id = 'mm' and kind = 'listed' and flag = 'auto';
update rate_tick set buy = mid * 0.997, sell = mid * 1.003
where market_id = 'mm' and kind = 'listed';

-- Peru: bot đã ghi số công bố ngày n+1 vào ngày n+1 từ 15/12; chuyển về ngày n. Chỉ đụng dòng bot, không đè số nhập tay hay lịch sử.
create temporary table pe_fix on commit drop as
  select * from rate where market_id = 'pe' and kind = 'listed' and flag = 'auto' and d >= date '2026-12-15';
delete from rate r using pe_fix f where r.market_id = f.market_id and r.kind = f.kind and r.d = f.d;
insert into rate(market_id, kind, d, buy, sell, mid, flag, source, src_time, bot_mid, bot_src_time, updated_at, updated_by)
  select market_id, kind, d - 1, buy, sell, mid, flag, source, src_time, bot_mid, bot_src_time, updated_at, updated_by from pe_fix
  on conflict (market_id, kind, d) do update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, source = excluded.source,
    src_time = excluded.src_time, bot_mid = excluded.bot_mid, bot_src_time = excluded.bot_src_time, updated_at = excluded.updated_at
  where rate.flag = 'auto';
update rate_tick set d = d - 1 where market_id = 'pe' and kind = 'listed' and d >= date '2026-12-15';
insert into audit_log(user_name, type, action, detail)
  select 'Hệ thống', 'Sửa số liệu', 'Peru: chuyển ' || count(*) || ' dòng bot về ngày công bố trước 1 ngày (quy tắc số ngày n lấy số công bố ngày n+1)', '{}'::jsonb
  from pe_fix having count(*) > 0;
