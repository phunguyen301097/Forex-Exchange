import React, { useEffect, useRef, useState } from 'react';
import { ConfigProvider, theme, Card, Table, Segmented, Flex, Tag, Tooltip, Alert } from 'antd';
import type { TableColumnsType } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { MP, fmt } from '../../core/store/data.ts';
import { CFG, vnHM } from '../../core/config.ts';
import { PageHead, go, UP, DN, chCol, chStyle, signed, signedPct, useStore, useMobile } from '../../core/ui/kit.tsx';
import { useLive } from './live.ts';
import type { BoardCell, BoardQuote, BoardTick } from '../../../shared/contracts/rates.ts';

// Số phiên và giờ chốt lấy từ tham số hệ thống (sessions), giờ nước sở tại; máy chủ tính sẵn thời điểm chốt.

const dmyS = (s?: string | null) => (s ? s.split('-').reverse().join('/') : '–');
const DOT: Record<string, string> = { success: '#3fb68b', processing: '#338ced', warning: '#d28e05', error: '#eb6263', default: '#5b6474' };
const Stt = ({ s, t, tip }: { s: string; t: React.ReactNode; tip?: React.ReactNode }) => { const b = <span className="stt"><i className={'dot' + (s === 'processing' ? ' pulse' : '')} style={{ background: DOT[s] }} />{t}</span>; return tip ? <Tooltip title={tip}>{b}</Tooltip> : b; };
// số tại giờ chốt phiên: lần cập nhật cuối cùng trước giờ chốt; phiên chưa tới giờ thì lấy số mới nhất
const atSession = (k: BoardCell | undefined, at: string | undefined, now: Date): BoardQuote | BoardTick | null => {
  if (!k?.cur) return null;
  const tk = (k.ticks || []).filter(t => new Date(t.at) <= new Date(at as string));
  if (tk.length) return tk[tk.length - 1];
  if (new Date(at as string) > now || !k.ticks?.length) return k.cur;
  return null; // đã có số trong ngày nhưng sau giờ chốt phiên này
};

function Flash({ v, children }: { v: number | null; children: React.ReactNode }) {
  const prev = useRef<number | null>(v); const [st, setSt] = useState({ n: 0, c: '' });
  useEffect(() => {
    if (prev.current != null && v != null && prev.current !== v) setSt(s => ({ n: s.n + 1, c: v > (prev.current as number) ? 'fl-r' : 'fl-g' }));
    prev.current = v;
  }, [v]);
  return <span key={st.n} className={'fl num ' + (st.n ? st.c : '')}>{children}</span>;
}

