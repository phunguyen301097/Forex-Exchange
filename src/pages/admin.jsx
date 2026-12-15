import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Card, Table, Statistic, Row, Col, Flex, Tag, Button, Drawer, Form, Input, InputNumber, Select, Switch, Tabs, Timeline, Modal, DatePicker, Checkbox, TimePicker, Typography, Alert, Descriptions, Tooltip, Empty, App as AntApp } from 'antd';
import { SettingOutlined, PlayCircleOutlined, PlusOutlined, DeleteOutlined, DownloadOutlined, UploadOutlined, CheckOutlined, MinusOutlined, ReloadOutlined, LinkOutlined, KeyOutlined, UnlockOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { CFG, TODAY, START, QN, dmy, ymd, vnTime } from '../config.js';
import { M, MP, RN, fmt, AUTO_FROM_S } from '../data.js';
import { PageHead, useStore, go, useAction } from '../ui.jsx';
import { get, post, put, del } from '../api.js';
import { makeXlsx, download } from '../xlsx.js';
import { readSheet, toYmd } from '../xlsxRead.js';

const LVL = { API: 'green', 'Đọc trang web': 'blue', 'Nhập tay': 'orange' };
const TYPE = { 'Cấu hình': 'purple', 'Sửa số liệu': 'orange', 'Xuất file': 'blue', 'Đăng nhập': 'default', 'Dữ liệu': 'cyan', 'Kế hoạch': 'geekblue', 'Dự báo': 'green', 'Cảnh báo': 'gold', 'Người dùng': 'magenta' };
const BST = { ok: ['success', 'Đọc được'], stale: ['warning', 'Chưa có số hôm nay'], blocked: ['error', 'Bị chặn'], format: ['orange', 'Lỗi định dạng'], browser: ['purple', 'Cần trình duyệt'], error: ['default', 'Lỗi kết nối'] };
const KIND = { listed: 'Niêm yết', free: 'Giá tự do' };
const dmyS = s => (s ? s.split('-').reverse().join('/') : '–');
const bytes = b => (b == null ? '–' : b > 1e9 ? fmt(b / 1e9, 2) + ' GB' : fmt(b / 1e6, 1) + ' MB');
const hmT = v => (v ? dayjs(ymd(TODAY) + ' ' + v) : null);

// Đọc một API của khu Quản trị; trả về [data, reload, err].
function useGet(path) {
  const [s, setS] = useState({ data: null, err: null });
  const live = useRef(true);
  const load = useCallback(() => get(path).then(data => live.current && setS({ data, err: null }), e => live.current && setS(x => ({ ...x, err: e.message }))), [path]);
  useEffect(() => { live.current = true; load(); return () => { live.current = false; }; }, [load]);
  return [s.data, load, s.err];
}
const ErrBox = ({ err }) => (err ? <Alert type="error" showIcon style={{ marginBottom: 16 }} title={err} /> : null);

/* ---------------- Bảng điều khiển ---------------- */
export function AdminDash() {
  const [o, reload, err] = useGet('admin/overview');
  const [audit] = useGet('admin/audit?size=10');
  if (!o) return <><PageHead title="Bảng điều khiển hệ thống" /><ErrBox err={err} /><Card loading /></>;
  const latest = Object.fromEntries(o.latest.map(r => [r.source_id, r]));
  const srcs = o.sources.filter(s => s.enabled);
  const auto = srcs.filter(s => s.reader !== 'manual');
  const okN = auto.filter(s => ['ok', 'stale'].includes(latest[s.id]?.status) && new Date(latest[s.id].at) > Date.now() - 864e5).length;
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
            <Table size="small" pagination={false} rowKey="id" dataSource={(audit?.rows || []).slice(0, 6)} loading={!audit} columns={[{ title: 'Thời điểm', dataIndex: 'at', width: 140, render: vnTime }, { title: 'Người', dataIndex: 'user_name' }, { title: 'Thao tác', dataIndex: 'action' }]} />
          </Card>
          <Card title="Lượt chạy bot gần đây" style={{ marginTop: 16 }}>
            <Table size="small" pagination={false} rowKey="id" dataSource={o.runs.slice(0, 8)} columns={[
              { title: 'Bắt đầu', dataIndex: 'started_at', render: vnTime, width: 140 },
              { title: 'Bot', dataIndex: 'kind', render: v => (v === 'news' ? 'Tin tức' : v === 'rates' ? 'Tỷ giá' : v) },
              { title: 'Cách chạy', dataIndex: 'trigger', render: v => ({ cron: 'Theo lịch', lazy: 'Khi mở ứng dụng', manual: 'Chạy ngay' }[v] || v) },
              { title: 'Kết quả', dataIndex: 'summary', render: (v, r) => (!r.finished_at ? <Tag color="processing">Đang chạy</Tag> : v ? (r.kind === 'news' ? `${v.added ?? 0} tin mới, ${v.bad ?? 0} nguồn lỗi` : `${v.ok ?? 0} đọc được, ${v.bad ?? 0} lỗi / ${v.due ?? 0} đến giờ`) : '–') },
            ]} />
          </Card>
        </Col>
      </Row>
    </>
  );
}

