import React, { useMemo, useState } from 'react';
import { Card, Table, Statistic, Row, Col, Flex, Tag, Button, Select, Segmented, Checkbox, Modal, Form, InputNumber, Input, DatePicker, Timeline, Typography, Empty, Alert, Tooltip, App as AntApp, Result } from 'antd';
import { ExclamationCircleOutlined, WarningOutlined, CheckCircleOutlined, DownloadOutlined, EditOutlined, PlusOutlined, PlayCircleOutlined, ThunderboltOutlined, CloseCircleOutlined, MinusOutlined } from '@ant-design/icons';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip as RTooltip, Legend, CartesianGrid, BarChart, Bar, Cell, ComposedChart, Area, ReferenceLine } from 'recharts';
import dayjs from 'dayjs';
import { CFG, TODAY, Y, MO, dmy, dm, at, monthLabel } from '../config.js';
import { M, MP, L, D, N, fmt, pct, dstr, buy, sell, planAt, freeDev, srcAt, verAt, monthAvg, firstOf, S, RD, RC, dayIdx, isWk, ME, RN, QT06, endOf, actualEnd, vtgPlanEnd, fvDefault, fvPlanEnd, AUTO_FROM_S, PAR_FROM_S } from '../data.js';
import { fcNow, useForecast } from '../fcStore.js';
import { PageHead, DevTag, FlagTag, useStore, useSer, EditBtn, canEdit, go, logAct, ItemList, chCol, signedPct } from '../ui.jsx';

const mOpts = M.map(m => ({ value: m.id, label: `${m.name} (${m.cur})` }));
const shortD = t => String(t.getDate()).padStart(2, '0') + '/' + String(t.getMonth() + 1).padStart(2, '0') + '/' + String(t.getFullYear()).slice(2);
const tipFmt = dec => v => (Array.isArray(v) ? v.map(x => fmt(x, dec)).join(' – ') : fmt(v, dec));
const axisFmt = v => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

function series(m, from, to, step = 1) {
  const out = [];
  const pt = i => ({ d: shortD(D[i]), i, buy: buy(m, i), sell: sell(m, i), mid: m.mid[i], fr: m.fr ? m.fr[i] : null, plan: planAt(m, i), ly: i >= 365 ? m.mid[i - 365] : null });
  for (let i = from; i <= to; i += step) out.push(pt(i));
  if (out.length && out[out.length - 1].i !== to) out.push(pt(to));
  return out;
}

