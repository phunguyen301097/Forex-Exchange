import React, { useMemo, useState } from 'react';
import { Flex, Segmented, Select, Checkbox, Typography, Tag, Tooltip } from 'antd';
import { ResponsiveContainer, ComposedChart, LineChart, Line, Bar, Area, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ReferenceLine, Cell } from 'recharts';
import { fmt, pct } from '../../core/store/data.ts';
import { useStore, useSer, useChartH, useMobile, chCol } from '../../core/ui/kit.tsx';
import { dailyBars, hasDayCandle, resample, heikin, sma, ema, boll, rsi, macd } from '../../core/lib/ta.ts';
import { addSessions } from '../../../shared/forecast/index.ts';
import type { ForecastResult } from '../../../shared/forecast/index.ts';
import type { MarketView } from '../../core/store/data.ts';

type Num = number | null;
/** Một điểm trên biểu đồ: phiên đã có (giá, chỉ báo) hoặc điểm dự báo phía sau (fut). */
interface ChartRow {
  d: string; t: number; fut?: boolean;
  o?: number; h?: number; l?: number; c?: number; hl?: number[]; chg?: number;
  ma20?: Num; ma50?: Num; ema20?: Num; bbU?: Num; bbL?: Num; bbM?: Num; bbBand?: Num[] | null;
  rsi?: Num; macd?: Num; sig?: Num; hist?: Num;
  ens?: number; b80?: number[]; b95?: number[];
}

const RANGE = [
  { value: 21, label: '1T' }, { value: 63, label: '3T' }, { value: 126, label: '6T' }, { value: 252, label: '1N' },
  { value: 756, label: '3N' }, { value: 1260, label: '5N' }, { value: 99999, label: 'Tất cả' },
];
const IV = [{ value: 'D', label: 'Ngày' }, { value: 'W', label: 'Tuần' }, { value: 'M', label: 'Tháng' }];
const TYPES = [
  { value: 'candle', label: 'Nến Nhật' }, { value: 'heikin', label: 'Heikin-Ashi' }, { value: 'ohlc', label: 'Thanh OHLC' },
  { value: 'line', label: 'Đường' }, { value: 'area', label: 'Vùng' },
];
const OVS = [
  { value: 'ma20', label: 'MA 20' }, { value: 'ma50', label: 'MA 50' }, { value: 'ema20', label: 'EMA 20' }, { value: 'bb', label: 'Bollinger 20, 2' },
];
const PANES = [{ value: 'rsi', label: 'RSI 14' }, { value: 'macd', label: 'MACD 12, 26, 9' }];
const FCH = [{ value: 0, label: 'Tắt' }, { value: 1, label: '1 tháng' }, { value: 3, label: '3 tháng' }, { value: 6, label: '6 tháng' }, { value: 12, label: '1 năm' }];
const p2 = (n: number) => String(n).padStart(2, '0');
const lab = (t: number, iv: string) => { const d = new Date(t); return iv === 'M' ? p2(d.getMonth() + 1) + '/' + d.getFullYear() : p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2); };

// Nến theo quy ước chung của P.ĐTTC (ngược bảng chứng khoán): tăng đỏ, giảm xanh lá.
export const UPC = { light: '#eb6263', dark: '#e5534b' }, DNC = { light: '#0aac23', dark: '#2fbf4a' };
const OVC: Record<'light' | 'dark', Record<string, string>> = { light: { ma20: '#f2a600', ma50: '#8b5cf6', ema20: '#00b894', bb: '#8c8c8c' }, dark: { ma20: '#d28e05', ma50: '#a78bfa', ema20: '#00a888', bb: '#9c9c9c' } };

