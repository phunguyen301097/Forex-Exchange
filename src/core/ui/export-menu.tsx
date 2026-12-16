import React, { useState } from 'react';
import { Dropdown, Button, Modal, DatePicker, Select, Checkbox, Flex, Typography, App as AntApp } from 'antd';
import { DownloadOutlined, DownOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { TODAY, ymd } from '../config.ts';
import { M } from '../store/data.ts';
import { get } from '../api/client.ts';
import { makeXlsx, download } from '../lib/xlsx.ts';
import { historySheets, sheetRowCount } from '../lib/history-xlsx.ts';
import { logExport } from './kit.tsx';
import type { GroupedRates } from '../../../shared/contracts/rates.ts';

// Nút "Xuất Excel" dùng chung cho Báo cáo và Dự báo: một menu thay vì nhiều nút.
// 1) Đang hiển thị: file của chính trang (khoảng, mốc đang chọn).
// 2) Lịch sử theo khoảng thời gian: chọn từ ngày, đến ngày, thị trường.
// 3) Toàn bộ lịch sử: mọi thị trường, từ ngày có số đầu tiên.
// Mục 2 và 3 theo bố cục file Input của P.ĐTTC (mỗi thị trường một sheet), nạp lại được ở Quản trị › Dữ liệu lịch sử.

export function ExportMenu({ current, marketId, label = 'Xuất Excel', disabled }: { current: { label: string; run: () => void }; marketId: string; label?: string; disabled?: boolean }) {
  const { message } = AntApp.useApp();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs(new Date(TODAY.getFullYear(), 0, 1)), dayjs(TODAY)]);
  const [ids, setIds] = useState<string[]>([marketId]);
  const [fill, setFill] = useState(true);

  const run = async (from: string | null, to: string | null, pick: string[]) => {
    setBusy(true);
    try {
      const q = new URLSearchParams(); if (from) q.set('from', from); if (to) q.set('to', to);
      const r = await get<{ from: string; to: string; rates: GroupedRates }>('rates/export' + (q.size ? '?' + q : ''));
      const ms = M.filter(m => pick.includes(m.id)).map(m => ({ id: m.id, name: m.name, cur: m.cur, dec: m.dec, hasFree: !!m.fr }));
      const sh = historySheets(ms, r.rates, from || r.from, to || r.to, fill);
      const n = sheetRowCount(sh);
      if (!n) { message.info('Không có số nào trong khoảng đã chọn'); return; }
      const tag = from ? `${from}_${to}` : 'toan-bo';
      download(makeXlsx(sh), `Lich_su_ty_gia_${tag}.xlsx`);
      logExport(`Xuất Excel lịch sử tỷ giá ${ms.length} thị trường (${from ? from + ' đến ' + to : 'toàn bộ'}, ${n} dòng)`);
      message.success(`Đã tạo file ${ms.length} sheet, ${n.toLocaleString('vi-VN')} dòng`);
      setOpen(false);
    } catch (e) { message.error((e as Error).message || 'Không tải được lịch sử'); }
    finally { setBusy(false); }
  };

  const items = [
    { key: 'cur', label: current.label },
    { key: 'range', label: 'Lịch sử theo khoảng thời gian…' },
    { key: 'all', label: 'Toàn bộ lịch sử, tất cả thị trường' },
  ];
  const onClick = ({ key }: { key: string }) => {
    if (key === 'cur') current.run();
    else if (key === 'range') { setIds([marketId]); setOpen(true); }
    else void run(null, null, M.map(m => m.id));
  };
  return (
    <>
      <Dropdown trigger={['click']} disabled={disabled || busy} menu={{ items, onClick }}>
        <Button icon={<DownloadOutlined />} loading={busy}>{label} <DownOutlined /></Button>
      </Dropdown>
      <Modal open={open} title="Xuất lịch sử tỷ giá" okText="Tạo file" cancelText="Đóng" confirmLoading={busy} onCancel={() => setOpen(false)}
        okButtonProps={{ disabled: !ids.length }} onOk={() => run(ymd(range[0].toDate()), ymd(range[1].toDate()), ids)}>
        <Flex vertical gap={12}>
          <div><Typography.Text type="secondary">Khoảng thời gian</Typography.Text><br />
            <DatePicker.RangePicker format="DD/MM/YYYY" value={range} allowClear={false} disabledDate={d => d.isAfter(dayjs(TODAY), 'day')}
              presets={[{ label: 'Năm nay', value: [dayjs(new Date(TODAY.getFullYear(), 0, 1)), dayjs(TODAY)] }, { label: 'Năm trước', value: [dayjs(new Date(TODAY.getFullYear() - 1, 0, 1)), dayjs(new Date(TODAY.getFullYear() - 1, 11, 31))] }, { label: '12 tháng gần nhất', value: [dayjs(TODAY).subtract(1, 'year').add(1, 'day'), dayjs(TODAY)] }]}
              onChange={v => v && v[0] && v[1] && setRange([v[0], v[1]])} /></div>
          <div><Typography.Text type="secondary">Thị trường (mỗi thị trường một sheet)</Typography.Text>
            <Select mode="multiple" style={{ width: '100%' }} value={ids} onChange={setIds} options={M.map(m => ({ value: m.id, label: `${m.name} (USD/${m.cur})` }))}
              popupRender={menu => <>{menu}<Flex gap={8} style={{ padding: 8 }}><Button size="small" onClick={() => setIds(M.map(m => m.id))}>Chọn tất cả</Button><Button size="small" onClick={() => setIds([])}>Bỏ chọn</Button></Flex></>} /></div>
          <Checkbox checked={fill} onChange={e => setFill(e.target.checked)}>Có cả cuối tuần và ngày lễ, lấy số ngày trước như file Input</Checkbox>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>Cột Ngày, Tháng, Năm, giá mua, bán, trung bình (và giá tự do nếu có), giống file Input của P.ĐTTC nên nạp lại được.</Typography.Text>
        </Flex>
      </Modal>
    </>
  );
}