function RateChart({ m, data, keys, height = 300 }) {
  const c = useSer();
  const names = { buy: 'Mua', sell: 'Bán', mid: 'Trung bình', fr: 'Tự do', plan: 'Kế hoạch', ly: 'Cùng kỳ năm trước' };
  const col = { buy: c.buy, sell: c.sell, mid: c.mid, fr: c.free, plan: c.plan, ly: c.axis };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="d" tick={{ fontSize: 11, fill: c.axis }} minTickGap={40} stroke={c.grid} />
        <YAxis tick={{ fontSize: 11, fill: c.axis }} domain={['auto', 'auto']} tickFormatter={axisFmt} width={70} stroke={c.grid} />
        <RTooltip formatter={tipFmt(m.dec)} />
        {keys.length > 1 && <Legend />}
        {keys.map(k => <Line key={k} type="monotone" dataKey={k} name={names[k]} stroke={col[k]} strokeWidth={2} dot={false} strokeDasharray={k === 'plan' ? '6 4' : k === 'ly' ? '2 3' : undefined} isAnimationActive={false} connectNulls />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

/* ---------------- Tổng quan ---------------- */
// Theo đề xuất P.ĐTTC: 4 ô số (đã có số hôm nay, tăng mạnh nhất, lệch kế hoạch lớn nhất, tin tức trong ngày),
// bảng biến động thực tế, bảng dự báo tóm tắt (chi tiết ở trang Dự báo), biểu đồ biến động và tin tức.
// Tin tức là dữ liệu mẫu cho tới khi P.ĐTTC gửi file .md (câu D1).
const NEWS = [
  { m: 'la', t: '09:15', ti: '[Tin mẫu] Ngân hàng Trung ương Lào công bố biên độ tỷ giá tham chiếu tuần mới', tag: 'Chính sách' },
  { m: 'mz', t: '10:40', ti: '[Tin mẫu] Banco de Moçambique giữ nguyên lãi suất điều hành sau cuộc họp tháng này', tag: 'Lãi suất' },
  { m: 'bi', t: '14:05', ti: '[Tin mẫu] Burundi điều chỉnh tỷ giá chính thức, chênh lệch với thị trường tự do thu hẹp', tag: 'Tỷ giá' },
  { m: 'mm', t: '15:30', ti: '[Tin mẫu] Myanmar siết quy định chuyển ngoại tệ qua kênh không chính thức', tag: 'Quản lý ngoại hối' },
];
const CHG = [{ value: 'd', label: 'Hôm trước' }, { value: 'mo', label: 'Đầu tháng' }, { value: 'y', label: 'Đầu năm' }];
const chgRow = m => {
  const mid = m.mid[L], prevI = (() => { let i = L - 1; while (i > 0 && isWk(i)) i--; return i; })();
  const mo0 = dayIdx(Y, MO, 1) - 1, y0 = dayIdx(Y, 0, 1) - 1; // chốt cuối tháng trước, cuối năm trước
  return { d: (mid / m.mid[prevI] - 1) * 100, mo: (mid / m.mid[mo0] - 1) * 100, y: (mid / m.mid[y0] - 1) * 100 };
};
const firstKind = (hz, k) => hz.find(z => z.kinds.includes(k));
export function Overview() {
  const c = useSer();
  const [up, setUp] = useState('d');
  const [cm, setCm] = useState('vn');
  const { fc } = useForecast();
  const rows = M.map(m => ({ key: m.id, m, mid: m.mid[L], ...chgRow(m), pl: vtgPlanEnd(m, MO), dev: (actualEnd(m, MO) / vtgPlanEnd(m, MO) - 1) * 100, flag: m.flag[L], f: fc[m.id] }));
  const got = rows.filter(r => r.flag === 'Tự động' || r.flag === 'Thủ công').length;
  const top = rows.reduce((a, r) => (r[up] > a[up] ? r : a), rows[0]);
  const maxDev = rows.reduce((a, r) => (Math.abs(r.dev) > Math.abs(a.dev) ? r : a), rows[0]);
  const openA = S.alerts.filter(a => a.open);
  const hz0 = rows[0].f ? rows[0].f.hz : [];
  const hM = firstKind(hz0, 'month'), hQ = firstKind(hz0, 'quarter'), hY = firstKind(hz0, 'year');
  const same = hM && hQ && hY && hM.k === hQ.k && hQ.k === hY.k;
  const fcCol = (h, title) => ({ title: <Tooltip title={h ? h.label : ''}>{title}</Tooltip>, key: title, align: 'right', render: (_, r) => { const z = r.f && h && r.f.hz.find(q => q.k === h.k); return z ? <span className="num" style={{ color: chCol((z.ens / r.f.last - 1) * 100) }}>{signedPct((z.ens / r.f.last - 1) * 100)}</span> : '…'; } });
  const cr = chgRow(MP[cm]);
  const chartData = CHG.map(o => ({ n: 'So ' + o.label.toLowerCase(), v: +cr[o.value].toFixed(2) }));
  const pc = v => <span className="num" style={{ color: chCol(v) }}>{signedPct(v)}</span>;
  return (
    <>
      <PageHead title="Tổng quan" tn="TN07 · TN09" desc={`Tóm tắt tỷ giá USD ngày ${dstr(D[L])} của 9 thị trường. Bấm vào một mục để mở trang chi tiết.`}
        extra={[<Button key="b" type="primary" onClick={() => go('bang-dien')}>Mở bảng điện</Button>]} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card hoverable onClick={() => go('bang-dien')} style={{ height: '100%' }}><Statistic title="Thị trường đã có số hôm nay" value={got} suffix="/ 9" /></Card></Col>
        <Col xs={12} lg={6}><Card style={{ height: '100%' }}>
          <Statistic title={<Tooltip title="Giả định D6: chỉ tính chiều tăng của giá niêm yết trung bình, chờ P.ĐTTC xác nhận">Tăng mạnh nhất · {top.m.name}</Tooltip>} value={signedPct(top[up])} styles={{ content: { color: chCol(top[up]) } }} />
          <Segmented size="small" style={{ marginTop: 8 }} value={up} onChange={setUp} options={CHG} />
        </Card></Col>
        <Col xs={12} lg={6}><Card hoverable onClick={() => go('so-sanh')} style={{ height: '100%' }}><Statistic title={<Tooltip title={`Tỷ giá trung bình mới nhất so với tỷ giá kế hoạch VTG cuối ${monthLabel(MO).toLowerCase()}`}>Lệch kế hoạch lớn nhất · {maxDev.m.name}</Tooltip>} value={signedPct(maxDev.dev)} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>So kế hoạch cuối {monthLabel(MO).toLowerCase()}</Typography.Text></Card></Col>
        <Col xs={12} lg={6}><Card style={{ height: '100%' }}><Statistic title="Tin tức trong ngày" value={NEWS.length} suffix="tin" />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>Dữ liệu mẫu, chờ file .md (D1)</Typography.Text></Card></Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card title="Biến động thực tế" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>Giá niêm yết trung bình · bấm một dòng để mở biểu đồ</Typography.Text>}>
            <Table size="small" pagination={false} scroll={{ x: 620 }} dataSource={rows} rowClassName={() => 'clickable-row'} onRow={r => ({ onClick: () => go('bieu-do/' + r.m.id) })} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <div><b>{m.name}</b><div style={{ fontSize: 12, opacity: .65 }}>USD/{m.cur}</div></div> },
              { title: 'Trung bình ' + dstr(D[L]).slice(0, 5), dataIndex: 'mid', align: 'right', render: (v, r) => <b className="num">{fmt(v, r.m.dec)}</b> },
              { title: 'So hôm trước', dataIndex: 'd', align: 'right', render: pc, sorter: (a, b) => a.d - b.d },
              { title: 'So đầu tháng', dataIndex: 'mo', align: 'right', render: pc, sorter: (a, b) => a.mo - b.mo },
              { title: 'So đầu năm', dataIndex: 'y', align: 'right', render: pc, sorter: (a, b) => a.y - b.y },
              { title: 'Trạng thái', dataIndex: 'flag', render: f => <FlagTag f={f} /> },
            ]} />
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>Đầu tháng, đầu năm là tỷ giá chốt ngày cuối tháng, cuối năm trước. Bảng biến động giá tự do chờ P.ĐTTC xác nhận (D7).</Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Biểu đồ biến động" extra={<Select size="small" value={cm} onChange={setCm} options={mOpts} style={{ width: 170 }} aria-label="Thị trường biểu đồ biến động" />}>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={chartData} margin={{ top: 16, right: 12, left: 0 }}>
                <CartesianGrid stroke={c.grid} vertical={false} />
                <XAxis dataKey="n" tick={{ fontSize: 12, fill: c.axis }} stroke={c.grid} />
                <YAxis tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} width={48} tickFormatter={v => v + '%'} />
                <RTooltip formatter={v => signedPct(v)} />
                <ReferenceLine y={0} stroke={c.axis} />
                <Bar dataKey="v" name="Biến động" radius={4} isAnimationActive={false} label={{ position: 'top', fontSize: 12, fill: c.axis, formatter: v => signedPct(v) }}>
                  {chartData.map((d, k) => <Cell key={k} fill={chCol(d.v)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>Đỏ: tỷ giá tăng, nội tệ yếu đi. Xanh: tỷ giá giảm. <a onClick={() => go('bieu-do/' + cm)}>Mở biểu đồ {MP[cm].name}</a></Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={15}>
          <Card title="Dự báo" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>% so với hôm nay · bấm một dòng để mở trang Dự báo</Typography.Text>}>
            <Table size="small" pagination={false} scroll={{ x: 560 }} dataSource={rows} rowClassName={() => 'clickable-row'} onRow={r => ({ onClick: () => go('du-bao/' + r.m.id) })} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <b>{m.name}</b> },
              { title: 'Hôm nay', dataIndex: 'mid', align: 'right', render: (v, r) => <span className="num">{fmt(v, r.m.dec)}</span> },
              ...[[hM, 'tháng'], [hQ, 'quý'], [hY, 'năm']].filter(([h]) => h).reduce((a, [h, w]) => { const o = a.find(x => x.h.k === h.k); if (o) o.w.push(w); else a.push({ h, w: [w] }); return a; }, [])
                .map(({ h, w }) => fcCol(h, 'Đến cuối ' + w.join(', ') + (w.includes('năm') ? ' nay' : ' này'))),
            ]} />
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>
              {same ? `Cuối tháng, cuối quý và cuối năm nay cùng là ${hM.date} nên gộp một cột. ` : ''}Số Ensemble trên dữ liệu mẫu; dải tin cậy, các mốc xa hơn và file Excel ở trang Dự báo.
            </Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Tin tức tác động tỷ giá" extra={<Tag color="warning">Dữ liệu mẫu · chờ file .md</Tag>} style={{ marginBottom: 16 }}>
            <ItemList empty="Chưa có tin" items={NEWS.map((n, k) => ({ key: k, icon: <Tag style={{ marginInlineEnd: 0 }}>{n.t}</Tag>, title: MP[n.m].name + ' · ' + n.tag, desc: n.ti }))} />
          </Card>
          <Card title="Việc cần xử lý hôm nay">
            <ItemList empty="Không còn việc nào" items={openA.map(a => ({ key: a.id,
              icon: a.lvl === 'error' ? <CloseCircleOutlined style={{ color: '#cf1322', fontSize: 18 }} /> : <WarningOutlined style={{ color: '#d48806', fontSize: 18 }} />,
              title: MP[a.m].name, desc: a.ti, actions: [<Button key="x" size="small" onClick={() => go('canh-bao')}>{a.act}</Button>] }))} />
          </Card>
        </Col>
      </Row>
    </>
  );
}

