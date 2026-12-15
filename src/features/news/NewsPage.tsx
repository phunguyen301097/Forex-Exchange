import React from 'react';
import { Card, Tag, Button, Flex, Alert, Typography, Select } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { M, MP } from '../../core/store/data.ts';
import { CFG } from '../../core/config.ts';
import { PageHead, go, useStore, ItemList, type ListItem } from '../../core/ui/kit.tsx';
import type { NewsItem } from '../../../shared/contracts/news.ts';
import { useNews, loadNews, newsItems, whenVN } from './news-live.ts';

// Trang Tin tức: tính năng tin tức chỉ có ở đây. Tổng quan chỉ hiện vài tin mới nhất và link sang trang này.
// Đường dẫn: #tin-tuc (mọi thị trường) hoặc #tin-tuc/<mã thị trường>.

export const newsRow = (n: NewsItem, k: string | number): ListItem => ({
  key: k,
  icon: <Tag style={{ marginInlineEnd: 0 }}>{whenVN(n)}</Tag>,
  title: <>{n.url ? <a href={n.url} target="_blank" rel="noreferrer noopener">{n.title}</a> : n.title}</>,
  desc: <Flex gap={4} wrap align="center" style={{ marginTop: 4 }}>
    {MP[n.m] && <Tag color="blue" style={{ cursor: 'pointer' }} onClick={() => go('tin-tuc/' + n.m)}>{MP[n.m].name}</Tag>}
    {(n.tags || []).map((t: string) => <Tag key={t}>{t}</Tag>)}
    {n.domain && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{n.domain}{n.lang ? ' · ' + n.lang : ''}</Typography.Text>}
  </Flex>,
});

export default function NewsPage() {
  const { param } = useStore();
  const mk = param && MP[param] ? param : null;
  const s = useNews();
  const live = newsItems(s);
  const list = live.filter(n => !mk || n.m === mk);
  const cnt = (id: string) => live.filter(n => n.m === id).length;
  return (
    <>
      <PageHead title="Tin tức tác động tỷ giá"
        desc={`Tin ${CFG.news.lookbackHours} giờ gần nhất về tỷ giá, ngân hàng trung ương, lãi suất của các thị trường theo dõi, cập nhật mỗi ${CFG.news.refreshMinutes} phút.`}
        extra={[
          <Select key="m" value={mk || 'all'} style={{ width: 230 }} onChange={v => go(v === 'all' ? 'tin-tuc' : 'tin-tuc/' + v)}
            options={[{ value: 'all', label: `Cả ${M.length} thị trường${live.length ? ' (' + live.length + ')' : ''}` }, ...M.map(m => ({ value: m.id, label: `${m.name}${live.length ? ' (' + cnt(m.id) + ')' : ''}` }))]} />,
          <Button key="r" icon={<ReloadOutlined />} loading={s.loading} onClick={() => loadNews()}>Làm mới</Button>,
        ]} />
      <Card title={mk ? 'Tin về ' + MP[mk].name : 'Tin mới nhất'}
        loading={s.loading && !s.data} extra={s.data?.updatedAt && <Typography.Text type="secondary" style={{ fontSize: 12 }}>Cập nhật {whenVN({ at: s.data.updatedAt })}</Typography.Text>}>
        {s.err && <Alert type="error" showIcon style={{ marginBottom: 12 }} title={'Chưa tải được tin: ' + s.err} />}
        <ItemList empty={mk ? `Chưa có tin về ${MP[mk].name} trong ${CFG.news.lookbackHours} giờ qua` : 'Chưa có tin'} items={list.map(newsRow)} />
      </Card>
    </>
  );
}