export default function Board() {
  const sess = CFG.sessions || [];
  const [ph, setPh] = useState(sess.length - 1);
  const lv = useLive(), data = lv.data;
  // xem không đăng nhập: không nhắc nguồn, chuyên viên, nhập bù, cảnh báo (phần nội bộ)
  const { guest } = useStore();
  const mobile = useMobile();
  const now = data ? new Date(data.now) : new Date();
  const label = (j: number) => (sess[j] ? sess[j].label + ' ' + sess[j].time : '');
  const rows = (data?.markets || []).filter(x => MP[x.id]).map(x => {
    const m = MP[x.id], L_ = x.listed, F = x.free, sat = x.sessions[ph]?.at;
    // chưa có số hôm nay thì giữ số ngày có số liền trước (QT06), không tính +/−
    const t0 = atSession(L_, sat, now), held = !t0 && L_?.ref, t = t0 || (held ? L_.ref : null), ref = L_?.ref?.mid ?? null;
    const mid = t?.mid ?? null, ch = held || ref == null || mid == null ? null : mid - ref;
    const ft = F ? atSession(F, sat, now) : null, fref = F?.ref?.mid ?? null, fv = ft?.mid ?? null;
    const refTip = L_?.ref ? `Tham chiếu: trung bình mua bán ngày ${dmyS(L_.ref.d)}${guest ? '' : ' của ' + (L_.ref.source || L_.source)}` : 'Chưa có số ngày trước để làm tham chiếu';
    const st = guest ? ({
      ok: <Stt s="success" t={'Cập nhật ' + (L_?.cur ? vnHM(L_.cur.updated_at) : '')} tip={`Tỷ giá ngày ${dmyS(L_?.cur?.d)}. ${refTip}`} />,
      held: <Stt s="default" t="Giữ số ngày trước" tip="Hôm nay chưa có số mới, giữ số ngày có số liền trước" />,
      noquote: <Stt s="default" t="Không niêm yết" tip={`Hôm nay ${m.name} nghỉ, giữ số ngày ${dmyS(x.day)}`} />,
      missing: <Stt s="warning" t="Chưa có số" tip="Chưa có tỷ giá hôm nay, đang giữ số ngày có số liền trước" />,
      pending: <Stt s="warning" t="Chờ công bố" tip="Chưa công bố số hôm nay, đang giữ số ngày có số liền trước" />,
    } as Record<string, React.ReactNode>)[String(L_?.status)] || null : ({ ok: <Stt s="success" t={'Cập nhật ' + (L_?.cur ? vnHM(L_.cur.updated_at) : '')} tip={`Nguồn ${L_?.source}, ngày ${dmyS(L_?.cur?.d)}${L_?.cur?.src_time ? ' lúc ' + L_.cur.src_time + ' giờ sở tại' : ''}. ${refTip}`} />,
      manual: <Stt s="processing" t="Nhập tay" tip={`Chuyên viên nhập lúc ${L_?.cur ? vnHM(L_.cur.updated_at) : ''}. ${refTip}`} />,
      held: <Stt s="default" t="Giữ số ngày trước" tip={`${L_?.cur?.source || 'Giữ số ngày có số liền trước'}. Bot hoặc chuyên viên nhập số thật sau đó sẽ thay dòng này.`} />,
      noquote: <Stt s="default" t="Không niêm yết" tip={`Hôm nay ${m.name} nghỉ, giữ số ngày ${dmyS(x.day)} theo QT06`} />,
      missing: <Stt s="warning" t="Chưa có số" tip="Chưa nhận được tỷ giá hôm nay; chuyên viên có thể nhập bù ở màn Cảnh báo và nhập tay." />,
      pending: <Stt s="warning" t="Chờ công bố" tip={`${L_?.source || 'Nguồn'} thường công bố lúc ${L_?.runAt || '–'} giờ sở tại; giữ số ngày trước theo QT06`} />,
      wait_manual: <Stt s="warning" t="Chờ nhập" />,
    } as Record<string, React.ReactNode>)[String(L_?.status)] || null;
    return {
      key: m.id, m, ref, held, b: t?.buy ?? null, s: t?.sell ?? null, mid, ch, chp: ch == null ? null : ch / (ref as number) * 100, status: L_?.status,
      hasFree: !!F, fwait: F && !ft && (F.status === 'wait_manual' || F.status === 'missing'), fref, fv, fch: fv != null && fref != null ? fv - fref : null,
      fchp: fv != null && fref ? (fv / fref - 1) * 100 : null, fdev: fv != null && mid != null ? (fv / mid - 1) * 100 : null,
      upd: sat ? vnHM(sat) : '–', updTip: sat ? `${label(ph)} giờ ${m.name}, ngày ${dmyS(x.day)}, tức ${vnHM(sat)} giờ VN` : '', st,
    };
  });
  const got = rows.filter(r => r.status === 'ok' || r.status === 'manual').length;
  const day = data?.markets?.[0]?.day;
  const feed = [
    ...rows.filter(r => r.status === 'ok' || r.status === 'manual').map(r => ({ lv: 'ok', x: `${r.m.name}: có tỷ giá ${r.status === 'manual' ? 'nhập tay' : r.m.src}` })),
    ...rows.filter(r => r.status === 'pending').map(r => ({ lv: 'info', x: `${r.m.name}: chờ nguồn công bố, giữ số ngày trước` })),
    ...rows.filter(r => r.status === 'missing').map(r => ({ lv: 'err', x: `${r.m.name}: chưa có số, đã báo chuyên viên nhập bù` })),
    ...rows.filter(r => r.chp != null && Math.abs(r.chp) >= (CFG.thr?.day ?? 2)).map(r => ({ lv: 'warn', x: `${r.m.name}: ${signedPct(r.chp)} so với tham chiếu, vượt ngưỡng ${CFG.thr?.day ?? 2}%` })),
    ...rows.filter(r => r.fwait).map(r => ({ lv: 'warn', x: `${r.m.name}: chưa có giá tự do hôm nay` })),
  ];
  const warns = feed.filter(e => e.lv === 'warn' || e.lv === 'err').length;
  const LV: Record<string, string> = { ok: '#0aac23', warn: '#d28e05', err: '#eb6263', info: '#338ced' };
  type Row = (typeof rows)[number];
  const n = (v: number | null | undefined, d: number) => fmt(v, d);
  const C = (r: Row) => (r.ch == null ? undefined : chCol(r.ch));

  const anyFree = rows.some(r => r.hasFree);
  const columns: TableColumnsType<Row> = [
    { title: 'Thị trường', dataIndex: 'm', fixed: 'left' as const, width: 100, render: m => <a onClick={e => { e.stopPropagation(); go('bieu-do/' + m.id); }} style={{ color: 'inherit' }}><b style={{ textDecoration: 'underline dotted' }}>{m.name}</b><div style={{ fontSize: 11, color: '#9aa4b5' }}>USD/{m.cur} ›</div></a> },
    { title: <Tooltip title="Tỷ giá niêm yết đổi tối đa một lần mỗi ngày khi nguồn công bố">Niêm yết</Tooltip>, children: [
      { title: <Tooltip title="Trung bình mua bán của ngày có số liền trước">Tham chiếu</Tooltip>, key: 'ref', dataIndex: 'ref', align: 'right' as const, width: 76, render: (v, r) => (v == null ? <Tooltip title="Nguồn chưa cho đọc giá ngày trước"><span style={{ color: '#5b6474' }}>–</span></Tooltip> : <span className="num" style={{ color: '#d28e05' }}>{n(v, r.m.dec)}</span>) },
      { title: 'Mua', dataIndex: 'b', align: 'right' as const, width: 76, render: (v, r) => <Flash v={v}><span style={{ color: C(r), opacity: r.held ? .55 : 1 }}>{n(v, r.m.dec)}</span></Flash> },
      { title: 'Bán', dataIndex: 's', align: 'right' as const, width: 76, render: (v, r) => <Flash v={v}><span style={{ color: C(r), opacity: r.held ? .55 : 1 }}>{n(v, r.m.dec)}</span></Flash> },
      { title: 'Trung bình', dataIndex: 'mid', align: 'right' as const, width: 80, render: (v, r) => <Flash v={v}><b style={{ color: C(r), opacity: r.held ? .55 : 1 }}>{n(v, r.m.dec)}</b></Flash> },
      { title: '+/−', dataIndex: 'ch', align: 'right' as const, width: 58, render: (v, r) => <span className="num" style={chStyle(v, 'day', r.chp)}>{signed(v, r.m.dec)}</span> },
      { title: '%', dataIndex: 'chp', align: 'right' as const, width: 62, render: v => <span className="num" style={chStyle(v, 'day')}>{signedPct(v)}</span> },
    ] },
    ...(guest && !anyFree ? [] : ([{ title: <Tooltip title={guest ? `Giá tự do chụp ở giờ chốt phiên; giá chốt cuối ngày lấy lúc ${CFG.p2pSnapshot} giờ nước sở tại.` : `Giá tự do lấy từ Binance P2P, chụp ở giờ chốt phiên; giá chốt cuối ngày lấy lúc ${CFG.p2pSnapshot} giờ nước sở tại (giả định D3). Thị trường không có nguồn tự động thì chuyên viên nhập tay.`}>Tự do</Tooltip>, children: [
      { title: <Tooltip title="Giá tự do chốt ngày có số liền trước">Tham chiếu</Tooltip>, key: 'fref', dataIndex: 'fref', align: 'right' as const, width: 76, render: (v, r) => (v == null ? <span style={{ color: '#5b6474' }}>–</span> : <span className="num" style={{ color: '#d28e05' }}>{n(v, r.m.dec)}</span>) },
      { title: 'Giá', dataIndex: 'fv', align: 'right' as const, width: 80, render: (v, r) => (!r.hasFree ? <span style={{ color: '#5b6474' }}>–</span> : v == null ? <Tooltip title="Chưa có giá tự do cho phiên này"><Tag color="warning" style={{ marginInlineEnd: 0 }}>{r.fwait && !guest ? 'Chờ nhập' : 'Chưa có'}</Tag></Tooltip> : <Flash v={v}><b style={{ color: chCol(r.fch) }}>{n(v, r.m.dec)}</b></Flash>) },
      { title: '+/−', dataIndex: 'fch', align: 'right' as const, width: 58, render: (v, r) => <span className="num" style={chStyle(v, 'day', r.fchp)}>{signed(v, r.m.dec)}</span> },
      { title: '%', dataIndex: 'fchp', align: 'right' as const, width: 62, render: v => <span className="num" style={chStyle(v, 'day')}>{signedPct(v)}</span> },
      { title: <Tooltip title="Giá tự do lệch so với giá niêm yết trung bình">Lệch NY</Tooltip>, key: 'fdev', dataIndex: 'fdev', align: 'right' as const, width: 68, render: v => <span className="num" style={{ color: v == null ? '#5b6474' : chCol(v) }}>{v == null ? '–' : signedPct(v, 1)}</span> },
    ] }] as TableColumnsType<Row>)),
    { title: <Tooltip title="Giờ chốt phiên theo giờ Việt Nam; +1 là sáng hôm sau. Rê chuột vào ô để xem giờ nước sở tại.">Chốt (VN)</Tooltip>, key: 'upd', dataIndex: 'upd', width: 66, align: 'center' as const, render: (v, r) => <Tooltip title={r.updTip}><span className="num" style={{ fontSize: 12, color: '#9aa4b5' }}>{v}</span></Tooltip> },
    { title: 'Trạng thái', dataIndex: 'st', width: 118, render: v => v },
  ];

  const N = rows.length;
  return (
    <>
      <PageHead title="Bảng điện tỷ giá" tn="TN01–TN03 · TN13" desc={`Tỷ giá niêm yết${guest && !anyFree ? '' : ' và giá tự do'}${day ? ' ngày ' + dmyS(day) : ''}, chốt ${sess.length} phiên mỗi ngày theo giờ nước sở tại, so với ngày có số liền trước.`} />
      {lv.err && <Alert type="error" showIcon style={{ marginBottom: 12 }} title={'Chưa đọc được bảng điện: ' + lv.err} />}
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm, token: { colorBgContainer: '#0f1420', colorBorderSecondary: '#1e2636' } }}>
        <div className="board">
          <Flex gap={10} wrap align="center" style={{ marginBottom: 14 }}>
            <Tooltip title={`Chốt ${sess.length} phiên mỗi ngày: ${sess.map(x => x.time).join(' và ')} giờ nước sở tại. Nguồn công bố sau giờ chốt thì phiên đó giữ số hôm trước theo QT06.`}>
              <span><Segmented value={ph} onChange={setPh} options={sess.map((p, j) => ({ value: j, label: label(j) }))} /></span>
            </Tooltip>
            {data && <span style={{ color: '#9aa4b5', fontSize: 12 }}>Cập nhật lúc {vnHM(data.now)}, tự làm mới mỗi {data.refreshMinutes} phút</span>}
          </Flex>
          <Flex gap={10} wrap style={{ marginBottom: 14 }}>
            <div className="tile"><div className="tlab">Phiên đang xem</div><div className="tval">{label(ph)}</div></div>
            <div className="tile"><div className="tlab">Thị trường có số hôm nay</div><div className="tval">{data ? got + ' / ' + N : '…'}</div></div>
            {!guest && <div className="tile"><div className="tlab">Cảnh báo trong phiên</div><div className="tval" style={{ color: warns ? UP : undefined }}>{warns}</div></div>}
            {/* Điện thoại: giá tự do đã có trong từng thẻ thị trường nên không lặp lại ô tóm tắt. */}
            {!mobile && rows.filter(r => r.hasFree).map(r => (
              <div key={r.key} className="tile" style={{ cursor: 'pointer' }} onClick={() => go('bieu-do/' + r.key)}>
                <div className="tlab">Tự do · {r.m.name} ›</div>
                <div className="tval mono">{r.fv != null ? fmt(r.fv, r.m.dec) : '–'} <span style={{ fontSize: 13, ...chStyle(r.fchp, 'day') }}>{r.fv == null ? (r.fwait && !guest ? 'chờ nhập' : '') : signedPct(r.fchp)}</span></div>
              </div>))}
          </Flex>
          <Flex gap={18} wrap align="center" className="legend">
            <span><i style={{ background: UP }} />Tăng, nội tệ yếu đi</span>
            <span><i style={{ background: DN }} />Giảm, nội tệ mạnh lên</span>
            <Tooltip title="Tham chiếu niêm yết là trung bình mua bán chốt ngày trước của chính nguồn đó; tham chiếu tự do là giá tự do chốt cuối ngày trước.">
              <span style={{ cursor: 'help' }}><i style={{ background: '#d28e05' }} />Bằng tham chiếu <InfoCircleOutlined style={{ fontSize: 11 }} /></span>
            </Tooltip>
            <span><b style={{ color: UP, background: 'rgba(235,98,99,.16)', borderRadius: 4, padding: '0 4px' }}>+{CFG.thr?.day ?? 2}%</b> Chữ đậm nền màu: biến động từ {CFG.thr?.day ?? 2}% trở lên</span>
            <span>Ô nhấp nháy khi có số mới</span>
            <span style={{ marginLeft: mobile ? 0 : 'auto', color: '#5aa7f5' }}>{mobile ? 'Chạm một thẻ để mở Biểu đồ của thị trường đó' : 'Bấm một dòng để mở Biểu đồ của thị trường đó'}</span>
          </Flex>
          {mobile ? (lv.loading && !rows.length ? <div style={{ color: '#9aa4b5', padding: 12 }}>Đang tải…</div> : rows.map(r => <MobileRow key={r.key} r={r as BoardRow} guest={guest} />))
            : <Table size="small" bordered loading={lv.loading} columns={columns} dataSource={rows} pagination={false} tableLayout="fixed" scroll={{ x: 'max-content' }} onRow={r => ({ onClick: () => go('bieu-do/' + r.key), style: { cursor: 'pointer' } })} />}
          {!guest && <Card size="small" style={{ marginTop: 16, background: '#121826' }} title={`Diễn biến ${label(ph).toLowerCase()}`}>
            <div className="feed">
              {feed.map((e, k) => <div className="it" key={k}><span style={{ color: LV[e.lv] }}>●</span><span>{e.x}</span></div>)}
            </div>
          </Card>}
        </div>
      </ConfigProvider>
    </>
  );
}

