import React, { useMemo, useState } from 'react';
import { Card, Table, Statistic, Row, Col, Flex, Tag, Button, Drawer, Descriptions, Select, Segmented, Checkbox, Modal, Form, InputNumber, Input, DatePicker, Timeline, Typography, Empty, Alert, Tooltip, App as AntApp, Result } from 'antd';
import { ExclamationCircleOutlined, WarningOutlined, CheckCircleOutlined, DownloadOutlined, EditOutlined, PlusOutlined, PlayCircleOutlined, ThunderboltOutlined, CloseCircleOutlined, MinusOutlined } from '@ant-design/icons';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip as RTooltip, Legend, CartesianGrid, BarChart, Bar, Cell, ComposedChart, Area, ReferenceLine } from 'recharts';
import dayjs from 'dayjs';
import { M, MP, L, D, N, fmt, pct, dstr, buy, sell, planAt, freeDev, srcAt, verAt, monthAvg, firstOf, fcVal, MAPE, S, RD, RC, dayIdx, isWk, ME, RN } from '../data.js';
import { PageHead, DevTag, FlagTag, useStore, useSer, EditBtn, canEdit, go, logAct, ItemList } from '../ui.jsx';

const mOpts = M.map(m => ({ value: m.id, label: `${m.name} (${m.cur})` }));
const shortD = t => String(t.getDate()).padStart(2, '0') + '/' + String(t.getMonth() + 1).padStart(2, '0') + '/' + String(t.getFullYear()).slice(2);
const tipFmt = dec => v => (Array.isArray(v) ? v.map(x => fmt(x, dec)).join(' – ') : fmt(v, dec));
const axisFmt = v => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

function series(m, from, to, step = 1) {
  const out = [];
  for (let i = from; i <= to; i += step) out.push({ d: shortD(D[i]), i, buy: buy(m, i), sell: sell(m, i), mid: m.mid[i], fr: m.fr ? m.fr[i] : null, plan: planAt(m, i) });
  if (out.length && out[out.length - 1].i !== to) out.push({ d: shortD(D[to]), i: to, buy: buy(m, to), sell: sell(m, to), mid: m.mid[to], fr: m.fr ? m.fr[to] : null, plan: planAt(m, to) });
  return out;
}

