import React from 'react';
import { Card, Statistic, Row, Col, Flex, Tag, Button, Timeline, Descriptions, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { vnTime } from '../../../core/config.ts';
import { fmt } from '../../../core/store/data.ts';
import { PageHead, go, RTable } from '../../../core/ui/kit.tsx';

import { BST, ErrBox, bytes, dmyS, useGet } from '../shared.tsx';
import type { AdminOverview, AuditPage } from '../../../../shared/contracts/admin.ts';

/* ---------------- Bảng điều khiển ---------------- */
export function AdminDash() {
  const [o, reload, err] = useGet<AdminOverview>('admin/overview');
  const [audit] = useGet<AuditPage>('admin/audit?size=10');
  if (!o) return <><PageHead title="Bảng điều khiển hệ thống" /><ErrBox err={err} /><Card loading /></>;
  const latest = Object.fromEntries(o.latest.map(r => [r.source_id, r]));
  const srcs = o.sources.filter(s => s.enabled);
  const auto = srcs.filter(s => s.reader !== 'manual');
  const okN = auto.filter(s => ['ok', 'stale'].includes(latest[s.id]?.status) && new Date(latest[s.id].at).getTime() > Date.now() - 864e5).length;
  const badN = auto.filter(s => latest[s.id] && !['ok', 'stale'].includes(latest[s.id].status)).length;
  const h = o.health;
  return (
    <>
      <PageHead title="Bảng điều khiển hệ thống" tn="TN14 · TN15" desc={`Tình trạng bot và hệ thống ngày ${dmyS(o.today)}. Chỉ vai trò Quản trị P.KTCN thấy khu này.`}
        extra={[<Button key="r" icon={<ReloadOutlined />} onClick={reload}>Làm mới</Button>]} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card><Statistic title="Nguồn tự động đọc được (24 giờ)" value={okN} suffix={'/ ' + auto.length} styles={{ content: { color: '#389e0d' } }} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Nguồn đang lỗi" value={badN} styles={{ content: { color: badN ? '#cf1322' : undefined } }} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Cảnh báo đang mở" value={o.counts.open_alerts} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Lượt bot gần nhất" value={h.lastTick ? vnTime(h.lastTick).slice(11) : '–'} suffix={h.lastTick ? vnTime(h.lastTick).slice(0, 5) : ''} /></Card></Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Card title="Lần đọc gần nhất của từng nguồn" extra={<Button size="small" onClick={() => go('qt-nguon/kiem-tra')}>Xem chi tiết</Button>}>
            <Timeline items={o.sources.map(s => { const r = latest[s.id]; const st = r ? BST[r.status] || ['default', r.status] : ['default', s.reader === 'manual' ? 'Nhập tay' : 'Chưa chạy'];
              return { color: st[0] === 'success' ? 'green' : st[0] === 'error' ? 'red' : st[0] === 'warning' || st[0] === 'orange' ? 'orange' : 'gray',
                title: r ? vnTime(r.at) : '–',
                content: <Flex gap={8} wrap align="center"><b>{s.market_name}</b><span>{s.kind === 'free' ? 'tự do · ' : ''}{s.name}</span><Tag color={st[0]}>{st[1]}</Tag>{!s.enabled && <Tag>Đang tắt</Tag>}</Flex> }; })} />
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card title="Sức khoẻ hệ thống">
            <Descriptions column={1} size="small" items={[
              { label: 'Môi trường', children: <Tag color={h.env === 'production' ? 'red' : 'blue'}>{h.env}</Tag> },
              { label: 'Phiên bản mã', children: h.commit ? `${h.commit}${h.branch ? ' · nhánh ' + h.branch : ''}` : '–' },
              { label: 'Cơ sở dữ liệu', children: <Flex gap={8}><Tag color="success">Hoạt động</Tag><span>{h.db === 'postgres' ? 'PostgreSQL' : 'PGlite (máy cục bộ)'}</span></Flex> },
              { label: 'Dung lượng dữ liệu', children: bytes(o.dbBytes) },
              { label: 'Bản ghi tỷ giá, tin tức', children: `${fmt(o.counts.rates)} tỷ giá · ${fmt(o.counts.news)} tin` },
              { label: 'Người dùng hoạt động', children: o.counts.users },
              { label: 'Lịch chạy bot tự động', children: h.cronSecret ? <Tag color="success">Đã cấu hình khoá lịch chạy</Tag> : <Tooltip title="Chưa đặt CRON_SECRET; bot chỉ chạy khi có người mở ứng dụng hoặc bấm Chạy ngay"><Tag color="warning">Chạy khi có người dùng</Tag></Tooltip> },
              { label: 'Tin tức cập nhật', children: o.lastNews ? vnTime(o.lastNews) : 'Chưa chạy' },
              { label: 'Gửi email, SMS cảnh báo', children: <Tag>Chưa nối, chỉ báo trong ứng dụng</Tag> },
            ]} />
          </Card>
          <Card title="Thao tác gần đây" style={{ marginTop: 16 }} extra={<Button size="small" onClick={() => go('qt-nhat-ky')}>Xem nhật ký</Button>}>
            <RTable size="small" pagination={false} rowKey="id" dataSource={(audit?.rows || []).slice(0, 6)} loading={!audit} columns={[{ title: 'Thời điểm', dataIndex: 'at', width: 140, render: vnTime }, { title: 'Người', dataIndex: 'user_name' }, { title: 'Thao tác', dataIndex: 'action' }]} />
          </Card>
          <Card title="Lượt chạy bot gần đây" style={{ marginTop: 16 }}>
            <RTable size="small" pagination={false} rowKey="id" dataSource={o.runs.slice(0, 8)} columns={[
              { title: 'Bắt đầu', dataIndex: 'started_at', render: vnTime, width: 140 },
              { title: 'Bot', dataIndex: 'kind', render: v => (v === 'news' ? 'Tin tức' : v === 'rates' ? 'Tỷ giá' : v) },
              { title: 'Cách chạy', dataIndex: 'trigger', render: (v: string) => (({ cron: 'Theo lịch', lazy: 'Khi mở ứng dụng', manual: 'Chạy ngay' } as Record<string, string>)[v] || v) },
              { title: 'Kết quả', dataIndex: 'summary', render: (v, r) => (!r.finished_at ? <Tag color="processing">Đang chạy</Tag> : v ? (r.kind === 'news' ? `${v.added ?? 0} tin mới, ${v.bad ?? 0} nguồn lỗi` : `${v.ok ?? 0} đọc được, ${v.bad ?? 0} lỗi / ${v.due ?? 0} đến giờ`) : '–') },
            ]} />
          </Card>
        </Col>
      </Row>
    </>
  );
}
