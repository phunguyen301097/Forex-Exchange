import React, { useEffect, useRef, useState } from 'react';
import { ConfigProvider, theme, Card, Table, Segmented, Flex, Tag, Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { M, L, D, fmt, buy, sell, rng, p2, dstr, pubVN, toVN } from '../data.js';
import { CFG, dm } from '../config.js';
import { PageHead, go, UP, DN, chCol, chStyle, thrOf, signed, signedPct, useMobile } from '../ui.jsx';
import { useLive, byId, hasNum } from '../live.js';

// Giả định D2 (chờ P.ĐTTC xác nhận): số phiên và giờ chốt lấy từ cấu hình (CFG.sessions), giờ nước sở tại.
export const PHIEN = CFG.sessions.map(s => ({ k: s.k, time: s.time, label: s.label + ' ' + s.time }));
const ARR = Object.fromEntries(M.map(m => [m.id, pubVN(m)])); // giờ nguồn công bố, phút theo giờ VN
// giờ chốt phiên của một thị trường, đổi sang phút theo GMT+7
const snapVN = (m, p) => toVN(m, p.time);
const hm = x => { const v = ((x % 1440) + 1440) % 1440; return p2(Math.floor(v / 60)) + ':' + p2(v % 60) + (x >= 1440 ? ' hôm sau' : ''); };
const REF = dstr(D[L - 1]).slice(0, 5), DAY = dstr(D[L]).slice(0, 5);
const dmyS = s => (s ? s.split('-').reverse().join('/') : '–');
const dmVN = d => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' }).format(d);
const hmVN = d => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
// Trạng thái theo nghiệp vụ, như bảng điện thật. Lý do kỹ thuật (bot, mã lỗi) chỉ ở Quản trị › Nguồn và bot.
// Chấm và chữ luôn cùng một dòng, căn giữa theo chiều dọc; chấm đang cập nhật thì nhịp nhẹ.
const DOT = { success: '#3fb68b', processing: '#338ced', warning: '#d28e05', error: '#eb6263', default: '#5b6474' };
const Stt = ({ s, t, tip }) => { const b = <span className="stt"><i className={'dot' + (s === 'processing' ? ' pulse' : '')} style={{ background: DOT[s] }} />{t}</span>; return tip ? <Tooltip title={tip}>{b}</Tooltip> : b; };
// Giờ chốt phiên theo giờ VN, gọn: "04:30 +1" nghĩa là 04:30 sáng hôm sau.
const hmS = x => hm(x).replace(' hôm sau', ' +1');

// giá tự do mẫu ở các phiên của ngày dữ liệu (phiên đầu nằm giữa giá chốt hôm trước và giá phiên cuối)
const FREE_AT = {};
M.filter(m => m.fr).forEach((m, k) => {
  const r = rng(700 + k), a = m.fr[L - 1], b = m.fr[L];
  FREE_AT[m.id] = Object.fromEntries(PHIEN.map((p, j) => [p.k, j === PHIEN.length - 1 ? b : a + (b - a) * ((j + 1) / PHIEN.length) * (0.7 + r() * 0.6)]));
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
  const [ph, setPh] = useState(PHIEN[PHIEN.length - 1].k);
  const [dataSrc, setDataSrc] = useState('real');
  const lv = useLive(), LR = byId(lv);
  const mobile = useMobile();
  const seenRef = useRef({});
  const realOn = dataSrc === 'real';
  const P = PHIEN.find(p => p.k === ph);

  const rows = M.map(m => {
    const lr = realOn ? LR[m.id] : null, real = hasNum(lr);
    const at = snapVN(m, P), arrived = at >= ARR[m.id];
    const err = m.flag[L] === 'Lỗi nguồn' && arrived, manual = m.flag[L] === 'Thủ công';
    const fresh = arrived && !err, i = fresh ? L : L - 1;
    // Số thật so với tham chiếu của chính nguồn đó (giá chốt ngày trước của nguồn); nguồn chưa cho đọc ngày trước thì để trống, không lấy số mẫu.
    const none = realOn && !real; // chế độ số thật mà nguồn chưa có số: để trống, không hiện số mẫu
    const ref = none ? null : real ? lr.ref : m.mid[L - 1];
    const mid = none ? null : real ? lr.mid : m.mid[i], ch = ref == null || mid == null ? null : mid - ref;
    const fref = m.fr ? m.fr[L - 1] : null;
    const fv = m.fr && !(m.freeManual && m.frMissing) ? FREE_AT[m.id][ph] : null;
    let st;
    if (realOn) {
      const seen = seenRef.current;
      if (real) {
        const o = seen[m.id];
        if (!o) seen[m.id] = { mid, at: new Date(lr.readAt), newAt: null };
        else if (o.mid !== mid) seen[m.id] = { mid, at: new Date(lr.readAt), newAt: Date.now() };
      }
      const o = seen[m.id], refTip = real && (lr.ref != null ? `Tham chiếu: giá chốt ngày ${dmyS(lr.refDate)} của ${lr.name}` : 'Nguồn chưa cho đọc giá ngày trước nên chưa có tham chiếu');
      if (lv.loading && !lr) st = <Stt s="processing" t="Đang cập nhật" />;
      else if (!real) st = <Stt s="warning" t="Chưa có số" tip={`Chưa nhận được tỷ giá hôm nay từ ${lr ? lr.name : 'nguồn'}. Bộ phận kỹ thuật đã được báo; chuyên viên có thể nhập bù ở màn Cảnh báo và nhập tay.`} />;
      else if (lr.status === 'stale') st = <Stt s="warning" t="Chờ công bố" tip={[`${lr.name} chưa công bố số hôm nay, giữ số ngày ${dmyS(lr.srcDate)} theo QT06`, refTip].join('. ')} />;
      else if (o?.newAt && Date.now() - o.newAt < CFG.liveRefreshMinutes * 60000) st = <Stt s="processing" t="Mới" tip={[`Số mới lúc ${hmVN(o.at)}`, refTip].join('. ')} />;
      else st = <Stt s="success" t={'Cập nhật ' + hmVN(o?.at || new Date(lr.readAt))} tip={[`Nguồn ${lr.name}${lr.srcDate ? ', ngày ' + dmyS(lr.srcDate) : ''}${lr.srcTime ? ' lúc ' + lr.srcTime + ' giờ sở tại' : ''}`, refTip].join('. ')} />;
    }
    else if (err) st = <Stt s="warning" t="Chưa có số" tip={`Nguồn chưa có số hôm nay; giữ số ngày ${REF} theo QT06 cho tới khi chuyên viên nhập bù`} />;
    else if (!arrived) st = <Stt s="warning" t="Chờ công bố" tip={`Nguồn công bố lúc ${hm(ARR[m.id])} giờ VN, sau giờ chốt phiên. Giữ số ngày ${REF} theo QT06`} />;
    else if (m.flag[L] === 'Không niêm yết') st = <Stt s="default" t="Không niêm yết" tip={`Hôm nay nguồn không niêm yết, giữ số ngày ${REF} theo QT06`} />;
    else if (manual) st = <Stt s="processing" t="Nhập tay" />;
    else st = <Stt s="success" t={'Cập nhật ' + hm(ARR[m.id])} />;
    return {
      key: m.id, m, ref, real, fresh, arrived, err, b: none ? null : real ? lr.buy : buy(m, i), s: none ? null : real ? lr.sell : sell(m, i), mid, ch, chp: ch == null ? null : ch / ref * 100,
      fref, fv, fch: fv != null ? fv - fref : null, fchp: fv != null ? (fv / fref - 1) * 100 : null, fdev: fv != null && mid != null ? (fv / mid - 1) * 100 : null,
      upd: hmS(at), updTip: `${P.label} lúc ${P.time} giờ ${m.name} (${m.tz}), tức ${hm(at)} giờ VN`, st,
    };
  });
  const realN = rows.filter(r => r.real && LR[r.key]?.status === 'ok').length;
  const got = rows.filter(r => r.fresh).length;
  const TODAY_VN = dmVN(new Date()), dayShown = realOn ? TODAY_VN : DAY;
  const d5 = s => dmyS(s).slice(0, 5);
  // Chế độ số thật: nhật ký theo kết quả thật của từng nguồn, viết bằng lời nghiệp vụ (lý do kỹ thuật ở Quản trị).
  const feed = realOn ? (!lv.data ? [] : [
    ...rows.filter(r => r.real && LR[r.key].status === 'ok').map(r => ({ lv: 'ok', x: `${r.m.name}: có tỷ giá ${LR[r.key].name}${LR[r.key].srcDate ? ' ngày ' + d5(LR[r.key].srcDate) : ''}` })),
    ...rows.filter(r => r.real && LR[r.key].status === 'stale').map(r => ({ lv: 'info', x: `${r.m.name}: ${LR[r.key].name} chưa công bố số hôm nay, giữ số ngày ${d5(LR[r.key].srcDate)}` })),
    ...rows.filter(r => !r.real).map(r => ({ lv: 'err', x: `${r.m.name}: chưa có số hôm nay, chuyên viên có thể nhập bù` })),
    ...rows.filter(r => r.real && r.chp != null && Math.abs(r.chp) >= thrOf('day')).map(r => ({ lv: 'warn', x: `${r.m.name}: ${signedPct(r.chp)} so với tham chiếu, vượt ngưỡng ${thrOf('day')}%` })),
    ...rows.filter(r => r.m.freeManual && r.m.frMissing).map(r => ({ lv: 'warn', x: `${r.m.name}: chưa nhập giá tự do phiên này` })),
  ]) : [
    ...rows.filter(r => r.fresh).map(r => ({ lv: 'ok', x: `${r.m.name}: có tỷ giá ${r.m.src} ngày ${DAY}` })),
    ...rows.filter(r => !r.arrived).map(r => ({ lv: 'info', x: `${r.m.name}: ${r.m.src} công bố lúc ${hm(ARR[r.m.id])} giờ VN, sau giờ chốt phiên, giữ số ${REF}` })),
    ...rows.filter(r => r.err).map(r => ({ lv: 'err', x: `${r.m.name}: chưa có số sau 3 lần thử, đã báo chuyên viên nhập bù` })),
    ...rows.filter(r => r.fresh && r.chp != null && Math.abs(r.chp) >= thrOf('day')).map(r => ({ lv: 'warn', x: `${r.m.name}: ${signedPct(r.chp)} so với tham chiếu, vượt ngưỡng ${thrOf('day')}%` })),
    ...rows.filter(r => r.m.freeManual && r.m.frMissing).map(r => ({ lv: 'warn', x: `${r.m.name}: chưa nhập giá tự do phiên này` })),
  ];
  const warns = feed.filter(e => e.lv === 'warn' || e.lv === 'err').length;
  const LV = { ok: '#0aac23', warn: '#d28e05', err: '#eb6263', info: '#338ced' };
  const n = (v, d) => fmt(v, d);
  const C = r => (r.ch == null ? undefined : chCol(r.ch));

  const columns = [
    { title: 'Thị trường', dataIndex: 'm', fixed: 'left', width: 100, render: m => <a onClick={e => { e.stopPropagation(); go('bieu-do/' + m.id); }} style={{ color: 'inherit' }}><b style={{ textDecoration: 'underline dotted' }}>{m.name}</b><div style={{ fontSize: 11, color: '#9aa4b5' }}>USD/{m.cur} ›</div></a> },
    { title: <Tooltip title="Tỷ giá niêm yết đổi tối đa một lần mỗi ngày khi nguồn công bố">Niêm yết</Tooltip>, children: [
      { title: <Tooltip title={`Trung bình mua bán chốt cuối ngày ${REF}`}>Tham chiếu</Tooltip>, key: 'ref', dataIndex: 'ref', align: 'right', width: 76, render: (v, r) => (v == null ? <Tooltip title="Nguồn chưa cho đọc giá ngày trước"><span style={{ color: '#5b6474' }}>–</span></Tooltip> : <span className="num" style={{ color: '#d28e05' }}>{n(v, r.m.dec)}</span>) },
      { title: 'Mua', dataIndex: 'b', align: 'right', width: 76, render: (v, r) => <Flash v={v}><span style={{ color: C(r) }}>{n(v, r.m.dec)}</span></Flash> },
      { title: 'Bán', dataIndex: 's', align: 'right', width: 76, render: (v, r) => <Flash v={v}><span style={{ color: C(r) }}>{n(v, r.m.dec)}</span></Flash> },
      { title: 'Trung bình', dataIndex: 'mid', align: 'right', width: 80, render: (v, r) => <Flash v={v}><b style={{ color: C(r) }}>{n(v, r.m.dec)}</b></Flash> },
      { title: '+/−', dataIndex: 'ch', align: 'right', width: 58, render: (v, r) => <span className="num" style={chStyle(v, 'day', r.chp)}>{signed(v, r.m.dec)}</span> },
      { title: '%', dataIndex: 'chp', align: 'right', width: 62, render: v => <span className="num" style={chStyle(v, 'day')}>{signedPct(v)}</span> },
    ] },
    { title: <Tooltip title={`Giá tự do lấy từ Binance P2P, chụp ở giờ chốt phiên; giá chốt cuối ngày lấy lúc ${CFG.p2pSnapshot} giờ nước sở tại (giả định D3). Myanmar nhập tay.`}>{realOn ? 'Tự do · số mẫu' : 'Tự do'}</Tooltip>, children: [
      { title: <Tooltip title={`Giá tự do chốt cuối ngày ${REF}`}>Tham chiếu</Tooltip>, key: 'fref', dataIndex: 'fref', align: 'right', width: 76, render: (v, r) => (v == null ? <span style={{ color: '#5b6474' }}>–</span> : <span className="num" style={{ color: '#d28e05' }}>{n(v, r.m.dec)}</span>) },
      { title: 'Giá', dataIndex: 'fv', align: 'right', width: 80, render: (v, r) => (!r.m.fr ? <span style={{ color: '#5b6474' }}>–</span> : v == null ? <Tooltip title="Giá tự do thị trường này nhập tay, phiên này chưa nhập"><Tag color="warning" style={{ marginInlineEnd: 0 }}>Chờ nhập</Tag></Tooltip> : <Flash v={v}><b style={{ color: chCol(r.fch) }}>{n(v, r.m.dec)}</b></Flash>) },
      { title: '+/−', dataIndex: 'fch', align: 'right', width: 58, render: (v, r) => <span className="num" style={chStyle(v, 'day', r.fchp)}>{signed(v, r.m.dec)}</span> },
      { title: '%', dataIndex: 'fchp', align: 'right', width: 62, render: v => <span className="num" style={chStyle(v, 'day')}>{signedPct(v)}</span> },
      { title: <Tooltip title="Giá tự do lệch so với giá niêm yết trung bình">Lệch NY</Tooltip>, key: 'fdev', dataIndex: 'fdev', align: 'right', width: 68, render: v => <span className="num" style={{ color: v == null ? '#5b6474' : undefined }}>{v == null ? '–' : signedPct(v, 1)}</span> },
    ] },
    { title: <Tooltip title="Giờ chốt phiên theo giờ Việt Nam; +1 là sáng hôm sau. Rê chuột vào ô để xem giờ nước sở tại.">Chốt (VN)</Tooltip>, key: 'upd', dataIndex: 'upd', width: 66, align: 'center', render: (v, r) => <Tooltip title={r.updTip}><span className="num" style={{ fontSize: 12, color: '#9aa4b5' }}>{v}</span></Tooltip> },
    { title: 'Trạng thái', dataIndex: 'st', width: 118, render: v => v },
  ];

  return (
    <>
      <PageHead title="Bảng điện tỷ giá" tn="TN01–TN03 · TN13" desc={realOn ? `Tỷ giá niêm yết hôm nay ${TODAY_VN} theo số các nguồn công bố, so với giá chốt ngày trước của từng nguồn.` : `Tỷ giá niêm yết và giá tự do ngày ${DAY}, chốt ${PHIEN.length} phiên mỗi ngày, so với giá chốt cuối ngày ${REF}.`} />
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm, token: { colorBgContainer: '#0f1420', colorBorderSecondary: '#1e2636' } }}>
        <div className="board">
          <Flex gap={10} wrap align="center" style={{ marginBottom: 14 }}>
            <Tooltip title={`Chốt ${PHIEN.length} phiên mỗi ngày: ${PHIEN.map(p => p.time).join(' và ')} giờ nước sở tại (giả định D2, chờ P.ĐTTC xác nhận). Nguồn công bố sau giờ chốt thì phiên đó giữ số hôm trước theo QT06.`}>
              <span><Segmented value={ph} onChange={setPh} options={PHIEN.map(p => ({ value: p.k, label: p.label }))} /></span>
            </Tooltip>
            <Segmented value={dataSrc} onChange={setDataSrc} options={[{ value: 'real', label: 'Số thật' }, { value: 'sample', label: 'Số mẫu' }]} />
          </Flex>
          <Flex gap={10} wrap style={{ marginBottom: 14 }}>
            <div className="tile"><div className="tlab">Phiên đang xem</div><div className="tval">{P.label.replace('Phiên ', '')} · {dayShown}</div></div>
            <div className="tile"><div className="tlab">Thị trường có số hôm nay</div><div className="tval">{realOn ? (lv.data ? realN + ' / 9' : '…') : got + ' / 9'}</div></div>
            <div className="tile"><div className="tlab">Cảnh báo trong phiên</div><div className="tval" style={{ color: warns ? UP : undefined }}>{warns}</div></div>
            {/* Điện thoại: giá tự do đã có trong từng thẻ thị trường nên không lặp lại ô tóm tắt. */}
            {!mobile && rows.filter(r => r.m.fr).map(r => (
              <div key={r.key} className="tile" style={{ cursor: 'pointer' }} onClick={() => go('bieu-do/' + r.key)}>
                <div className="tlab">Tự do · {r.m.name} ›</div>
                <div className="tval mono">{r.fv != null ? fmt(r.fv, r.m.dec) : '–'} <span style={{ fontSize: 13, ...chStyle(r.fchp, 'day') }}>{r.fv == null ? 'chờ nhập' : signedPct(r.fchp)}</span></div>
              </div>))}
          </Flex>
          <Flex gap={18} wrap align="center" className="legend">
            <span><i style={{ background: UP }} />Tăng, nội tệ yếu đi</span>
            <span><i style={{ background: DN }} />Giảm, nội tệ mạnh lên</span>
            <Tooltip title="Tham chiếu niêm yết là trung bình mua bán chốt ngày trước của chính nguồn đó; tham chiếu tự do là giá tự do chốt cuối ngày trước.">
              <span style={{ cursor: 'help' }}><i style={{ background: '#d28e05' }} />Bằng tham chiếu <InfoCircleOutlined style={{ fontSize: 11 }} /></span>
            </Tooltip>
            <span>Ô nhấp nháy khi có số mới</span>
            <span style={{ marginLeft: mobile ? 0 : 'auto', color: '#5aa7f5' }}>{mobile ? 'Chạm một thẻ để mở Biểu đồ của thị trường đó' : 'Bấm một dòng để mở Biểu đồ của thị trường đó'}</span>
          </Flex>
          {mobile ? rows.map(r => <MobileRow key={r.key} r={r} realOn={realOn} />)
            : <Table size="small" bordered columns={columns} dataSource={rows} pagination={false} tableLayout="fixed" scroll={{ x: 'max-content' }} onRow={r => ({ onClick: () => go('bieu-do/' + r.key), style: { cursor: 'pointer' } })} />}
          <Card size="small" style={{ marginTop: 16, background: '#121826' }} title={`Nhật ký ${P.label.toLowerCase()} ngày ${dayShown}`}>
            <div className="feed">
              {feed.map((e, k) => <div className="it" key={k}><span style={{ color: LV[e.lv] }}>●</span><span>{e.x}</span></div>)}
            </div>
          </Card>
        </div>
      </ConfigProvider>
    </>
  );
}

