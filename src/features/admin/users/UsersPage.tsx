import React, { useState } from 'react';
import { Card, Table, Flex, Tag, Button, Form, Input, Select, Switch, Modal, Typography, Tooltip, App as AntApp } from 'antd';
import { PlusOutlined, CheckOutlined, MinusOutlined, KeyOutlined, UnlockOutlined } from '@ant-design/icons';
import { vnTime } from '../../../core/config.ts';
import { RN } from '../../../core/store/data.ts';
import { PageHead, useStore, useAction } from '../../../core/ui/kit.tsx';
import { post, put } from '../../../core/api/client.ts';

import { ErrBox, useGet } from '../shared.tsx';
import type { UserRow } from '../../../../shared/contracts/admin.ts';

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
  const [list, reload, err] = useGet<UserRow[]>('admin/users');
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const showPw = (name: string, pw: string) => modal.success({ title: 'Mật khẩu tạm của ' + name, width: 460,
    content: <><Typography.Paragraph>Gửi mật khẩu này cho người dùng qua kênh an toàn. Họ phải đổi mật khẩu ở lần đăng nhập đầu. Mật khẩu chỉ hiện một lần.</Typography.Paragraph><Typography.Text code copyable style={{ fontSize: 16 }}>{pw}</Typography.Text></> });
  const add = () => form.validateFields().then(async v => {
    const r = await act(() => post('admin/users', v), 'Đã thêm người dùng', { refresh: false });
    setOpen(false); form.resetFields(); reload(); showPw(v.name, r.tempPassword);
  });
  const upd = (u: UserRow, body: Record<string, unknown>, ok: string) => act(() => put('admin/users/' + u.id, body), ok, { refresh: false }).then(reload, reload);
  const reset = (u: UserRow) => modal.confirm({ title: `Đặt lại mật khẩu cho ${u.name}?`, content: 'Mật khẩu cũ hết hiệu lực và mọi phiên đăng nhập của người này bị đăng xuất.', okText: 'Đặt lại', cancelText: 'Huỷ',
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
          ...['viewer', 'cv', 'admin'].map((k, j) => ({ title: RN[k], dataIndex: j + 1, align: 'center' as const, render: (v: boolean) => (v ? <CheckOutlined style={{ color: '#389e0d' }} /> : <MinusOutlined style={{ opacity: .35 }} />) })),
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
