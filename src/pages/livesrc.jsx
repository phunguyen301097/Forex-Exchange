import React from 'react';
import { Card, Tag, Button, Flex, Alert, Typography, Tooltip, Statistic } from 'antd';
import { ReloadOutlined, LinkOutlined } from '@ant-design/icons';
import { MP, fmt, p2 } from '../data.js';
import { go, RTable } from '../ui.jsx';
import { useLive, loadLive, ST, hasNum } from '../live.js';

const hm = iso => { if (!iso) return '–'; const d = new Date(iso); return p2(d.getHours()) + ':' + p2(d.getMinutes()) + ' ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1); };
const dmy = s => (s ? s.split('-').reverse().join('/') : '–');

// Màn kỹ thuật: kết quả bot đọc số thật từ 9 nguồn. Chỉ nằm trong khu Quản trị › Nguồn và bot.
export function LiveCheck() {
  const s = useLive();
  const rows = (s.data?.results || []).map(r => ({ ...r, key: r.id, m: MP[r.id] }));
  const cnt = k => rows.filter(r => r.status === k).length;
  const columns = [
    { title: 'Thị trường', dataIndex: 'm', width: 130, render: (m, r) => <a onClick={() => go('bieu-do/' + r.id)}><b>{m.name}</b><div style={{ fontSize: 11, opacity: .7 }}>USD/{m.cur}</div></a> },
    { title: 'Nguồn', dataIndex: 'name', render: (v, r) => <><div>{v}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.kind} · {r.method}</Typography.Text></> },
    { title: 'Trạng thái', dataIndex: 'status', width: 150, render: v => <Tag color={ST[v]?.[0]}>{ST[v]?.[1] || v}</Tag> },
    { title: 'Mua', dataIndex: 'buy', align: 'right', render: (v, r) => (hasNum(r) ? <span className="num">{fmt(v, r.m.dec)}</span> : '–') },
    { title: 'Bán', dataIndex: 'sell', align: 'right', render: (v, r) => (hasNum(r) ? <span className="num">{fmt(v, r.m.dec)}</span> : '–') },
    { title: 'Số mẫu trong demo', key: 'smp', align: 'right', render: (_, r) => <span className="num" style={{ opacity: .6 }}>{fmt(r.m.rate, r.m.dec)}</span> },
    { title: 'Ngày của nguồn', dataIndex: 'srcDate', render: (v, r) => <span className="num">{dmy(v)}{r.srcTime ? ' ' + r.srcTime : ''}</span> },
    { title: 'Giờ đọc (máy bạn)', dataIndex: 'readAt', render: v => <span className="num">{hm(v)}</span> },
    { title: 'Ghi chú', key: 'why', render: (_, r) => <Typography.Text type={r.status === 'ok' ? 'secondary' : undefined} style={{ fontSize: 12 }}>{r.reason || r.note || '–'}</Typography.Text> },
    { title: '', dataIndex: 'url', width: 44, render: v => <Tooltip title="Mở trang nguồn"><a href={v} target="_blank" rel="noreferrer noopener" aria-label="Mở trang nguồn"><LinkOutlined /></a></Tooltip> },
  ];
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">Bot đọc thẳng 9 trang nguồn, không lưu số. Kết quả giữ 10 phút; bot xưng tên rõ ràng, làm theo robots.txt và không vượt lớp chặn nào.</Typography.Text>
        <Button icon={<ReloadOutlined />} loading={s.loading || s.refreshing} onClick={() => loadLive(true)}>Đọc lại</Button>
      </Flex>
      {s.err && <Alert type="error" showIcon style={{ marginBottom: 16 }} title={'Không gọi được bot: ' + s.err} />}
      <Flex gap={12} wrap style={{ marginBottom: 16 }}>
        {[['ok', 'Đọc được'], ['stale', 'Có số nhưng chưa phải hôm nay'], ['blocked', 'Bị chặn'], ['format', 'Lỗi định dạng'], ['browser', 'Cần trình duyệt'], ['error', 'Lỗi kết nối']].map(([k, t]) => (
          <Card key={k} size="small" style={{ minWidth: 140 }}><Statistic title={t} value={s.data ? cnt(k) : '–'} suffix={s.data ? '/ 9' : ''} /></Card>
        ))}
      </Flex>
      <Card size="small" title={s.data ? 'Lần đọc lúc ' + hm(s.data.readAt) : 'Đang đọc 9 nguồn…'}>
        <RTable size="small" columns={columns} dataSource={rows} loading={s.loading && !rows.length} pagination={false} scroll={{ x: 1100 }} />
      </Card>
      <Typography.Paragraph type="secondary" style={{ marginTop: 12, fontSize: 12 }}>
        Mua, Bán là số đọc thẳng từ nguồn; quy tắc lấy cột nào vẫn chờ P.ĐTTC chốt. Cột Số mẫu là số giả lập của demo để so. Nguồn nào không có số thì người dùng thấy nhãn Chưa có số trên Bảng điện; lý do chi tiết chỉ hiện ở đây.
      </Typography.Paragraph>
    </>
  );
}