/* ---------------- Nguồn và bot (TN14.1, ĐX5, ĐX6) ---------------- */
export function Sources() {
  const { param } = useStore();
  const tab = ['kiem-tra', 'tin-tuc'].includes(param) ? param : 'cau-hinh';
  const act = useAction();
  const [list, reload, err] = useGet('admin/sources');
  const [ed, setEd] = useState(null);
  const [busy, setBusy] = useState(null);
  const [form] = Form.useForm();
  const open = r => { setEd(r); form.setFieldsValue({ ...r, run_at: hmT(r.run_at) }); };
  const save = () => form.validateFields().then(async v => {
    await act(() => put('admin/sources/' + ed.id, { ...v, run_at: v.run_at.format('HH:mm') }), 'Đã lưu cấu hình, áp dụng từ lượt chạy kế tiếp');
    setEd(null); reload();
  });
  const toggle = (r, on) => act(() => put('admin/sources/' + r.id, { enabled: on }), on ? 'Đã bật nguồn' : 'Đã tắt nguồn').then(reload);
  const runNow = async r => {
    setBusy(r.id);
    try {
      const x = await act(() => post('admin/bot/run', { sourceId: r.id }), null);
      reload();
      return x.results?.[0];
    } finally { setBusy(null); }
  };
  const cols = [
    { title: 'Thị trường', dataIndex: 'market_name', render: (v, r) => <div><b>{v}</b><div style={{ fontSize: 12, opacity: .65 }}>{KIND[r.kind]}</div></div>, fixed: 'left', width: 130 },
    { title: 'Nguồn', dataIndex: 'name', render: (v, r) => <div>{v}<div style={{ fontSize: 12, opacity: .65, wordBreak: 'break-all' }}>{r.url}</div></div> },
    { title: 'Mức tự động', dataIndex: 'lvl', render: v => <Tag color={LVL[v]}>{v}</Tag>, filters: Object.keys(LVL).map(k => ({ text: k, value: k })), onFilter: (v, r) => r.lvl === v },
    { title: 'Giờ chạy', key: 'run', render: (_, r) => <div className="num">{r.run_at} <span style={{ opacity: .65 }}>({r.tz})</span></div> },
    { title: 'Thử lại', key: 'retry', render: (_, r) => `${r.retry} lần, cách ${r.gap} phút` },
    { title: 'Bật', dataIndex: 'enabled', render: (v, r) => <Switch size="small" checked={v} onChange={c => toggle(r, c)} /> },
    { title: '', key: 'a', fixed: 'right', width: 200, render: (_, r) => <Flex gap={6}><Button size="small" icon={<SettingOutlined />} onClick={() => open(r)}>Cấu hình</Button><RunBtn r={r} busy={busy} run={runNow} /></Flex> },
  ];
  return (
    <>
      <PageHead title="Nguồn và bot" tn="TN14.1 · ĐX5 · ĐX6" desc="Mỗi nguồn có cấu hình riêng: địa chỉ, cách đọc số, mức tự động, giờ chạy, số lần thử lại và phương án dự phòng. Đổi cấu hình có ghi nhật ký." />
      <ErrBox err={err} />
      <Tabs activeKey={tab} onChange={k => go(k === 'cau-hinh' ? 'qt-nguon' : 'qt-nguon/' + k)} items={[
        { key: 'cau-hinh', label: 'Cấu hình nguồn', children: <Card><Table size="middle" rowKey="id" loading={!list} columns={cols} dataSource={list || []} pagination={false} scroll={{ x: 1150 }} /></Card> },
        { key: 'kiem-tra', label: 'Kết quả bot tỷ giá', children: <RateBotResults /> },
        { key: 'tin-tuc', label: 'Bot tin tức', children: <NewsBot /> },
      ]} />
      <Drawer open={!!ed} onClose={() => setEd(null)} size={560} title={ed ? `Cấu hình nguồn · ${ed.market_name} · ${KIND[ed.kind].toLowerCase()}` : ''}
        extra={<Button type="primary" onClick={save}>Lưu</Button>}>
        {ed && <Tabs items={[
          { key: 'c', label: 'Cấu hình', children: (
            <Form form={form} layout="vertical">
              <Form.Item name="name" label="Tên nguồn" rules={[{ required: true }]}><Input /></Form.Item>
              <Form.Item label="Địa chỉ trang hoặc API" extra="Địa chỉ gắn với bộ đọc của nguồn; đổi địa chỉ cần sửa bộ đọc trong mã nguồn."><Input value={ed.url} disabled /></Form.Item>
              <Form.Item name="lvl" label="Mức tự động (ĐX6)" extra="API ổn định nhất; đọc trang web cần sửa khi trang đổi giao diện; nhập tay khi chưa có nguồn máy đọc được."><Select options={Object.keys(LVL).map(v => ({ value: v, label: v }))} /></Form.Item>
              <Form.Item name="rule" label="Quy tắc lấy số (ĐX5)"><Input.TextArea rows={2} /></Form.Item>
              <Flex gap={12}>
                <Form.Item name="run_at" label={`Giờ chạy (giờ ${ed.tz})`} rules={[{ required: true }]} style={{ flex: 1 }}><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item>
                <Form.Item name="lag" label="Lệch ngày" tooltip="Số công bố ngày n+1 dùng cho ngày n" style={{ flex: 1 }}><InputNumber min={0} max={3} style={{ width: '100%' }} suffix="ngày" /></Form.Item>
              </Flex>
              <Flex gap={12}>
                <Form.Item name="retry" label="Số lần thử lại" style={{ flex: 1 }}><InputNumber min={0} max={10} style={{ width: '100%' }} /></Form.Item>
                <Form.Item name="gap" label="Cách nhau" style={{ flex: 1 }}><InputNumber min={1} max={120} style={{ width: '100%' }} suffix="phút" /></Form.Item>
              </Flex>
              <Form.Item name="fallback" label="Khi lỗi hết số lần thử"><Select options={['Nhập tay', 'Giữ số ngày trước và cảnh báo', 'Lấy nguồn dự phòng'].map(v => ({ value: v, label: v }))} /></Form.Item>
              <Form.Item name="enabled" label="Đang bật" valuePropName="checked"><Switch /></Form.Item>
            </Form>) },
          { key: 'l', label: 'Nhật ký chạy', children: <SourceLog id={ed.id} /> },
        ]} />}
      </Drawer>
    </>
  );
}
function RunBtn({ r, busy, run }) {
  const { message } = AntApp.useApp();
  if (r.reader === 'manual') return <Tooltip title="Nguồn nhập tay, không có bot"><Button size="small" disabled icon={<PlayCircleOutlined />}>Chạy ngay</Button></Tooltip>;
  return <Button size="small" icon={<PlayCircleOutlined />} loading={busy === r.id} disabled={!r.enabled}
    onClick={async () => { const x = await run(r).catch(() => null); if (x) (x.status === 'ok' ? message.success : message.warning)(`${r.market_name}: ${BST[x.status]?.[1] || x.status}${x.reason ? ' – ' + x.reason : ''}`); }}>Chạy ngay</Button>;
}
function SourceLog({ id }) {
  const [rows] = useGet('admin/bot/results?days=7&source=' + encodeURIComponent(id));
  return <Table size="small" rowKey="id" loading={!rows} dataSource={rows || []} pagination={{ pageSize: 15, showSizeChanger: false }} columns={[
    { title: 'Thời điểm', dataIndex: 'at', render: vnTime, width: 140 },
    { title: 'Kết quả', dataIndex: 'status', render: v => <Tag color={BST[v]?.[0]}>{BST[v]?.[1] || v}</Tag> },
    { title: 'Ngày số', dataIndex: 'src_date', render: dmyS },
    { title: 'Chi tiết', key: 'd', render: (_, r) => <Typography.Text style={{ fontSize: 12 }}>{r.reason || r.note || (r.buy != null ? `Mua ${fmt(+r.buy, 2)} · Bán ${fmt(+r.sell, 2)}` : '–')}{r.http ? ` (HTTP ${r.http})` : ''}{r.ms ? ` · ${r.ms} ms` : ''}</Typography.Text> },
  ]} />;
}

