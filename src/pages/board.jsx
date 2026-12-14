import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ConfigProvider, theme, Card, Table, Segmented, Button, Select, Flex, Tag, Typography, Tooltip, Empty } from 'antd';
import { PauseCircleOutlined, PlayCircleOutlined, ThunderboltOutlined, HistoryOutlined } from '@ant-design/icons';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip as RTooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { M, MP, L, fmt, pct, buy, sell, rng, nowHMS, p2 } from '../data.js';
import { PageHead, go } from '../ui.jsx';
import { useLive, byId, hasNum, ST } from '../live.js';

// Giờ về dự kiến của nguồn chính thức, tính bằng phút trong ngày theo GMT+7
const ARR = { vn: 960, la: 990, pe: 1270, bi: 1200, tz: 1140, ht: 1242, mz: 1200, mm: 870, do: 1680 };
const FREE = M.filter(m => m.fr).map(m => m.id);
const T0 = 420, T1 = 1740;
const hm = x => { const v = ((x % 1440) + 1440) % 1440; return p2(Math.floor(v / 60)) + ':' + p2(v % 60); };

// đường giá tự do mô phỏng cho ngày 11/12, mỗi 5 phút một điểm
const PATH = {};
FREE.forEach((id, k) => {
  const m = MP[id], r = rng(900 + k), a = m.fr[L - 1], b = m.fr[L];
  const pts = []; let n = 0;
  for (let t = T0; t <= T1; t += 5) { const f = (t - T0) / (T1 - T0); n = n * .9 + (r() - .5) * .0016; pts.push({ t, v: a + (b - a) * f + a * n }); }
  PATH[id] = pts;
});
const EV = [
  { t: 420, lv: 'info', x: 'Bắt đầu phát lại ngày 11/12/2026 (giờ GMT+7)' },
  ...M.filter(m => m.id !== 'ht' && m.id !== 'pe').map(m => ({ t: ARR[m.id], lv: 'ok', x: `${m.name}: đã lấy được tỷ giá ${m.src}` })),
  { t: 960, lv: 'warn', x: 'Nhắc nhập tay: chưa có giá tự do Myanmar lúc 16:00' },
  { t: 1205, lv: 'warn', x: 'Burundi tăng 2,40% so với ngày trước, vượt ngưỡng 2%' },
  { t: 1212, lv: 'err', x: 'Haiti: trang Unibank trả mã 503, thử lại lần 1/3' },
  { t: 1222, lv: 'err', x: 'Haiti: trang Unibank trả mã 503, thử lại lần 2/3' },
  { t: 1232, lv: 'err', x: 'Haiti: hết thời gian chờ, thử lại lần 3/3' },
  { t: 1242, lv: 'err', x: 'Haiti: lỗi sau 3 lần thử, đã báo chuyên viên nhập bù' },
  { t: 1260, lv: 'warn', x: 'Peru: SUNAT phản hồi chậm, thử lại' },
  { t: 1270, lv: 'ok', x: 'Peru: đã lấy được tỷ giá SUNAT ở lần thử thứ 2' },
  { t: 1740, lv: 'info', x: 'Kết thúc phát lại' },
].sort((a, b) => a.t - b.t);
const LV = { ok: '#0aac23', warn: '#d28e05', err: '#eb6263', info: '#338ced' };

function Flash({ v, up, children }) {
  const prev = useRef(v); const [st, setSt] = useState({ n: 0, c: '' });
  useEffect(() => {
    if (prev.current != null && v != null && prev.current !== v) setSt(s => ({ n: s.n + 1, c: v > prev.current ? (up === 'r' ? 'fl-r' : 'fl-g') : (up === 'r' ? 'fl-g' : 'fl-r') }));
    else if (prev.current == null && v != null) setSt(s => ({ n: s.n + 1, c: 'fl-n' }));
    prev.current = v;
  }, [v, up]);
  return <span key={st.n} className={'fl num ' + (st.n ? st.c : '')}>{children}</span>;
}

