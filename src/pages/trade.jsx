import React, { useEffect, useMemo, useState } from 'react';
import { Card, Row, Col, Flex, Tag, Typography, Select, Segmented, InputNumber, Button, Table, Tabs, Alert, Statistic, Popconfirm, App as AntApp, Empty } from 'antd';
import { SwapOutlined, ReloadOutlined, LineChartOutlined } from '@ant-design/icons';
import { ResponsiveContainer, LineChart, Line, YAxis, XAxis, Tooltip as RTooltip, CartesianGrid } from 'recharts';
import { M, MP, L, fmt, pct, rng, nowHMS } from '../data.js';
import { PageHead, useStore, useSer, go } from '../ui.jsx';
import { UPC, DNC } from './techchart.jsx';

// Toàn bộ màn này là mô phỏng: giá nhảy ngẫu nhiên quanh tỷ giá mẫu, lệnh không gửi đi đâu, không có tiền thật.
const START_CASH = 100000;
const R = rng(31337);
const g = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
const half = m => Math.max(m.sp / 2, m.mid[L] * 0.00025);
const PX = Object.fromEntries(M.map(m => [m.id, { mid: m.mid[L], open: m.mid[L], hist: [{ t: '—', v: m.mid[L] }] }]));
export const TR = { cash: START_CASH, pos: [], orders: [], fills: [], seq: 1 };
const q = (m, side) => (side === 'buy' ? PX[m.id].mid + half(m) : PX[m.id].mid - half(m)); // mua USD ở giá bán ra, bán USD ở giá mua vào
const pl = p => { const m = MP[p.m], now = p.side === 'buy' ? q(m, 'sell') : q(m, 'buy'); return (p.side === 'buy' ? now - p.px : p.px - now) * p.qty / now; }; // lãi lỗ quy ra USD
const margin = p => p.qty / p.lev;

function tickAll() {
  M.forEach(m => { const s = PX[m.id]; s.mid *= 1 + g() * m.vol * 0.12; s.hist = [...s.hist.slice(-119), { t: nowHMS(), v: s.mid }]; });
}
function fill(o, px, why) {
  const p = { k: TR.seq++, m: o.m, side: o.side, qty: o.qty, px, lev: o.lev, sl: o.sl, tp: o.tp, t: nowHMS() };
  TR.pos.unshift(p); TR.fills.unshift({ k: TR.seq++, t: p.t, m: o.m, side: o.side, qty: o.qty, px, what: why });
  return p;
}
function closePos(p, why) {
  const m = MP[p.m], px = p.side === 'buy' ? q(m, 'sell') : q(m, 'buy'), r = pl(p);
  TR.cash += r; TR.pos = TR.pos.filter(x => x !== p);
  TR.fills.unshift({ k: TR.seq++, t: nowHMS(), m: p.m, side: p.side === 'buy' ? 'sell' : 'buy', qty: p.qty, px, what: why, pl: r });
  return r;
}
// khớp lệnh chờ và chốt lời, cắt lỗ sau mỗi nhịp giá
function matchAll() {
  const ev = [];
  TR.orders.slice().forEach(o => {
    const m = MP[o.m], ask = q(m, 'buy'), bid = q(m, 'sell');
    if ((o.side === 'buy' && ask <= o.lim) || (o.side === 'sell' && bid >= o.lim)) {
      if (usedMargin() + o.qty / o.lev > equity()) return;
      TR.orders = TR.orders.filter(x => x !== o); fill(o, o.side === 'buy' ? ask : bid, 'Khớp lệnh giới hạn'); ev.push(`Khớp lệnh giới hạn ${o.side === 'buy' ? 'mua' : 'bán'} USD/${m.cur}`);
    }
  });
  TR.pos.slice().forEach(p => {
    const m = MP[p.m], now = p.side === 'buy' ? q(m, 'sell') : q(m, 'buy');
    const hitTp = p.tp && (p.side === 'buy' ? now >= p.tp : now <= p.tp), hitSl = p.sl && (p.side === 'buy' ? now <= p.sl : now >= p.sl);
    if (hitTp || hitSl) { const r = closePos(p, hitTp ? 'Chốt lời tự động' : 'Cắt lỗ tự động'); ev.push(`${hitTp ? 'Chốt lời' : 'Cắt lỗ'} USD/${m.cur}: ${r >= 0 ? '+' : ''}${fmt(r, 2)} USD`); }
  });
  return ev;
}
const usedMargin = () => TR.pos.reduce((s, p) => s + margin(p), 0);
const upl = () => TR.pos.reduce((s, p) => s + pl(p), 0);
const equity = () => TR.cash + upl();

