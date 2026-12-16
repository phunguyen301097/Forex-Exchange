import React, { useState } from 'react';
import { Card, Statistic, Flex, Tag, Button, Typography, Tooltip } from 'antd';
import { PlayCircleOutlined, ReloadOutlined, LinkOutlined } from '@ant-design/icons';
import { vnTime } from '../../../core/config.ts';
import { MP, fmt } from '../../../core/store/data.ts';
import { go, useAction, RTable } from '../../../core/ui/kit.tsx';
import { post } from '../../../core/api/client.ts';

// Màn kỹ thuật: kết quả mỗi lượt bot đọc tỷ giá (lý do lỗi chỉ hiện ở đây, không ra màn nghiệp vụ).
import { BST, ErrBox, KIND, dmyS, useGet } from '../shared.tsx';
import type { AdminOverview } from '../../../../shared/contracts/admin.ts';

export function RateBotResults() {
  const act = useAction();
  const [o, reload, err] = useGet<AdminOverview>('admin/overview');
  const [busy, setBusy] = useState(false);
  const latest = Object.fromEntries((o?.latest || []).map(r => [r.source_id, r]));
  const rows = (o?.sources || []).map(s => ({ ...s, key: s.id, r: latest[s.id] }));
  const cnt = (k: string) => rows.filter(x => x.r?.status === k).length;
  const runAll = async () => { setBusy(true); try { await act(() => post('admin/bot/run', {}), x => `Đã chạy ${x.due} nguồn: ${x.ok} đọc được, ${x.bad} lỗi`); } catch { /* đã báo */ } finally { setBusy(false); } };
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">Bot chạy theo lịch, xưng tên rõ ràng, làm theo robots.txt và không vượt lớp chặn. Số đọc được lưu vào cơ sở dữ liệu. Số nhập tay chỉ được thay khi nguồn ra số mới sau lúc nhập; số lịch sử không bị ghi đè.</Typography.Text>
        <Flex gap={8}><Button icon={<ReloadOutlined />} onClick={reload}>Làm mới</Button><Button type="primary" icon={<PlayCircleOutlined />} loading={busy} onClick={runAll}>Chạy ngay tất cả</Button></Flex>
      </Flex>
      <ErrBox err={err} />
      <Flex gap={12} wrap style={{ marginBottom: 16 }}>
        {Object.entries(BST).map(([k, [, t]]) => <Card key={k} size="small" style={{ minWidth: 140 }}><Statistic title={t} value={o ? cnt(k) : '–'} /></Card>)}
      </Flex>
      <Card size="small" title="Lần đọc gần nhất của từng nguồn">
        <RTable size="small" loading={!o} dataSource={rows} pagination={false} scroll={{ x: 1100 }} columns={[
          { title: 'Thị trường', dataIndex: 'market_name', width: 130, render: (v, r) => <a onClick={() => go('bieu-do/' + r.market_id)}><b>{v}</b><div style={{ fontSize: 11, opacity: .7 }}>{KIND[r.kind]}</div></a> },
          { title: 'Nguồn', dataIndex: 'name', render: (v, r) => <><div>{v}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.lvl}</Typography.Text></> },
          { title: 'Trạng thái', key: 's', width: 160, render: (_, r) => (r.r ? <Tag color={BST[r.r.status]?.[0]}>{BST[r.r.status]?.[1] || r.r.status}</Tag> : <Tag>{r.reader === 'manual' ? 'Nhập tay' : 'Chưa chạy'}</Tag>) },
          { title: 'Mua', key: 'b', align: 'right' as const, render: (_, r) => (r.r?.buy != null ? <span className="num">{fmt(+r.r.buy, MP[r.market_id]?.dec ?? 2)}</span> : '–') },
          { title: 'Bán', key: 'se', align: 'right' as const, render: (_, r) => (r.r?.sell != null ? <span className="num">{fmt(+r.r.sell, MP[r.market_id]?.dec ?? 2)}</span> : '–') },
          { title: 'Ngày của nguồn', key: 'd', render: (_, r) => <span className="num">{dmyS(r.r?.src_date)}{r.r?.src_time ? ' ' + r.r.src_time : ''}</span> },
          { title: 'Giờ đọc (VN)', key: 'at', render: (_, r) => <span className="num">{r.r ? vnTime(r.r.at) : '–'}</span> },
          { title: 'Ghi chú', key: 'why', render: (_, r) => <Typography.Text type={r.r?.status === 'ok' ? 'secondary' : undefined} style={{ fontSize: 12 }}>{r.r?.reason || r.r?.note || '–'}{r.r?.http ? ` (HTTP ${r.r.http})` : ''}</Typography.Text> },
          { title: '', dataIndex: 'url', width: 44, render: v => <Tooltip title="Mở trang nguồn"><a href={v} target="_blank" rel="noreferrer noopener" aria-label="Mở trang nguồn"><LinkOutlined /></a></Tooltip> },
        ]} />
      </Card>
    </>
  );
}