/** Một dòng của Bảng điện (cùng dữ liệu dùng cho bảng trên máy tính). */
interface BoardRow {
  key: string; m: { id: string; name: string; cur: string; dec: number }; ref: number | null; held: unknown; b: number | null; s: number | null; mid: number | null;
  ch: number | null; chp: number | null; hasFree: boolean; fwait: unknown; fv: number | null; fchp: number | null; fdev: number | null; upd: string; st: React.ReactNode;
}
// Điện thoại: mỗi thị trường một thẻ, cùng số và cùng màu với bảng trên máy tính (không cuộn ngang).
// Dòng 1: tên và giá trung bình kèm +/−; dòng 2: tham chiếu, mua, bán; dòng 3: giá tự do (nếu có); cuối: giờ chốt và trạng thái.
function MobileRow({ r, guest }: { r: BoardRow; guest: boolean }) {
  const m = r.m, d = m.dec, col = r.ch == null ? undefined : chCol(r.ch), op = r.held ? .55 : 1;
  const cell = (l: string, v: React.ReactNode, c?: string | React.CSSProperties) => <div><div className="l">{l}</div><div className="num"><span style={typeof c === 'string' || c == null ? { color: c } : c}>{v}</span></div></div>;
  return (
    <div className="bcard" onClick={() => go('bieu-do/' + m.id)}>
      <div className="r1">
        <div><div className="nm">{m.name}</div><div className="cur">USD/{m.cur} ›</div></div>
        <div style={{ opacity: op }}>
          <div className="px num"><Flash v={r.mid}><span style={{ color: col }}>{fmt(r.mid, d)}</span></Flash></div>
          <div className="chg num"><span style={chStyle(r.ch, 'day', r.chp)}>{signed(r.ch, d)} ({signedPct(r.chp)})</span></div>
        </div>
      </div>
      <div className="r2">
        {cell('Tham chiếu', r.ref == null ? '–' : fmt(r.ref, d), r.ref == null ? '#5b6474' : '#d28e05')}
        {cell('Mua', fmt(r.b, d), col)}
        {cell('Bán', fmt(r.s, d), col)}
      </div>
      {r.hasFree && (
        <div className="r2">
          {cell('Tự do', r.fv == null ? (r.fwait && !guest ? 'Chờ nhập' : '–') : fmt(r.fv, d), r.fv == null ? '#d28e05' : chCol(r.fchp))}
          {cell('% tự do', r.fv == null ? '–' : signedPct(r.fchp), chStyle(r.fchp, 'day'))}
          {cell('Lệch NY', r.fdev == null ? '–' : signedPct(r.fdev, 1), r.fdev == null ? undefined : chCol(r.fdev))}
        </div>
      )}
      <div className="r3"><span>Chốt {r.upd} giờ VN</span>{r.st}</div>
    </div>
  );
}