// thân nến và bấc vẽ từ thanh khoảng [thấp, cao]
function CandleShape(props: any) { // recharts truyền hình học của thanh (x, y, width, height, payload) cùng thuộc tính thêm
  const { x, y, width, height, payload, up, dn, kind } = props;
  if (!payload || payload.o == null || x == null) return null;
  const { o, h, l, c } = payload, k = h > l ? height / (h - l) : 0, cx = x + width / 2;
  const py = (v: number) => y + (h - v) * k, col = c >= o ? up : dn;
  if (kind === 'ohlc') {
    const w = Math.max(2, width / 2);
    return <g stroke={col} strokeWidth={1.4}><line x1={cx} x2={cx} y1={y} y2={y + height} /><line x1={cx - w} x2={cx} y1={py(o)} y2={py(o)} /><line x1={cx} x2={cx + w} y1={py(c)} y2={py(c)} /></g>;
  }
  const top = py(Math.max(o, c)), bh = Math.max(1, py(Math.min(o, c)) - top), bw = Math.max(1, width * 0.8);
  return <g><line x1={cx} x2={cx} y1={y} y2={y + Math.max(height, 1)} stroke={col} strokeWidth={1} /><rect x={cx - bw / 2} y={top} width={bw} height={bh} fill={col} stroke={col} /></g>;
}

