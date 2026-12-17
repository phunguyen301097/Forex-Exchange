import React, { useState } from 'react';
import { Card, Row, Col, Tag, Button, Form, Input, Select, Modal, DatePicker, Checkbox, Typography, App as AntApp } from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { M, MP } from '../../../core/store/data.ts';
import { CFG } from '../../../core/config.ts';
import { PageHead, go, useAction, RTable } from '../../../core/ui/kit.tsx';
import { post, del } from '../../../core/api/client.ts';

import { dmyS, useGet } from '../shared.tsx';
import type { SourceRow } from '../../../../shared/contracts/admin.ts';

/* ---------------- Lịch chạy và ngày nghỉ (TN14.2) ---------------- */
export function Schedule() {
  const act = useAction();
  const [list] = useGet<SourceRow[]>('admin/sources');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const { modal } = AntApp.useApp();
  const add = () => form.validateFields().then(async v => {
    await act(() => post('admin/holidays', v.rep ? { repeat: true, md: v.d.format('MM-DD'), markets: v.m, note: v.n } : { d: v.d.format('YYYY-MM-DD'), markets: v.m, note: v.n }), 'Đã thêm ngày nghỉ');
    setOpen(false); form.resetFields();
  });
  type Hol = (typeof CFG.holidays)[number];
  const remove = (h: Hol) => modal.confirm({ title: 'Xoá ngày nghỉ này?', content: h.note, okText: 'Xoá', okButtonProps: { danger: true }, cancelText: 'Huỷ', onOk: () => act(() => del('admin/holidays/' + h.id), 'Đã xoá ngày nghỉ') });
  const key = (h: Hol) => h.md || h.d!.slice(5); const hol = [...CFG.holidays].sort((a, b) => key(a).localeCompare(key(b)));
  return (
    <>
      <PageHead title="Lịch chạy và ngày nghỉ" tn="TN14.2" desc="Bot chạy thứ Hai đến thứ Sáu theo giờ địa phương của từng thị trường. Cuối tuần và ngày nghỉ lễ của nước sở tại bot không chạy; ngày đó lấy bằng tỷ giá của ngày công bố gần nhất trước đó và ghi là không niêm yết (QT06)." />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card title="Lịch chạy theo nguồn" extra={<Button size="small" onClick={() => go('qt-nguon')}>Sửa giờ chạy</Button>}>
            <RTable size="small" pagination={false} rowKey="id" loading={!list} dataSource={list || []} scroll={{ x: 640 }} columns={[
              { title: 'Nguồn', key: 'n', render: (_, r) => <span><b>{r.market_name}</b> · {r.kind === 'free' ? 'tự do · ' : ''}{r.name}</span> },
              { title: 'Giờ địa phương', key: 'l', render: (_, r) => <span className="num">{r.run_at}{r.run_at2 ? ' và ' + r.run_at2 : ''}</span> },
              { title: 'Múi giờ', dataIndex: 'tz' },
              { title: 'Thử lại', key: 'r', render: (_, r) => (r.reader === 'manual' ? 'Nhập tay' : `${r.retry} lần, cách ${r.gap} phút`) },
              { title: 'Trạng thái', dataIndex: 'enabled', render: v => (v ? <Tag color="success">Bật</Tag> : <Tag>Tắt</Tag>) },
            ]} />
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card title="Ngày nghỉ lễ" extra={<Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Thêm</Button>}>
            <RTable size="small" pagination={false} rowKey="id" dataSource={hol} columns={[
              { title: 'Ngày', key: 'd', render: (_, r) => (r.md ? <span>{r.md.slice(3)}/{r.md.slice(0, 2)} <Tag>Hằng năm</Tag></span> : dmyS(r.d)), width: 140 },
              { title: 'Thị trường', dataIndex: 'markets', render: (v: string[]) => (v.length === M.length ? <Tag>Tất cả</Tag> : v.map(x => <Tag key={x}>{MP[x]?.name || x}</Tag>)) },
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
