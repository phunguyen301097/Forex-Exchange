import React from 'react';
import { Card, Flex, Typography, Alert } from 'antd';
import { L, D, fmt, pct, dstr, buy, sell } from '../data.js';
import { useStore, Chg } from '../ui.jsx';
import { Y } from '../config.js';
import { dailyBars } from '../ta.js';
import TechChart from './techchart.jsx';
import MarketHead, { useMarket } from './mhead.jsx';

// Trang Biểu đồ, #bieu-do/<mã thị trường>. Bấm một dòng trên Bảng điện sẽ tới đây.
// Chỉ có biểu đồ kỹ thuật và vài số tổng quan; báo cáo, dự báo nằm ở trang riêng (nút ở đầu trang).
const back = (bars, n) => bars[Math.max(0, bars.length - 1 - n)];

export default function ChartPage() {
  const { dark } = useStore();
  const m = useMarket();
  const bars = dailyBars(m), lastB = bars[bars.length - 1];
  const y52 = bars.slice(-252), hi52 = Math.max(...y52.map(b => b.h)), lo52 = Math.min(...y52.map(b => b.l));
  const ret = n => (lastB.c / back(bars, n).c - 1) * 100;
  const ytdI = bars.findIndex(b => new Date(b.t).getFullYear() === Y), ytd = (lastB.c / bars[ytdI - 1].c - 1) * 100;
  const fdev = m.fr && !m.frMissing ? (m.fr[L] / m.mid[L] - 1) * 100 : null;
  const n = v => fmt(v, m.dec);
  const stat = (t, v) => <div style={{ minWidth: 110 }}><div style={{ fontSize: 12, opacity: .65 }}>{t}</div><div className="num" style={{ fontWeight: 600 }}>{v}</div></div>;

  return (
    <>
      <MarketHead page="bieu-do">
        <Flex gap={24} wrap style={{ marginTop: 14 }}>
          {stat('Mua / Bán', n(buy(m, L)) + ' / ' + n(sell(m, L)))}
          {stat('Cao / Thấp 52 tuần', n(hi52) + ' / ' + n(lo52))}
          {stat('1 tuần', <Chg v={ret(5)} k="long" />)}
          {stat('1 tháng', <Chg v={ret(21)} k="long" />)}
          {stat('Từ đầu năm', <Chg v={ytd} k="long" />)}
          {stat('1 năm', <Chg v={ret(252)} k="long" />)}
          {m.fr && stat('Giá tự do', fdev == null ? 'Chờ nhập tay' : n(m.fr[L]) + ' (' + pct(fdev, 1) + ')')}
        </Flex>
      </MarketHead>
      <Card title="Biểu đồ kỹ thuật" extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>Dữ liệu mẫu 2016 – {dstr(D[L])}</Typography.Text>}>
        <TechChart m={m} height={440} />
      </Card>
      {m.id === 'mm' && <Alert style={{ marginTop: 16 }} type="info" showIcon title="Myanmar đang neo tỷ giá chính thức nên biểu đồ gần như đi ngang; giá tự do chênh rất xa." />}
    </>
  );
}
