import React from 'react';
import { Card, Flex, Typography, Alert } from 'antd';
import { L, D, fmt, pct, dstr, buy, sell } from '../../core/store/data.ts';
import { useStore } from '../../core/ui/kit.tsx';
import { Y } from '../../core/config.ts';
import { dailyBars } from '../../core/lib/ta.ts';
import type { Bar } from '../../core/lib/ta.ts';
import TechChart, { UPC, DNC } from './TechChart.tsx';
import MarketHead, { useMarket } from '../market/MarketHead.tsx';

// Trang Biểu đồ, #bieu-do/<mã thị trường>. Bấm một dòng trên Bảng điện sẽ tới đây.
// Chỉ có biểu đồ kỹ thuật và vài số tổng quan; báo cáo, dự báo nằm ở trang riêng (nút ở đầu trang).

const back = (bars: Bar[], n: number) => bars[Math.max(0, bars.length - 1 - n)];

export default function ChartPage() {
  const { dark, guest } = useStore();
  const m = useMarket();
  const bars = dailyBars(m), lastB = bars[bars.length - 1];
  if (!lastB) return <><MarketHead page="bieu-do" /><Card><Typography.Text type="secondary">Chưa có số liệu của {m.name}.</Typography.Text></Card></>;
  const up = UPC[dark ? 'dark' : 'light'], dn = DNC[dark ? 'dark' : 'light'];
  const col = (v: number | null) => (v == null ? undefined : v > 0 ? up : v < 0 ? dn : undefined);
  const y52 = bars.slice(-252), hi52 = Math.max(...y52.map(b => b.h)), lo52 = Math.min(...y52.map(b => b.l));
  const ret = (n: number) => (bars.length > n ? (lastB.c / back(bars, n).c - 1) * 100 : null);
  const ytdI = bars.findIndex(b => new Date(b.t).getFullYear() === Y), ytd = ytdI > 0 ? (lastB.c / bars[ytdI - 1].c - 1) * 100 : null;
  const fdev = m.fr && !m.frMissing && m.fr[L] != null ? ((m.fr[L] as number) / (m.mid[L] as number) - 1) * 100 : null;
  const n = (v: number | null | undefined) => fmt(v, m.dec);
  const stat = (t: string, v: string, c?: string) => <div style={{ minWidth: 110 }}><div style={{ fontSize: 12, opacity: .65 }}>{t}</div><div className="num" style={{ fontWeight: 600, color: c }}>{v}</div></div>;

  return (
    <>
      <MarketHead page="bieu-do">
        <Flex gap={24} wrap style={{ marginTop: 14 }}>
          {stat('Mua / Bán', n(buy(m, L)) + ' / ' + n(sell(m, L)))}
          {stat('Cao / Thấp 52 tuần', n(hi52) + ' / ' + n(lo52))}
          {stat('1 tuần', pct(ret(5)), col(ret(5)))}
          {stat('1 tháng', pct(ret(21)), col(ret(21)))}
          {stat('Từ đầu năm', pct(ytd), col(ytd))}
          {stat('1 năm', pct(ret(252)), col(ret(252)))}
          {m.fr && stat('Giá tự do', fdev == null ? (guest ? 'Chưa có' : 'Chờ nhập tay') : n(m.fr[L]) + ' (' + pct(fdev, 1) + ')')}
        </Flex>
      </MarketHead>
      <Card title="Biểu đồ kỹ thuật" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>Số liệu {dstr(new Date(bars[0].t))} – {dstr(D[L])}</Typography.Text>}>
        <TechChart m={m} height={440} />
      </Card>
      {m.id === 'mm' && <Alert style={{ marginTop: 16 }} type="info" showIcon title="Myanmar đang neo tỷ giá chính thức nên biểu đồ gần như đi ngang; giá tự do chênh rất xa." />}
    </>
  );
}