function Book({ m, up, dn }) {
  const rows = useMemo(() => {
    const r = rng(Math.floor(PX[m.id].mid * 1000) & 0xffff), h = half(m), st = Math.max(h * 0.4, PX[m.id].mid * 0.00008);
    const lv = k => Math.round((20 + r() * 480) * (1 + k * 0.15)) * 1000;
    const asks = [...Array(8)].map((_, k) => ({ px: PX[m.id].mid + h + st * k, sz: lv(k) })).reverse();
    const bids = [...Array(8)].map((_, k) => ({ px: PX[m.id].mid - h - st * k, sz: lv(k) }));
    const mx = Math.max(...asks.map(a => a.sz), ...bids.map(b => b.sz));
    return { asks, bids, mx };
  }, [m, PX[m.id].mid]);
  const line = (x, col, k) => (
    <Flex key={k} justify="space-between" style={{ position: 'relative', fontSize: 12, padding: '2px 6px' }}>
      <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: (x.sz / rows.mx * 100) + '%', background: col, opacity: 0.12 }} />
      <span className="num" style={{ color: col, position: 'relative' }}>{fmt(x.px, m.dec + 1)}</span>
      <span className="num" style={{ position: 'relative' }}>{fmt(x.sz)}</span>
    </Flex>
  );
  return (
    <div>
      <Flex justify="space-between" style={{ fontSize: 11, opacity: .6, padding: '0 6px 4px' }}><span>Giá ({m.cur})</span><span>Khối lượng USD</span></Flex>
      {rows.asks.map((a, k) => line(a, dn, 'a' + k))}
      <div className="num" style={{ textAlign: 'center', fontWeight: 700, padding: '6px 0', fontSize: 15 }}>{fmt(PX[m.id].mid, m.dec + 1)}</div>
      {rows.bids.map((b, k) => line(b, up, 'b' + k))}
    </div>
  );
}

