import React, { useEffect } from 'react';
import { Card, Flex, Typography, Tag, Select, Button } from 'antd';
import { LineChartOutlined, FileTextOutlined, RiseOutlined } from '@ant-design/icons';
import { M, MP, L, D, fmt, dstr, srcAt } from '../../core/store/data.ts';
import { useStore, go, FlagTag, signed, signedPct } from '../../core/ui/kit.tsx';
import { dailyBars } from '../../core/lib/ta.ts';
import { UPC, DNC } from '../chart/TechChart.tsx';

// Ba trang theo thị trường, mỗi trang một tính năng, chỉ có ở đúng một chỗ trong mã.
// Đường dẫn luôn có mã thị trường: #bieu-do/vn, #bao-cao/vn, #du-bao/vn. Trang khác chỉ link tới đây.

export const MKT_PAGES = [
  { key: 'bieu-do', label: 'Biểu đồ', icon: <LineChartOutlined /> },
  { key: 'bao-cao', label: 'Báo cáo', icon: <FileTextOutlined /> },
  { key: 'du-bao', label: 'Dự báo', icon: <RiseOutlined /> },
];
export const isMktPage = (k: string) => MKT_PAGES.some(p => p.key === k);
const opts = () => M.map(x => ({ value: x.id, label: `USD/${x.cur} · ${x.name}` }));

// Thị trường lấy từ đường dẫn; thiếu hoặc sai mã thì đổi đường dẫn sang Việt Nam để URL luôn nói đúng thị trường.
export function useMarket() {
  const { route, param } = useStore();
  useEffect(() => { if (!param || !MP[param]) window.location.replace('#' + route + '/vn'); }, [route, param]);
  return (param && MP[param]) || MP.vn;
}

// Đầu trang dùng chung cho ba trang: tên thị trường, giá mới nhất, đổi thị trường, nút sang hai trang còn lại.
export default function MarketHead({ page, children }: { page: string; children?: React.ReactNode }) {
  const { dark, guest } = useStore();
  const m = useMarket();
  const P = MKT_PAGES.find(p => p.key === page) || MKT_PAGES[0];
  const b = dailyBars(m), a = b[b.length - 1], p = b[b.length - 2], ch = a && p ? a.c - p.c : null, chp = a && p ? (a.c / p.c - 1) * 100 : null;
  const col = ch == null ? undefined : ch > 0 ? UPC[dark ? 'dark' : 'light'] : ch < 0 ? DNC[dark ? 'dark' : 'light'] : undefined;
  return (
    <Card style={{ marginBottom: 16 }}>
      <Flex justify="space-between" align="center" wrap gap={16}>
        <div>
          <Flex align="center" gap={8} wrap>
            <Typography.Title level={3} style={{ margin: 0 }}>{P.label} USD/{m.cur}</Typography.Title>
            <Typography.Text type="secondary">{m.name}</Typography.Text>
            {!guest && <FlagTag f={m.flag[L]} />}
            {!guest && <Tag>Nguồn {srcAt(m, L)}</Tag>}
          </Flex>
          <Flex align="baseline" gap={10} wrap style={{ marginTop: 4 }}>
            <span className="num" style={{ fontSize: 26, fontWeight: 700, color: col }}>{fmt(a?.c, m.dec)}</span>
            <span className="num" style={{ color: col }}>{signed(ch, m.dec)} ({signedPct(chp)})</span>
            <Typography.Text type="secondary">trung bình niêm yết ngày {dstr(D[L])}</Typography.Text>
          </Flex>
        </div>
        <Flex gap={8} wrap>
          <Select value={m.id} onChange={id => go(page + '/' + id)} options={opts()} style={{ width: 230 }} showSearch optionFilterProp="label" aria-label="Chọn thị trường" />
          {!guest && MKT_PAGES.filter(x => x.key !== page).map(x => <Button key={x.key} icon={x.icon} onClick={() => go(x.key + '/' + m.id)}>Xem {x.label.toLowerCase()}</Button>)}
        </Flex>
      </Flex>
      {children}
    </Card>
  );
}
