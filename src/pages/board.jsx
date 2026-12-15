import React, { useEffect, useRef, useState } from 'react';
import { ConfigProvider, theme, Card, Table, Segmented, Flex, Tag, Typography, Tooltip, Alert } from 'antd';
import { M, L, D, fmt, buy, sell, rng, p2, dstr } from '../data.js';
import { PageHead, go, UP, DN, chCol, signed, signedPct } from '../ui.jsx';
import { useLive, byId, hasNum, ST } from '../live.js';

// Giả định D2 (chờ P.ĐTTC xác nhận): bảng điện chốt 2 phiên mỗi ngày, 11:30 và 16:30 giờ nước sở tại.
export const PHIEN = [{ k: 'am', t: 690, label: 'Phiên sáng 11:30' }, { k: 'pm', t: 990, label: 'Phiên chiều 16:30' }];
// Giờ nguồn chính thức công bố số trong ngày, tính bằng phút theo GMT+7 (có thể sang ngày hôm sau)
const ARR = { vn: 960, la: 990, pe: 1270, bi: 1200, tz: 1140, ht: 1242, mz: 1200, mm: 870, do: 1680 };
const off = m => { const x = m.tz.replace('−', '-').match(/GMT([+-]\d+)(?::(\d+))?/); const h = +x[1]; return h * 60 + Math.sign(h || 1) * (+x[2] || 0); };
// giờ chốt phiên của một thị trường, đổi sang phút theo GMT+7
const snapVN = (m, p) => p.t + 420 - off(m);
const hm = x => { const v = ((x % 1440) + 1440) % 1440; return p2(Math.floor(v / 60)) + ':' + p2(v % 60) + (x >= 1440 ? ' hôm sau' : ''); };
const REF = dstr(D[L - 1]).slice(0, 5), DAY = dstr(D[L]).slice(0, 5);

// giá tự do mẫu ở hai phiên của ngày 11/12 (sáng nằm giữa giá chốt hôm trước và giá chiều)
const FREE_AT = {};
M.filter(m => m.fr).forEach((m, k) => {
  const r = rng(700 + k), a = m.fr[L - 1], b = m.fr[L];
  FREE_AT[m.id] = { am: a + (b - a) * (0.35 + r() * 0.3), pm: b };
});

function Flash({ v, children }) {
  const prev = useRef(v); const [st, setSt] = useState({ n: 0, c: '' });
  useEffect(() => {
    if (prev.current != null && v != null && prev.current !== v) setSt(s => ({ n: s.n + 1, c: v > prev.current ? 'fl-r' : 'fl-g' }));
    prev.current = v;
  }, [v]);
  return <span key={st.n} className={'fl num ' + (st.n ? st.c : '')}>{children}</span>;
}