export default function Trade() {
  const { param, dark } = useStore();
  const { message, notification } = AntApp.useApp();
  const c = useSer(), up = UPC[dark ? 'dark' : 'light'], dn = DNC[dark ? 'dark' : 'light'];
  const [mid, setMid] = useState(MP[param] ? param : 'vn');
  const [, setT] = useState(0);
  const [side, setSide] = useState('buy');
  const [type, setType] = useState('market');
  const [qty, setQty] = useState(10000);
  const [lev, setLev] = useState(5);
  const [lim, setLim] = useState(null);
  const [sl, setSl] = useState(null);
  const [tp, setTp] = useState(null);
  const m = MP[mid];

  useEffect(() => {
    const id = setInterval(() => { tickAll(); const ev = matchAll(); ev.forEach(x => notification.info({ title: 'Mô phỏng', description: x, placement: 'bottomRight', duration: 3 })); setT(t => t + 1); }, 1500);
    return () => clearInterval(id);
  }, [notification]);
  useEffect(() => { setLim(null); setSl(null); setTp(null); }, [mid]);

  const ask = q(m, 'buy'), bid = q(m, 'sell'), chg = (PX[mid].mid / PX[mid].open - 1) * 100;
  const eq = equity(), used = usedMargin(), free = eq - used;
  const n = v => fmt(v, m.dec + 1);

  const place = () => {
    if (!qty || qty <= 0) return message.warning('Nhập khối lượng USD');
    if (qty / lev > free) return message.error('Không đủ ký quỹ cho lệnh này (mô phỏng)');
    const o = { m: mid, side, qty, lev, sl: sl || null, tp: tp || null };
    if (type === 'market') { const p = fill(o, side === 'buy' ? ask : bid, 'Lệnh thị trường'); message.success(`Đã khớp ${side === 'buy' ? 'mua' : 'bán'} ${fmt(qty)} USD/${m.cur} giá ${n(p.px)} (mô phỏng)`); }
    else {
      if (!lim) return message.warning('Nhập giá giới hạn');
      TR.orders.unshift({ ...o, k: TR.seq++, lim, t: nowHMS() }); message.success('Đã đặt lệnh giới hạn (mô phỏng)');
    }
    setT(t => t + 1);
  };
  const reset = () => { TR.cash = START_CASH; TR.pos = []; TR.orders = []; TR.fills = []; message.success('Đã đặt lại tài khoản mô phỏng'); setT(t => t + 1); };
  const sideTag = s => <Tag color={s === 'buy' ? 'green' : 'red'}>{s === 'buy' ? 'Mua USD' : 'Bán USD'}</Tag>;

  return (
    <>
      <PageHead title="Giao dịch tiền tệ mô phỏng" tn="Tính năng thêm"
        desc="Thử đặt lệnh mua bán USD với 9 đồng tiền trên dữ liệu mẫu: sổ lệnh, vị thế, lãi lỗ, chốt lời và cắt lỗ."
        extra={[<Button key="c" icon={<LineChartOutlined />} onClick={() => go('thi-truong/' + mid)}>Biểu đồ USD/{m.cur}</Button>,
          <Popconfirm key="r" title="Đặt lại tài khoản mô phỏng về 100.000 USD?" okText="Đặt lại" cancelText="Thôi" onConfirm={reset}><Button icon={<ReloadOutlined />}>Đặt lại tài khoản</Button></Popconfirm>]} />
      <Alert type="warning" showIcon style={{ marginBottom: 16 }}
        title="Đây là phần mô phỏng để minh hoạ. Không nối với sàn hay ngân hàng nào, không dùng tiền thật; giá nhảy ngẫu nhiên quanh tỷ giá mẫu." />
      <Card style={{ marginBottom: 16 }}>
        <Flex justify="space-between" wrap gap={16} align="center">
          <Flex gap={16} align="center" wrap>
            <Select value={mid} onChange={setMid} style={{ width: 200 }} options={M.map(x => ({ value: x.id, label: `USD/${x.cur} · ${x.name}` }))} />
            <div><div style={{ fontSize: 12, opacity: .65 }}>Giá mua vào (bán USD)</div><div className="num" style={{ fontSize: 22, fontWeight: 700, color: dn }}>{n(bid)}</div></div>
            <div><div style={{ fontSize: 12, opacity: .65 }}>Giá bán ra (mua USD)</div><div className="num" style={{ fontSize: 22, fontWeight: 700, color: up }}>{n(ask)}</div></div>
            <div><div style={{ fontSize: 12, opacity: .65 }}>Trong phiên</div><div className="num" style={{ fontSize: 16, color: chg >= 0 ? up : dn }}>{pct(chg, 3)}</div></div>
          </Flex>
          <Flex gap={24} wrap>
            <Statistic title="Số dư (USD)" value={fmt(TR.cash, 2)} />
            <Statistic title="Lãi lỗ chưa chốt" value={(upl() >= 0 ? '+' : '') + fmt(upl(), 2)} styles={{ content: { color: upl() >= 0 ? up : dn } }} />
            <Statistic title="Vốn ròng" value={fmt(eq, 2)} />
            <Statistic title="Ký quỹ đã dùng / còn trống" value={fmt(used, 0) + ' / ' + fmt(free, 0)} />
          </Flex>
        </Flex>
      </Card>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={10}>
          <Card title={`USD/${m.cur} trong phiên mô phỏng`} styles={{ body: { paddingTop: 8 } }}>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={PX[mid].hist} margin={{ top: 8, right: 8, left: 0 }}>
                <CartesianGrid stroke={c.grid} vertical={false} />
                <XAxis dataKey="t" tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} minTickGap={40} />
                <YAxis orientation="right" domain={['auto', 'auto']} tick={{ fontSize: 11, fill: c.axis }} stroke={c.grid} width={74} tickFormatter={v => v.toLocaleString('vi-VN', { maximumFractionDigits: m.dec + 1 })} />
                <RTooltip formatter={v => n(v)} />
                <Line dataKey="v" name="Giá giữa" stroke={c.buy} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </Card>
        </Col>
        <Col xs={24} md={12} xl={6}>
          <Card title="Sổ lệnh" extra={<Tag>Mô phỏng</Tag>}><Book m={m} up={up} dn={dn} /></Card>
        </Col>
        <Col xs={24} md={12} xl={8}>
          <Card title="Đặt lệnh">
            <Flex vertical gap={12}>
              <Segmented block value={side} onChange={setSide} options={[{ value: 'buy', label: 'Mua USD' }, { value: 'sell', label: 'Bán USD' }]} />
              <Segmented block value={type} onChange={setType} options={[{ value: 'market', label: 'Thị trường' }, { value: 'limit', label: 'Giới hạn' }]} />
              <Flex gap={8}>
                <InputNumber style={{ flex: 1 }} min={1000} step={1000} value={qty} onChange={setQty} prefix="Khối lượng" suffix="USD" formatter={v => (v == null ? '' : Number(v).toLocaleString('vi-VN'))} parser={v => (v ? Number(String(v).replace(/\./g, '').replace(',', '.')) : null)} />
                <Select value={lev} onChange={setLev} style={{ width: 96 }} options={[1, 5, 10, 20].map(v => ({ value: v, label: '1:' + v }))} />
              </Flex>
              {type === 'limit' && <InputNumber style={{ width: '100%' }} value={lim} onChange={setLim} placeholder={n(side === 'buy' ? bid : ask)} prefix="Giá giới hạn" suffix={m.cur} step={half(m)} />}
              <Flex gap={8}>
                <InputNumber style={{ flex: 1 }} value={tp} onChange={setTp} prefix="Chốt lời" placeholder="tuỳ chọn" step={half(m)} />
                <InputNumber style={{ flex: 1 }} value={sl} onChange={setSl} prefix="Cắt lỗ" placeholder="tuỳ chọn" step={half(m)} />
              </Flex>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Ký quỹ cần {fmt((qty || 0) / lev, 0)} USD · giá dự kiến {n(type === 'market' ? (side === 'buy' ? ask : bid) : lim || 0)} {m.cur} · mỗi 1% biến động ≈ {fmt((qty || 0) / 100, 0)} USD lãi lỗ
              </Typography.Text>
              <Button type="primary" size="large" icon={<SwapOutlined />} onClick={place}
                style={{ background: side === 'buy' ? up : dn, borderColor: side === 'buy' ? up : dn }}>
                {side === 'buy' ? 'Mua' : 'Bán'} {fmt(qty || 0)} USD/{m.cur} (mô phỏng)
              </Button>
            </Flex>
          </Card>
        </Col>
      </Row>
      <Card style={{ marginTop: 16 }}>
        <Tabs items={[
          { key: 'p', label: `Vị thế đang mở (${TR.pos.length})`, children: TR.pos.length ? <Table size="small" rowKey="k" pagination={false} scroll={{ x: 820 }} dataSource={TR.pos} columns={[
            { title: 'Mở lúc', dataIndex: 't' }, { title: 'Cặp', dataIndex: 'm', render: v => 'USD/' + MP[v].cur }, { title: 'Chiều', dataIndex: 'side', render: sideTag },
            { title: 'Khối lượng', dataIndex: 'qty', align: 'right', render: v => <span className="num">{fmt(v)}</span> },
            { title: 'Giá vào', dataIndex: 'px', align: 'right', render: (v, r) => <span className="num">{fmt(v, MP[r.m].dec + 1)}</span> },
            { title: 'Giá hiện tại', key: 'now', align: 'right', render: (_, r) => <span className="num">{fmt(r.side === 'buy' ? q(MP[r.m], 'sell') : q(MP[r.m], 'buy'), MP[r.m].dec + 1)}</span> },
            { title: 'Chốt lời / Cắt lỗ', key: 'tpsl', render: (_, r) => <span className="num" style={{ fontSize: 12 }}>{r.tp ? fmt(r.tp, MP[r.m].dec + 1) : '–'} / {r.sl ? fmt(r.sl, MP[r.m].dec + 1) : '–'}</span> },
            { title: 'Đòn bẩy', dataIndex: 'lev', render: v => '1:' + v },
            { title: 'Lãi lỗ (USD)', key: 'pl', align: 'right', render: (_, r) => { const v = pl(r); return <b className="num" style={{ color: v >= 0 ? up : dn }}>{(v >= 0 ? '+' : '') + fmt(v, 2)}</b>; } },
            { title: '', key: 'x', render: (_, r) => <Button size="small" onClick={() => { const v = closePos(r, 'Đóng vị thế'); message.info(`Đã đóng, ${v >= 0 ? 'lãi' : 'lỗ'} ${fmt(Math.abs(v), 2)} USD (mô phỏng)`); setT(t => t + 1); }}>Đóng</Button> },
          ]} /> : <Empty description="Chưa có vị thế. Đặt một lệnh ở khung bên trên để thử." /> },
          { key: 'o', label: `Lệnh chờ (${TR.orders.length})`, children: <Table size="small" rowKey="k" pagination={false} dataSource={TR.orders} locale={{ emptyText: 'Không có lệnh chờ' }} columns={[
            { title: 'Đặt lúc', dataIndex: 't' }, { title: 'Cặp', dataIndex: 'm', render: v => 'USD/' + MP[v].cur }, { title: 'Chiều', dataIndex: 'side', render: sideTag },
            { title: 'Khối lượng', dataIndex: 'qty', align: 'right', render: v => <span className="num">{fmt(v)}</span> },
            { title: 'Giá giới hạn', dataIndex: 'lim', align: 'right', render: (v, r) => <span className="num">{fmt(v, MP[r.m].dec + 1)}</span> },
            { title: '', key: 'x', render: (_, r) => <Button size="small" onClick={() => { TR.orders = TR.orders.filter(x => x !== r); setT(t => t + 1); }}>Huỷ</Button> },
          ]} /> },
          { key: 'f', label: 'Lịch sử khớp lệnh', children: <Table size="small" rowKey="k" pagination={{ pageSize: 10 }} dataSource={TR.fills} locale={{ emptyText: 'Chưa có lệnh khớp' }} columns={[
            { title: 'Giờ', dataIndex: 't' }, { title: 'Cặp', dataIndex: 'm', render: v => 'USD/' + MP[v].cur }, { title: 'Chiều', dataIndex: 'side', render: sideTag },
            { title: 'Khối lượng', dataIndex: 'qty', align: 'right', render: v => <span className="num">{fmt(v)}</span> },
            { title: 'Giá khớp', dataIndex: 'px', align: 'right', render: (v, r) => <span className="num">{fmt(v, MP[r.m].dec + 1)}</span> },
            { title: 'Loại', dataIndex: 'what' },
            { title: 'Lãi lỗ chốt (USD)', dataIndex: 'pl', align: 'right', render: v => (v == null ? '–' : <span className="num" style={{ color: v >= 0 ? up : dn }}>{(v >= 0 ? '+' : '') + fmt(v, 2)}</span>) },
          ]} /> },
        ]} />
      </Card>
    </>
  );
}
