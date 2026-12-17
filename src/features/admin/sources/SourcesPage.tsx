import React, { useState } from 'react';
import type { TableColumnsType } from 'antd';
import type { Dayjs } from 'dayjs';
import { Card, Flex, Tag, Button, Drawer, Form, Input, InputNumber, Select, Switch, Tabs, TimePicker, Typography, Tooltip, App as AntApp } from 'antd';
import { SettingOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { vnTime } from '../../../core/config.ts';
import { fmt } from '../../../core/store/data.ts';
import { PageHead, useStore, go, useAction, RTable } from '../../../core/ui/kit.tsx';
import { post, put } from '../../../core/api/client.ts';

import { BST, ErrBox, KIND, LVL, dmyS, hmT, useGet } from '../shared.tsx';
import { RateBotResults } from './RateBotResults.tsx';
import { NewsBot } from './NewsBotPanel.tsx';
import type { BotResultRow, BotStatus, SourceRow } from '../../../../shared/contracts/admin.ts';
import { cleanOpts, optsOf } from '../../../../shared/contracts/readers.ts';

/* ---------------- Nguồn và bot (TN14.1, ĐX5, ĐX6) ---------------- */
export function Sources() {
  const { param } = useStore();
  const tab = ['kiem-tra', 'tin-tuc'].includes(param as string) ? param as string : 'cau-hinh';
  const act = useAction();
  const [list, reload, err] = useGet<SourceRow[]>('admin/sources');
  const [readers] = useGet<{ id: string; name: string; method: string; host: string; anyCurrency: boolean }[]>('admin/readers');
  const [ed, setEd] = useState<SourceRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form] = Form.useForm();
  const reader = Form.useWatch('reader', form) as string | undefined;
  const open = (r: SourceRow) => { setEd(r); form.resetFields(); form.setFieldsValue({ ...r, run_at: hmT(r.run_at), run_at2: hmT(r.run_at2), deadline: hmT(r.deadline || '17:30'), opts: cleanOpts(r.reader, r.opts) }); };
  const save = () => form.validateFields().then(async (v: Record<string, unknown> & { run_at: Dayjs; run_at2?: Dayjs | null; deadline?: Dayjs | null }) => {
    await act(() => put('admin/sources/' + ed!.id, { ...v, run_at: v.run_at.format('HH:mm'), run_at2: v.run_at2 ? v.run_at2.format('HH:mm') : null, deadline: v.deadline ? v.deadline.format('HH:mm') : undefined }), 'Đã lưu cấu hình, áp dụng từ lượt chạy kế tiếp');
    setEd(null);
  });
  const toggle = (r: SourceRow, on: boolean) => act(() => put('admin/sources/' + r.id, { enabled: on }), on ? 'Đã bật nguồn' : 'Đã tắt nguồn');
  const runNow = async (r: SourceRow): Promise<BotResultRow | undefined> => {
    setBusy(r.id);
    try {
      const x = await act(() => post<{ results?: BotResultRow[] }>('admin/bot/run', { sourceId: r.id }), null);
      return x.results?.[0];
    } finally { setBusy(null); }
  };
  const cols: TableColumnsType<SourceRow> = [
    { title: 'Thị trường', dataIndex: 'market_name', render: (v, r) => <div><b>{v}</b><div style={{ fontSize: 12, opacity: .65 }}>{KIND[r.kind]}</div></div>, fixed: 'left' as const, width: 130 },
    { title: 'Nguồn', dataIndex: 'name', render: (v, r) => <div>{v}<div style={{ fontSize: 12, opacity: .65, wordBreak: 'break-all' }}>{r.url}</div></div> },
    { title: 'Mức tự động', dataIndex: 'lvl', render: v => <Tag color={LVL[v]}>{v}</Tag>, filters: Object.keys(LVL).map(k => ({ text: k, value: k })), onFilter: (v, r) => r.lvl === v },
    { title: 'Giờ chạy', key: 'run', render: (_, r) => <div className="num">{r.run_at}{r.run_at2 ? ' và ' + r.run_at2 : ''} <span style={{ opacity: .65 }}>({r.tz})</span></div> },
    { title: 'Thử lại', key: 'retry', render: (_, r) => `${r.retry} lần, cách ${r.gap} phút` },
    { title: 'Bật', dataIndex: 'enabled', render: (v, r) => <Switch size="small" checked={v} onChange={c => toggle(r, c)} /> },
    { title: '', key: 'a', fixed: 'right' as const, width: 200, render: (_, r) => <Flex gap={6}><Button size="small" icon={<SettingOutlined />} onClick={() => open(r)}>Cấu hình</Button><RunBtn r={r} busy={busy} run={runNow} /></Flex> },
  ];
  return (
    <>
      <PageHead title="Nguồn và bot" tn="TN14.1 · ĐX5 · ĐX6" desc="Mỗi nguồn có cấu hình riêng: địa chỉ, cách đọc số, mức tự động, giờ chạy, số lần thử lại và phương án dự phòng. Đổi cấu hình có ghi nhật ký." />
      <ErrBox err={err} />
      <Tabs activeKey={tab} onChange={k => go(k === 'cau-hinh' ? 'qt-nguon' : 'qt-nguon/' + k)} items={[
        { key: 'cau-hinh', label: 'Cấu hình nguồn', children: <Card><RTable size="middle" rowKey="id" loading={!list} columns={cols} dataSource={list || []} pagination={false} scroll={{ x: 1150 }} /></Card> },
        { key: 'kiem-tra', label: 'Kết quả bot tỷ giá', children: <RateBotResults /> },
        { key: 'tin-tuc', label: 'Bot tin tức', children: <NewsBot /> },
      ]} />
      <Drawer open={!!ed} onClose={() => setEd(null)} size={560} title={ed ? `Cấu hình nguồn · ${ed.market_name} · ${KIND[ed.kind].toLowerCase()}` : ''}
        extra={<Button type="primary" onClick={save}>Lưu</Button>}>
        {ed && <Tabs items={[
          { key: 'c', label: 'Cấu hình', children: (
            <Form form={form} layout="vertical">
              <Form.Item name="name" label="Tên nguồn" rules={[{ required: true }]}><Input /></Form.Item>
              <Form.Item name="reader" label="Bot lấy số" tooltip="Chọn bộ đọc có sẵn; trang mới chưa có bộ đọc thì đội phát triển bổ sung trong mã nguồn. Giá tự do đọc được từ Binance P2P cho mọi đồng tiền"
                extra={reader && reader !== ed.reader ? 'Đổi bot thì tham số bộ đọc về mặc định; bấm Lưu rồi mở lại để chỉnh tham số.' : undefined}>
                <Select options={(readers || []).filter(r => r.id === 'manual' || r.anyCurrency || ed.kind === 'listed').map(r => ({ value: r.id, label: r.id === 'manual' ? 'Nhập tay (không có bot)' : `${r.name} · ${r.method}${r.host ? ' · ' + r.host : ''}` }))} />
              </Form.Item>
              <Form.Item label="Địa chỉ trang hoặc API" extra="Địa chỉ đi theo bộ đọc đã chọn."><Input value={ed.url} disabled /></Form.Item>
              <Form.Item name="lvl" label="Mức tự động (ĐX6)" extra="API ổn định nhất; đọc trang web cần sửa khi trang đổi giao diện; nhập tay khi chưa có nguồn máy đọc được."><Select options={Object.keys(LVL).map(v => ({ value: v, label: v }))} /></Form.Item>
              <Form.Item name="rule" label="Quy tắc lấy số (ĐX5)"><Input.TextArea rows={2} /></Form.Item>
              <Flex gap={12}>
                <Form.Item name="run_at" label={`Giờ chạy lần 1 (giờ ${ed.tz})`} tooltip="Ngay sau giờ nguồn công bố số; chưa đọc được thì thử lại theo cấu hình" rules={[{ required: true }]} style={{ flex: 1 }}><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item>
                <Form.Item name="run_at2" label="Giờ chạy lần 2" tooltip="Đọc lại một lần để lấy số cập nhật; không đọc lại số đã nhập tay. Để trống nếu không cần" style={{ flex: 1 }}><TimePicker format="HH:mm" allowClear style={{ width: '100%' }} /></Form.Item>
                <Form.Item name="lag" label="Lệch ngày" tooltip="Số công bố ngày n+1 dùng cho ngày n" style={{ flex: 1 }}><InputNumber min={0} max={3} style={{ width: '100%' }} suffix="ngày" /></Form.Item>
              </Flex>
              <Flex gap={12}>
                <Form.Item name="retry" label="Số lần thử lại" style={{ flex: 1 }}><InputNumber min={0} max={10} style={{ width: '100%' }} /></Form.Item>
                <Form.Item name="gap" label="Cách nhau" style={{ flex: 1 }}><InputNumber min={1} max={120} style={{ width: '100%' }} suffix="phút" /></Form.Item>
              </Flex>
              <Form.Item name="deadline" label={`Hạn nhập bù (giờ ${ed.tz})`} tooltip="Ngày làm việc quá giờ này vẫn chưa có số thì hệ thống giữ số ngày trước để không trống dữ liệu; bot hoặc chuyên viên nhập số thật sau đó sẽ thay"><TimePicker format="HH:mm" style={{ width: 160 }} /></Form.Item>
              {(reader || ed.reader) === ed.reader && optsOf(ed.reader).length > 0 && <Typography.Text strong style={{ display: 'block', margin: '4px 0 8px' }}>Tham số bộ đọc</Typography.Text>}
              {(reader || ed.reader) === ed.reader && optsOf(ed.reader).map(o => (
                <Form.Item key={o.key} name={['opts', o.key]} label={o.label} tooltip={o.help}>
                  {o.type === 'select' ? <Select options={o.options!.map(v => ({ value: v, label: v }))} style={{ width: 200 }} />
                    : o.type === 'number' ? <InputNumber min={o.min} max={o.max} step={o.step} suffix={o.suffix} style={{ width: 200 }} />
                      : <Input allowClear placeholder="Để trống là mặc định" style={{ width: 260 }} />}
                </Form.Item>
              ))}
              <Form.Item name="fallback" label="Khi lỗi hết số lần thử"><Select options={['Nhập tay', 'Giữ số ngày trước và cảnh báo', 'Lấy nguồn dự phòng'].map(v => ({ value: v, label: v }))} /></Form.Item>
              <Form.Item name="enabled" label="Đang bật" valuePropName="checked"><Switch /></Form.Item>
            </Form>) },
          { key: 'l', label: 'Nhật ký chạy', children: <SourceLog id={ed.id} /> },
        ]} />}
      </Drawer>
    </>
  );
}
function RunBtn({ r, busy, run }: { r: SourceRow; busy: string | null; run: (r: SourceRow) => Promise<BotResultRow | undefined> }) {
  const { message } = AntApp.useApp();
  if (r.reader === 'manual') return <Tooltip title="Nguồn nhập tay, không có bot"><Button size="small" disabled icon={<PlayCircleOutlined />}>Chạy ngay</Button></Tooltip>;
  return <Button size="small" icon={<PlayCircleOutlined />} loading={busy === r.id} disabled={!r.enabled}
    onClick={async () => { const x = await run(r).catch(() => null); if (x) (x.status === 'ok' ? message.success : message.warning)(`${r.market_name}: ${BST[x.status]?.[1] || x.status}${x.reason ? ' – ' + x.reason : ''}`); }}>Chạy ngay</Button>;
}
function SourceLog({ id }: { id: string }) {
  const [rows] = useGet<BotResultRow[]>('admin/bot/results?days=7&source=' + encodeURIComponent(id));
  return <RTable size="small" rowKey="id" loading={!rows} dataSource={rows || []} pagination={{ pageSize: 15, showSizeChanger: false }} columns={[
    { title: 'Thời điểm', dataIndex: 'at', render: vnTime, width: 140 },
    { title: 'Kết quả', dataIndex: 'status', render: (v: BotStatus) => <Tag color={BST[v]?.[0]}>{BST[v]?.[1] || v}</Tag> },
    { title: 'Ngày số', dataIndex: 'src_date', render: dmyS },
    { title: 'Chi tiết', key: 'd', render: (_: unknown, r: BotResultRow) => <Typography.Text style={{ fontSize: 12 }}>{r.reason || r.note || (r.buy != null ? `Mua ${fmt(+r.buy, 2)} · Bán ${fmt(+(r.sell as number), 2)}` : '–')}{r.http ? ` (HTTP ${r.http})` : ''}{r.ms ? ` · ${r.ms} ms` : ''}</Typography.Text> },
  ]} />;
}