// Màn kỹ thuật: kết quả mỗi lượt bot đọc tỷ giá (lý do lỗi chỉ hiện ở đây, không ra màn nghiệp vụ).
function RateBotResults() {
  const act = useAction();
  const [o, reload, err] = useGet('admin/overview');
  const [busy, setBusy] = useState(false);
  const latest = Object.fromEntries((o?.latest || []).map(r => [r.source_id, r]));
  const rows = (o?.sources || []).map(s => ({ ...s, key: s.id, r: latest[s.id] }));
  const cnt = k => rows.filter(x => x.r?.status === k).length;
  const runAll = async () => { setBusy(true); try { await act(() => post('admin/bot/run', {}), x => `Đã chạy ${x.due} nguồn: ${x.ok} đọc được, ${x.bad} lỗi`); reload(); } catch { /* đã báo */ } finally { setBusy(false); } };
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={8} style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">Bot chạy theo lịch, xưng tên rõ ràng, làm theo robots.txt và không vượt lớp chặn. Số đọc được lưu vào cơ sở dữ liệu; số đã nhập tay không bị ghi đè.</Typography.Text>
        <Flex gap={8}><Button icon={<ReloadOutlined />} onClick={reload}>Làm mới</Button><Button type="primary" icon={<PlayCircleOutlined />} loading={busy} onClick={runAll}>Chạy ngay tất cả</Button></Flex>
      </Flex>
      <ErrBox err={err} />
      <Flex gap={12} wrap style={{ marginBottom: 16 }}>
        {Object.entries(BST).map(([k, [, t]]) => <Card key={k} size="small" style={{ minWidth: 140 }}><Statistic title={t} value={o ? cnt(k) : '–'} /></Card>)}
      </Flex>
      <Card size="small" title="Lần đọc gần nhất của từng nguồn">
        <Table size="small" loading={!o} dataSource={rows} pagination={false} scroll={{ x: 1100 }} columns={[
          { title: 'Thị trường', dataIndex: 'market_name', width: 130, render: (v, r) => <a onClick={() => go('bieu-do/' + r.market_id)}><b>{v}</b><div style={{ fontSize: 11, opacity: .7 }}>{KIND[r.kind]}</div></a> },
          { title: 'Nguồn', dataIndex: 'name', render: (v, r) => <><div>{v}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.lvl}</Typography.Text></> },
          { title: 'Trạng thái', key: 's', width: 160, render: (_, r) => (r.r ? <Tag color={BST[r.r.status]?.[0]}>{BST[r.r.status]?.[1] || r.r.status}</Tag> : <Tag>{r.reader === 'manual' ? 'Nhập tay' : 'Chưa chạy'}</Tag>) },
          { title: 'Mua', key: 'b', align: 'right', render: (_, r) => (r.r?.buy != null ? <span className="num">{fmt(+r.r.buy, MP[r.market_id]?.dec ?? 2)}</span> : '–') },
          { title: 'Bán', key: 'se', align: 'right', render: (_, r) => (r.r?.sell != null ? <span className="num">{fmt(+r.r.sell, MP[r.market_id]?.dec ?? 2)}</span> : '–') },
          { title: 'Ngày của nguồn', key: 'd', render: (_, r) => <span className="num">{dmyS(r.r?.src_date)}{r.r?.src_time ? ' ' + r.r.src_time : ''}</span> },
          { title: 'Giờ đọc (VN)', key: 'at', render: (_, r) => <span className="num">{r.r ? vnTime(r.r.at) : '–'}</span> },
          { title: 'Ghi chú', key: 'why', render: (_, r) => <Typography.Text type={r.r?.status === 'ok' ? 'secondary' : undefined} style={{ fontSize: 12 }}>{r.r?.reason || r.r?.note || '–'}{r.r?.http ? ` (HTTP ${r.r.http})` : ''}</Typography.Text> },
          { title: '', dataIndex: 'url', width: 44, render: v => <Tooltip title="Mở trang nguồn"><a href={v} target="_blank" rel="noreferrer noopener" aria-label="Mở trang nguồn"><LinkOutlined /></a></Tooltip> },
        ]} />
      </Card>
    </>
  );
}