export default function Board() {
  const [ph, setPh] = useState('pm');
  const [dataSrc, setDataSrc] = useState('real');
  const lv = useLive(), LR = byId(lv);
  const realOn = dataSrc === 'real';
  const P = PHIEN.find(p => p.k === ph);

  const rows = M.map(m => {
    const lr = realOn ? LR[m.id] : null, real = hasNum(lr);
    const at = snapVN(m, P), arrived = at >= ARR[m.id];
    const err = m.flag[L] === 'Lỗi nguồn' && arrived, manual = m.flag[L] === 'Thủ công';
    const fresh = arrived && !err, i = fresh ? L : L - 1;
    const ref = m.mid[L - 1];
    const mid = real ? lr.mid : m.mid[i], ch = real ? null : mid - ref;
    const fref = m.fr ? m.fr[L - 1] : null;
    const fv = m.fr && !(m.freeManual && m.frMissing) ? FREE_AT[m.id][ph] : null;
    let st;
    if (realOn) st = lv.loading && !lr ? <Tag>Đang đọc nguồn…</Tag>
      : <Tooltip title={lr ? (lr.reason || lr.note || ST[lr.status]?.[1]) : 'Chưa gọi được bot'}><Flex gap={4} wrap>{real ? <Tag color="green">Số thật</Tag> : <Tag>Số mẫu</Tag>}{lr && <Tag color={ST[lr.status]?.[0]}>{ST[lr.status]?.[1]}</Tag>}</Flex></Tooltip>;
    else if (err) st = <Tooltip title={`Giữ số ngày ${REF} theo QT06 cho tới khi nhập bù`}><Tag color="error">Lỗi nguồn</Tag></Tooltip>;
    else if (!arrived) st = <Tooltip title={`Nguồn công bố lúc ${hm(ARR[m.id])} giờ VN, sau giờ chốt phiên. Giữ số ngày ${REF} theo QT06`}><Tag>Chưa có số mới</Tag></Tooltip>;
    else if (manual) st = <Tag color="processing">Nhập tay</Tag>;
    else st = <Tag color="success">Có số {DAY}</Tag>;
    return {
      key: m.id, m, ref, real, fresh, arrived, err, b: real ? lr.buy : buy(m, i), s: real ? lr.sell : sell(m, i), mid, ch, chp: ch == null ? null : ch / ref * 100,
      fref, fv, fch: fv != null ? fv - fref : null, fchp: fv != null ? (fv / fref - 1) * 100 : null, fdev: fv != null ? (fv / mid - 1) * 100 : null,
      upd: P.label.slice(-5) + ' ' + m.tz + ' · ' + hm(at) + ' VN', st,
    };
  });
  const realN = rows.filter(r => r.real).length;
  const got = rows.filter(r => r.fresh).length;
  const feed = [
    ...rows.filter(r => r.fresh).map(r => ({ lv: 'ok', x: `${r.m.name}: có tỷ giá ${r.m.src} ngày ${DAY}` })),
    ...rows.filter(r => !r.arrived).map(r => ({ lv: 'info', x: `${r.m.name}: ${r.m.src} công bố lúc ${hm(ARR[r.m.id])} giờ VN, sau giờ chốt phiên, giữ số ${REF}` })),
    ...rows.filter(r => r.err).map(r => ({ lv: 'err', x: `${r.m.name}: lỗi nguồn sau 3 lần thử, đã báo chuyên viên nhập bù` })),
    ...rows.filter(r => r.fresh && Math.abs(r.chp) >= 2).map(r => ({ lv: 'warn', x: `${r.m.name}: ${signedPct(r.chp)} so với tham chiếu, vượt ngưỡng 2%` })),
    ...rows.filter(r => r.m.freeManual && r.m.frMissing).map(r => ({ lv: 'warn', x: `${r.m.name}: chưa nhập giá tự do phiên này` })),
  ];
  const warns = feed.filter(e => e.lv === 'warn' || e.lv === 'err').length;
  const LV = { ok: '#0aac23', warn: '#d28e05', err: '#eb6263', info: '#338ced' };
  const n = (v, d) => fmt(v, d);
  const C = r => (r.real ? undefined : chCol(r.ch));

  const columns = [
    { title: 'Thị trường', dataIndex: 'm', fixed: 'left', width: 130, render: m => <a onClick={e => { e.stopPropagation(); go('bieu-do/' + m.id); }} style={{ color: 'inherit' }}><b style={{ textDecoration: 'underline dotted' }}>{m.name}</b><div style={{ fontSize: 11, color: '#9aa4b5' }}>USD/{m.cur} ›</div></a> },
    { title: 'Niêm yết', children: [
      { title: <Tooltip title={`Trung bình mua bán chốt cuối ngày ${REF}`}>Tham chiếu</Tooltip>, key: 'ref', dataIndex: 'ref', align: 'right', render: (v, r) => <span className="num" style={{ color: '#d28e05', opacity: r.real ? .45 : 1 }}>{n(v, r.m.dec)}</span> },
      { title: 'Mua', dataIndex: 'b', align: 'right', render: (v, r) => <Flash v={v}><span className={r.real ? 'real' : ''} style={{ color: C(r) }}>{n(v, r.m.dec)}</span></Flash> },
      { title: 'Bán', dataIndex: 's', align: 'right', render: (v, r) => <Flash v={v}><span className={r.real ? 'real' : ''} style={{ color: C(r) }}>{n(v, r.m.dec)}</span></Flash> },
      { title: 'Trung bình', dataIndex: 'mid', align: 'right', render: (v, r) => <Flash v={v}><b className={r.real ? 'real' : ''} style={{ color: C(r) }}>{n(v, r.m.dec)}</b></Flash> },
      { title: '+/−', dataIndex: 'ch', align: 'right', render: (v, r) => <span className="num" style={{ color: chCol(v) }}>{signed(v, r.m.dec)}</span> },
      { title: '%', dataIndex: 'chp', align: 'right', render: v => <span className="num" style={{ color: chCol(v) }}>{signedPct(v)}</span> },
    ] },
    { title: 'Tự do', children: [
      { title: <Tooltip title={`Giá tự do chốt cuối ngày ${REF}`}>Tham chiếu</Tooltip>, key: 'fref', dataIndex: 'fref', align: 'right', render: (v, r) => (v == null ? <span style={{ color: '#5b6474' }}>–</span> : <span className="num" style={{ color: '#d28e05' }}>{n(v, r.m.dec)}</span>) },
      { title: 'Giá', dataIndex: 'fv', align: 'right', render: (v, r) => (!r.m.fr ? <span style={{ color: '#5b6474' }}>–</span> : v == null ? <Tag color="warning">Chờ nhập tay</Tag> : <Flash v={v}><b style={{ color: chCol(r.fch) }}>{n(v, r.m.dec)}</b></Flash>) },
      { title: '+/−', dataIndex: 'fch', align: 'right', render: (v, r) => <span className="num" style={{ color: chCol(v) }}>{signed(v, r.m.dec)}</span> },
      { title: '%', dataIndex: 'fchp', align: 'right', render: v => <span className="num" style={{ color: chCol(v) }}>{signedPct(v)}</span> },
      { title: 'Lệch NY', dataIndex: 'fdev', align: 'right', render: v => <span className="num">{v == null ? '–' : signedPct(v, 1)}</span> },
    ] },
    { title: 'Giờ chốt phiên', dataIndex: 'upd', render: v => <span className="num" style={{ fontSize: 12, color: '#9aa4b5' }}>{v}</span> },
    { title: 'Trạng thái', dataIndex: 'st', render: v => v },
  ];

  return (
    <>
      <PageHead title="Bảng điện tỷ giá" tn="TN01–TN03 · TN13" desc={`Tỷ giá niêm yết và giá tự do ngày ${DAY}, chốt 2 phiên mỗi ngày, so với giá chốt cuối ngày ${REF}.`} />
      <Alert type="info" showIcon style={{ marginBottom: 12 }} title="Giả định chờ P.ĐTTC xác nhận (câu D2)"
        description="Bảng điện chốt 2 phiên: 11:30 và 16:30 giờ nước sở tại. Nguồn nào công bố sau giờ chốt thì phiên đó giữ số ngày hôm trước theo QT06." />
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm, token: { colorBgContainer: '#0f1420', colorBorderSecondary: '#1e2636' } }}>
        <div className="board">
          <Flex gap={10} wrap align="center" style={{ marginBottom: 14 }}>
            <Segmented value={ph} onChange={setPh} options={PHIEN.map(p => ({ value: p.k, label: p.label }))} />
            <Segmented value={dataSrc} onChange={setDataSrc} options={[{ value: 'real', label: 'Số thật từ nguồn (thử)' }, { value: 'sample', label: 'Dữ liệu mẫu' }]} />
          </Flex>
          <Flex gap={10} wrap style={{ marginBottom: 14 }}>
            <div className="tile"><div className="tlab">Phiên đang xem</div><div className="tval">{P.label.replace('Phiên ', '')} · {DAY}</div></div>
            {realOn
              ? <div className="tile" style={{ cursor: 'pointer' }} onClick={() => go('nguon-that')}><div className="tlab">Nguồn thật đọc được ›</div><div className="tval">{lv.data ? realN + ' / 9' : '…'}</div></div>
              : <div className="tile"><div className="tlab">Thị trường có số mới</div><div className="tval">{got} / 9</div></div>}
            <div className="tile"><div className="tlab">Cảnh báo trong phiên</div><div className="tval" style={{ color: warns ? UP : undefined }}>{warns}</div></div>
            {rows.filter(r => r.m.fr).map(r => (
              <div key={r.key} className="tile" style={{ cursor: 'pointer' }} onClick={() => go('bieu-do/' + r.key)}>
                <div className="tlab">Tự do · {r.m.name} ›</div>
                <div className="tval mono">{r.fv != null ? fmt(r.fv, r.m.dec) : '–'} <span style={{ fontSize: 13, color: chCol(r.fchp) }}>{r.fv == null ? 'chờ nhập' : signedPct(r.fchp)}</span></div>
              </div>))}
          </Flex>
          <Flex gap={16} wrap style={{ fontSize: 12, color: '#9aa4b5', marginBottom: 10 }}>
            <span><span style={{ color: UP }}>■ +</span> Tỷ giá tăng, nội tệ yếu đi</span>
            <span><span style={{ color: DN }}>■ −</span> Tỷ giá giảm, nội tệ mạnh lên</span>
            <span><span style={{ color: '#d28e05' }}>■</span> Tham chiếu niêm yết: trung bình mua bán chốt {REF}; tham chiếu tự do: giá tự do chốt cuối ngày {REF}</span>
            {realOn && <span><span className="real">Số gạch chân xanh</span> là số thật bot vừa đọc từ nguồn; ô Số mẫu là dữ liệu giả lập</span>}
            <span style={{ color: '#5aa7f5' }}>Bấm vào một thị trường để mở trang Biểu đồ của thị trường đó</span>
          </Flex>
          <Table size="small" bordered columns={columns} dataSource={rows} pagination={false} scroll={{ x: 1250 }} onRow={r => ({ onClick: () => go('bieu-do/' + r.key), style: { cursor: 'pointer' } })} />
          <Card size="small" style={{ marginTop: 16, background: '#121826' }} title={`Nhật ký ${P.label.toLowerCase()} ngày ${DAY}`}>
            <div className="feed">
              {feed.map((e, k) => <div className="it" key={k}><span style={{ color: LV[e.lv] }}>●</span><span>{e.x}</span></div>)}
            </div>
          </Card>
          <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0, fontSize: 12 }}>
            Tỷ giá niêm yết đổi tối đa một lần mỗi ngày khi nguồn công bố. Giá tự do lấy từ Binance P2P, chụp ở giờ chốt phiên; giá tự do chốt cuối ngày lấy lúc 23:59 giờ nước sở tại (giả định D3). Giá tự do Myanmar nhập tay.
          </Typography.Paragraph>
        </div>
      </ConfigProvider>
    </>
  );
}
