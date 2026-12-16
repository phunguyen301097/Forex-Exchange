import React from 'react';
import { Card, Tag, Button, Flex, Alert, Typography, Select, Statistic, Tooltip } from 'antd';
import { ReloadOutlined, LinkOutlined } from '@ant-design/icons';
import { M, MP } from '../data.js';
import { CFG } from '../config.js';
import { PageHead, go, useStore, ItemList, RTable } from '../ui.jsx';
import { useNews, loadNews, newsItems, SAMPLE, NST, whenVN } from '../newsLive.js';

// Trang Tin tức: tính năng tin tức chỉ có ở đây. Tổng quan chỉ hiện vài tin mới nhất và link sang trang này.
// Đường dẫn: #tin-tuc (cả 9 thị trường) hoặc #tin-tuc/<mã thị trường>.
export const newsRow = (n, k) => ({
  key: k,
  icon: <Tag style={{ marginInlineEnd: 0 }}>{whenVN(n)}</Tag>,
  title: <>{n.url ? <a href={n.url} target="_blank" rel="noreferrer noopener">{n.title}</a> : n.title}</>,
  desc: <Flex gap={4} wrap align="center" style={{ marginTop: 4 }}>
    <Tag color="blue" style={{ cursor: 'pointer' }} onClick={() => go('tin-tuc/' + n.m)}>{MP[n.m].name}</Tag>
    {(n.tags || []).map(t => <Tag key={t}>{t}</Tag>)}
    {n.domain && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{n.domain}{n.lang ? ' · ' + n.lang : ''}</Typography.Text>}
  </Flex>,
});

export default function NewsPage() {
  const { param } = useStore();
  const mk = MP[param] ? param : null;
  const s = useNews();
  const live = newsItems(s);
  const useSample = !s.loading && !live.length;
  const list = (useSample ? SAMPLE : live).filter(n => !mk || n.m === mk);
  const cnt = id => live.filter(n => n.m === id).length;
  return (
    <>
      <PageHead title="Tin tức tác động tỷ giá"
        desc={`Tin ${CFG.news.lookbackHours} giờ gần nhất về tỷ giá, ngân hàng trung ương, lãi suất của 9 thị trường, cập nhật mỗi ${CFG.news.refreshMinutes} phút.`}
        extra={[
          <Select key="m" value={mk || 'all'} style={{ width: 230 }} onChange={v => go(v === 'all' ? 'tin-tuc' : 'tin-tuc/' + v)}
            options={[{ value: 'all', label: `Cả 9 thị trường${live.length ? ' (' + live.length + ')' : ''}` }, ...M.map(m => ({ value: m.id, label: `${m.name}${live.length ? ' (' + cnt(m.id) + ')' : ''}` }))]} />,
          <Button key="r" icon={<ReloadOutlined />} loading={s.loading} onClick={() => loadNews(true)}>Làm mới</Button>,
        ]} />
      <Card title={mk ? 'Tin về ' + MP[mk].name : 'Tin mới nhất'}
        extra={useSample ? <Tooltip title="Chưa có tin mới trong khoảng thời gian này; đang hiện tin minh hoạ của bản demo"><Tag color="default">Tin minh hoạ</Tag></Tooltip>
          : s.data && <Typography.Text type="secondary" style={{ fontSize: 12 }}>Cập nhật {whenVN({ at: s.data.readAt })}</Typography.Text>}>
        <ItemList empty={mk ? `Chưa có tin về ${MP[mk].name} trong ${CFG.news.lookbackHours} giờ qua` : 'Chưa có tin'} items={list.map(newsRow)} />
      </Card>
    </>
  );
}

// Màn kỹ thuật: bot đọc tin từ đâu, nguồn nào lỗi. Chỉ nằm trong khu Quản trị › Nguồn và bot.
export function NewsSourceCheck() {
  const s = useNews();
  const g = s.data?.gdelt;
  const cbRows = [
    ...(g ? [{ key: 'gdelt', m: null, name: 'GDELT DOC 2.0 (tin đa ngôn ngữ, miễn phí)', status: g.status, rss: '–', note: g.status === 'ok' ? `${g.raw} bài khớp từ khóa, ${g.items.length} bài gắn được thị trường` : g.reason }] : []),
    ...(s.data?.cb || []).map(c => ({ key: c.id, m: c.id, name: c.name, url: c.url, status: c.status,
      rss: c.status !== 'ok' ? '–' : c.rss ? (c.items?.length ? `Có, ${c.items.length} tin` : 'Có nhưng đang trống') : 'Không có',
      note: c.reason || c.rssReason || (c.rss ? '' : 'Thông cáo chỉ đăng trên trang, cần bộ đọc riêng cho từng trang (giai đoạn 2)') })),
  ];
  const cols = [
    { title: 'Nguồn', dataIndex: 'name', render: (v, r) => <>{r.m && <Tag color="blue">{MP[r.m].name}</Tag>}{v}</> },
    { title: 'Trạng thái', dataIndex: 'status', width: 130, render: v => <Tag color={NST[v]?.[0]}>{NST[v]?.[1] || v}</Tag> },
    { title: 'RSS', dataIndex: 'rss', width: 160 },
    { title: 'Ghi chú', dataIndex: 'note', render: v => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{v || '–'}</Typography.Text> },
    { title: '', dataIndex: 'url', width: 40, render: v => v && <a href={v} target="_blank" rel="noreferrer noopener" aria-label="Mở trang nguồn"><LinkOutlined /></a> },
  ];

  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">Bot chỉ đọc địa chỉ cố định, xưng tên rõ ràng, làm theo robots.txt, không lưu tin và không vượt lớp chặn. Máy chủ giữ kết quả 15 phút.</Typography.Text>
        <Button icon={<ReloadOutlined />} loading={s.loading} onClick={() => loadNews(true)}>Đọc lại</Button>
      </Flex>
      {s.err && <Alert type="error" showIcon style={{ marginBottom: 12 }} title={'Không gọi được bot tin tức: ' + s.err} />}
      <Flex gap={12} wrap style={{ marginBottom: 12 }}>
        <Card size="small" style={{ minWidth: 160 }}><Statistic title="Trang NHTW mở được" value={s.data ? s.data.cb.filter(c => c.status === 'ok').length : '–'} suffix={s.data ? '/ 9' : ''} /></Card>
        <Card size="small" style={{ minWidth: 160 }}><Statistic title="Có RSS" value={s.data ? s.data.cb.filter(c => c.rss).length : '–'} suffix={s.data ? '/ 9' : ''} /></Card>
        <Card size="small" style={{ minWidth: 160 }}><Statistic title="Tin GDELT" value={g ? g.items.length : '–'} /></Card>
      </Flex>
      <Card size="small" title="Kết quả thử từng nguồn tin" style={{ marginBottom: 12 }}>
        <RTable size="small" columns={cols} dataSource={cbRows} loading={s.loading && !cbRows.length} pagination={false} scroll={{ x: 800 }} />
      </Card>
      <Card size="small" title="Chưa nối (theo mục G5.5 SUPER STAR)">
        <Typography.Paragraph style={{ fontSize: 13, margin: 0 }}>
          Reuters, Bloomberg chỉ dùng được nếu VTG có bản quyền. Trang chính phủ Mỹ (thuế quan), IMF và tin ngành bán dẫn để giai đoạn sau.
          Việc đọc tin rồi đề xuất thành sự kiện (mục G6.4) cũng để giai đoạn sau.
        </Typography.Paragraph>
      </Card>
    </>
  );
}