function RateChart({ m, data, keys, height = 300 }) {
  const c = useSer();
  const names = { buy: 'Mua', sell: 'Bán', mid: 'Trung bình', fr: 'Tự do', plan: 'Kế hoạch' };
  const col = { buy: c.buy, sell: c.sell, mid: c.mid, fr: c.free, plan: c.plan };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
        <CartesianGrid stroke={c.grid} vertical={false} />
        <XAxis dataKey="d" tick={{ fontSize: 11, fill: c.axis }} minTickGap={40} stroke={c.grid} />
        <YAxis tick={{ fontSize: 11, fill: c.axis }} domain={['auto', 'auto']} tickFormatter={axisFmt} width={70} stroke={c.grid} />
        <RTooltip formatter={tipFmt(m.dec)} />
        {keys.length > 1 && <Legend />}
        {keys.map(k => <Line key={k} type="monotone" dataKey={k} name={names[k]} stroke={col[k]} strokeWidth={2} dot={false} strokeDasharray={k === 'plan' ? '6 4' : undefined} isAnimationActive={false} connectNulls />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

/* ---------------- Tổng quan ---------------- */
export function Overview() {
  const { role } = useStore();
  const [open, setOpen] = useState(null);
  const rows = M.map(m => {
    const mid = m.mid[L], pl = planAt(m, L);
    return { key: m.id, m, b: buy(m, L), s: sell(m, L), mid, ch: (mid / m.mid[L - 1] - 1) * 100, pl, dev: (mid / pl - 1) * 100, fr: m.fr ? m.fr[L] : null, fd: freeDev(m, L), flag: m.flag[L] };
  });
  const got = rows.filter(r => r.flag === 'Tự động' || r.flag === 'Thủ công').length;
  const openA = S.alerts.filter(a => a.open);
  const maxDev = rows.reduce((a, r) => (Math.abs(r.dev) > Math.abs(a.dev) ? r : a), rows[0]);
  const cols = [
    { title: 'Thị trường', dataIndex: 'm', render: m => <div><b>{m.name}</b><div style={{ fontSize: 12, opacity: .65 }}>{m.cur} · {srcAt(m, L)}</div></div>, fixed: 'left', width: 170 },
    { title: 'Mua', dataIndex: 'b', align: 'right', render: (v, r) => <span className="num">{fmt(v, r.m.dec)}</span> },
    { title: 'Bán', dataIndex: 's', align: 'right', render: (v, r) => <span className="num">{fmt(v, r.m.dec)}</span> },
    { title: 'Trung bình', dataIndex: 'mid', align: 'right', render: (v, r) => <b className="num">{fmt(v, r.m.dec)}</b> },
    { title: 'So với hôm qua', dataIndex: 'ch', align: 'right', render: v => <span className="num" style={{ color: Math.abs(v) >= S.thr.day ? '#d4380d' : undefined }}>{pct(v)}</span>, sorter: (a, b) => a.ch - b.ch },
    { title: 'Kế hoạch tháng 12', dataIndex: 'pl', align: 'right', render: (v, r) => <span className="num">{fmt(v, r.m.dec)}</span> },
    { title: 'Lệch kế hoạch', dataIndex: 'dev', align: 'right', render: v => <DevTag v={v} />, sorter: (a, b) => Math.abs(a.dev) - Math.abs(b.dev) },
    { title: 'Tự do', dataIndex: 'fr', align: 'right', render: (v, r) => (v == null ? '–' : r.m.frMissing ? <Tag color="warning">Chờ nhập tay</Tag> : <span className="num">{fmt(v, r.m.dec)} <span style={{ opacity: .6 }}>({pct(r.fd, 1)})</span></span>) },
    { title: 'Trạng thái', dataIndex: 'flag', render: f => <FlagTag f={f} /> },
  ];
  return (
    <>
      <PageHead title="Tổng quan" tn="TN07 · TN09" desc="Tỷ giá USD hôm nay của 9 thị trường, so với kế hoạch và giá tự do."
        extra={[<Button key="b" type="primary" onClick={() => go('bang-dien')}>Mở bảng điện</Button>]} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card><Statistic title="Thị trường đã có số hôm nay" value={got} suffix="/ 9" /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Cảnh báo đang mở" value={openA.length} styles={{ content: { color: openA.length ? '#d4380d' : undefined } }} prefix={<ExclamationCircleOutlined />} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Đối chiếu song song khớp" value={RC.rate} precision={1} suffix="%" /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title={'Lệch kế hoạch lớn nhất · ' + maxDev.m.name} value={maxDev.dev} precision={2} suffix="%" prefix={maxDev.dev > 0 ? '+' : ''} /></Card></Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={17}>
          <Card title="Tỷ giá ngày 11/12/2026" extra={<Typography.Text type="secondary">Bấm một dòng để xem chi tiết</Typography.Text>}>
            <Table size="middle" columns={cols} dataSource={rows} pagination={false} scroll={{ x: 1000 }} rowClassName={() => 'clickable-row'} onRow={r => ({ onClick: () => setOpen(r.m) })} />
          </Card>
        </Col>
        <Col xs={24} xl={7}>
          <Card title="Việc cần xử lý hôm nay">
            <ItemList empty="Không còn việc nào" items={openA.map(a => ({ key: a.id,
              icon: a.lvl === 'error' ? <CloseCircleOutlined style={{ color: '#cf1322', fontSize: 18 }} /> : <WarningOutlined style={{ color: '#d48806', fontSize: 18 }} />,
              title: MP[a.m].name, desc: a.ti, actions: [<Button key="x" size="small" onClick={() => go('canh-bao')}>{a.act}</Button>] }))} />
          </Card>
        </Col>
      </Row>
      <Drawer open={!!open} onClose={() => setOpen(null)} size={720} title={open ? `${open.name} · USD/${open.cur}` : ''}>
        {open && <>
          <Descriptions column={2} size="small" bordered items={[
            { label: 'Nguồn', children: srcAt(open, L) }, { label: 'Mức tự động', children: open.lvl },
            { label: 'Giờ chạy', children: `${open.run} (${open.tz})` }, { label: 'Quy tắc lấy số', children: open.rule },
            { label: 'Phiên bản kế hoạch đang áp dụng', children: 'v' + verAt(open, D[L]).v }, { label: 'MAPE dự báo 3 tháng (A/B/C)', children: MAPE[open.id].map(x => fmt(x, 1) + '%').join(' / ') },
          ]} />
          <Typography.Title level={5} style={{ marginTop: 20 }}>120 ngày gần nhất</Typography.Title>
          <RateChart m={open} data={series(open, L - 119, L)} keys={['mid', 'plan', ...(open.fr ? ['fr'] : [])]} />
        </>}
      </Drawer>
    </>
  );
}

/* ---------------- Biểu đồ và báo cáo (TN07–09 gộp, ĐX4) ---------------- */
const RANGES = { '1T': 30, '3T': 91, '1N': 365, '5N': 1826, 'Từ 2016': N };
export function Charts() {
  const { message } = AntApp.useApp();
  const [mid, setMid] = useState('vn');
  const [rg, setRg] = useState('3T');
  const [keys, setKeys] = useState(['buy', 'sell', 'plan']);
  const m = MP[mid];
  const from = Math.max(0, L - RANGES[rg] + 1);
  const span = L - from + 1, step = span > 1900 ? 21 : span > 400 ? 5 : 1;
  const data = useMemo(() => series(m, from, L, step), [mid, rg]);
  const vals = []; for (let i = from; i <= L; i++) if (!isWk(i)) vals.push(m.mid[i]);
  const hi = Math.max(...vals), lo = Math.min(...vals), avg = vals.reduce((a, b) => a + b, 0) / vals.length, chg = (m.mid[L] / m.mid[from] - 1) * 100;
  const rows = []; for (let i = L; i >= from && rows.length < 400; i--) rows.push({ key: i, i, d: dstr(D[i]), b: buy(m, i), s: sell(m, i), mid: m.mid[i], fr: m.fr ? m.fr[i] : null, pl: planAt(m, i), flag: m.flag[i], src: srcAt(m, i) });
  const exp = k => message.info(`Bản demo không tải file. Hệ thống thật sẽ xuất ${k} theo đúng bộ lọc đang chọn.`);
  const opts = [{ label: 'Mua', value: 'buy' }, { label: 'Bán', value: 'sell' }, { label: 'Trung bình', value: 'mid' }, { label: 'Kế hoạch', value: 'plan' }, ...(m.fr ? [{ label: 'Tự do', value: 'fr' }] : [])];
  return (
    <>
      <PageHead title="Biểu đồ và báo cáo" tn="TN07–TN09 · ĐX4" desc="Gộp xem biểu đồ, bảng số liệu và xuất báo cáo vào một màn hình."
        extra={[<Button key="x" icon={<DownloadOutlined />} onClick={() => exp('Excel')}>Xuất Excel</Button>, <Button key="p" icon={<DownloadOutlined />} onClick={() => exp('PDF')}>Xuất PDF</Button>]} />
      <Card style={{ marginBottom: 16 }}>
        <Flex gap={12} wrap align="center">
          <Select value={mid} onChange={v => { setMid(v); setKeys(k => k.filter(x => x !== 'fr' || MP[v].fr)); }} options={mOpts} style={{ width: 220 }} />
          <Segmented value={rg} onChange={setRg} options={Object.keys(RANGES)} />
          <Checkbox.Group value={keys} onChange={setKeys} options={opts} />
        </Flex>
      </Card>
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Cao nhất kỳ" value={fmt(hi, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thấp nhất kỳ" value={fmt(lo, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Trung bình kỳ" value={fmt(avg, m.dec)} /></Card></Col>
        <Col xs={12} lg={6}><Card size="small"><Statistic title="Thay đổi trong kỳ" value={pct(chg)} /></Card></Col>
      </Row>
      <Card title={`USD/${m.cur} · ${m.name}`} extra={step > 1 && <Typography.Text type="secondary">Hiển thị mỗi {step} ngày một điểm</Typography.Text>} style={{ marginBottom: 16 }}>
        {keys.length ? <RateChart m={m} data={data} keys={keys} height={340} /> : <Empty description="Chọn ít nhất một chuỗi" />}
      </Card>
      <Card title="Bảng số liệu theo ngày" extra={<Typography.Text type="secondary">{m.id === 'vn' ? 'Trước 06/12/2026 là số lịch sử của MB Bank' : 'Cuối tuần giữ số của thứ Sáu'}</Typography.Text>}>
        <Table size="small" dataSource={rows} pagination={{ pageSize: 10, showSizeChanger: false }} scroll={{ x: 800 }} columns={[
          { title: 'Ngày', dataIndex: 'd' },
          { title: 'Mua', dataIndex: 'b', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Bán', dataIndex: 's', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Trung bình', dataIndex: 'mid', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          ...(m.fr ? [{ title: 'Tự do', dataIndex: 'fr', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> }] : []),
          { title: 'Kế hoạch', dataIndex: 'pl', align: 'right', render: v => <span className="num">{fmt(v, m.dec)}</span> },
          { title: 'Nguồn', dataIndex: 'src' },
          { title: 'Trạng thái', dataIndex: 'flag', render: f => <FlagTag f={f} /> },
        ]} />
      </Card>
    </>
  );
}

/* ---------------- So sánh kế hoạch ---------------- */
const MONTHS = [...Array(12)].map((_, i) => ({ value: i, label: 'Tháng ' + (i + 1) + '/2026' + (i === 11 ? ' (đến 11/12)' : '') }));
export function Compare() {
  const c = useSer();
  const [mo, setMo] = useState(11);
  const rows = M.map(m => {
    const pl = verAt(m, new Date(2026, mo, 1)).vals[mo];
    const { avg, a, b } = monthAvg(m, m.mid, mo);
    return { key: m.id, m, pl, avg, dev: (avg / pl - 1) * 100, first: m.mid[firstOf(2026, mo)], last: m.mid[b], v: verAt(m, new Date(2026, mo, 1)).v };
  });
  const heat = M.map(m => ({ key: m.id, m, ...Object.fromEntries([...Array(12)].map((_, k) => [k, (monthAvg(m, m.mid, k).avg / verAt(m, new Date(2026, k, 1)).vals[k] - 1) * 100])) }));
  const hc = v => { const a = Math.abs(v); return a >= S.thr.planBad ? 'rgba(236,70,71,.28)' : a >= S.thr.planWarn ? 'rgba(242,166,0,.28)' : 'rgba(0,138,23,.14)'; };
  return (
    <>
      <PageHead title="So sánh thực tế với kế hoạch" tn="TN09" desc={`Lệch dưới ${S.thr.planWarn}% là đạt, ${S.thr.planWarn}–${S.thr.planBad}% cần theo dõi, từ ${S.thr.planBad}% cần giải trình (ngưỡng giả định).`}
        extra={[<Select key="m" value={mo} onChange={setMo} options={MONTHS} style={{ width: 210 }} />]} />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card title={'Bình quân tháng so với kế hoạch · ' + MONTHS[mo].label}>
            <Table size="middle" pagination={false} dataSource={rows} scroll={{ x: 640 }} columns={[
              { title: 'Thị trường', dataIndex: 'm', render: m => <b>{m.name}</b> },
              { title: 'Kế hoạch', dataIndex: 'pl', align: 'right', render: (v, r) => <span className="num">{fmt(v, r.m.dec)} <Tag style={{ marginInlineEnd: 0 }}>v{r.v}</Tag></span> },
              { title: 'Đầu tháng', dataIndex: 'first', align: 'right', render: (v, r) => <span className="num">{fmt(v, r.m.dec)}</span> },
              { title: 'Bình quân thực tế', dataIndex: 'avg', align: 'right', render: (v, r) => <b className="num">{fmt(v, r.m.dec)}</b> },
              { title: 'Lệch', dataIndex: 'dev', align: 'right', render: v => <DevTag v={v} />, sorter: (a, b) => a.dev - b.dev },
            ]} />
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card title="Mức lệch theo thị trường (%)">
            <ResponsiveContainer width="100%" height={380}>
              <BarChart data={rows.map(r => ({ n: r.m.name, dev: +r.dev.toFixed(2) }))} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid stroke={c.grid} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} />
                <YAxis type="category" dataKey="n" tick={{ fontSize: 12, fill: c.axis }} width={90} stroke={c.grid} />
                <RTooltip formatter={v => pct(v)} />
                <ReferenceLine x={0} stroke={c.axis} />
                <Bar dataKey="dev" name="Lệch" radius={4} isAnimationActive={false}>
                  {rows.map(r => <Cell key={r.key} fill={Math.abs(r.dev) >= S.thr.planBad ? '#ec4647' : Math.abs(r.dev) >= S.thr.planWarn ? '#f2a600' : '#008a17'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </Col>
      </Row>
      <Card title="Bảng lệch theo tháng năm 2026 (%)" style={{ marginTop: 16 }}>
        <Table className="heat" size="small" pagination={false} dataSource={heat} scroll={{ x: 1000 }} columns={[
          { title: 'Thị trường', dataIndex: 'm', render: m => m.name, fixed: 'left', width: 120 },
          ...[...Array(12)].map((_, k) => ({ title: 'T' + (k + 1), dataIndex: k, align: 'center', onCell: r => ({ style: { background: hc(r[k]) } }), render: v => <span className="num">{fmt(v, 1)}</span> })),
        ]} />
      </Card>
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
  const data = [...Array(12)].map((_, mo) => ({ key: mo, mo, ...Object.fromEntries(m.ver.map(v => ['v' + v.v, v.vals[mo]])), eff: verAt(m, new Date(2026, mo, 1)).v }));
  const sug = fcVal(m, 'A', 1);
  const save = draft => form.validateFields().then(v => {
    const eff = v.eff.toDate(), fromMo = eff.getFullYear() > 2026 ? 12 : eff.getMonth();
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
            <Statistic title="Mô hình A (xu hướng), tháng 01/2027" value={fmt(sug, m.dec)} />
            <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>Chỉ để tham khảo khi lập kế hoạch năm sau (TN12). Chuyên viên quyết định số chính thức.</Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          <Card title={`Kế hoạch năm 2026 · USD/${m.cur}`}>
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
        <Form form={form} layout="vertical" initialValues={{ eff: dayjs('2027-01-01'), adj: 0 }}>
          <Form.Item name="eff" label="Ngày hiệu lực" rules={[{ required: true }]}><DatePicker picker="month" format="MM/YYYY" style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="adj" label="Điều chỉnh so với bản đang áp dụng (%) cho các tháng từ ngày hiệu lực"><InputNumber step={0.5} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="note" label="Lý do điều chỉnh" rules={[{ required: true, message: 'Cần ghi lý do để lưu vết' }]}><Input.TextArea rows={2} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

/* ---------------- Dự báo (TN10, TN11) ---------------- */
const MODELS = { A: 'Xu hướng', B: 'Chênh lệch lãi suất', C: 'Chênh lệch lạm phát' };
export function Forecast() {
  const { role, bump } = useStore();
  const { message } = AntApp.useApp();
  const c = useSer();
  const [mid, setMid] = useState('vn');
  const [mod, setMod] = useState('A');
  const [h, setH] = useState(6);
  const [busy, setBusy] = useState(false);
  const m = MP[mid];
  const mape = MAPE[mid][{ A: 0, B: 1, C: 2 }[mod]];
  const data = [];
  for (let k = 24; k >= 1; k--) { const i = L - Math.round(k * 30.4); data.push({ d: shortD(D[i]).slice(3), hist: m.mid[i] }); }
  data.push({ d: '12/26', hist: m.mid[L], fc: m.mid[L], band: [m.mid[L], m.mid[L]] });
  for (let k = 1; k <= h; k++) { const v = fcVal(m, mod, k), w = mape / 100 * Math.sqrt(k / 3); const mo = (11 + k) % 12 + 1, y = 26 + Math.floor((11 + k) / 12); data.push({ d: String(mo).padStart(2, '0') + '/' + y, fc: v, band: [v * (1 - w), v * (1 + w)] }); }
  const best = MAPE[mid].indexOf(Math.min(...MAPE[mid]));
  const run = () => { setBusy(true); setTimeout(() => { setBusy(false); S.runs.unshift({ k: Date.now(), t: '11/12/2026 ' + new Date().toTimeString().slice(0, 5), m: mid, mod, h, u: ME[role] }); logAct(ME[role], 'Dự báo', `Chạy dự báo ${m.name}, mô hình ${mod}, ${h} tháng`); message.success('Đã chạy dự báo và lưu kết quả'); bump(); }, 900); };
  const last = data[data.length - 1];
  return (
    <>
      <PageHead title="Dự báo tỷ giá" tn="TN10 · TN11" desc="Ba mô hình chạy song song; sai số MAPE được tính lại mỗi tháng khi có số thực tế."
        extra={[<EditBtn key="r" role={role} type="primary" icon={<PlayCircleOutlined />} loading={busy} onClick={run}>Chạy dự báo</EditBtn>]} />
      <Card style={{ marginBottom: 16 }}>
        <Flex gap={12} wrap align="center">
          <Select value={mid} onChange={setMid} options={mOpts} style={{ width: 220 }} />
          <Segmented value={mod} onChange={setMod} options={Object.entries(MODELS).map(([value, l]) => ({ value, label: value + ' · ' + l }))} />
          <Segmented value={h} onChange={setH} options={[{ value: 3, label: '3 tháng' }, { value: 6, label: '6 tháng' }, { value: 12, label: '12 tháng' }]} />
        </Flex>
      </Card>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <Card title={`USD/${m.cur} · 24 tháng gần nhất và dự báo ${h} tháng`}>
            <ResponsiveContainer width="100%" height={360}>
              <ComposedChart data={data} margin={{ top: 8, right: 16, left: 8 }}>
                <CartesianGrid stroke={c.grid} vertical={false} />
                <XAxis dataKey="d" tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} minTickGap={20} />
                <YAxis tick={{ fontSize: 11, fill: c.axis }} domain={['auto', 'auto']} tickFormatter={axisFmt} width={70} stroke={c.grid} />
                <RTooltip formatter={tipFmt(m.dec)} />
                <Legend />
                <Area dataKey="band" name={`Khoảng sai số ±MAPE`} stroke="none" fill={c.buy} fillOpacity={0.15} isAnimationActive={false} />
                <Line dataKey="hist" name="Thực tế" stroke={c.mid} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="fc" name={'Dự báo mô hình ' + mod} stroke={c.buy} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card title="Kết quả">
            <Statistic title={`Dự báo sau ${h} tháng`} value={fmt(last.fc, m.dec)} />
            <Typography.Text type="secondary">Khoảng {fmt(last.band[0], m.dec)} – {fmt(last.band[1], m.dec)}</Typography.Text>
            <Table style={{ marginTop: 16 }} size="small" pagination={false} rowKey="k" dataSource={['A', 'B', 'C'].map((k, j) => ({ k, mape: MAPE[mid][j], best: j === best }))} columns={[
              { title: 'Mô hình', dataIndex: 'k', render: k => k + ' · ' + MODELS[k] },
              { title: 'MAPE 3 tháng', dataIndex: 'mape', align: 'right', render: (v, r) => <span className="num">{fmt(v, 1)}% {r.best && <Tag color="success">Tốt nhất</Tag>}</span> },
            ]} />
            {mape > S.thr.mape && <Alert style={{ marginTop: 12 }} type="warning" showIcon title={`MAPE vượt ngưỡng ${S.thr.mape}%, nên dùng thận trọng.`} />}
          </Card>
        </Col>
      </Row>
      <Card title="Lịch sử chạy dự báo" style={{ marginTop: 16 }}>
        <Table size="small" rowKey="k" pagination={false} dataSource={S.runs} columns={[
          { title: 'Thời điểm', dataIndex: 't' }, { title: 'Thị trường', dataIndex: 'm', render: v => MP[v].name },
          { title: 'Mô hình', dataIndex: 'mod', render: v => v + ' · ' + MODELS[v] }, { title: 'Kỳ', dataIndex: 'h', render: v => v + ' tháng' }, { title: 'Người chạy', dataIndex: 'u' },
        ]} />
      </Card>
    </>
  );
}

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
      S.log.unshift({ k: Date.now(), t: '11/12/2026 ' + new Date().toTimeString().slice(0, 5), u: who, m: m.name + ' · tự do', o: old == null ? '–' : fmt(old, m.dec), n: fmt(v.v, m.dec), w: v.why });
      S.alerts.forEach(a => { if (a.m === m.id && a.act === 'Nhập tay') a.open = false; });
    } else {
      const o = `${fmt(buy(m, L), m.dec)} / ${fmt(sell(m, L), m.dec)}`;
      m.ovr[L] = { b: v.b, s: v.s }; m.mid[L] = (v.b + v.s) / 2; m.flag[L] = 'Thủ công';
      S.log.unshift({ k: Date.now(), t: '11/12/2026 ' + new Date().toTimeString().slice(0, 5), u: who, m: m.name + ' · niêm yết', o, n: `${fmt(v.b, m.dec)} / ${fmt(v.s, m.dec)}`, w: v.why });
      S.alerts.forEach(a => { if (a.m === m.id && a.act === 'Nhập bù') a.open = false; });
    }
    logAct(who, 'Sửa số liệu', `Nhập tay ${free ? 'giá tự do' : 'tỷ giá niêm yết'} ${m.name} ngày 11/12/2026`);
    message.success('Đã lưu và đóng cảnh báo liên quan'); setEntry(null); bump();
  });
  const act = a => (a.act === 'Nhập bù' ? openEntry(MP[a.m], false) : a.act === 'Nhập tay' ? openEntry(MP[a.m], true) : go('bieu-do'));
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
          <Card title="Bảng nhập tay hằng ngày (ĐX1)" extra={<Typography.Text type="secondary">Ngày 11/12/2026</Typography.Text>}>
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
        title={entry ? `Nhập tay ${entry.free ? 'giá tự do' : 'tỷ giá niêm yết'} · ${entry.m.name} · 11/12/2026` : ''}>
        {entry && <Form form={form} layout="vertical">
          {entry.free
            ? <Form.Item name="v" label={`Giá tự do (${entry.m.cur} cho 1 USD)`} rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
            : <Flex gap={12}>
              <Form.Item name="b" label="Mua" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
              <Form.Item name="s" label="Bán" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber style={{ width: '100%' }} min={0} /></Form.Item>
            </Flex>}
          <Form.Item name="why" label="Nguồn và lý do" rules={[{ required: true, message: 'Cần ghi nguồn lấy số' }]}><Input.TextArea rows={2} placeholder={entry.free ? 'Ví dụ: số từ trang khảo sát giá chợ lúc 15:30' : 'Ví dụ: trang Unibank lỗi, lấy số trên ảnh bảng giá tại quầy'} /></Form.Item>
          <Typography.Text type="secondary">Số gợi ý sẵn là số ngày 10/12/2026. Hệ thống lưu người sửa, số cũ và số mới.</Typography.Text>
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
      <PageHead title="Đối chiếu chạy song song" tn="ĐX2" desc="So số bot lấy với số chuyên viên nhập tay trong giai đoạn chạy song song 01–11/12/2026. Khớp khi lệch dưới 0,01%." />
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
            <li>Haiti 11/12: chưa có số vì trang Unibank lỗi, chờ nhập bù.</li>
          </ul>} />
      </Card>
    </>
  );
}