function NewsBot() {
  const act = useAction();
  const [d, reload, err] = useGet('admin/bot/news');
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

/* ---------------- Lịch chạy và ngày nghỉ (TN14.2) ---------------- */
export function Schedule() {
  const act = useAction();
  const [list] = useGet('admin/sources');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const { modal } = AntApp.useApp();
  const add = () => form.validateFields().then(async v => {
    await act(() => post('admin/holidays', v.rep ? { repeat: true, md: v.d.format('MM-DD'), markets: v.m, note: v.n } : { d: v.d.format('YYYY-MM-DD'), markets: v.m, note: v.n }), 'Đã thêm ngày nghỉ');
    setOpen(false); form.resetFields();
  });
  const remove = h => modal.confirm({ title: 'Xoá ngày nghỉ này?', content: h.note, okText: 'Xoá', okButtonProps: { danger: true }, cancelText: 'Huỷ', onOk: () => act(() => del('admin/holidays/' + h.id), 'Đã xoá ngày nghỉ') });
  const key = h => h.md || h.d.slice(5); const hol = [...CFG.holidays].sort((a, b) => key(a).localeCompare(key(b)));
  return (
    <>
      <PageHead title="Lịch chạy và ngày nghỉ" tn="TN14.2" desc="Bot chạy thứ Hai đến thứ Sáu theo giờ địa phương của từng thị trường. Cuối tuần và ngày nghỉ lễ của nước sở tại bot không chạy; ngày đó lấy bằng tỷ giá của ngày công bố gần nhất trước đó và ghi là không niêm yết (QT06)." />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card title="Lịch chạy theo nguồn" extra={<Button size="small" onClick={() => go('qt-nguon')}>Sửa giờ chạy</Button>}>
            <Table size="small" pagination={false} rowKey="id" loading={!list} dataSource={list || []} scroll={{ x: 640 }} columns={[
              { title: 'Nguồn', key: 'n', render: (_, r) => <span><b>{r.market_name}</b> · {r.kind === 'free' ? 'tự do · ' : ''}{r.name}</span> },
              { title: 'Giờ địa phương', key: 'l', render: (_, r) => <span className="num">{r.run_at}</span> },
              { title: 'Múi giờ', dataIndex: 'tz' },
              { title: 'Thử lại', key: 'r', render: (_, r) => (r.reader === 'manual' ? 'Nhập tay' : `${r.retry} lần, cách ${r.gap} phút`) },
              { title: 'Trạng thái', dataIndex: 'enabled', render: v => (v ? <Tag color="success">Bật</Tag> : <Tag>Tắt</Tag>) },
            ]} />
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card title="Ngày nghỉ lễ" extra={<Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Thêm</Button>}>
            <Table size="small" pagination={false} rowKey="id" dataSource={hol} columns={[
              { title: 'Ngày', key: 'd', render: (_, r) => (r.md ? <span>{r.md.slice(3)}/{r.md.slice(0, 2)} <Tag>Hằng năm</Tag></span> : dmyS(r.d)), width: 140 },
              { title: 'Thị trường', dataIndex: 'markets', render: v => (v.length === M.length ? <Tag>Tất cả</Tag> : v.map(x => <Tag key={x}>{MP[x]?.name || x}</Tag>)) },
              { title: 'Ghi chú', dataIndex: 'note' },
              { title: '', key: 'x', render: (_, r) => <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Xoá" onClick={() => remove(r)} /> },
            ]} />
            <Typography.Text type="secondary">Ngày nghỉ cố định theo dương lịch nhập một lần, hệ thống tự lặp lại mỗi năm. Ngày nghỉ theo âm lịch (Tết…) hay nghỉ bù thì nhập theo từng năm.</Typography.Text>
          </Card>
        </Col>
      </Row>
      <Modal open={open} onCancel={() => setOpen(false)} onOk={add} okText="Thêm" cancelText="Huỷ" title="Thêm ngày nghỉ" destroyOnHidden>
        <Form form={form} layout="vertical" initialValues={{ rep: false }}>
          <Form.Item name="d" label="Ngày" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="m" label="Thị trường nghỉ" rules={[{ required: true }]}><Select mode="multiple" options={M.map(m => ({ value: m.id, label: m.name }))} /></Form.Item>
          <Form.Item name="n" label="Ghi chú" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="rep" valuePropName="checked"><Checkbox>Lặp lại hằng năm (ngày dương lịch cố định)</Checkbox></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

/* ---------------- Ngưỡng cảnh báo (TN13) ---------------- */
export function Thresholds() {
  const act = useAction();
  const [users] = useGet('admin/users');
  const [form] = Form.useForm();
  const t = CFG.thr;
  const save = () => form.validateFields().then(v => act(() => put('admin/settings/thr', { ...v, remind: v.remind.format('HH:mm') }), 'Đã lưu ngưỡng; các màn dùng ngay ngưỡng mới'));
  const pctIn = <InputNumber min={0} max={50} step={0.5} style={{ width: '100%' }} suffix="%" />;
  return (
    <>
      <PageHead title="Ngưỡng cảnh báo và kênh nhận" tn="TN13" desc="Đổi ở đây là các màn và bot dùng ngay, không cần sửa mã. Mọi lần đổi được ghi vào nhật ký thao tác."
        extra={[<Button key="r" onClick={() => form.resetFields()}>Hoàn tác</Button>, <Button key="s" type="primary" onClick={save}>Lưu thay đổi</Button>]} />
      <Form form={form} layout="vertical" initialValues={{ ...t, remind: hmT(t.remind) }}>
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <Card title="Lệch so với kế hoạch">
              <Flex gap={12}>
                <Form.Item name="planWarn" label="Mức cần theo dõi" style={{ flex: 1 }}>{pctIn}</Form.Item>
                <Form.Item name="planBad" label="Mức cần giải trình" style={{ flex: 1 }}>{pctIn}</Form.Item>
              </Flex>
            </Card>
            <Card title="Biến động và độ chính xác" style={{ marginTop: 16 }}>
              <Flex gap={12} wrap>
                <Form.Item name="day" label="Biến động một ngày" style={{ flex: 1, minWidth: 150 }}>{pctIn}</Form.Item>
                <Form.Item name="mape" label="MAPE dự báo tối đa" style={{ flex: 1, minWidth: 150 }}><InputNumber min={0} max={100} step={0.5} style={{ width: '100%' }} suffix="%" /></Form.Item>
                <Form.Item name="match" label="Sai số coi là khớp" style={{ flex: 1, minWidth: 150 }}><InputNumber min={0} max={10} step={0.01} style={{ width: '100%' }} suffix="%" /></Form.Item>
              </Flex>
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="Nhắc nhập tay">
              <Form.Item name="remind" label="Giờ nhắc nhập giá tự do (giờ nước sở tại)" extra="Số lần thử lại khi bot lỗi đặt riêng cho từng nguồn ở Nguồn và bot."><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item>
            </Card>
            <Card title="Kênh và người nhận" style={{ marginTop: 16 }}>
              <Form.Item name="ch" label="Kênh gửi" extra="Email và SMS cần đăng ký dịch vụ gửi; hiện chỉ báo trong ứng dụng.">
                <Checkbox.Group options={[{ value: 'app', label: 'Trong ứng dụng' }, { value: 'email', label: 'Email', disabled: true }, { value: 'sms', label: 'SMS', disabled: true }]} />
              </Form.Item>
              <Form.Item name="to" label="Người nhận cảnh báo"><Select mode="multiple" loading={!users} options={(users || []).filter(u => u.active).map(u => ({ value: u.id, label: `${u.name} · ${RN[u.role]}` }))} /></Form.Item>
            </Card>
          </Col>
        </Row>
      </Form>
    </>
  );
}

/* ---------------- Tham số hệ thống ---------------- */
// Một chỗ duy nhất cho mốc thời gian, giờ chốt, chu kỳ bot và tham số dự báo. Lưu vào CSDL, có nhật ký.
export function Params() {
  const act = useAction();
  const [form] = Form.useForm();
  const p = CFG.raw;
  const init = {
    ...p, sessions: p.sessions.map(hmT), p2pSnapshot: hmT(p.p2pSnapshot), parallelFrom: p.parallelFrom ? dayjs(p.parallelFrom) : null,
    forecast: { ...p.forecast, usI: +(p.forecast.usI * 100).toFixed(3), usPi: +(p.forecast.usPi * 100).toFixed(3) },
  };
  const save = () => form.validateFields().then(v => act(() => put('admin/settings/params', {
    ...v, sessions: v.sessions.filter(Boolean).map(t => t.format('HH:mm')), p2pSnapshot: v.p2pSnapshot.format('HH:mm'), parallelFrom: v.parallelFrom ? v.parallelFrom.format('YYYY-MM-DD') : null,
    forecast: { ...v.forecast, usI: v.forecast.usI / 100, usPi: v.forecast.usPi / 100 },
  }), 'Đã lưu tham số, mọi màn tính lại theo tham số mới'));
  const Y0 = TODAY.getFullYear();
  const num = (name, label, min, max, suffix, extra) => <Form.Item name={name} label={label} extra={extra} rules={[{ required: true }]}><InputNumber min={min} max={max} style={{ width: '100%' }} suffix={suffix} /></Form.Item>;
  return (
    <>
      <PageHead title="Tham số hệ thống" desc="Mọi mốc thời gian, giờ chốt, chu kỳ bot và tham số dự báo nằm ở một chỗ này. Các màn tự tính theo ngày dữ liệu; sang tháng, quý, năm mới không phải sửa mã."
        extra={[<Button key="r" onClick={() => form.resetFields()}>Hoàn tác</Button>, <Button key="s" type="primary" onClick={save}>Lưu và áp dụng</Button>]} />
      <Form form={form} layout="vertical" initialValues={init}>
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <Card title="Ngày dữ liệu">
              <Descriptions size="small" column={1} bordered items={[
                { label: 'Ngày dữ liệu', children: `${dmy(TODAY)} (ngày làm việc gần nhất theo giờ Việt Nam)` },
                { label: 'Tháng, quý hiện tại', children: `Tháng ${TODAY.getMonth() + 1} · quý ${QN[Math.floor(TODAY.getMonth() / 3)]}` },
                { label: 'Dữ liệu từ', children: dmy(START) },
                { label: 'Bot bắt đầu tự động', children: AUTO_FROM_S },
              ]} />
              <div style={{ marginTop: 16 }}>{num('historyYears', 'Số năm dữ liệu lịch sử tải lên màn hình', 1, 30, 'năm')}</div>
              <div>{num('bootYears', 'Số năm gần nhất tải ngay khi mở (phần cũ hơn tải khi mở Biểu đồ, Báo cáo, Dự báo)', 1, 30, 'năm')}</div>
              <Form.Item name="parallelFrom" label="Ngày bắt đầu chạy song song (ĐX2)" extra="Để trống khi chưa chạy song song."><DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear /></Form.Item>
            </Card>
            <Card title="Bảng điện" style={{ marginTop: 16 }}>
              <Form.List name="sessions">
                {(fields, { add, remove }) => (
                  <>
                    {fields.map(({ key, ...f }, i) => (
                      <Flex key={key} gap={8} align="end">
                        <Form.Item {...f} label={i === 0 ? 'Giờ chốt phiên (giờ nước sở tại)' : ''} style={{ flex: 1 }} rules={[{ required: true, message: 'Chọn giờ' }]}><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item>
                        <Button icon={<MinusOutlined />} aria-label="Bỏ phiên" disabled={fields.length <= 1} onClick={() => remove(f.name)} style={{ marginBottom: 24 }} />
                      </Flex>
                    ))}
                    <Button icon={<PlusOutlined />} disabled={fields.length >= 4} onClick={() => add(hmT('14:00'))}>Thêm phiên</Button>
                  </>
                )}
              </Form.List>
              <Form.Item name="p2pSnapshot" label="Giờ chụp giá tự do cuối ngày" style={{ marginTop: 16 }}><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item>
              {num('liveRefreshMinutes', 'Bảng điện tự đọc lại sau', 1, 120, 'phút', 'Ô nào có số mới sẽ nhấp nháy đỏ (tăng) hoặc xanh (giảm)')}
            </Card>
            <Card title="Bot thu thập" style={{ marginTop: 16 }}>
              <Flex gap={12} wrap>
                <div style={{ flex: 1, minWidth: 160 }}>{num(['bot', 'tickMinutes'], 'Chu kỳ kiểm tra nguồn', 5, 120, 'phút')}</div>
                <div style={{ flex: 1, minWidth: 160 }}>{num(['bot', 'lastSessionGraceMinutes'], 'Đọc thêm sau phiên cuối', 0, 600, 'phút', 'Nguồn trong ngày và giá tự do')}</div>
                <div style={{ flex: 1, minWidth: 160 }}>{num(['bot', 'keepResultDays'], 'Giữ nhật ký bot', 7, 3650, 'ngày')}</div>
              </Flex>
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="Dự báo">
              {num(['forecast', 'yearsAhead'], 'Số năm dự báo sau năm nay', 1, 10, 'năm', `Mốc xa nhất: cuối năm ${Y0 + CFG.forecast.yearsAhead}.`)}
              <Form.Item name={['forecast', 'chartYearsDefault']} label="Biểu đồ dự báo mặc định vẽ đến" extra="0 là cuối năm nay, 1 là cuối năm sau…"><InputNumber min={0} max={10} style={{ width: '100%' }} prefix="cuối năm +" /></Form.Item>
              <Flex gap={12} wrap>
                <div style={{ flex: 1, minWidth: 160 }}>{num(['forecast', 'freeAfterMonths'], 'Dự báo giá tự do khi đã thu đủ', 1, 24, 'tháng')}</div>
                <div style={{ flex: 1, minWidth: 160 }}>{num(['forecast', 'minPoints'], 'Số phiên tối thiểu để dự báo', 20, 2000, 'phiên')}</div>
              </Flex>
              <Flex gap={12} wrap>
                <Form.Item name={['forecast', 'usI']} label="Lãi suất USD dùng cho mô hình" style={{ flex: 1, minWidth: 160 }}><InputNumber min={-5} max={50} step={0.25} style={{ width: '100%' }} suffix="%/năm" /></Form.Item>
                <Form.Item name={['forecast', 'usPi']} label="Lạm phát USD" style={{ flex: 1, minWidth: 160 }}><InputNumber min={-5} max={50} step={0.1} style={{ width: '100%' }} suffix="%/năm" /></Form.Item>
              </Flex>
              <Typography.Text type="secondary">Kế hoạch dự báo tự chốt đầu mỗi tháng; chuyên viên chốt thêm ở So sánh kế hoạch.</Typography.Text>
            </Card>
            <Card title="Tin tức" style={{ marginTop: 16 }}>
              <Flex gap={12} wrap>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['news', 'lookbackHours'], 'Hiện tin trong', 6, 720, 'giờ gần nhất')}</div>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['news', 'refreshMinutes'], 'Trang tin tự đọc lại sau', 5, 240, 'phút')}</div>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['news', 'botMinutes'], 'Bot tin tức chạy mỗi', 10, 720, 'phút')}</div>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['news', 'overviewItems'], 'Số tin ở Tổng quan', 1, 20, 'tin')}</div>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['news', 'keepDays'], 'Giữ tin trong', 7, 3650, 'ngày')}</div>
              </Flex>
            </Card>
            <Card title="Đăng nhập" style={{ marginTop: 16 }}>
              <Flex gap={12} wrap>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['auth', 'sessionHours'], 'Phiên đăng nhập hết hạn sau', 1, 72, 'giờ')}</div>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['auth', 'maxFailed'], 'Khoá sau số lần sai', 3, 20, 'lần')}</div>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['auth', 'lockMinutes'], 'Thời gian khoá', 1, 1440, 'phút')}</div>
                <div style={{ flex: 1, minWidth: 150 }}>{num(['auth', 'minPasswordLength'], 'Mật khẩu tối thiểu', 8, 64, 'ký tự')}</div>
              </Flex>
            </Card>
            <Card title="Tham số khác đặt ở đúng màn của nó" style={{ marginTop: 16 }}>
              <Flex vertical gap={6}>
                <a onClick={() => go('qt-nguong')}>Ngưỡng cảnh báo, giờ nhắc nhập tay ›</a>
                <a onClick={() => go('qt-lich')}>Ngày nghỉ lễ (lặp lại hằng năm) và lịch chạy bot ›</a>
                <a onClick={() => go('qt-nguon')}>Nguồn, giờ công bố, số lần thử lại ›</a>
              </Flex>
            </Card>
          </Col>
        </Row>
      </Form>
    </>
  );
}