// Điện thoại: mỗi thị trường một thẻ, cùng số và cùng màu với bảng trên máy tính (không cuộn ngang).
// Dòng 1: tên và giá trung bình kèm +/−; dòng 2: tham chiếu, mua, bán; dòng 3: giá tự do (nếu có), giờ chốt, trạng thái.
function MobileRow({ r, realOn }) {
  const m = r.m, d = m.dec, col = r.ch == null ? undefined : chCol(r.ch);
  const cell = (l, v, c) => <div><div className="l">{l}</div><div className="num" style={{ color: c }}>{v}</div></div>;
  return (
    <div className="bcard" onClick={() => go('bieu-do/' + m.id)}>
      <div className="r1">
        <div><div className="nm">{m.name}</div><div className="cur">USD/{m.cur} ›</div></div>
        <div>
          <div className="px num"><Flash v={r.mid}><span style={{ color: col }}>{fmt(r.mid, d)}</span></Flash></div>
          <div className="chg num"><span style={chStyle(r.ch, 'day', r.chp)}>{signed(r.ch, d)} ({signedPct(r.chp)})</span></div>
        </div>
      </div>
      <div className="r2">
        {cell('Tham chiếu', r.ref == null ? '–' : fmt(r.ref, d), r.ref == null ? '#5b6474' : '#d28e05')}
        {cell('Mua', fmt(r.b, d), col)}
        {cell('Bán', fmt(r.s, d), col)}
      </div>
      {m.fr && (
        <div className="r2">
          {cell(realOn ? 'Tự do · số mẫu' : 'Tự do', r.fv == null ? 'Chờ nhập' : fmt(r.fv, d), r.fv == null ? '#d28e05' : chCol(r.fch))}
          {cell('+/− tự do', r.fv == null ? '–' : signedPct(r.fchp), chCol(r.fchp))}
          {cell('Lệch NY', r.fdev == null ? '–' : signedPct(r.fdev, 1))}
        </div>
      )}
      <div className="r3"><span>Chốt {r.upd} giờ VN</span>{r.st}</div>
    </div>
  );
}