function TipBox({ active, payload, dec, iv }: { active?: boolean; payload?: { payload: ChartRow }[]; dec: number; iv: string }) {
  if (!active || !payload || !payload.length) return null;
  const r = payload[0].payload, n = (v: number | null | undefined) => fmt(v, dec + 1);
  const row = (k: string, v: React.ReactNode, c?: string) => v == null ? null : <Flex key={k} justify="space-between" gap={16}><span style={{ opacity: .7 }}>{k}</span><span className="num" style={{ color: c }}>{v}</span></Flex>;
  return (
    <div style={{ background: 'var(--tip-bg, rgba(20,24,33,.92))', color: '#e6e9ef', padding: '8px 10px', borderRadius: 8, fontSize: 12, minWidth: 180, boxShadow: '0 4px 14px rgba(0,0,0,.25)' }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{r.fut ? 'Dự báo · ' : ''}{iv === 'W' && !r.fut ? 'Tuần từ ' : ''}{lab(r.t, iv)}</div>
      {r.o != null && r.o === r.h && r.h === r.l && [row('Giá', n(r.c)), row('Thay đổi', pct(r.chg), chCol(r.chg))]}
      {r.o != null && !(r.o === r.h && r.h === r.l) && [row('Mở', n(r.o)), row('Cao', n(r.h)), row('Thấp', n(r.l)), row('Đóng', n(r.c)), row('Thay đổi', pct(r.chg), chCol(r.chg))]}
      {row('MA 20', r.ma20 != null ? n(r.ma20) : null)}{row('MA 50', r.ma50 != null ? n(r.ma50) : null)}{row('EMA 20', r.ema20 != null ? n(r.ema20) : null)}
      {r.bbU != null && row('Bollinger', n(r.bbL) + ' – ' + n(r.bbU))}
      {r.rsi != null && row('RSI', fmt(r.rsi, 1))}
      {r.ens != null && r.fut && [row('Ensemble', n(r.ens), '#5aa7f5'), row('Dải 80%', n(r.b80![0]) + ' – ' + n(r.b80![1])), row('Dải 95%', n(r.b95![0]) + ' – ' + n(r.b95![1]))]}
    </div>
  );
}

export default function TechChart({ m, fc, height = 380 }: { m: MarketView; fc?: ForecastResult | null; height?: number }) {
  const { dark } = useStore();
  const chartH = useChartH(height), mobile = useMobile();
  const c = useSer(), mode = dark ? 'dark' : 'light', up = UPC[mode], dn = DNC[mode], ovc = OVC[mode];
  const [range, setRange] = useState(126);
  const [ivSel, setIv] = useState<string>('D');
  const [type, setType] = useState<string>('line'); // mặc định biểu đồ đường: xem được theo ngày ở mọi thị trường
  const [ov, setOv] = useState<string[]>(['ma20', 'ma50']);
  const [panes, setPanes] = useState<string[]>(['rsi']);
  const [fcH, setFcH] = useState(3);

  // Nến cần giá mở, cao, thấp, đóng. Nguồn chỉ công bố 1 giá mỗi ngày thì không có nến ngày, chỉ có nến tuần, tháng.
  const isBar = type === 'candle' || type === 'heikin' || type === 'ohlc';
  const dayOk = hasDayCandle(m) || !isBar;
  const iv = !dayOk && ivSel === 'D' ? 'W' : ivSel;
  const ivOpts = IV.map(o => o.value === 'D' && !dayOk
    ? { ...o, disabled: true, label: <Tooltip title="Nguồn chỉ công bố 1 giá mỗi ngày nên không dựng được nến ngày. Chọn Đường hoặc Vùng để xem theo ngày.">Ngày</Tooltip> }
    : o);

  const rows = useMemo(() => {
    let all = resample(dailyBars(m), iv);
    if (type === 'heikin') all = heikin(all);
    const cl = all.map(b => b.c), ma20 = sma(cl, 20), ma50 = sma(cl, 50), e20 = ema(cl, 20), bb = boll(cl, 20, 2), rs = rsi(cl, 14), md = macd(cl);
    const per = iv === 'D' ? 1 : iv === 'W' ? 5 : 21, cnt = Math.max(8, Math.ceil(range / per)), from = Math.max(0, all.length - cnt);
    const out: ChartRow[] = [];
    for (let k = from; k < all.length; k++) {
      const b = all[k], prev = all[k - 1];
      out.push({
        d: lab(b.t, iv), t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, hl: [b.l, b.h], chg: prev ? (b.c / prev.c - 1) * 100 : 0,
        ma20: ma20[k], ma50: ma50[k], ema20: e20[k], bbU: bb.up[k], bbL: bb.lo[k], bbM: bb.m[k], bbBand: bb.up[k] != null ? [bb.lo[k], bb.up[k]] : null,
        rsi: rs[k], macd: md.line[k], sig: md.sig[k], hist: md.hist[k],
      });
    }
    // nối đường dự báo vào sau phiên cuối
    if (fc && fcH) {
      const last = out[out.length - 1], H = Math.round(fcH * 21), lp = fc.path;
      const lc = last.c as number; last.ens = lc; last.b80 = [lc, lc]; last.b95 = [lc, lc];
      const at = (h: number) => { // nội suy log giữa các điểm của đường dự báo (mỗi 5 phiên một điểm)
        const j = Math.min(lp.length - 2, Math.floor(h / 5)), a = lp[j], b = lp[j + 1], f = (h - a.h) / (b.h - a.h);
        const li = (k: 'ens' | 'lo80' | 'hi80' | 'lo95' | 'hi95') => Math.exp(Math.log(a[k]) + (Math.log(b[k]) - Math.log(a[k])) * f);
        return { ens: li('ens'), lo80: li('lo80'), hi80: li('hi80'), lo95: li('lo95'), hi95: li('hi95') };
      };
      for (let h = per; h <= H; h += per) {
        const p = at(h), t = addSessions(fc.lastT, h);
        out.push({ d: lab(t, iv), t, fut: true, ens: p.ens, b80: [p.lo80, p.hi80], b95: [p.lo95, p.hi95] });
      }
    }
    return out;
  }, [m, iv, type, range, fc, fcH]);

  const dom = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    const take = (v: Num | undefined) => { if (v != null && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } };
    rows.forEach(r => {
      if (r.l != null) { take(type === 'line' || type === 'area' ? r.c : r.l); take(type === 'line' || type === 'area' ? r.c : r.h); }
      if (ov.includes('ma20')) take(r.ma20); if (ov.includes('ma50')) take(r.ma50); if (ov.includes('ema20')) take(r.ema20);
      if (ov.includes('bb')) { take(r.bbU); take(r.bbL); }
      if (r.b95) { take(r.b95[0]); take(r.b95[1]); }
    });
    const pad = (hi - lo) * 0.04 || hi * 0.002 || 1; return [lo - pad, hi + pad];
  }, [rows, ov, type]);

  const last = rows.filter(r => r.c != null).slice(-1)[0];
  const tick = { fontSize: 11, fill: c.axis }, yw = 74;
  const yfmt = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: m.dec >= 2 ? m.dec + 1 : m.dec });
  const kind = type === 'ohlc' ? 'ohlc' : 'candle';
  const showBars = type === 'candle' || type === 'heikin' || type === 'ohlc';

  return (
    <div>
      <Flex gap={10} wrap align="center" style={{ marginBottom: 10 }}>
        <Segmented size="small" value={range} onChange={setRange} options={RANGE} />
        <Segmented size="small" value={iv} onChange={setIv} options={ivOpts} />
        <Select size="small" value={type} onChange={setType} options={TYPES} style={{ width: 130 }} />
        <Select size="small" mode="multiple" value={ov} onChange={setOv} options={OVS} placeholder="Chỉ báo trên giá" style={{ minWidth: mobile ? 0 : 220, width: mobile ? '100%' : undefined }} maxTagCount="responsive" />
        <Checkbox.Group value={panes} onChange={setPanes} options={PANES} />
        {fc && <Flex align="center" gap={6}><Typography.Text type="secondary" style={{ fontSize: 12 }}>Dự báo</Typography.Text>
          <Select size="small" value={fcH} onChange={setFcH} options={FCH} style={{ width: 100 }} /></Flex>}
      </Flex>
      <Flex gap={14} wrap style={{ fontSize: 12, marginBottom: 6 }}>
        {!dayOk && <Tag color="gold" style={{ marginInlineEnd: 0 }}>Nguồn chỉ công bố 1 giá mỗi ngày · nến tuần, tháng gom từ giá ngày</Tag>}
        {last && last.o === last.h && last.h === last.l && <span className="num">Giá <b>{fmt(last.c, m.dec + 1)}</b> <span style={{ color: chCol(last.chg) }}>{pct(last.chg)}</span></span>}
        {last && !(last.o === last.h && last.h === last.l) && <span className="num wrap-m">Mở <b>{fmt(last.o, m.dec + 1)}</b> · Cao <b>{fmt(last.h, m.dec + 1)}</b> · Thấp <b>{fmt(last.l, m.dec + 1)}</b> · Đóng <b>{fmt(last.c, m.dec + 1)}</b> <span style={{ color: chCol(last.chg) }}>{pct(last.chg)}</span></span>}
        {ov.map(k => <span key={k} style={{ color: ovc[k === 'bb' ? 'bb' : k] }}>— {OVS.find(o => o.value === k)?.label}</span>)}
        {fc && fcH > 0 && <span style={{ color: c.buy }}>- - Ensemble, dải 80% và 95%</span>}
      </Flex>
      <ResponsiveContainer width="100%" height={chartH}>
        <ComposedChart data={rows} syncId={'tc-' + m.id} margin={{ top: 6, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey="d" tick={tick} stroke={c.grid} minTickGap={36} />
          <YAxis orientation="right" domain={dom} allowDataOverflow tick={tick} stroke={c.grid} width={yw} tickFormatter={yfmt} />
          <RTooltip content={(p: any) => <TipBox {...p} dec={m.dec} iv={iv} />} cursor={{ stroke: c.axis, strokeDasharray: '3 3' }} />
          {fc && fcH > 0 && <Area dataKey="b95" stroke="none" fill={c.buy} fillOpacity={0.1} isAnimationActive={false} connectNulls />}
          {fc && fcH > 0 && <Area dataKey="b80" stroke="none" fill={c.buy} fillOpacity={0.18} isAnimationActive={false} connectNulls />}
          {ov.includes('bb') && <Area dataKey="bbBand" stroke="none" fill={ovc.bb} fillOpacity={0.08} isAnimationActive={false} />}
          {ov.includes('bb') && <Line dataKey="bbU" stroke={ovc.bb} strokeWidth={1} dot={false} isAnimationActive={false} />}
          {ov.includes('bb') && <Line dataKey="bbL" stroke={ovc.bb} strokeWidth={1} dot={false} isAnimationActive={false} />}
          {ov.includes('bb') && <Line dataKey="bbM" stroke={ovc.bb} strokeWidth={1} strokeDasharray="3 3" dot={false} isAnimationActive={false} />}
          {showBars && <Bar dataKey="hl" maxBarSize={14} isAnimationActive={false} shape={p => <CandleShape {...p} up={up} dn={dn} kind={kind} />} />}
          {type === 'line' && <Line dataKey="c" stroke={c.mid} strokeWidth={2} dot={false} isAnimationActive={false} />}
          {type === 'area' && <Area dataKey="c" stroke={c.mid} strokeWidth={2} fill={c.mid} fillOpacity={0.15} isAnimationActive={false} />}
          {ov.includes('ma20') && <Line dataKey="ma20" stroke={ovc.ma20} strokeWidth={1.5} dot={false} isAnimationActive={false} />}
          {ov.includes('ma50') && <Line dataKey="ma50" stroke={ovc.ma50} strokeWidth={1.5} dot={false} isAnimationActive={false} />}
          {ov.includes('ema20') && <Line dataKey="ema20" stroke={ovc.ema20} strokeWidth={1.5} dot={false} isAnimationActive={false} />}
          {fc && fcH > 0 && <Line dataKey="ens" stroke={c.buy} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} connectNulls />}
          {last && <ReferenceLine y={last.c} stroke={c.axis} strokeDasharray="2 4" />}
        </ComposedChart>
      </ResponsiveContainer>
      {panes.includes('rsi') && (
        <>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>RSI 14 · trên 70 là quá mua, dưới 30 là quá bán</Typography.Text>
          <ResponsiveContainer width="100%" height={110}>
            <LineChart data={rows} syncId={'tc-' + m.id} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={c.grid} vertical={false} />
              <XAxis dataKey="d" hide />
              <YAxis orientation="right" domain={[0, 100]} ticks={[30, 50, 70]} tick={tick} stroke={c.grid} width={yw} />
              <ReferenceLine y={70} stroke={dn} strokeDasharray="3 3" /><ReferenceLine y={30} stroke={up} strokeDasharray="3 3" />
              <RTooltip content={() => null} cursor={{ stroke: c.axis, strokeDasharray: '3 3' }} />
              <Line dataKey="rsi" stroke={ovc.ma50} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </>
      )}
      {panes.includes('macd') && (
        <>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>MACD 12, 26, 9 · cột là chênh lệch giữa MACD và đường tín hiệu</Typography.Text>
          <ResponsiveContainer width="100%" height={120}>
            <ComposedChart data={rows} syncId={'tc-' + m.id} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={c.grid} vertical={false} />
              <XAxis dataKey="d" hide />
              <YAxis orientation="right" tick={tick} stroke={c.grid} width={yw} tickFormatter={yfmt} domain={['auto', 'auto']} />
              <RTooltip content={() => null} cursor={{ stroke: c.axis, strokeDasharray: '3 3' }} />
              <ReferenceLine y={0} stroke={c.axis} />
              <Bar dataKey="hist" isAnimationActive={false} maxBarSize={10}>{rows.map((r, k) => <Cell key={k} fill={(r.hist || 0) >= 0 ? up : dn} fillOpacity={0.7} />)}</Bar>
              <Line dataKey="macd" stroke={c.buy} strokeWidth={1.5} dot={false} isAnimationActive={false} />
              <Line dataKey="sig" stroke={c.sell} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </>
      )}
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>
        {hasDayCandle(m)
          ? <>{m.intra}, nên có nến ngày: giá đầu ngày là mở, giá chốt là đóng, cao, thấp lấy từ các lần cập nhật.</>
          : <>{m.src && m.src !== '–' ? m.src : 'Tỷ giá ' + m.name} chỉ công bố 1 giá mỗi ngày nên không có nến ngày. Nến tuần lấy giá ngày đầu tuần làm mở, ngày cuối tuần làm đóng, giá ngày cao nhất và thấp nhất trong tuần làm cao, thấp; nến tháng làm tương tự.{m.intraTest ? ' Nguồn này đang chờ đọc thử xem có cập nhật trong ngày không; nếu có sẽ bật nến ngày.' : ''}</>}
        {' '}<Tooltip title="Tỷ giá tăng nghĩa là nội tệ yếu đi so với USD"><Tag>Nến xanh: tỷ giá tăng</Tag></Tooltip>
      </Typography.Paragraph>
    </div>
  );
}