export default function Board() {
  const [mode, setMode] = useState('live');
  const [paused, setPaused] = useState(false);
  const [conv, setConv] = useState('fx');
  const [speed, setSpeed] = useState(2);
  const [sel, setSel] = useState('la');
  const [sim, setSim] = useState(T0);
  const [dataSrc, setDataSrc] = useState('real');
  const lv = useLive(), LR = byId(lv);
  const realOn = mode === 'live' && dataSrc === 'real';
  const [live, setLive] = useState(() => Object.fromEntries(FREE.map(id => { const v = MP[id].fr[L]; return [id, { v, hi: v, lo: v, t: '10:00:00', pts: [{ t: '10:00:00', v }] }]; })));
  const [lfeed, setLfeed] = useState([{ t: nowHMS().slice(0, 5), lv: 'info', x: 'Đang theo dõi trực tiếp: niêm yết đổi một lần mỗi ngày, giá tự do P2P cập nhật liên tục (demo 2,2 giây một lần)' }]);
  const up = conv === 'fx' ? 'r' : 'g';
  const upC = up === 'r' ? '#eb6263' : '#0aac23', dnC = up === 'r' ? '#0aac23' : '#eb6263';
  const col = v => (v > 0 ? upC : v < 0 ? dnC : '#9aa4b5');

  useEffect(() => {
    if (mode !== 'live' || paused) return;
    const r = rng(Date.now() & 0xffff);
    const id = setInterval(() => {
      const ts = nowHMS();
      setLive(prev => {
        const nx = { ...prev };
        FREE.forEach(k => {
          if (MP[k].freeManual && MP[k].frMissing) return;
          const o = prev[k]; const v = o.v * (1 + (r() - .5) * .003);
          nx[k] = { v, hi: Math.max(o.hi, v), lo: Math.min(o.lo, v), t: ts, pts: [...o.pts.slice(-59), { t: ts, v }] };
        });
        return nx;
      });
      if (r() < .18) { const k = FREE[Math.floor(r() * 3)]; setLfeed(f => [{ t: ts.slice(0, 5), lv: 'info', x: `${MP[k].name}: Binance P2P cập nhật giá tự do` }, ...f].slice(0, 40)); }
    }, 2200);
    return () => clearInterval(id);
  }, [mode, paused]);

  useEffect(() => {
    if (mode !== 'replay' || paused) return;
    const id = setInterval(() => setSim(s => { const n = Math.min(T1, s + speed); if (n >= T1) setPaused(true); return n; }), 250);
    return () => clearInterval(id);
  }, [mode, paused, speed]);

  const switchMode = v => { setMode(v); setPaused(false); if (v === 'replay') setSim(T0); };

  const freeNow = id => {
    const m = MP[id];
    if (mode === 'live') { if (m.freeManual && m.frMissing) return null; return live[id]; }
    if (m.freeManual) return null;
    const pts = PATH[id].filter(p => p.t <= sim); const vs = pts.map(p => p.v);
    return { v: vs[vs.length - 1], hi: Math.max(...vs), lo: Math.min(...vs), t: hm(pts[pts.length - 1].t), pts: pts.map(p => ({ t: hm(p.t), v: p.v })) };
  };

  const rows = M.map(m => {
    const lr = realOn ? LR[m.id] : null, real = hasNum(lr);
    const arrived = mode === 'live' || sim >= ARR[m.id];
    const err = !real && m.flag[L] === 'Lỗi nguồn' && arrived, manual = m.flag[L] === 'Thủ công';
    const i = arrived && !err ? L : L - 1;
    const ref = m.mid[L - 1];
    const mid = real ? lr.mid : m.mid[i], ch = real ? null : arrived && !err ? mid - ref : 0;
    const f = m.fr ? freeNow(m.id) : null;
    let st;
    if (realOn) st = lv.loading && !lr ? <Tag>Đang đọc nguồn…</Tag>
      : <Tooltip title={lr ? (lr.reason || lr.note || ST[lr.status]?.[1]) : 'Chưa gọi được bot'}><Flex gap={4} wrap>{real ? <Tag color="green">Số thật</Tag> : <Tag>Số mẫu</Tag>}{lr && <Tag color={ST[lr.status]?.[0]}>{ST[lr.status]?.[1]}</Tag>}</Flex></Tooltip>;
    else if (!arrived) st = <Tag>Chờ {hm(ARR[m.id])}</Tag>;
    else if (err) st = <Tag color="error">Lỗi nguồn</Tag>;
    else if (manual) st = <Tag color="processing">Nhập tay</Tag>;
    else st = <Tag color="success">Đã về</Tag>;
    const rt = real ? (lr.srcTime || (lr.srcDate ? lr.srcDate.slice(8, 10) + '/' + lr.srcDate.slice(5, 7) : 'đọc ' + new Date(lr.readAt).toTimeString().slice(0, 5))) : null;
    return {
      key: m.id, m, ref, real, b: real ? lr.buy : buy(m, i), s: real ? lr.sell : sell(m, i), mid, ch, chp: ch == null ? null : ch / ref * 100, arrived, err,
      f, fch: f ? f.v - m.fr[L - 1] : null, fchp: f ? (f.v / m.fr[L - 1] - 1) * 100 : null, fdev: f ? (f.v / mid - 1) * 100 : null,
      upd: real ? 'nguồn ' + rt + (f ? ' · ' + f.t.slice(0, 5) : '') : arrived ? hm(ARR[m.id]) + (f ? ' · ' + f.t.slice(0, 5) : '') : (f ? 'tự do ' + f.t.slice(0, 5) : '–'), st,
    };
  });
  const realN = rows.filter(r => r.real).length;
  const got = rows.filter(r => r.arrived && !r.err).length;
  const feed = mode === 'live' ? lfeed : EV.filter(e => e.t <= sim).map(e => ({ ...e, t: hm(e.t) })).reverse();
  const warns = feed.filter(e => e.lv === 'warn' || e.lv === 'err').length;
  const sf = freeNow(sel);
  const n = (v, d) => fmt(v, d);

  const columns = [
    { title: 'Thị trường', dataIndex: 'm', fixed: 'left', width: 130, render: m => <a onClick={e => { e.stopPropagation(); go('bieu-do/' + m.id); }} style={{ color: 'inherit' }}><b style={{ textDecoration: 'underline dotted' }}>{m.name}</b><div style={{ fontSize: 11, color: '#9aa4b5' }}>USD/{m.cur} ›</div></a> },
    { title: 'Niêm yết', children: [
      { title: 'Tham chiếu', dataIndex: 'ref', align: 'right', render: (v, r) => <span className="num" style={{ color: '#d28e05', opacity: r.real ? .45 : 1 }}>{n(v, r.m.dec)}</span> },
      { title: 'Mua', dataIndex: 'b', align: 'right', render: (v, r) => <Flash v={r.arrived ? v : null} up={up}><span className={r.real ? 'real' : ''} style={{ color: r.real ? undefined : col(r.ch) }}>{n(v, r.m.dec)}</span></Flash> },
      { title: 'Bán', dataIndex: 's', align: 'right', render: (v, r) => <Flash v={r.arrived ? v : null} up={up}><span className={r.real ? 'real' : ''} style={{ color: r.real ? undefined : col(r.ch) }}>{n(v, r.m.dec)}</span></Flash> },
      { title: 'Trung bình', dataIndex: 'mid', align: 'right', render: (v, r) => <Flash v={r.arrived ? v : null} up={up}><b className={r.real ? 'real' : ''} style={{ color: r.real ? undefined : col(r.ch) }}>{n(v, r.m.dec)}</b></Flash> },
      { title: '+/−', dataIndex: 'ch', align: 'right', render: (v, r) => <span className="num" style={{ color: col(v) }}>{r.arrived && !r.err && v != null ? (v > 0 ? '+' : '') + n(v, r.m.dec) : '–'}</span> },
      { title: '%', dataIndex: 'chp', align: 'right', render: (v, r) => <span className="num" style={{ color: col(v) }}>{r.arrived && !r.err && v != null ? pct(v) : '–'}</span> },
    ] },
    { title: 'Tự do', children: [
      { title: 'Giá', dataIndex: 'f', align: 'right', render: (f, r) => (!r.m.fr ? <span style={{ color: '#5b6474' }}>–</span> : !f ? <Tag color="warning">Chờ nhập tay</Tag> : <Flash v={f.v} up={up}><b style={{ color: col(r.fch) }}>{n(f.v, r.m.dec)}</b></Flash>) },
      { title: '+/−', dataIndex: 'fch', align: 'right', render: (v, r) => <span className="num" style={{ color: col(v) }}>{v == null ? '–' : (v > 0 ? '+' : '') + n(v, r.m.dec)}</span> },
      { title: '%', dataIndex: 'fchp', align: 'right', render: v => <span className="num" style={{ color: col(v) }}>{v == null ? '–' : pct(v)}</span> },
      { title: 'Cao / Thấp', dataIndex: 'f', key: 'hl', align: 'right', render: (f, r) => (f ? <span className="num" style={{ fontSize: 12 }}>{n(f.hi, r.m.dec)} / {n(f.lo, r.m.dec)}</span> : '–') },
      { title: 'Lệch NY', dataIndex: 'fdev', align: 'right', render: v => <span className="num">{v == null ? '–' : pct(v, 1)}</span> },
    ] },
    { title: 'Cập nhật (GMT+7)', dataIndex: 'upd', render: v => <span className="num" style={{ fontSize: 12, color: '#9aa4b5' }}>{v}</span> },
    { title: 'Trạng thái', dataIndex: 'st', render: v => v },
  ];

  return (
    <>
      <PageHead title="Bảng điện tỷ giá" tn="TN01–TN03 · TN13" desc="Theo dõi tỷ giá niêm yết và giá tự do theo thời gian thực, hoặc phát lại diễn biến của một ngày." />
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm, token: { colorBgContainer: '#0f1420', colorBorderSecondary: '#1e2636' } }}>
        <div className="board">
          <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 14 }}>
            <Flex gap={10} wrap align="center">
              <Segmented value={mode} onChange={switchMode} options={[{ value: 'live', label: 'Trực tiếp', icon: <ThunderboltOutlined /> }, { value: 'replay', label: 'Phát lại 11/12', icon: <HistoryOutlined /> }]} />
              <Button icon={paused ? <PlayCircleOutlined /> : <PauseCircleOutlined />} onClick={() => { if (mode === 'replay' && sim >= T1) setSim(T0); setPaused(!paused); }}>{paused ? 'Chạy tiếp' : 'Tạm dừng'}</Button>
              {mode === 'live' && <Segmented value={dataSrc} onChange={setDataSrc} options={[{ value: 'real', label: 'Số thật từ nguồn (thử)' }, { value: 'sample', label: 'Dữ liệu mẫu' }]} />}
              {mode === 'replay' && <Segmented value={speed} onChange={setSpeed} options={[{ value: 2, label: 'Chậm' }, { value: 10, label: 'Nhanh' }]} />}
            </Flex>
            <Flex gap={10} align="center" wrap>
              <Typography.Text type="secondary">Quy ước màu</Typography.Text>
              <Select value={conv} onChange={setConv} style={{ width: 280 }} options={[{ value: 'fx', label: 'Đỏ khi nội tệ yếu đi (tỷ giá tăng)' }, { value: 'ck', label: 'Xanh khi tăng, như bảng chứng khoán' }]} />
            </Flex>
          </Flex>
          <Flex gap={10} wrap style={{ marginBottom: 14 }}>
            <div className="tile"><div className="tlab">{mode === 'live' ? 'Giờ hiện tại' : 'Giờ phát lại (GMT+7)'}</div><div className="tval mono">{mode === 'live' ? nowHMS() : hm(sim)}</div></div>
            {realOn
              ? <div className="tile" style={{ cursor: 'pointer' }} onClick={() => go('nguon-that')}><div className="tlab">Nguồn thật đọc được ›</div><div className="tval">{lv.data ? realN + ' / 9' : '…'}</div></div>
              : <div className="tile"><div className="tlab">Nguồn niêm yết đã về</div><div className="tval">{got} / 9</div></div>}
            <div className="tile"><div className="tlab">Cảnh báo trong phiên</div><div className="tval" style={{ color: warns ? '#eb6263' : undefined }}>{warns}</div></div>
            {FREE.map(id => { const f = freeNow(id), m = MP[id], c = f ? (f.v / m.fr[L - 1] - 1) * 100 : null; return (
              <div key={id} className={'tile' + (sel === id ? ' sel' : '')} style={{ cursor: 'pointer' }} onClick={() => setSel(id)}>
                <div className="tlab">Tự do · {m.name}</div>
                <div className="tval mono">{f ? fmt(f.v, m.dec) : '–'} <span style={{ fontSize: 13, color: col(c) }}>{c == null ? 'chờ nhập' : pct(c)}</span></div>
              </div>); })}
          </Flex>
          <Flex gap={16} wrap style={{ fontSize: 12, color: '#9aa4b5', marginBottom: 10 }}>
            <span><span style={{ color: upC }}>■</span> Tỷ giá tăng{conv === 'fx' ? ' (nội tệ yếu đi)' : ''}</span>
            <span><span style={{ color: dnC }}>■</span> Tỷ giá giảm</span>
            <span><span style={{ color: '#d28e05' }}>■</span> Tham chiếu là trung bình ngày 10/12 (số mẫu)</span>
            {realOn && <span><span className="real">Số gạch chân xanh</span> là số thật bot vừa đọc từ nguồn; ô Số mẫu là dữ liệu giả lập</span>}
            <span>Ô nháy màu khi số vừa đổi</span>
            <span style={{ color: '#5aa7f5' }}>Bấm vào một thị trường để mở trang Biểu đồ của thị trường đó</span>
          </Flex>
          <Table size="small" bordered columns={columns} dataSource={rows} pagination={false} scroll={{ x: 1250 }} onRow={r => ({ onClick: () => go('bieu-do/' + r.key), style: { cursor: 'pointer' } })} />
          <Flex gap={16} wrap style={{ marginTop: 16 }}>
            <Card size="small" style={{ flex: '2 1 460px', background: '#121826' }} title={`Giá tự do ${MP[sel].name} trong phiên`} extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>Đường vàng là giá đóng 10/12</Typography.Text>}>
              {sf && sf.pts.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={sf.pts} margin={{ top: 8, right: 12, left: 4 }}>
                    <CartesianGrid stroke="#1e2636" vertical={false} />
                    <XAxis dataKey="t" tick={{ fontSize: 11, fill: '#9aa4b5' }} stroke="#1e2636" minTickGap={30} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#9aa4b5' }} stroke="#1e2636" width={64} tickFormatter={v => fmt(v, MP[sel].dec)} />
                    <RTooltip formatter={v => fmt(v, MP[sel].dec)} contentStyle={{ background: '#121826', border: '1px solid #1e2636' }} />
                    <ReferenceLine y={MP[sel].fr[L - 1]} stroke="#d28e05" strokeDasharray="4 4" />
                    <Line dataKey="v" name="Giá tự do" stroke="#338ced" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : <Empty description="Myanmar chưa có nguồn tự động, giá tự do được nhập tay hằng ngày" />}
            </Card>
            <Card size="small" style={{ flex: '1 1 320px', background: '#121826' }} title="Diễn biến">
              <div className="feed">
                {feed.map((e, k) => <div className="it" key={k}><span className="t mono">{e.t}</span><span style={{ color: LV[e.lv] }}>●</span><span>{e.x}</span></div>)}
              </div>
            </Card>
          </Flex>
          <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0, fontSize: 12 }}>
            Tỷ giá niêm yết chỉ đổi một lần mỗi ngày khi bot lấy được số. Giá tự do lấy từ Binance P2P; hệ thống thật đề xuất cập nhật 5–15 phút một lần, bản demo cho chạy nhanh để dễ xem.
          </Typography.Paragraph>
        </div>
      </ConfigProvider>
    </>
  );
}
