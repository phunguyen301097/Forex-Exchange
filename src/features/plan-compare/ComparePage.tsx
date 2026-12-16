import React, { useState } from 'react';
import { Card, Row, Col, Flex, Tag, Select, Segmented, Typography, Alert, App as AntApp } from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import { ResponsiveContainer, XAxis, YAxis, Tooltip as RTooltip, Legend, CartesianGrid, BarChart, Bar, Cell, ReferenceLine } from 'recharts';
import { TODAY, Y, MO, dm, monthLabel } from '../../core/config.ts';
import { M, L, D, fmt, pct, dstr, verAt, S, endOf, actualEnd, vtgPlanEnd, fvDefault, fvPlanEnd } from '../../core/store/data.ts';
import { fcNow } from '../forecast/fc-store.ts';
import { PageHead, DevTag, useStore, useSer, EditBtn, useAction, RTable, useChartH } from '../../core/ui/kit.tsx';
import { post } from '../../core/api/client.ts';
import type { FcVersion } from '../../core/store/data.ts';

/* ---------------- So sánh kế hoạch ---------------- */
// Theo đề xuất P.ĐTTC: so tỷ giá trung bình thực tế cuối tháng (tháng đang chạy lấy số mới nhất) với tỷ giá kế hoạch cuối tháng,
// cho cả kế hoạch VTG và kế hoạch phần mềm dự báo (số dự báo đã chốt thành phiên bản).
// các tháng từ đầu năm đến tháng hiện tại; tháng đang chạy ghi đến ngày có số cuối
const months = () => [...Array(MO + 1)].map((_, i) => ({ value: i, label: monthLabel(i) + (i === MO ? ` (đến ${dm(TODAY)})` : '') }));
const devOf = (a: number | null | undefined, p: number | null | undefined) => (p && a ? (a / p - 1) * 100 : null);
export function Compare() {
  const c = useSer(), cmpH = useChartH(420);
  const { role } = useStore();
  const { modal } = AntApp.useApp();
  const act = useAction();
  const [mo, setMo] = useState<number>(MO);
  const [vno, setVno] = useState<number | null>(null);
  const [heatBy, setHeatBy] = useState<string>('vtg');
  const M0 = M[0];
  const vers = M0.fv.filter(v => M.some(m => m.fv.find(x => x.v === v.v)?.vals[mo] != null) && v.at <= D[Math.max(0, Math.min(L, endOf(mo)))]);
  const defV = M.map(m => fvDefault(m, mo)).find(Boolean) || null;
  const vSel = vno && vers.some(v => v.v === vno) ? vno : defV && defV.v;
  const rows = M.map(m => {
    const pl = vtgPlanEnd(m, mo), fp = fvPlanEnd(m, mo, vSel), act = actualEnd(m, mo);
    return { key: m.id, m, pl, v: verAt(m, new Date(Y, mo, 1))?.v, fp: fp && fp.val, act, dev: devOf(act, pl), devF: fp ? devOf(act, fp.val) : null };
  });
  const heat = M.map(m => ({ key: m.id, m, ...Object.fromEntries([...Array(12)].map((_, k) => { const p = heatBy === 'vtg' ? vtgPlanEnd(m, k) : fvPlanEnd(m, k)?.val; return [k, devOf(actualEnd(m, k), p)]; })) }));
  const bad = S.thr.planBad as number, warn = S.thr.planWarn as number;
  const hc = (v: number | null) => { if (v == null) return undefined; const a = Math.abs(v); return a >= bad ? 'rgba(236,70,71,.28)' : a >= warn ? 'rgba(242,166,0,.28)' : 'rgba(0,138,23,.14)'; };
  const barC = (v: number | null) => (v == null ? c.axis : Math.abs(v) >= bad ? '#ec4647' : Math.abs(v) >= warn ? '#f2a600' : '#008a17');
  const lock = () => modal.confirm({
    title: 'Chốt kế hoạch phần mềm dự báo?',
    content: 'Hệ thống lưu số dự báo hiện tại của các thị trường thành một phiên bản mới. Phiên bản này không đổi khi chạy lại dự báo.',
    okText: 'Chốt phiên bản', cancelText: 'Để sau',
    onOk: async () => {
      const vals: Record<string, Record<string, number>> = {};
      M.forEach(m => {
        const f = fcNow(m.id); if (!f) return;
        vals[m.id] = {}; f.hz.filter(z => z.kinds.includes('month')).forEach(z => { const d = new Date(z.t); vals[m.id][d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')] = z.ens; });
      });
      const r = await act(() => post<{ v: number }>('forecast/lock', { vals }), r => `Đã chốt phiên bản v${r.v}`);
      setVno(r.v);
    },
  });
  const vLabel = (v: FcVersion) => `v${v.v} · ${v.how === 'Chốt tay' ? 'chốt tay ' + dstr(v.at) : 'chốt ' + dstr(v.at)}`;
  return (
    <>
      <PageHead title="So sánh thực tế với kế hoạch" tn="TN09" desc={`Lệch dưới ${S.thr.planWarn}% là đạt, ${S.thr.planWarn}–${S.thr.planBad}% cần theo dõi, từ ${S.thr.planBad}% cần giải trình (ngưỡng giả định).`}
        extra={[<Select key="m" value={mo} onChange={v => { setMo(v); setVno(null); }} options={months()} style={{ width: 210 }} />,
          <EditBtn key="l" role={role} icon={<CheckCircleOutlined />} onClick={lock}>Chốt kế hoạch dự báo</EditBtn>]} />
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Lệch kế hoạch = tỷ giá trung bình thực tế cuối tháng so với tỷ giá kế hoạch cuối tháng"
        description={`Tháng đang chạy lấy số mới nhất (${dstr(D[L])}). Kế hoạch phần mềm dự báo là số dự báo đã chốt thành phiên bản: hệ thống tự chốt mỗi đầu tháng, P.ĐTTC có thể bấm chốt thêm. Chạy lại dự báo không làm đổi phiên bản đã chốt.`} />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card title={'Thực tế cuối tháng so với kế hoạch · ' + months()[mo].label}
            extra={<Flex align="center" gap={6}><Typography.Text type="secondary">Kế hoạch dự báo</Typography.Text>
              <Select size="small" value={vSel} onChange={setVno} style={{ width: 200 }} aria-label="Phiên bản kế hoạch dự báo" options={vers.map(v => ({ value: v.v, label: vLabel(v) + (defV && v.v === defV.v ? ' (mặc định)' : '') }))} /></Flex>}>
            <RTable size="middle" pagination={false} dataSource={rows} scroll={{ x: 760 }} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <b>{m.name}</b> },
              { title: 'KH VTG cuối tháng', dataIndex: 'pl', align: 'right' as const, render: (v, r) => (v == null ? <Typography.Text type="secondary">Chưa có</Typography.Text> : <span className="num">{fmt(v, r.m.dec)} <Tag style={{ marginInlineEnd: 0 }}>v{r.v}</Tag></span>) },
              { title: 'KH dự báo cuối tháng', dataIndex: 'fp', align: 'right' as const, render: (v, r) => <span className="num">{v == null ? '–' : fmt(v, r.m.dec)}</span> },
              { title: mo === 11 ? 'Thực tế mới nhất' : 'Thực tế cuối tháng', dataIndex: 'act', align: 'right' as const, render: (v, r) => <b className="num">{fmt(v, r.m.dec)}</b> },
              { title: 'Lệch KH VTG', dataIndex: 'dev', align: 'right' as const, render: v => <DevTag v={v} />, sorter: (a, b) => (a.dev as number) - (b.dev as number) },
              { title: 'Lệch KH dự báo', dataIndex: 'devF', align: 'right' as const, render: v => <DevTag v={v} />, sorter: (a, b) => (a.devF as number) - (b.devF as number) },
            ]} />
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Mức lệch theo thị trường (%)">
            <ResponsiveContainer width="100%" height={cmpH}>
              <BarChart data={rows.map(r => ({ n: r.m.name, dev: r.dev == null ? null : +r.dev.toFixed(2), devF: r.devF == null ? null : +r.devF.toFixed(2) }))} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid stroke={c.grid} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} />
                <YAxis type="category" dataKey="n" tick={{ fontSize: 12, fill: c.axis }} width={90} stroke={c.grid} />
                <RTooltip formatter={v => pct(v as number)} />
                <Legend />
                <ReferenceLine x={0} stroke={c.axis} />
                <Bar dataKey="dev" name="So KH VTG" fill={c.mid} radius={3} isAnimationActive={false}>{rows.map(r => <Cell key={r.key} fill={barC(r.dev)} />)}</Bar>
                <Bar dataKey="devF" name="So KH dự báo" fill={c.buy} radius={3} isAnimationActive={false} fillOpacity={0.75} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </Col>
      </Row>
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={16}>
          <Card title={`Bảng lệch theo tháng năm ${Y} (%)`} extra={<Segmented size="small" value={heatBy} onChange={setHeatBy} options={[{ value: 'vtg', label: 'So KH VTG' }, { value: 'fc', label: 'So KH dự báo' }]} />}>
            <RTable mobile="scroll" className="heat" size="small" pagination={false} dataSource={heat} scroll={{ x: 900 }} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => m.name, fixed: 'left' as const, width: 120 },
              ...[...Array(12)].map((_, k) => ({ title: 'T' + (k + 1), dataIndex: k, align: 'center' as const, onCell: (r: Record<number, number | null>) => ({ style: { background: hc(r[k]) } }), render: (v: number | null) => <span className="num">{v == null ? '–' : fmt(v, 1)}</span> })),
            ]} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{heatBy === 'fc' ? 'Mỗi tháng so với phiên bản kế hoạch dự báo chốt đầu tháng đó.' : 'Mỗi tháng so với phiên bản kế hoạch VTG có hiệu lực của tháng đó.'}</Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title="Phiên bản kế hoạch dự báo">
            <RTable size="small" rowKey="v" pagination={{ pageSize: 6, showSizeChanger: false }} dataSource={[...M0.fv].reverse()} columns={[
              { title: 'Bản', dataIndex: 'v', render: v => <b>v{v}</b> },
              { title: 'Chốt ngày', dataIndex: 'at', render: v => dstr(v) },
              { title: 'Cách chốt', dataIndex: 'how', render: v => <Tag color={v === 'Chốt tay' ? 'blue' : 'default'}>{v}</Tag> },
              { title: 'Người', dataIndex: 'by' },
            ]} />
          </Card>
        </Col>
      </Row>
    </>
  );
}
