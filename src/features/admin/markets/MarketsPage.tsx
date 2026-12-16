import React, { useMemo, useState } from 'react';
import type { TableColumnsType } from 'antd';
import { Card, Flex, Tag, Button, Drawer, Form, Input, InputNumber, Select, Switch, Typography, Tooltip, App as AntApp } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, UndoOutlined, ApiOutlined } from '@ant-design/icons';
import { PageHead, go, useAction, RTable } from '../../../core/ui/kit.tsx';
import { post, put, del } from '../../../core/api/client.ts';
import { ErrBox, dmyS, useGet } from '../shared.tsx';
import type { Market } from '../../../../shared/contracts/catalog.ts';

type Row = Market & { n: number; d1: string | null };
const TZS: string[] = (() => { try { return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone'); } catch { return []; } })();

/* ---------------- Danh mục thị trường (bảng master dùng chung) ---------------- */
export function Markets() {
  const act = useAction();
  const { modal } = AntApp.useApp();
  const [list, reload, err] = useGet<Row[]>('admin/markets');
  const [ed, setEd] = useState<Row | 'new' | null>(null);
  const [form] = Form.useForm();
  const open = (r: Row | 'new') => {
    setEd(r); form.resetFields();
    form.setFieldsValue(r === 'new' ? { dec: 2, i: 5, pi: 5, intra: false, has_free: false } : { ...r, i: +(Number(r.i) * 100).toFixed(4), pi: +(Number(r.pi) * 100).toFixed(4) });
  };
  const save = () => form.validateFields().then(async (v: Record<string, unknown>) => {
    const body = { ...v, i: Number(v.i) / 100, pi: Number(v.pi) / 100, cur: String(v.cur || '').toUpperCase() };
    if (ed === 'new') await act(() => post('admin/markets', body), 'Đã thêm thị trường. Chọn bot lấy số ở Quản trị › Nguồn và bot');
    else await act(() => put('admin/markets/' + (ed as Row).id, body), 'Đã lưu thị trường');
    setEd(null); reload();
  });
  const remove = (r: Row) => modal.confirm({
    title: `Xoá ${r.name} khỏi danh mục?`, okText: 'Xoá', okButtonProps: { danger: true }, cancelText: 'Huỷ',
    content: r.n ? `Thị trường này có ${r.n.toLocaleString('vi-VN')} ngày tỷ giá. Số liệu được giữ lại; bấm Khôi phục khi cần dùng lại.` : 'Thị trường chưa có số liệu.',
    onOk: () => act(() => del('admin/markets/' + r.id), 'Đã xoá thị trường khỏi danh mục').then(() => reload()),
  });
  const restore = (r: Row) => act(() => put('admin/markets/' + r.id, { active: true }), 'Đã khôi phục thị trường').then(() => reload());
  const cols: TableColumnsType<Row> = useMemo(() => [
    { title: 'Thứ tự', dataIndex: 'ord', width: 80, className: 'num' },
    { title: 'Thị trường', dataIndex: 'name', render: (v, r) => <div><b>{v}</b> <Tag>{r.id}</Tag>{r.active === false && <Tag color="default">Đã xoá</Tag>}<div style={{ fontSize: 12, opacity: .65 }}>{r.aliases || ''}</div></div> },
    { title: 'Tiền tệ', dataIndex: 'cur', width: 90, render: (v, r) => <span className="num">{v} · {r.dec} số lẻ</span> },
    { title: 'Múi giờ', dataIndex: 'tz', width: 190 },
    { title: 'Giá tự do', dataIndex: 'has_free', width: 100, render: v => (v ? <Tag color="processing">Có</Tag> : <Tag>Không</Tag>) },
    { title: 'Dữ liệu', key: 'n', width: 150, render: (_, r) => (r.n ? <span className="num">{r.n.toLocaleString('vi-VN')} ngày, đến {dmyS(r.d1)}</span> : <Typography.Text type="secondary">Chưa có</Typography.Text>) },
    { title: '', key: 'a', fixed: 'right' as const, width: 120, render: (_, r) => (r.active === false
      ? <Button size="small" icon={<UndoOutlined />} onClick={() => restore(r)}>Khôi phục</Button>
      : <Flex gap={4}>
          <Tooltip title="Sửa"><Button size="small" type="text" icon={<EditOutlined />} onClick={() => open(r)} aria-label="Sửa" /></Tooltip>
          <Tooltip title="Bot lấy số"><Button size="small" type="text" icon={<ApiOutlined />} onClick={() => go('qt-nguon')} aria-label="Bot lấy số" /></Tooltip>
          <Tooltip title="Xoá"><Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => remove(r)} aria-label="Xoá" /></Tooltip>
        </Flex>) },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [list]);
  const isNew = ed === 'new';
  return (
    <>
      <PageHead title="Thị trường" desc="Danh mục thị trường dùng chung cho mọi màn. Thêm thị trường mới thì hệ thống tạo sẵn nguồn nhập tay; chọn bot lấy số ở Quản trị › Nguồn và bot. Xoá chỉ ẩn khỏi danh mục, số liệu cũ được giữ." />
      <ErrBox err={err} />
      <Card extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>Thêm thị trường</Button>} title="Danh mục">
        <RTable size="middle" rowKey="id" loading={!list} columns={cols} dataSource={list || []} pagination={false} scroll={{ x: 960 }} />
      </Card>
      <Drawer open={!!ed} onClose={() => setEd(null)} size={520} title={isNew ? 'Thêm thị trường' : `Sửa thị trường · ${(ed as Row | null)?.name || ''}`}
        extra={<Button type="primary" onClick={save}>{isNew ? 'Thêm' : 'Lưu'}</Button>}>
        <Form form={form} layout="vertical">
          <Flex gap={12}>
            <Form.Item name="id" label="Mã" tooltip="2 đến 6 chữ thường không dấu, dùng trong địa chỉ trang (vd cm). Không đổi được sau khi thêm" rules={[{ required: true, pattern: /^[a-z][a-z0-9]{1,5}$/, message: 'Mã 2 đến 6 chữ thường' }]} style={{ width: 110 }}><Input disabled={!isNew} /></Form.Item>
            <Form.Item name="name" label="Tên thị trường" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item>
            <Form.Item name="ord" label="Thứ tự" style={{ width: 90 }}><InputNumber min={1} max={999} style={{ width: '100%' }} placeholder="Cuối" /></Form.Item>
          </Flex>
          <Flex gap={12}>
            <Form.Item name="cur" label="Mã tiền" rules={[{ required: true, pattern: /^[A-Za-z]{3}$/, message: '3 chữ cái, vd XAF' }]} style={{ width: 110 }}><Input style={{ textTransform: 'uppercase' }} /></Form.Item>
            <Form.Item name="dec" label="Số chữ số lẻ" style={{ width: 120 }}><InputNumber min={0} max={4} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="tz" label="Múi giờ" rules={[{ required: true }]} style={{ flex: 1 }}><Select showSearch options={TZS.map(z => ({ value: z, label: z }))} /></Form.Item>
          </Flex>
          <Form.Item name="aliases" label="Tên khác" tooltip="Tên sheet trong file Input, tên trong file kế hoạch, cách nhau bằng dấu phẩy. Dùng để nhận đúng thị trường khi nạp file" extra="Ví dụ: Cameroon, Nexttel, CM"><Input /></Form.Item>
          <Flex gap={12}>
            <Form.Item name="has_free" label="Có giá tự do" valuePropName="checked" style={{ flex: 1 }}><Switch /></Form.Item>
            <Form.Item name="intra" label="Nguồn cập nhật nhiều lần trong ngày" valuePropName="checked" style={{ flex: 2 }}><Switch /></Form.Item>
          </Flex>
          <Form.Item noStyle shouldUpdate={(a, b) => a.intra !== b.intra}>{() => form.getFieldValue('intra') ? <Form.Item name="intra_note" label="Ghi chú cập nhật trong ngày"><Input /></Form.Item> : null}</Form.Item>
          <Form.Item name="rule" label="Quy tắc lấy số"><Input.TextArea rows={2} /></Form.Item>
          <Flex gap={12}>
            <Form.Item name="i" label="Lãi suất (dự báo)" tooltip="Dùng cho mô hình ngang giá lãi suất ở Dự báo" style={{ flex: 1 }}><InputNumber step={0.1} suffix="%/năm" style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="pi" label="Lạm phát (dự báo)" tooltip="Dùng cho mô hình ngang giá sức mua ở Dự báo" style={{ flex: 1 }}><InputNumber step={0.1} suffix="%/năm" style={{ width: '100%' }} /></Form.Item>
          </Flex>
        </Form>
      </Drawer>
    </>
  );
}
