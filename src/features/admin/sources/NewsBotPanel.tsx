import React, { useState } from 'react';
import { Card, Table, Statistic, Flex, Tag, Button, Typography } from 'antd';
import { PlayCircleOutlined, ReloadOutlined, LinkOutlined } from '@ant-design/icons';
import { vnTime } from '../../../core/config.ts';
import { MP } from '../../../core/store/data.ts';
import { useAction } from '../../../core/ui/kit.tsx';
import { post } from '../../../core/api/client.ts';

import { BST, ErrBox, useGet } from '../shared.tsx';
import type { NewsBotOverview } from '../../../../shared/contracts/admin.ts';

export function NewsBot() {
  const act = useAction();
  const [d, reload, err] = useGet<NewsBotOverview>('admin/bot/news');
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { await act(() => post('admin/bot/run', { kind: 'news' }), x => `Đã đọc ${x.found} tin, thêm ${x.added} tin mới`, { refresh: false }); reload(); } catch { /* đã báo */ } finally { setBusy(false); } };
  const rows = (d?.sources || []).map(s => ({ ...s, key: s.id }));
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">Bot tin tức chạy theo chu kỳ trong Tham số hệ thống, lưu tin vào cơ sở dữ liệu (bỏ trùng theo đường dẫn) và xoá tin quá hạn giữ.</Typography.Text>
        <Flex gap={8}><Button icon={<ReloadOutlined />} onClick={reload}>Làm mới</Button><Button type="primary" icon={<PlayCircleOutlined />} loading={busy} onClick={run}>Chạy ngay</Button></Flex>
      </Flex>
      <ErrBox err={err} />
      <Flex gap={12} wrap style={{ marginBottom: 12 }}>
        <Card size="small" style={{ minWidth: 160 }}><Statistic title="Nguồn đọc được" value={d ? rows.filter(r => r.last?.status === 'ok').length : '–'} suffix={d ? '/ ' + rows.length : ''} /></Card>
        <Card size="small" style={{ minWidth: 160 }}><Statistic title="Tin đang lưu" value={d ? d.items : '–'} /></Card>
        <Card size="small" style={{ minWidth: 200 }}><Statistic title="Tin mới nhất lấy lúc" value={d?.lastItemAt ? vnTime(d.lastItemAt) : '–'} /></Card>
      </Flex>
      <Card size="small" title="Kết quả từng nguồn tin">
        <Table size="small" loading={!d} dataSource={rows} pagination={false} scroll={{ x: 800 }} columns={[
          { title: 'Nguồn', dataIndex: 'name', render: (v, r) => <>{r.m && MP[r.m] && <Tag color="blue">{MP[r.m].name}</Tag>}{v}</> },
          { title: 'Trạng thái', key: 's', width: 150, render: (_, r) => (r.last ? <Tag color={BST[r.last.status]?.[0]}>{BST[r.last.status]?.[1] || r.last.status}</Tag> : <Tag>Chưa chạy</Tag>) },
          { title: 'Lần đọc', key: 'at', width: 140, render: (_, r) => (r.last ? vnTime(r.last.at) : '–') },
          { title: 'Ghi chú', key: 'n', render: (_, r) => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.last?.reason || r.last?.note || '–'}</Typography.Text> },
          { title: '', dataIndex: 'url', width: 40, render: v => v && <a href={v} target="_blank" rel="noreferrer noopener" aria-label="Mở trang nguồn"><LinkOutlined /></a> },
        ]} />
      </Card>
    </>
  );
}
