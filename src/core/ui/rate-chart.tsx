import React from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip as RTooltip, Legend, CartesianGrid } from 'recharts';
import { M, D, fmt, buy, sell, planAt, yearAgo, type MarketView } from '../store/data.ts';
import { useSer, useChartH } from './kit.tsx';

// danh sách tính khi vẽ (không tính lúc nạp tệp) để tệp trang được tải song song với dữ liệu

export const mOpts = () => M.map(m => ({ value: m.id, label: `${m.name} (${m.cur})` }));
export const shortD = (t: Date) => String(t.getDate()).padStart(2, '0') + '/' + String(t.getMonth() + 1).padStart(2, '0') + '/' + String(t.getFullYear()).slice(2);
export const tipFmt = (dec: number) => (v: unknown) => (Array.isArray(v) ? v.map((x: number) => fmt(x, dec)).join(' – ') : fmt(v as number, dec));
export const axisFmt = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

export type SeriesKey = 'buy' | 'sell' | 'mid' | 'fr' | 'plan' | 'ly';
export interface SeriesPoint { d: string; i: number; buy: number | null; sell: number | null; mid: number | null; fr: number | null; plan: number | null; ly: number | null }
export function series(m: MarketView, from: number, to: number, step = 1): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  const pt = (i: number): SeriesPoint => ({ d: shortD(D[i]), i, buy: buy(m, i), sell: sell(m, i), mid: m.mid[i], fr: m.fr ? m.fr[i] : null, plan: planAt(m, i), ly: (() => { const j = yearAgo(i); return j != null ? m.mid[j] : null; })() });
  for (let i = from; i <= to; i += step) out.push(pt(i));
  if (out.length && out[out.length - 1].i !== to) out.push(pt(to));
  return out;
}

export function RateChart({ m, data, keys, height = 300 }: { m: MarketView; data: SeriesPoint[]; keys: SeriesKey[]; height?: number }) {
  const c = useSer(), chartH = useChartH(height);
  const names: Record<SeriesKey, string> = { buy: 'Mua', sell: 'Bán', mid: 'Trung bình', fr: 'Tự do', plan: 'Kế hoạch', ly: 'Cùng kỳ năm trước' };
  const col: Record<SeriesKey, string> = { buy: c.buy, sell: c.sell, mid: c.mid, fr: c.free, plan: c.plan, ly: c.axis };
  return (
    <ResponsiveContainer width="100%" height={chartH}>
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
