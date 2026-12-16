import React, { useMemo, useState } from 'react';
import { Card, Statistic, Row, Col, Flex, Button, Segmented, Checkbox, Typography, Empty } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { MO, monthLabel, ymd } from '../../core/config.ts';
import { L, D, N, fmt, pct, dstr, buy, sell, planAt, srcAt, isWk, QT06, yearAgo } from '../../core/store/data.ts';
import { DevTag, FlagTag, logExport, RTable, Chg } from '../../core/ui/kit.tsx';
import { makeXlsx, download } from '../../core/lib/xlsx.ts';
import { ExportMenu } from '../../core/ui/export-menu.tsx';

import { RateChart, series } from '../../core/ui/rate-chart.tsx';
import type { SeriesKey } from '../../core/ui/rate-chart.tsx';
import type { MarketView } from '../../core/store/data.ts';
import type { Cell, CellStyle, Sheet } from '../../core/lib/xlsx.ts';

/* ---------------- Báo cáo (TN07–09, ĐX4) ---------------- */
const RANGES = (): Record<string, number> => ({ '1T': 30, '3T': 91, '1N': 365, '5N': 1826, ['Từ ' + D[0].getFullYear()]: N });
// Nội dung trang Báo cáo (#bao-cao/<mã>): thực tế so kế hoạch và cùng kỳ năm trước, bảng số liệu, xuất file.
export function ReportTab({ m }: { m: MarketView }) {
  const mid = m.id;
  const RG = RANGES();
  const [rg, setRg] = useState<string>('3T');
  const [keys, setKeys] = useState<SeriesKey[]>(['mid', 'plan', 'ly']);
  const from = Math.max(0, L - RG[rg] + 1);
  const span = L - from + 1, step = span > 1900 ? 21 : span > 400 ? 5 : 1;
  const data = useMemo(() => series(m, from, L, step), [mid, rg, m.mid]);
  const vals: number[] = []; for (let i = from; i <= L; i++) { const v = m.mid[i]; if (!isWk(i) && v != null) vals.push(v); }
  const first = vals.length ? m.mid.slice(from).find(v => v != null) : null;
  const hi = vals.length ? Math.max(...vals) : null, lo = vals.length ? Math.min(...vals) : null, avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, chg = first ? ((m.mid[L] as number) / first - 1) * 100 : null;
  const pl = planAt(m, L), ya = yearAgo(L), lyV = ya != null ? m.mid[ya] : null;
  const planDev = pl ? ((m.mid[L] as number) / pl - 1) * 100 : null, yoy = lyV ? ((m.mid[L] as number) / lyV - 1) * 100 : null;
  type DayRow = { key: number; i: number; d: string; b: number | null; s: number | null; mid: number | null; fr: number | null; pl: number | null; ly: number | null; flag: string; src: string };
  const rows: DayRow[] = []; for (let i = L; i >= from && rows.length < 400; i--) rows.push({ key: i, i, d: dstr(D[i]), b: buy(m, i), s: sell(m, i), mid: m.mid[i], fr: m.fr ? m.fr[i] : null, pl: planAt(m, i), ly: yearAgo(i) != null ? m.mid[yearAgo(i) as number] : null, flag: m.flag[i], src: srcAt(m, i) });
  // Xuất Excel đúng khoảng đang chọn; PDF dùng chức năng in của trình duyệt (chọn "Lưu thành PDF")
  const exp = (k: string) => {
    if (k === 'PDF') { logExport(`Xuất PDF báo cáo USD/${m.cur} (${rg})`); window.print(); return; }
    const all: number[] = []; for (let i = L; i >= from; i--) if (!isWk(i)) all.push(i);
    const n = ('n' + Math.min(4, m.dec)) as CellStyle;
    const sheet: Sheet = { name: 'USD-' + m.cur, widths: [12, 12, 12, 12, ...(m.fr ? [12] : []), 12, 14, 16, 22, 14],
      rows: [[{ v: 'Ngày', s: 'b' as const }, { v: 'Mua', s: 'b' as const }, { v: 'Bán', s: 'b' as const }, { v: 'Trung bình', s: 'b' as const }, ...(m.fr ? [{ v: 'Tự do', s: 'b' as const }] : []), { v: 'Kế hoạch', s: 'b' as const }, { v: 'Lệch KH (%)', s: 'b' as const }, { v: 'Cùng kỳ năm trước', s: 'b' as const }, { v: 'Nguồn', s: 'b' as const }, { v: 'Trạng thái', s: 'b' as const }],
        ...all.map((i): Cell[] => { const p2 = planAt(m, i), y = yearAgo(i); return [dstr(D[i]), { v: buy(m, i), s: n }, { v: sell(m, i), s: n }, { v: m.mid[i], s: n }, ...(m.fr ? [{ v: m.fr[i], s: n }] : []), { v: p2, s: n }, { v: p2 && m.mid[i] ? (m.mid[i] / p2 - 1) * 100 : null, s: 'n2' as const }, { v: y != null ? m.mid[y] : null, s: n }, srcAt(m, i), m.flag[i] === 'Lỗi nguồn' ? 'Chưa có số' : m.flag[i]]; })] };
    download(makeXlsx([sheet]), `bao-cao-ty-gia-${m.id}-${ymd(D[L])}.xlsx`);
    logExport(`Xuất Excel báo cáo USD/${m.cur} (${rg}, ${all.length} ngày)`);
  };
  const opts: { label: string; value: SeriesKey }[] = [{ label: 'Mua', value: 'buy' }, { label: 'Bán', value: 'sell' }, { label: 'Trung bình', value: 'mid' }, { label: 'Kế hoạch', value: 'plan' }, { label: 'Cùng kỳ năm trước', value: 'ly' }, ...(m.fr ? [{ label: 'Tự do', value: 'fr' as const }] : [])];
  const shown = keys.filter(k => k !== 'fr' || m.fr);
  return (
    <>
      <Card style={{ marginBottom: 16 }}>
        <Flex gap={12} wrap align="center">
          <Segmented value={rg} onChange={setRg} options={Object.keys(RG)} />
          <Checkbox.Group value={shown} onChange={setKeys} options={opts} />
          <Flex gap={8} style={{ marginLeft: "auto" }}><ExportMenu marketId={m.id} current={{ label: `Đang hiển thị (${rg}, USD/${m.cur})`, run: () => exp('Excel') }} />
          <Button icon={<DownloadOutlined />} onClick={() => exp('PDF')}>Xuất PDF</Button></Flex>
        </Flex>
      </Card>
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Cao nhất kỳ" value={fmt(hi, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thấp nhất kỳ" value={fmt(lo, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Trung bình kỳ" value={fmt(avg, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thay đổi trong kỳ" value={chg ?? 0} formatter={() => <Chg v={chg} k="long" />} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Hôm nay so kế hoạch tháng" value={planDev ?? 0} formatter={() => <Chg v={planDev} k="plan" />} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="So cùng kỳ năm trước" value={yoy ?? 0} formatter={() => <Chg v={yoy} k="long" />} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Cùng kỳ năm trước" value={fmt(lyV, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title={`Kế hoạch ${monthLabel(MO).toLowerCase()}`} value={pl ? fmt(pl, m.dec) : 'Chưa có'} /></Card></Col>
      </Row>
      <Card title="Thực tế, kế hoạch và cùng kỳ năm trước" extra={step > 1 && <Typography.Text type="secondary">Hiển thị mỗi {step} ngày một điểm</Typography.Text>} style={{ marginBottom: 16 }}>
        {shown.length ? <RateChart m={m} data={data} keys={shown} height={340} /> : <Empty description="Chọn ít nhất một chuỗi" />}
      </Card>
      <Card title="Bảng số liệu theo ngày" extra={<Typography.Text type="secondary">Cuối tuần, ngày lễ lấy tỷ giá ngày công bố gần nhất trước đó (QT06)</Typography.Text>}>
        <RTable size="small" dataSource={rows} pagination={{ pageSize: 10, showSizeChanger: false }} scroll={{ x: 1100 }} columns={[
          { title: 'Ngày', dataIndex: 'd' },
          { title: 'Mua', dataIndex: 'b', align: 'right' as const, render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Bán', dataIndex: 's', align: 'right' as const, render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Trung bình', dataIndex: 'mid', align: 'right' as const, render: v => <span className="num">{fmt(v, m.dec)}</span> },
          ...(m.fr ? [{ title: 'Tự do', dataIndex: 'fr', align: 'right' as const, render: (v: number | null) => <span className="num">{fmt(v, m.dec)}</span> }] : []),
          { title: 'Kế hoạch', dataIndex: 'pl', align: 'right' as const, render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Lệch kế hoạch', key: 'pd', align: 'right' as const, render: (_, r) => <DevTag v={r.pl && r.mid ? (r.mid / r.pl - 1) * 100 : null} /> },
          { title: 'Cùng kỳ năm trước', dataIndex: 'ly', align: 'right' as const, render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Nguồn', dataIndex: 'src' },
          { title: 'Trạng thái', dataIndex: 'flag', render: f => <FlagTag f={f} /> },
        ]} />
      </Card>
    </>
  );
}