/* ---------------- Báo cáo (TN07–09, ĐX4) ---------------- */
const RANGES = { '1T': 30, '3T': 91, '1N': 365, '5N': 1826, 'Từ 2016': N };
// Nội dung trang Báo cáo (#bao-cao/<mã>): thực tế so kế hoạch và cùng kỳ năm trước, bảng số liệu, xuất file.
export function ReportTab({ m }) {
  const { message } = AntApp.useApp();
  const mid = m.id;
  const [rg, setRg] = useState('3T');
  const [keys, setKeys] = useState(['mid', 'plan', 'ly']);
  const from = Math.max(0, L - RANGES[rg] + 1);
  const span = L - from + 1, step = span > 1900 ? 21 : span > 400 ? 5 : 1;
  const data = useMemo(() => series(m, from, L, step), [mid, rg]);
  const vals = []; for (let i = from; i <= L; i++) if (!isWk(i)) vals.push(m.mid[i]);
  const hi = Math.max(...vals), lo = Math.min(...vals), avg = vals.reduce((a, b) => a + b, 0) / vals.length, chg = (m.mid[L] / m.mid[from] - 1) * 100;
  const planDev = (m.mid[L] / planAt(m, L) - 1) * 100, yoy = (m.mid[L] / m.mid[L - 365] - 1) * 100;
  const rows = []; for (let i = L; i >= from && rows.length < 400; i--) rows.push({ key: i, i, d: dstr(D[i]), b: buy(m, i), s: sell(m, i), mid: m.mid[i], fr: m.fr ? m.fr[i] : null, pl: planAt(m, i), ly: i >= 365 ? m.mid[i - 365] : null, flag: m.flag[i], src: srcAt(m, i) });
  const exp = k => message.info(`Bản demo không tải file. Hệ thống thật sẽ xuất ${k} theo đúng bộ lọc đang chọn.`);
  const opts = [{ label: 'Mua', value: 'buy' }, { label: 'Bán', value: 'sell' }, { label: 'Trung bình', value: 'mid' }, { label: 'Kế hoạch', value: 'plan' }, { label: 'Cùng kỳ năm trước', value: 'ly' }, ...(m.fr ? [{ label: 'Tự do', value: 'fr' }] : [])];
  const shown = keys.filter(k => k !== 'fr' || m.fr);
  return (
    <>
      <Card style={{ marginBottom: 16 }}>
        <Flex gap={12} wrap align="center">
          <Segmented value={rg} onChange={setRg} options={Object.keys(RANGES)} />
          <Checkbox.Group value={shown} onChange={setKeys} options={opts} />
          <Flex gap={8} style={{ marginLeft: "auto" }}><Button icon={<DownloadOutlined />} onClick={() => exp('Excel')}>Xuất Excel</Button>
          <Button icon={<DownloadOutlined />} onClick={() => exp('PDF')}>Xuất PDF</Button></Flex>
        </Flex>
      </Card>
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Cao nhất kỳ" value={fmt(hi, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thấp nhất kỳ" value={fmt(lo, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Trung bình kỳ" value={fmt(avg, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thay đổi trong kỳ" value={pct(chg)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Hôm nay so kế hoạch tháng" value={pct(planDev)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="So cùng kỳ năm trước" value={pct(yoy)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Cùng kỳ năm trước" value={fmt(m.mid[L - 365], m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title={`Kế hoạch ${monthLabel(MO).toLowerCase()}`} value={fmt(planAt(m, L), m.dec)} /></Card></Col>
      </Row>
      <Card title="Thực tế, kế hoạch và cùng kỳ năm trước" extra={step > 1 && <Typography.Text type="secondary">Hiển thị mỗi {step} ngày một điểm</Typography.Text>} style={{ marginBottom: 16 }}>
        {shown.length ? <RateChart m={m} data={data} keys={shown} height={340} /> : <Empty description="Chọn ít nhất một chuỗi" />}
      </Card>
      <Card title="Bảng số liệu theo ngày" extra={<Typography.Text type="secondary">{m.id === 'vn' ? `Trước ${AUTO_FROM_S} là số lịch sử của MB Bank · ` : ''}Cuối tuần, ngày lễ lấy tỷ giá ngày công bố gần nhất trước đó (QT06)</Typography.Text>}>
        <Alert type="info" showIcon style={{ marginBottom: 12 }} title={QT06} />
        <Table size="small" dataSource={rows} pagination={{ pageSize: 10, showSizeChanger: false }} scroll={{ x: 1100 }} columns={[
          { title: 'Ngày', dataIndex: 'd' },
          { title: 'Mua', dataIndex: 'b', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Bán', dataIndex: 's', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Trung bình', dataIndex: 'mid', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          ...(m.fr ? [{ title: 'Tự do', dataIndex: 'fr', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> }] : []),
          { title: 'Kế hoạch', dataIndex: 'pl', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Lệch kế hoạch', key: 'pd', align: 'right', render: (_, r) => <DevTag v={(r.mid / r.pl - 1) * 100} /> },
          { title: 'Cùng kỳ năm trước', dataIndex: 'ly', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Nguồn', dataIndex: 'src' },
          { title: 'Trạng thái', dataIndex: 'flag', render: f => <FlagTag f={f} /> },
        ]} />
      </Card>
    </>
  );
}

/* ---------------- So sánh kế hoạch ---------------- */
// Theo đề xuất P.ĐTTC: so tỷ giá trung bình thực tế cuối tháng (tháng đang chạy lấy số mới nhất) với tỷ giá kế hoạch cuối tháng,
// cho cả kế hoạch VTG và kế hoạch phần mềm dự báo (số dự báo đã chốt thành phiên bản).
// các tháng từ đầu năm đến tháng hiện tại; tháng đang chạy ghi đến ngày có số cuối
const MONTHS = [...Array(MO + 1)].map((_, i) => ({ value: i, label: monthLabel(i) + (i === MO ? ` (đến ${dm(TODAY)})` : '') }));
const devOf = (a, p) => (p ? (a / p - 1) * 100 : null);
export function Compare() {
  const c = useSer();
  const { role, bump } = useStore();
  const { message, modal } = AntApp.useApp();
  const [mo, setMo] = useState(MO);
  const [vno, setVno] = useState(null);
  const [heatBy, setHeatBy] = useState('vtg');
  const vers = MP.vn.fv.filter(v => v.vals[mo] != null && v.at <= D[Math.min(L, endOf(mo))]);
  const defV = fvDefault(MP.vn, mo);
  const vSel = vno && vers.some(v => v.v === vno) ? vno : defV && defV.v;
  const rows = M.map(m => {
    const pl = vtgPlanEnd(m, mo), fp = fvPlanEnd(m, mo, vSel), act = actualEnd(m, mo);
    return { key: m.id, m, pl, v: verAt(m, new Date(Y, mo, 1)).v, fp: fp && fp.val, act, dev: devOf(act, pl), devF: fp ? devOf(act, fp.val) : null };
  });
  const heat = M.map(m => ({ key: m.id, m, ...Object.fromEntries([...Array(12)].map((_, k) => { const p = heatBy === 'vtg' ? vtgPlanEnd(m, k) : fvPlanEnd(m, k)?.val; return [k, devOf(actualEnd(m, k), p)]; })) }));
  const hc = v => { if (v == null) return undefined; const a = Math.abs(v); return a >= S.thr.planBad ? 'rgba(236,70,71,.28)' : a >= S.thr.planWarn ? 'rgba(242,166,0,.28)' : 'rgba(0,138,23,.14)'; };
  const barC = v => (v == null ? c.axis : Math.abs(v) >= S.thr.planBad ? '#ec4647' : Math.abs(v) >= S.thr.planWarn ? '#f2a600' : '#008a17');
  const lock = () => modal.confirm({
    title: 'Chốt kế hoạch phần mềm dự báo?',
    content: 'Hệ thống lưu số dự báo hiện tại của 9 thị trường thành một phiên bản mới. Phiên bản này không đổi khi chạy lại dự báo.',
    okText: 'Chốt phiên bản', cancelText: 'Để sau',
    onOk: () => {
      const nv = MP.vn.fv[MP.vn.fv.length - 1].v + 1;
      M.forEach(m => {
        const vals = {}; fcNow(m.id).hz.filter(z => z.kinds.includes('month')).forEach(z => { const d = new Date(z.t); if (d.getFullYear() === Y) vals[d.getMonth()] = z.ens; });
        m.fv.push({ v: nv, at: D[L], by: ME[role], how: 'Chốt tay', vals });
      });
      logAct(ME[role], 'Kế hoạch', `Chốt kế hoạch phần mềm dự báo phiên bản v${nv} cho 9 thị trường`);
      message.success(`Đã chốt phiên bản v${nv}`); setVno(nv); bump();
    },
  });
  const vLabel = v => `v${v.v} · ${v.how === 'Chốt tay' ? 'chốt tay ' + dstr(v.at) : 'chốt ' + dstr(v.at)}`;
  return (
    <>
      <PageHead title="So sánh thực tế với kế hoạch" tn="TN09" desc={`Lệch dưới ${S.thr.planWarn}% là đạt, ${S.thr.planWarn}–${S.thr.planBad}% cần theo dõi, từ ${S.thr.planBad}% cần giải trình (ngưỡng giả định).`}
        extra={[<Select key="m" value={mo} onChange={v => { setMo(v); setVno(null); }} options={MONTHS} style={{ width: 210 }} />,
          <EditBtn key="l" role={role} icon={<CheckCircleOutlined />} onClick={lock}>Chốt kế hoạch dự báo</EditBtn>]} />
      <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Lệch kế hoạch = tỷ giá trung bình thực tế cuối tháng so với tỷ giá kế hoạch cuối tháng"
        description={`Tháng đang chạy lấy số mới nhất (${dstr(D[L])}). Kế hoạch phần mềm dự báo là số dự báo đã chốt thành phiên bản: hệ thống tự chốt mỗi đầu tháng, P.ĐTTC có thể bấm chốt thêm. Chạy lại dự báo không làm đổi phiên bản đã chốt.`} />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Card title={'Thực tế cuối tháng so với kế hoạch · ' + MONTHS[mo].label}
            extra={<Flex align="center" gap={6}><Typography.Text type="secondary">Kế hoạch dự báo</Typography.Text>
              <Select size="small" value={vSel} onChange={setVno} style={{ width: 200 }} aria-label="Phiên bản kế hoạch dự báo" options={vers.map(v => ({ value: v.v, label: vLabel(v) + (defV && v.v === defV.v ? ' (mặc định)' : '') }))} /></Flex>}>
            <Table size="middle" pagination={false} dataSource={rows} scroll={{ x: 760 }} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <b>{m.name}</b> },
              { title: 'KH VTG cuối tháng', dataIndex: 'pl', align: 'right', render: (v, r) => <span className="num">{fmt(v, r.m.dec)} <Tag style={{ marginInlineEnd: 0 }}>v{r.v}</Tag></span> },
              { title: 'KH dự báo cuối tháng', dataIndex: 'fp', align: 'right', render: (v, r) => <span className="num">{v == null ? '–' : fmt(v, r.m.dec)}</span> },
              { title: mo === 11 ? 'Thực tế mới nhất' : 'Thực tế cuối tháng', dataIndex: 'act', align: 'right', render: (v, r) => <b className="num">{fmt(v, r.m.dec)}</b> },
              { title: 'Lệch KH VTG', dataIndex: 'dev', align: 'right', render: v => <DevTag v={v} />, sorter: (a, b) => a.dev - b.dev },
              { title: 'Lệch KH dự báo', dataIndex: 'devF', align: 'right', render: v => <DevTag v={v} />, sorter: (a, b) => a.devF - b.devF },
            ]} />
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Mức lệch theo thị trường (%)">
            <ResponsiveContainer width="100%" height={420}>
              <BarChart data={rows.map(r => ({ n: r.m.name, dev: +r.dev.toFixed(2), devF: r.devF == null ? null : +r.devF.toFixed(2) }))} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid stroke={c.grid} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} />
                <YAxis type="category" dataKey="n" tick={{ fontSize: 12, fill: c.axis }} width={90} stroke={c.grid} />
                <RTooltip formatter={v => pct(v)} />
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
            <Table className="heat" size="small" pagination={false} dataSource={heat} scroll={{ x: 900 }} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => m.name, fixed: 'left', width: 120 },
              ...[...Array(12)].map((_, k) => ({ title: 'T' + (k + 1), dataIndex: k, align: 'center', onCell: r => ({ style: { background: hc(r[k]) } }), render: v => <span className="num">{v == null ? '–' : fmt(v, 1)}</span> })),
            ]} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{heatBy === 'fc' ? 'Mỗi tháng so với phiên bản kế hoạch dự báo chốt đầu tháng đó.' : 'Mỗi tháng so với phiên bản kế hoạch VTG có hiệu lực của tháng đó.'}</Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title="Phiên bản kế hoạch dự báo">
            <Table size="small" rowKey="v" pagination={{ pageSize: 6, showSizeChanger: false }} dataSource={[...MP.vn.fv].reverse()} columns={[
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

/* ---------------- Tỷ giá kế hoạch (TN05, TN12) ---------------- */
export function Plan() {
  const { role, bump } = useStore();
  const { message } = AntApp.useApp();
  const [mid, setMid] = useState('vn');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const m = MP[mid];
  const cur = verAt(m, D[L]);
  const data = [...Array(12)].map((_, mo) => ({ key: mo, mo, ...Object.fromEntries(m.ver.map(v => ['v' + v.v, v.vals[mo]])), eff: verAt(m, new Date(Y, mo, 1)).v }));
  const fz = fcNow(mid).hz, sug1 = fz[0], sugY = fz.filter(q => q.kinds.includes('year'))[1] || fz[fz.length - 1];
  const save = draft => form.validateFields().then(v => {
    const eff = v.eff.toDate(), fromMo = eff.getFullYear() > Y ? 12 : eff.getMonth();
    const vals = cur.vals.map((x, mo) => (mo >= fromMo ? x * (1 + v.adj / 100) : x));
    const nv = (m.ver[m.ver.length - 1].v) + 1;
    m.ver.push({ v: nv, eff, by: ME[role], note: v.note, vals, draft });
    logAct(ME[role], 'Kế hoạch', `${draft ? 'Lưu nháp' : 'Ban hành'} phiên bản v${nv} tỷ giá kế hoạch ${m.name}`);
    message.success(draft ? `Đã lưu nháp v${nv}` : `Đã ban hành v${nv}, áp dụng từ ${dstr(eff)}`);
    setOpen(false); form.resetFields(); bump();
  });
  const commit = v => { v.draft = false; logAct(ME[role], 'Kế hoạch', `Ban hành phiên bản v${v.v} tỷ giá kế hoạch ${m.name}`); message.success('Đã ban hành v' + v.v); bump(); };
  return (
    <>
      <PageHead title="Tỷ giá kế hoạch" tn="TN05 · TN06 · TN12" desc="Mỗi lần điều chỉnh là một phiên bản mới có ngày hiệu lực; số cũ được giữ để đối chiếu."
        extra={[<Select key="m" value={mid} onChange={setMid} options={mOpts} style={{ width: 220 }} />,
          <EditBtn key="n" role={role} type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Tạo phiên bản mới</EditBtn>]} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card title="Các phiên bản">
            <Timeline items={[...m.ver].reverse().map(v => ({
              color: v.draft ? 'gray' : v === cur ? 'blue' : 'green',
              content: <div>
                <Flex gap={6} align="center" wrap><b>v{v.v}</b>{v === cur && <Tag color="blue">Đang áp dụng</Tag>}{v.draft && <Tag>Nháp</Tag>}</Flex>
                <div>Hiệu lực từ {dstr(v.eff)} · {v.by}</div>
                <Typography.Text type="secondary">{v.note}</Typography.Text>
                {v.draft && <div style={{ marginTop: 6 }}><EditBtn role={role} size="small" onClick={() => commit(v)}>Ban hành</EditBtn></div>}
              </div>,
            }))} />
          </Card>
          <Card title="Gợi ý từ dự báo" style={{ marginTop: 16 }}>
            <Statistic title={`Dự báo ${sug1.short.toLowerCase()} · ${sug1.date}`} value={fmt(sug1.ens, m.dec)} />
            <Statistic style={{ marginTop: 8 }} title={`Dự báo ${sugY.short.toLowerCase()}, gợi ý nháp kế hoạch năm sau`} value={fmt(sugY.ens, m.dec)} />
            <Typography.Text type="secondary">Dải 80%: {fmt(sugY.lo80, m.dec)} – {fmt(sugY.hi80, m.dec)}</Typography.Text>
            <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>Chỉ để tham khảo khi lập kế hoạch năm sau (TN12). Chuyên viên quyết định số chính thức, hệ thống không tự áp dụng. <a onClick={() => go('du-bao/' + m.id)}>Xem các mô hình</a></Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          <Card title={`Kế hoạch năm ${Y} · USD/${m.cur}`}>
            <Table size="small" pagination={false} dataSource={data} scroll={{ x: 500 }} columns={[
              { title: 'Tháng', dataIndex: 'mo', render: v => 'Tháng ' + (v + 1) },
              ...m.ver.map(v => ({ title: <span>v{v.v}{v.draft ? ' (nháp)' : ''}</span>, dataIndex: 'v' + v.v, align: 'right', render: (x, r) => <span className="num" style={{ fontWeight: r.eff === v.v ? 700 : 400, opacity: r.eff === v.v || v.draft ? 1 : .55 }}>{fmt(x, m.dec)}</span> })),
            ]} />
            <Typography.Text type="secondary">Số in đậm là phiên bản có hiệu lực của tháng đó.</Typography.Text>
          </Card>
        </Col>
      </Row>
      <Modal open={open} onCancel={() => setOpen(false)} title={'Phiên bản kế hoạch mới · ' + m.name} destroyOnHidden
        footer={[<Button key="c" onClick={() => setOpen(false)}>Huỷ</Button>, <Button key="d" onClick={() => save(true)}>Lưu nháp</Button>, <Button key="s" type="primary" onClick={() => save(false)}>Ban hành</Button>]}>
        <Form form={form} layout="vertical" initialValues={{ eff: dayjs(new Date(Y + 1, 0, 1)), adj: 0 }}>
          <Form.Item name="eff" label="Ngày hiệu lực" rules={[{ required: true }]}><DatePicker picker="month" format="MM/YYYY" style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="adj" label="Điều chỉnh so với bản đang áp dụng (%) cho các tháng từ ngày hiệu lực"><InputNumber step={0.5} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="note" label="Lý do điều chỉnh" rules={[{ required: true, message: 'Cần ghi lý do để lưu vết' }]}><Input.TextArea rows={2} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

/* ---------------- Dự báo (TN10, TN11) ---------------- */
/* ---------------- Cảnh báo và nhập tay (TN13, ĐX1) ---------------- */
export function Alerts() {
  const { role, bump } = useStore();
  const { message } = AntApp.useApp();
  const [flt, setFlt] = useState('open');
  const [entry, setEntry] = useState(null); // {m, free}
  const [form] = Form.useForm();
  const list = S.alerts.filter(a => (flt === 'open' ? a.open : flt === 'closed' ? !a.open : true));
  const openEntry = (m, free) => { setEntry({ m, free }); form.setFieldsValue(free ? { v: Math.round(m.fr[L - 1]), why: '' } : { b: +buy(m, L - 1).toFixed(m.dec), s: +sell(m, L - 1).toFixed(m.dec), why: '' }); };
  const save = () => form.validateFields().then(v => {
    const { m, free } = entry, who = ME[role];
    if (free) {
      const old = m.frMissing ? null : m.fr[L]; m.fr[L] = v.v; m.frMissing = false;
      S.log.unshift({ k: Date.now(), t: at(TODAY, new Date().toTimeString().slice(0, 5)), u: who, m: m.name + ' · tự do', o: old == null ? '–' : fmt(old, m.dec), n: fmt(v.v, m.dec), w: v.why });
      S.alerts.forEach(a => { if (a.m === m.id && a.act === 'Nhập tay') a.open = false; });
    } else {
      const o = `${fmt(buy(m, L), m.dec)} / ${fmt(sell(m, L), m.dec)}`;
      m.ovr[L] = { b: v.b, s: v.s }; m.mid[L] = (v.b + v.s) / 2; m.flag[L] = 'Thủ công';
      S.log.unshift({ k: Date.now(), t: at(TODAY, new Date().toTimeString().slice(0, 5)), u: who, m: m.name + ' · niêm yết', o, n: `${fmt(v.b, m.dec)} / ${fmt(v.s, m.dec)}`, w: v.why });
      S.alerts.forEach(a => { if (a.m === m.id && a.act === 'Nhập bù') a.open = false; });
    }
    logAct(who, 'Sửa số liệu', `Nhập tay ${free ? 'giá tự do' : 'tỷ giá niêm yết'} ${m.name} ngày ${dmy(TODAY)}`);
    message.success('Đã lưu và đóng cảnh báo liên quan'); setEntry(null); bump();
  });
  const act = a => (a.act === 'Nhập bù' ? openEntry(MP[a.m], false) : a.act === 'Nhập tay' ? openEntry(MP[a.m], true) : go('bieu-do/' + a.m));
  const daily = [
    ...M.map(m => ({ key: m.id, m, free: false, ok: m.flag[L] !== 'Lỗi nguồn', st: m.flag[L] })),
    ...M.filter(m => m.fr).map(m => ({ key: m.id + 'f', m, free: true, ok: !m.frMissing, st: m.frMissing ? 'Chờ nhập tay' : m.freeManual ? 'Thủ công' : 'Tự động' })),
  ];
  return (
    <>
      <PageHead title="Cảnh báo và nhập tay" tn="TN13 · TN03 · ĐX1" desc="Bot lỗi sau 3 lần thử sẽ báo chuyên viên; chuyên viên nhập bù và hệ thống lưu vết mọi lần sửa."
        extra={[<Segmented key="f" value={flt} onChange={setFlt} options={[{ value: 'open', label: 'Đang mở' }, { value: 'closed', label: 'Đã đóng' }, { value: 'all', label: 'Tất cả' }]} />]} />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <Card title="Cảnh báo hôm nay">
            <ItemList empty="Không có cảnh báo" items={list.map(a => ({ key: a.id, actions: a.open ? [
                a.act && <EditBtn key="a" role={a.act === 'Xem biểu đồ' ? 'cv' : role} size="small" type="primary" onClick={() => act(a)}>{a.act}</EditBtn>,
                <EditBtn key="c" role={role} size="small" onClick={() => { a.open = false; logAct(ME[role], 'Cảnh báo', 'Đóng cảnh báo ' + MP[a.m].name); bump(); }}>Đóng</EditBtn>,
              ].filter(Boolean) : [<Tag key="d" icon={<CheckCircleOutlined />} color="success">Đã đóng</Tag>],
              icon: a.lvl === 'error' ? <CloseCircleOutlined style={{ color: '#cf1322', fontSize: 20 }} /> : a.lvl === 'warning' ? <WarningOutlined style={{ color: '#d48806', fontSize: 20 }} /> : <CheckCircleOutlined style={{ color: '#389e0d', fontSize: 20 }} />,
              title: <Flex gap={8} wrap align="center"><span>{MP[a.m].name} · {a.ti}</span><Tag>{a.tn}</Tag></Flex>,
              desc: <span>{a.t} · {a.de}</span> }))} />
          </Card>
        </Col>
        <Col xs={24} xl={11}>
          <Card title="Bảng nhập tay hằng ngày (ĐX1)" extra={<Typography.Text type="secondary">Ngày {dmy(TODAY)}</Typography.Text>}>
            <Table size="small" pagination={false} dataSource={daily} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: (m, r) => <span>{m.name}<span style={{ opacity: .6 }}>{r.free ? ' · tự do' : ' · niêm yết'}</span></span> },
              { title: 'Hôm nay', dataIndex: 'st', render: f => <FlagTag f={f} /> },
              { title: '', key: 'a', align: 'right', render: (_, r) => <EditBtn role={role} size="small" icon={<EditOutlined />} type={r.ok ? 'default' : 'primary'} onClick={() => openEntry(r.m, r.free)}>{r.ok ? 'Sửa' : 'Nhập'}</EditBtn> },
            ]} />
          </Card>
        </Col>
      </Row>
      <Card title="Lịch sử sửa số liệu" style={{ marginTop: 16 }}>
        <Table size="small" rowKey="k" pagination={false} dataSource={S.log} scroll={{ x: 700 }} columns={[
          { title: 'Thời điểm', dataIndex: 't' }, { title: 'Người sửa', dataIndex: 'u' }, { title: 'Số liệu', dataIndex: 'm' },
          { title: 'Số cũ', dataIndex: 'o', className: 'num' }, { title: 'Số mới', dataIndex: 'n', className: 'num' }, { title: 'Lý do', dataIndex: 'w' },
        ]} />
      </Card>
      <Modal open={!!entry} onCancel={() => setEntry(null)} onOk={save} okText="Lưu" cancelText="Huỷ" destroyOnHidden
        title={entry ? `Nhập tay ${entry.free ? 'giá tự do' : 'tỷ giá niêm yết'} · ${entry.m.name} · ${dmy(TODAY)}` : ''}>
        {entry && <Form form={form} layout="vertical">
          {entry.free
            ? <Form.Item name="v" label={`Giá tự do (${entry.m.cur} cho 1 USD)`} rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
            : <Flex gap={12}>
              <Form.Item name="b" label="Mua" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
              <Form.Item name="s" label="Bán" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
            </Flex>}
          <Form.Item name="why" label="Nguồn và lý do" rules={[{ required: true, message: 'Cần ghi nguồn lấy số' }]}><Input.TextArea rows={2} placeholder={entry.free ? 'Ví dụ: số từ trang khảo sát giá chợ lúc 15:30' : 'Ví dụ: trang Unibank lỗi, lấy số trên ảnh bảng giá tại quầy'} /></Form.Item>
          <Typography.Text type="secondary">Số gợi ý sẵn là số ngày {dmy(D[L - 1])}. Hệ thống lưu người sửa, số cũ và số mới.</Typography.Text>
        </Form>}
      </Modal>
    </>
  );
}

/* ---------------- Đối chiếu chạy song song (ĐX2) ---------------- */
export function Recon() {
  let x = 0, miss = 0; M.forEach(m => RC.cells[m.id].forEach(s => { if (s === 'x') x++; if (s === 'm') miss++; }));
  const ic = s => (s === 'k' ? <CheckCircleOutlined style={{ color: '#389e0d' }} /> : s === 'x' ? <CloseCircleOutlined style={{ color: '#cf1322' }} /> : <MinusOutlined style={{ opacity: .45 }} />);
  const rows = M.map(m => ({ key: m.id, m, ...Object.fromEntries(RD.map((i, j) => ['d' + j, RC.cells[m.id][j]])) }));
  const mism = []; M.forEach(m => RC.cells[m.id].forEach((s, j) => { if (s === 'x') mism.push({ m, d: dstr(D[RD[j]]) }); }));
  return (
    <>
      <PageHead title="Đối chiếu chạy song song" tn="ĐX2" desc={`So số bot lấy với số chuyên viên nhập tay trong giai đoạn chạy song song ${PAR_FROM_S} – ${dmy(TODAY)}. Khớp khi lệch dưới ${fmt(S.thr.match, 2)}%.`} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={8}><Card><Statistic title="Tỷ lệ khớp" value={RC.rate} precision={1} suffix="%" styles={{ content: { color: RC.rate >= 95 ? '#389e0d' : '#cf1322' } }} /></Card></Col>
        <Col xs={8}><Card><Statistic title="Ô lệch" value={x} /></Card></Col>
        <Col xs={8}><Card><Statistic title="Ô thiếu số" value={miss} /></Card></Col>
      </Row>
      <Card title="Kết quả theo ngày" extra={<Flex gap={12}><span>{ic('k')} Khớp</span><span>{ic('x')} Lệch</span><span>{ic('m')} Thiếu</span></Flex>}>
        <Table className="recon" size="small" pagination={false} dataSource={rows} scroll={{ x: 700 }} columns={[
          { title: 'Thị trường', dataIndex: 'm', render: m => m.name, fixed: 'left', width: 120 },
          ...RD.map((i, j) => ({ title: String(D[i].getDate()).padStart(2, '0') + '/12', dataIndex: 'd' + j, align: 'center', render: ic })),
        ]} />
        <Alert style={{ marginTop: 16 }} type={RC.rate >= 95 ? 'success' : 'warning'} showIcon
          title={`Đạt ${fmt(RC.rate, 1)}%, trên mức 95% đề xuất để go-live (giả định, chờ P.ĐTTC chốt).`}
          description={<ul style={{ margin: 0, paddingLeft: 18 }}>
            {mism.map((r, k) => <li key={k}>{r.m.name} {r.d}: {r.m.id === 'mm' ? 'bot lấy giá trung bình, chuyên viên ghi giá bán; cần thống nhất quy tắc một giá.' : 'chênh do làm tròn khác nhau, cần chốt số chữ số thập phân.'}</li>)}
            <li>Haiti {dm(TODAY)}: chưa có số vì trang Unibank lỗi, chờ nhập bù.</li>
          </ul>} />
      </Card>
    </>
  );
}
