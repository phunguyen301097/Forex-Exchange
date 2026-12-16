import React from 'react';
import { Card, Row, Col, Flex, Button, Form, InputNumber, DatePicker, TimePicker, Typography, Descriptions, Switch, Table, Alert } from 'antd';
import { PlusOutlined, MinusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { CFG, TODAY, START, QN, dmy } from '../../../core/config.ts';
import { AUTO_FROM_S } from '../../../core/store/data.ts';
import { PageHead, go, useAction } from '../../../core/ui/kit.tsx';
import { put } from '../../../core/api/client.ts';

import { hmT, useGet, dmyS } from '../shared.tsx';
import type { PublicViewStats } from '../../../../shared/contracts/public.ts';

/* ---------------- Tham số hệ thống ---------------- */
// Một chỗ duy nhất cho mốc thời gian, giờ chốt, chu kỳ bot và tham số dự báo. Lưu vào CSDL, có nhật ký.
export function Params() {
  const act = useAction();
  const [form] = Form.useForm();
  const p = CFG.raw!;
  const init = {
    ...p, sessions: p.sessions.map(hmT), p2pSnapshot: hmT(p.p2pSnapshot), parallelFrom: p.parallelFrom ? dayjs(p.parallelFrom) : null,
    forecast: { ...p.forecast, usI: +(p.forecast.usI * 100).toFixed(3), usPi: +(p.forecast.usPi * 100).toFixed(3) },
  };
  const save = () => form.validateFields().then((v: Record<string, any>) => act(() => put('admin/settings/params', {
    ...v, sessions: v.sessions.filter(Boolean).map((t: Dayjs) => t.format('HH:mm')), p2pSnapshot: v.p2pSnapshot.format('HH:mm'), parallelFrom: v.parallelFrom ? v.parallelFrom.format('YYYY-MM-DD') : null,
    forecast: { ...v.forecast, usI: v.forecast.usI / 100, usPi: v.forecast.usPi / 100 },
  }), 'Đã lưu tham số, mọi màn tính lại theo tham số mới'));
  const Y0 = TODAY.getFullYear();
  const num = (name: string | string[], label: string, min: number, max: number, suffix: string, extra?: React.ReactNode) => <Form.Item name={name} label={label} extra={extra} rules={[{ required: true }]}><InputNumber min={min} max={max} style={{ width: '100%' }} suffix={suffix} /></Form.Item>;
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
            <PublicViewCard />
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

/* Xem không cần đăng nhập: công tắc, giới hạn, lượt xem. Chỉ Bảng điện và Biểu đồ được mở; máy chủ lọc bỏ phần nội bộ. */
function PublicViewCard() {
  const on = Form.useWatch(['publicView', 'enabled']);
  const [stats, , err] = useGet<PublicViewStats>('admin/public-view/stats?days=7');
  const days = stats?.days || [];
  const sum = (k: 'opens' | 'visitors' | 'limited') => days.reduce((a, d) => a + d[k], 0);
  return (
    <Card title="Xem không cần đăng nhập" style={{ marginTop: 16 }}>
      <Form.Item name={['publicView', 'enabled']} label="Cho xem tỷ giá không cần đăng nhập" valuePropName="checked"
        extra="Bật thì ai có đường dẫn cũng xem được Bảng điện và Biểu đồ. Báo cáo, dự báo, kế hoạch, cảnh báo, tin tức và Quản trị vẫn phải đăng nhập.">
        <Switch checkedChildren="Bật" unCheckedChildren="Tắt" />
      </Form.Item>
      <Form.Item name={['publicView', 'showFree']} label="Hiện giá tự do cho người xem không đăng nhập" valuePropName="checked" extra="Tắt thì chỉ hiện tỷ giá niêm yết.">
        <Switch checkedChildren="Hiện" unCheckedChildren="Ẩn" />
      </Form.Item>
      <Flex gap={12} wrap>
        <div style={{ flex: 1, minWidth: 150 }}><Form.Item name={['publicView', 'perMinute']} label="Số lần đọc tối đa mỗi phút, mỗi người xem" rules={[{ required: true }]}><InputNumber min={10} max={1000} style={{ width: '100%' }} suffix="lần" /></Form.Item></div>
        <div style={{ flex: 1, minWidth: 150 }}><Form.Item name={['publicView', 'keepDays']} label="Giữ thống kê lượt xem" rules={[{ required: true }]}><InputNumber min={7} max={3650} style={{ width: '100%' }} suffix="ngày" /></Form.Item></div>
      </Flex>
      {!on && <Alert type="info" showIcon title="Đang tắt: người chưa đăng nhập chỉ thấy màn đăng nhập." style={{ marginBottom: 12 }} />}
      {err ? <Typography.Text type="secondary">Chưa đọc được thống kê lượt xem: {err}</Typography.Text> : (
        <>
          <Typography.Text type="secondary">7 ngày gần nhất: {sum('opens')} lượt mở trang, khoảng {sum('visitors')} người xem theo ngày{sum('limited') ? `, ${sum('limited')} lần bị chặn vì đọc quá nhanh` : ''}. Không lưu địa chỉ IP, chỉ lưu mã ẩn danh đổi mỗi ngày.</Typography.Text>
          {days.length > 0 && <Table size="small" style={{ marginTop: 8 }} pagination={false} rowKey="d" dataSource={days} columns={[
            { title: 'Ngày', dataIndex: 'd', render: (v: string) => dmyS(v) },
            { title: 'Lượt mở', dataIndex: 'opens', align: 'right' as const },
            { title: 'Người xem', dataIndex: 'visitors', align: 'right' as const },
            { title: 'Bị chặn', dataIndex: 'limited', align: 'right' as const },
          ]} />}
        </>
      )}
    </Card>
  );
}
