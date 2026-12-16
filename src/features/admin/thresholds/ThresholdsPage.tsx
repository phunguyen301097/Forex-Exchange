import React from 'react';
import { Card, Row, Col, Flex, Button, Form, InputNumber, Select, Checkbox, TimePicker } from 'antd';
import { CFG } from '../../../core/config.ts';
import { RN } from '../../../core/store/data.ts';
import { PageHead, useAction } from '../../../core/ui/kit.tsx';
import { put } from '../../../core/api/client.ts';

import { hmT, useGet } from '../shared.tsx';
import type { UserRow } from '../../../../shared/contracts/admin.ts';

/* ---------------- Ngưỡng cảnh báo (TN13) ---------------- */
export function Thresholds() {
  const act = useAction();
  const [users] = useGet<UserRow[]>('admin/users');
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
                <Form.Item name="planBad" label="Mức cần giải trình" tooltip="Lệch kế hoạch từ mức này trở lên thì số được tô đậm trên mọi màn" style={{ flex: 1 }}>{pctIn}</Form.Item>
              </Flex>
            </Card>
            <Card title="Biến động và độ chính xác" style={{ marginTop: 16 }}>
              <Flex gap={12} wrap>
                <Form.Item name="day" label="Biến động một ngày" tooltip="So hôm trước, so tham chiếu: vượt mức này thì số được tô đậm và đưa vào cảnh báo" style={{ flex: 1, minWidth: 150 }}>{pctIn}</Form.Item>
                <Form.Item name="long" label="Biến động kỳ dài" tooltip="So đầu tháng, đầu năm, cùng kỳ, 1 tuần, 1 tháng, 1 năm: vượt mức này thì số được tô đậm" style={{ flex: 1, minWidth: 150 }}><InputNumber min={0} max={100} step={0.5} style={{ width: '100%' }} suffix="%" /></Form.Item>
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