/* ---------------- Người dùng và quyền (TN15) ---------------- */
const MATRIX = [
  ['Xem tổng quan, bảng điện, biểu đồ, so sánh', 1, 1, 1],
  ['Xuất Excel, PDF', 1, 1, 1],
  ['Nhập tay, sửa số liệu, đóng cảnh báo', 0, 1, 0],
  ['Tạo và ban hành phiên bản kế hoạch', 0, 1, 0],
  ['Chạy và chốt dự báo', 0, 1, 0],
  ['Cấu hình nguồn, lịch chạy, ngưỡng, tham số', 0, 0, 1],
  ['Quản lý người dùng và phân quyền', 0, 0, 1],
  ['Xem nhật ký thao tác, nạp dữ liệu lịch sử', 0, 0, 1],
];
export function Users() {
  const act = useAction();
  const { me } = useStore();
  const { modal } = AntApp.useApp();
  const [list, reload, err] = useGet('admin/users');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const showPw = (name, pw) => modal.success({ title: 'Mật khẩu tạm của ' + name, width: 460,
    content: <><Typography.Paragraph>Gửi mật khẩu này cho người dùng qua kênh an toàn. Họ phải đổi mật khẩu ở lần đăng nhập đầu. Mật khẩu chỉ hiện một lần.</Typography.Paragraph><Typography.Text code copyable style={{ fontSize: 16 }}>{pw}</Typography.Text></> });
  const add = () => form.validateFields().then(async v => {
    const r = await act(() => post('admin/users', v), 'Đã thêm người dùng', { refresh: false });
    setOpen(false); form.resetFields(); reload(); showPw(v.name, r.tempPassword);
  });
  const upd = (u, body, ok) => act(() => put('admin/users/' + u.id, body), ok, { refresh: false }).then(reload, reload);
  const reset = u => modal.confirm({ title: `Đặt lại mật khẩu cho ${u.name}?`, content: 'Mật khẩu cũ hết hiệu lực và mọi phiên đăng nhập của người này bị đăng xuất.', okText: 'Đặt lại', cancelText: 'Huỷ',
    onOk: async () => { const r = await act(() => post(`admin/users/${u.id}/reset`), null, { refresh: false }); reload(); showPw(u.name, r.tempPassword); } });
  return (
    <>
      <PageHead title="Người dùng và phân quyền" tn="TN15" desc="Ba vai trò; Quản trị không sửa được số liệu nghiệp vụ để tách quyền. Máy chủ kiểm tra quyền trên từng thao tác."
        extra={[<Button key="a" type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Thêm người dùng</Button>]} />
      <ErrBox err={err} />
      <Card title="Người dùng" style={{ marginBottom: 16 }}>
        <Table size="middle" rowKey="id" loading={!list} pagination={false} dataSource={list || []} scroll={{ x: 900 }} columns={[
          { title: 'Họ tên', dataIndex: 'name', render: (v, r) => <div><b>{v}</b>{r.id === me.id && <Tag style={{ marginLeft: 6 }}>Bạn</Tag>}<div style={{ fontSize: 12, opacity: .65 }}>{r.email}</div></div> },
          { title: 'Đơn vị', dataIndex: 'unit' },
          { title: 'Vai trò', dataIndex: 'role', render: (v, r) => <Select size="small" value={v} style={{ width: 190 }} options={Object.entries(RN).map(([value, label]) => ({ value, label }))} onChange={x => upd(r, { role: x }, `Đã đổi vai trò ${r.name}`)} /> },
          { title: 'Đăng nhập gần nhất', dataIndex: 'last_login', render: (v, r) => <>{v ? vnTime(v) : 'Chưa đăng nhập'}{r.must_change && <div><Tag color="warning">Chờ đổi mật khẩu</Tag></div>}{r.locked && <div><Tag color="error">Đang bị khoá</Tag></div>}</> },
          { title: 'Hoạt động', dataIndex: 'active', render: (v, r) => <Switch size="small" checked={v} onChange={c => upd(r, { active: c }, c ? 'Đã mở tài khoản' : 'Đã khoá tài khoản')} /> },
          { title: '', key: 'a', render: (_, r) => <Flex gap={6}>
            <Tooltip title="Đặt lại mật khẩu"><Button size="small" icon={<KeyOutlined />} onClick={() => reset(r)} aria-label="Đặt lại mật khẩu" /></Tooltip>
            {r.locked && <Tooltip title="Mở khoá đăng nhập"><Button size="small" icon={<UnlockOutlined />} onClick={() => upd(r, { unlock: true }, 'Đã mở khoá')} aria-label="Mở khoá" /></Tooltip>}
          </Flex> },
        ]} />
      </Card>
      <Card title="Ma trận quyền">
        <Table size="small" pagination={false} rowKey={r => r[0]} dataSource={MATRIX} columns={[
          { title: 'Chức năng', dataIndex: 0 },
          ...['viewer', 'cv', 'admin'].map((k, j) => ({ title: RN[k], dataIndex: j + 1, align: 'center', render: v => (v ? <CheckOutlined style={{ color: '#389e0d' }} /> : <MinusOutlined style={{ opacity: .35 }} />) })),
        ]} />
      </Card>
      <Modal open={open} onCancel={() => setOpen(false)} onOk={add} okText="Thêm" cancelText="Huỷ" title="Thêm người dùng" destroyOnHidden>
        <Form form={form} layout="vertical" initialValues={{ role: 'viewer' }}>
          <Form.Item name="name" label="Họ tên" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="email" label="Email công ty" rules={[{ required: true, type: 'email' }]}><Input /></Form.Item>
          <Form.Item name="unit" label="Đơn vị" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="role" label="Vai trò"><Select options={Object.entries(RN).map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Typography.Text type="secondary">Hệ thống tạo mật khẩu tạm, hiện một lần sau khi thêm.</Typography.Text>
        </Form>
      </Modal>
    </>
  );
}

/* ---------------- Nhật ký thao tác (TN15.3, QT08) ---------------- */
export function Audit() {
  const act = useAction();
  const [f, setF] = useState({ page: 1, size: 20 });
  const qs = o => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  const [d, , err] = useGet('admin/audit?' + qs(f));
  const set = o => setF(x => ({ ...x, ...o, page: o.page || 1 }));
  const exp = () => act(async () => {
    const { page, size, ...flt } = f;
    const r = await get('admin/audit/export?' + qs(flt));
    const rows = [['Thời điểm (giờ VN)', 'Người', 'Loại', 'Nội dung', 'IP'].map(v => ({ v, s: 'b' })), ...r.rows.map(x => [vnTime(x.at), x.user_name, x.type, x.action, x.ip || ''])];
    download(makeXlsx([{ name: 'Nhật ký thao tác', rows, widths: [18, 24, 14, 80, 16] }]), `nhat-ky-thao-tac-${ymd(new Date())}.xlsx`);
    return r.rows.length;
  }, n => `Đã xuất ${n} dòng`, { refresh: false });
  return (
    <>
      <PageHead title="Nhật ký thao tác" tn="TN15.3 · QT08" desc="Ghi lại mọi lần đăng nhập, sửa số, đổi cấu hình và xuất file. Cơ sở dữ liệu chặn mọi lệnh sửa hay xoá nhật ký."
        extra={[<Button key="x" icon={<DownloadOutlined />} onClick={exp}>Xuất Excel</Button>]} />
      <ErrBox err={err} />
      <Card>
        <Flex gap={12} wrap style={{ marginBottom: 16 }}>
          <Select allowClear placeholder="Loại thao tác" value={f.type} onChange={v => set({ type: v })} style={{ width: 180 }} options={Object.keys(TYPE).map(v => ({ value: v, label: v }))} />
          <Select allowClear placeholder="Người thao tác" value={f.user} onChange={v => set({ user: v })} style={{ width: 200 }} options={(d?.users || []).map(v => ({ value: v, label: v }))} />
          <DatePicker.RangePicker format="DD/MM/YYYY" onChange={v => set({ from: v?.[0]?.format('YYYY-MM-DD'), to: v?.[1]?.format('YYYY-MM-DD') })} />
          <Input.Search allowClear placeholder="Tìm trong nội dung" onSearch={v => set({ q: v })} style={{ width: 260 }} />
        </Flex>
        <Table size="middle" rowKey="id" loading={!d} dataSource={d?.rows || []}
          pagination={{ current: f.page, pageSize: f.size, total: d?.total || 0, showSizeChanger: true, onChange: (page, size) => setF(x => ({ ...x, page, size })) }}
          expandable={{ rowExpandable: r => r.detail && Object.keys(r.detail).length > 0, expandedRowRender: r => <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(r.detail, null, 2)}</pre> }}
          columns={[
            { title: 'Thời điểm', dataIndex: 'at', width: 150, render: vnTime },
            { title: 'Người', dataIndex: 'user_name', width: 170 },
            { title: 'Loại', dataIndex: 'type', width: 130, render: v => <Tag color={TYPE[v]}>{v}</Tag> },
            { title: 'Nội dung', dataIndex: 'action' },
            { title: 'IP', dataIndex: 'ip', width: 120, render: v => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{v || '–'}</Typography.Text> },
          ]} />
      </Card>
    </>
  );
}

/* ---------------- Dữ liệu lịch sử (TN04) ---------------- */
const TPL_HEAD = ['Mã thị trường', 'Loại (niêm yết / tự do)', 'Ngày (YYYY-MM-DD)', 'Mua', 'Bán', 'Trung bình (nếu không có mua, bán)'];
export function History() {
  const act = useAction();
  const { modal, message } = AntApp.useApp();
  const [d, reload, err] = useGet('admin/history');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  const tpl = () => download(makeXlsx([
    { name: 'Dữ liệu', rows: [TPL_HEAD.map(v => ({ v, s: 'b' })), ['vn', 'niêm yết', ymd(TODAY), 25000, 25300, ''], ['la', 'tự do', ymd(TODAY), '', '', 22000]], widths: [14, 22, 18, 12, 12, 30] },
    { name: 'Mã thị trường', rows: [['Mã', 'Thị trường', 'Có giá tự do'].map(v => ({ v, s: 'b' })), ...M.map(m => [m.id, m.name, m.fr ? 'Có' : 'Không'])], widths: [8, 20, 14] },
  ]), 'mau-nap-du-lieu-lich-su.xlsx');
  const send = async (file, rows, skipErrors) => {
    const r = await post('admin/history/import', { file: file.name, rows, skipErrors }).catch(e => { if (e.status === 422) return { invalid: e.body }; throw e; });
    if (r.invalid) {
      const b = r.invalid;
      modal.confirm({ width: 620, title: b.error, okText: b.okRows ? `Bỏ qua dòng lỗi, nạp ${b.okRows} dòng` : 'Đóng', cancelText: 'Huỷ', okButtonProps: { disabled: !b.okRows },
        content: <Table size="small" rowKey="line" pagination={{ pageSize: 8 }} dataSource={b.errors} columns={[{ title: 'Dòng', dataIndex: 'line', width: 70 }, { title: 'Lỗi', dataIndex: 'error' }]} />,
        onOk: () => b.okRows && act(() => send(file, rows, true), null) });
      return null;
    }
    message.success(`Đã nạp ${r.ok}/${r.total} dòng`);
    reload();
    return r;
  };
  const onFile = async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const all = await readSheet(file);
      const body = all.slice(1).map(r => [String(r[0] ?? '').trim().toLowerCase(), /t[ựu]\s*do|free/i.test(String(r[1] ?? '')) ? 'free' : 'listed', toYmd(r[2]), r[3] === '' ? null : Number(r[3]), r[4] === '' ? null : Number(r[4]), r[5] === '' || r[5] == null ? null : Number(r[5])]);
      await act(() => send(file, body, false), null);
    } catch (x) { if (!x.status) message.error('Không đọc được file: ' + x.message); }
    finally { setBusy(false); }
  };
  const sample = () => modal.confirm({ title: 'Nạp dữ liệu mẫu?', content: 'Chỉ dùng cho môi trường thử (dev, UAT). Dữ liệu mẫu ghi nguồn "Dữ liệu mẫu" và không ghi đè số bot hoặc chuyên viên đã nhập.', okText: 'Nạp', cancelText: 'Huỷ',
    onOk: () => act(() => post('admin/history/sample'), r => `Đã nạp ${fmt(r.rates)} dòng tỷ giá mẫu`).then(reload) });
  const cov = d?.coverage || [];
  const tot = cov.reduce((a, r) => a + r.n, 0), miss = cov.reduce((a, r) => a + (r.miss365 || 0), 0);
  const d0 = cov.map(r => r.d0).filter(Boolean).sort()[0], d1 = cov.map(r => r.d1).filter(Boolean).sort().pop();
  return (
    <>
      <PageHead title="Dữ liệu lịch sử" tn="TN04" desc="Nạp dữ liệu lịch sử từ file Excel hoặc CSV một lần trước go-live; sau đó bot bổ sung hằng ngày. Hệ thống kiểm tra từng dòng, báo dòng lỗi rồi mới nạp."
        extra={[
          d?.sampleAllowed && <Button key="s" onClick={sample}>Nạp dữ liệu mẫu</Button>,
          <Button key="t" icon={<DownloadOutlined />} onClick={tpl}>Tải file mẫu</Button>,
          <Button key="u" type="primary" icon={<UploadOutlined />} loading={busy} onClick={() => fileRef.current?.click()}>Nạp file Excel/CSV</Button>,
        ].filter(Boolean)} />
      <input ref={fileRef} type="file" accept=".xlsx,.csv" style={{ display: 'none' }} onChange={onFile} />
      <ErrBox err={err} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card><Statistic title="Số bản ghi" value={d ? fmt(tot) : '–'} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Từ ngày" value={dmyS(d0)} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Đến ngày" value={dmyS(d1)} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Ngày làm việc còn thiếu (365 ngày)" value={d ? miss : '–'} styles={{ content: { color: miss ? '#cf1322' : undefined } }} /></Card></Col>
      </Row>
      <Card title="Độ phủ theo thị trường" style={{ marginBottom: 16 }}>
        <Table size="small" pagination={false} loading={!d} rowKey={r => r.market_id + r.kind} dataSource={cov} scroll={{ x: 760 }} columns={[
          { title: 'Thị trường', dataIndex: 'market_id', render: (v, r) => <span><b>{MP[v]?.name || v}</b> · {KIND[r.kind].toLowerCase()}</span> },
          { title: 'Từ ngày', dataIndex: 'd0', render: dmyS }, { title: 'Đến ngày', dataIndex: 'd1', render: dmyS },
          { title: 'Số ngày', dataIndex: 'n', align: 'right', render: v => fmt(v) },
          { title: 'Lịch sử / tự động / nhập tay', key: 'f', render: (_, r) => `${fmt(r.hist)} / ${fmt(r.auto)} / ${fmt(r.manual)}` },
          { title: 'Thiếu (365 ngày)', dataIndex: 'miss365', render: v => (v == null ? <Tag>Chưa có số</Tag> : v ? <Tag color="error">{v} ngày</Tag> : <Tag color="success">Đủ</Tag>) },
        ]} />
      </Card>
      <Card title="Các lần nạp dữ liệu">
        {d?.imports?.length ? <Timeline items={d.imports.map(x => ({ color: x.ok === x.rows ? 'green' : 'orange', title: vnTime(x.at), content: `${x.user_name} nạp ${x.file || 'file'}: ${fmt(x.ok)}/${fmt(x.rows)} dòng${x.note ? ' · ' + x.note : ''}` }))} />
          : <Empty description="Chưa nạp lần nào" />}
      </Card>
    </>
  );
}
