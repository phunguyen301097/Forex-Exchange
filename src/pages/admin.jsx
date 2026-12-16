import React, { useState } from 'react';
import { Card, Statistic, Row, Col, Flex, Tag, Button, Drawer, Form, Input, InputNumber, Select, Switch, Tabs, Timeline, Modal, DatePicker, Checkbox, TimePicker, Typography, Alert, Descriptions, Progress, Tooltip, App as AntApp } from 'antd';
import { SettingOutlined, PlayCircleOutlined, PlusOutlined, DeleteOutlined, DownloadOutlined, UploadOutlined, CheckOutlined, MinusOutlined, CheckCircleOutlined, CloseCircleOutlined, ClockCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { CFG, CFG_KEY, TODAY, START, QN, dmy, ymd, at } from '../config.js';
import { M, MP, L, N, S, SRC, RN, ME, srcStatus, srcLog, I0612, dstr, D, fmt, HIST_TO_S, AUTO_FROM_S, toVN } from '../data.js';
import { PageHead, useStore, go, logAct, RTable } from '../ui.jsx';
import { LiveCheck } from './livesrc.jsx';
import { NewsSourceCheck } from './news.jsx';
import { useLive, hasNum } from '../live.js';

const hm = x => String(Math.floor(x / 60) % 24).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
const at7 = r => (r.free ? r.run : hm(toVN(r.m, r.run)));
const LVL = { API: 'green', 'Đọc trang web': 'blue', 'Nhập tay': 'orange' };
const TYPE = { 'Cấu hình': 'purple', 'Sửa số liệu': 'orange', 'Xuất file': 'blue', 'Đăng nhập': 'default', 'Dữ liệu': 'cyan', 'Kế hoạch': 'geekblue', 'Dự báo': 'green', 'Cảnh báo': 'gold', 'Người dùng': 'magenta' };

/* ---------------- Bảng điều khiển ---------------- */
export function AdminDash() {
  const lv = useLive(), lr = lv.data?.results || [];
  const st = SRC.map(srcStatus);
  const ok = st.filter(s => s[0] === 'success' || s[0] === 'processing').length, bad = st.filter(s => s[0] === 'error').length, wait = st.filter(s => s[0] === 'warning').length;
  const tl = [...SRC].sort((a, b) => at7(a).localeCompare(at7(b)));
  return (
    <>
      <PageHead title="Bảng điều khiển hệ thống" tn="TN14 · TN15" desc={`Tình trạng bot và hệ thống trong ngày ${dmy(TODAY)}. Chỉ vai trò Quản trị P.KTCN thấy khu này.`} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card><Statistic title="Lượt lấy số thành công" value={ok} suffix={'/ ' + SRC.length} styles={{ content: { color: '#389e0d' } }} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Nguồn lỗi" value={bad} styles={{ content: { color: bad ? '#cf1322' : undefined } }} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Chờ nhập tay" value={wait} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Lần chạy kế tiếp" value="04:00" suffix="· CH Dominica" /></Card></Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Card title="Lịch chạy hôm nay (giờ GMT+7)" extra={<Button size="small" onClick={() => go('qt-nguon')}>Quản lý nguồn</Button>}>
            <Timeline items={tl.map(r => { const s = srcStatus(r); return {
              color: s[0] === 'success' ? 'green' : s[0] === 'error' ? 'red' : s[0] === 'warning' ? 'orange' : 'blue',
              title: at7(r),
              content: <Flex gap={8} wrap align="center"><b>{r.m.name}</b><span>{r.free ? 'tự do · ' : ''}{r.name}</span><Tag color={s[0]}>{s[1]}</Tag></Flex>,
            }; })} />
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card title="Bot đọc số thật (bản thử)" style={{ marginBottom: 16 }} extra={<Button size="small" onClick={() => go('qt-nguon/kiem-tra')}>Xem chi tiết</Button>}>
            <Flex gap={24} wrap>
              <Statistic title="Có số" value={lv.data ? lr.filter(hasNum).length : '–'} suffix={lv.data ? '/ 9' : ''} />
              <Statistic title="Chưa có số" value={lv.data ? lr.filter(r => !hasNum(r)).length : '–'} styles={{ content: { color: lr.some(r => !hasNum(r)) ? '#cf1322' : undefined } }} />
            </Flex>
            {lv.data && lr.some(r => !hasNum(r)) && <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0 0' }}>{lr.filter(r => !hasNum(r)).map(r => r.name + ': ' + (r.reason || 'không đọc được')).join(' · ')}</Typography.Paragraph>}
          </Card>
          <Card title="Sức khoẻ hệ thống" extra={<Tag>Số liệu giả định</Tag>}>
            <Descriptions column={1} size="small" items={[
              { label: 'Máy chủ ứng dụng', children: <Tag color="success">Hoạt động</Tag> },
              { label: 'Cơ sở dữ liệu', children: <Tag color="success">Hoạt động</Tag> },
              { label: 'Đăng nhập một lần (SSO)', children: <Tag color="success">Hoạt động</Tag> },
              { label: 'Gửi email, SMS cảnh báo', children: <Tag color="success">Hoạt động</Tag> },
              { label: 'Sao lưu gần nhất', children: at(TODAY, '02:00') },
              { label: 'Dung lượng lưu trữ', children: <Progress percent={38} size="small" style={{ width: 200 }} /> },
            ]} />
          </Card>
          <Card title="Thao tác gần đây" style={{ marginTop: 16 }} extra={<Button size="small" onClick={() => go('qt-nhat-ky')}>Xem nhật ký</Button>}>
            <RTable size="small" pagination={false} rowKey={r => r.t + r.a} dataSource={S.act.slice(0, 4)} columns={[{ title: 'Thời điểm', dataIndex: 't', width: 140 }, { title: 'Người', dataIndex: 'u' }, { title: 'Thao tác', dataIndex: 'a' }]} />
          </Card>
        </Col>
      </Row>
    </>
  );
}

/* ---------------- Nguồn và bot (TN14.1, ĐX5, ĐX6) ---------------- */
export function Sources() {
  const { role, bump, param } = useStore();
  const tab = ['kiem-tra', 'tin-tuc'].includes(param) ? param : 'cau-hinh';
  const { message } = AntApp.useApp();
  const [ed, setEd] = useState(null);
  const [busy, setBusy] = useState(null);
  const [form] = Form.useForm();
  const open = r => { setEd(r); form.setFieldsValue({ ...r }); };
  const save = () => form.validateFields().then(v => { Object.assign(ed, v); logAct(ME[role], 'Cấu hình', `Sửa cấu hình nguồn ${ed.name} (${ed.m.name})`); message.success('Đã lưu cấu hình, áp dụng từ lần chạy kế tiếp'); setEd(null); bump(); });
  const runNow = r => { setBusy(r.k); setTimeout(() => {
    setBusy(null); logAct(ME[role], 'Cấu hình', `Chạy ngay nguồn ${r.name} (${r.m.name})`);
    if (!r.free && r.m.flag[L] === 'Lỗi nguồn') message.warning('Haiti: trang Unibank vẫn trả mã 503. Chuyên viên P.ĐTTC đã được nhắc nhập bù.');
    else if (r.lvl === 'Nhập tay') message.info('Nguồn này đang nhập tay, không có bot để chạy.');
    else message.success(`${r.m.name}: chạy lại thành công, số không đổi so với lần trước.`);
    bump(); }, 1200); };
  const cols = [
    { title: 'Thị trường', dataIndex: 'm', render: (m, r) => <div><b>{m.name}</b><div style={{ fontSize: 12, opacity: .65 }}>{r.free ? 'Giá tự do' : 'Niêm yết'}</div></div>, fixed: 'left', width: 130 },
    { title: 'Nguồn', dataIndex: 'name', render: (v, r) => <div>{v}<div style={{ fontSize: 12, opacity: .65 }}>{r.url}</div></div> },
    { title: 'Mức tự động', dataIndex: 'lvl', render: v => <Tag color={LVL[v]}>{v}</Tag>, filters: Object.keys(LVL).map(k => ({ text: k, value: k })), onFilter: (v, r) => r.lvl === v },
    { title: 'Giờ chạy', key: 'run', render: (_, r) => <div className="num">{r.run} <span style={{ opacity: .65 }}>({r.tz})</span><div style={{ fontSize: 12, opacity: .65 }}>= {at7(r)} GMT+7</div></div> },
    { title: 'Hôm nay', key: 'st', render: (_, r) => { const s = srcStatus(r); return <Tag color={s[0]}>{s[1]}</Tag>; } },
    { title: 'Bật', dataIndex: 'on', render: (v, r) => <Switch size="small" checked={v} onChange={c => { r.on = c; logAct(ME[role], 'Cấu hình', `${c ? 'Bật' : 'Tắt'} nguồn ${r.name} (${r.m.name})`); bump(); }} /> },
    { title: '', key: 'a', fixed: 'right', width: 190, render: (_, r) => <Flex gap={6}><Button size="small" icon={<SettingOutlined />} onClick={() => open(r)}>Cấu hình</Button><Button size="small" icon={<PlayCircleOutlined />} loading={busy === r.k} disabled={!r.on} onClick={() => runNow(r)}>Chạy ngay</Button></Flex> },
  ];
  return (
    <>
      <PageHead title="Nguồn và bot" tn="TN14.1 · ĐX5 · ĐX6" desc="Mỗi nguồn có cấu hình riêng: địa chỉ, cách đọc số, mức tự động, giờ chạy, số lần thử lại và phương án dự phòng."
        extra={[<Button key="n" type="primary" icon={<PlusOutlined />} onClick={() => message.info('Bản demo chưa có màn thêm nguồn mới; dùng Cấu hình để xem các trường.')}>Thêm nguồn</Button>]} />
      <Tabs activeKey={tab} onChange={k => go(k === 'cau-hinh' ? 'qt-nguon' : 'qt-nguon/' + k)} items={[
        { key: 'cau-hinh', label: 'Cấu hình nguồn', children: <Card><RTable size="middle" rowKey="k" columns={cols} dataSource={SRC} pagination={false} scroll={{ x: 1150 }} /></Card> },
        { key: 'kiem-tra', label: 'Bot đọc tỷ giá (trực tiếp)', children: <LiveCheck /> },
        { key: 'tin-tuc', label: 'Bot đọc tin tức', children: <NewsSourceCheck /> },
      ]} />
      <Drawer open={!!ed} onClose={() => setEd(null)} size={560} title={ed ? `Cấu hình nguồn · ${ed.m.name} · ${ed.free ? 'giá tự do' : 'niêm yết'}` : ''}
        extra={<Button type="primary" onClick={save}>Lưu</Button>}>
        {ed && <Tabs items={[
          { key: 'c', label: 'Cấu hình', children: (
            <Form form={form} layout="vertical">
              <Form.Item name="name" label="Tên nguồn" rules={[{ required: true }]}><Input /></Form.Item>
              <Form.Item name="url" label="Địa chỉ trang hoặc API" rules={[{ required: true }]}><Input prefix="https://" /></Form.Item>
              <Form.Item name="lvl" label="Mức tự động (ĐX6)" extra="API ổn định nhất; đọc trang web cần sửa khi trang đổi giao diện; nhập tay khi chưa có nguồn máy đọc được."><Select options={Object.keys(LVL).map(v => ({ value: v, label: v }))} /></Form.Item>
              <Form.Item name="rule" label="Quy tắc lấy số (ĐX5)"><Input.TextArea rows={2} /></Form.Item>
              <Flex gap={12}>
                <Form.Item name="run" label="Giờ chạy (giờ địa phương)" style={{ flex: 1 }}><Input /></Form.Item>
                <Form.Item name="tz" label="Múi giờ" style={{ flex: 1 }}><Select options={['GMT+7', 'GMT+6:30', 'GMT+3', 'GMT+2', 'GMT−4', 'GMT−5'].map(v => ({ value: v, label: v }))} /></Form.Item>
              </Flex>
              <Flex gap={12}>
                <Form.Item name="lag" label="Lệch ngày" tooltip="Peru: số công bố ngày n+1 dùng cho ngày n" style={{ flex: 1 }}><InputNumber min={0} max={3} style={{ width: '100%' }} suffix="ngày" /></Form.Item>
                <Form.Item name="retry" label="Số lần thử lại" style={{ flex: 1 }}><InputNumber min={0} max={10} style={{ width: '100%' }} /></Form.Item>
                <Form.Item name="gap" label="Cách nhau" style={{ flex: 1 }}><InputNumber min={1} max={60} style={{ width: '100%' }} suffix="phút" /></Form.Item>
              </Flex>
              <Form.Item name="fallback" label="Khi lỗi hết số lần thử"><Select options={['Nhập tay hằng ngày', 'Nhập tay', 'Giữ số ngày trước và cảnh báo', 'Lấy nguồn dự phòng'].map(v => ({ value: v, label: v }))} /></Form.Item>
              <Form.Item name="on" label="Đang bật" valuePropName="checked"><Switch /></Form.Item>
            </Form>) },
          { key: 'l', label: 'Nhật ký chạy hôm nay', children: (
            <RTable size="small" pagination={false} rowKey="t" dataSource={srcLog(ed).map(x => ({ t: x[0], s: x[1], n: x[2], d: x[3] }))} columns={[
              { title: 'Giờ (địa phương)', dataIndex: 't' },
              { title: 'Kết quả', dataIndex: 's', render: v => <Tag color={v === 'Thành công' ? 'success' : v === 'Lỗi' ? 'error' : 'warning'}>{v}</Tag> },
              { title: 'Lần', dataIndex: 'n' }, { title: 'Chi tiết', dataIndex: 'd' },
            ]} />) },
        ]} />}
      </Drawer>
    </>
  );
}

/* ---------------- Lịch chạy và ngày nghỉ (TN14.2) ---------------- */
export function Schedule() {
  const { role, bump } = useStore();
  const { message } = AntApp.useApp();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const add = () => form.validateFields().then(v => { S.holidays.push(v.rep ? { md: v.d.format('MM-DD'), m: v.m, n: v.n } : { d: v.d.format('YYYY-MM-DD'), m: v.m, n: v.n }); logAct(ME[role], 'Cấu hình', `Thêm ngày nghỉ ${v.d.format(v.rep ? 'DD/MM' : 'DD/MM/YYYY')}${v.rep ? ' hằng năm' : ''}: ${v.n}`); message.success('Đã thêm ngày nghỉ'); setOpen(false); form.resetFields(); bump(); });
  const key = h => h.md || h.d.slice(5); const hol = [...S.holidays].sort((a, b) => key(a).localeCompare(key(b)));
  return (
    <>
      <PageHead title="Lịch chạy và ngày nghỉ" tn="TN14.2" desc="Bot chạy thứ Hai đến thứ Sáu theo giờ địa phương của từng thị trường. Cuối tuần và ngày nghỉ lễ của nước sở tại bot không chạy; ngày đó lấy bằng tỷ giá của ngày công bố gần nhất trước đó và ghi là không niêm yết (QT06, theo quy ước tỷ giá hạch toán của P.TCKT)." />
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card title="Lịch chạy theo nguồn">
            <RTable size="small" pagination={false} rowKey="k" dataSource={SRC} scroll={{ x: 640 }} columns={[
              { title: 'Nguồn', key: 'n', render: (_, r) => <span><b>{r.m.name}</b> · {r.free ? 'tự do' : r.name}</span> },
              { title: 'Giờ địa phương', key: 'l', render: (_, r) => <span className="num">{r.run} ({r.tz})</span> },
              { title: 'Quy đổi GMT+7', key: 'v', render: (_, r) => <b className="num">{at7(r)}</b>, sorter: (a, b) => at7(a).localeCompare(at7(b)) },
              { title: 'Thử lại', key: 'r', render: (_, r) => `${r.retry} lần, cách ${r.gap} phút` },
              { title: 'Ngày chạy', key: 'd', render: () => 'T2 – T6' },
            ]} />
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card title="Ngày nghỉ lễ" extra={<Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Thêm</Button>}>
            <RTable size="small" pagination={false} rowKey={r => (r.md || r.d) + r.n} dataSource={hol} columns={[
              { title: 'Ngày', key: 'd', render: (_, r) => (r.md ? <span>{r.md.slice(3)}/{r.md.slice(0, 2)} <Tag>Hằng năm</Tag></span> : dayjs(r.d).format('DD/MM/YYYY')), width: 140 },
              { title: 'Thị trường', dataIndex: 'm', render: v => (v === '*' || v.length === M.length ? <Tag>Tất cả</Tag> : v.map(x => <Tag key={x}>{MP[x].name}</Tag>)) },
              { title: 'Ghi chú', dataIndex: 'n' },
              { title: '', key: 'x', render: (_, r) => <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => { S.holidays.splice(S.holidays.indexOf(r), 1); logAct(ME[role], 'Cấu hình', 'Xoá ngày nghỉ ' + (r.md ? r.md.slice(3) + '/' + r.md.slice(0, 2) + ' hằng năm' : dayjs(r.d).format('DD/MM/YYYY'))); bump(); }} /> },
            ]} />
            <Typography.Text type="secondary">Ngày nghỉ cố định theo dương lịch nhập một lần, hệ thống tự lặp lại mỗi năm. Ngày nghỉ theo âm lịch (Tết…) hay nghỉ bù thì nhập theo từng năm. Lịch là ví dụ, cần P.ĐTTC xác nhận.</Typography.Text>
          </Card>
        </Col>
      </Row>
      <Modal open={open} onCancel={() => setOpen(false)} onOk={add} okText="Thêm" cancelText="Huỷ" title="Thêm ngày nghỉ" destroyOnHidden>
        <Form form={form} layout="vertical">
          <Form.Item name="d" label="Ngày" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="m" label="Thị trường nghỉ" rules={[{ required: true }]}><Select mode="multiple" options={M.map(m => ({ value: m.id, label: m.name }))} /></Form.Item>
          <Form.Item name="n" label="Ghi chú" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="rep" valuePropName="checked" initialValue={true}><Checkbox>Lặp lại hằng năm (ngày dương lịch cố định)</Checkbox></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

/* ---------------- Ngưỡng cảnh báo (TN13) ---------------- */
export function Thresholds() {
  const { role, bump } = useStore();
  const { message } = AntApp.useApp();
  const [form] = Form.useForm();
  const save = () => form.validateFields().then(v => { Object.assign(S.thr, v, { remind: v.remind.format('HH:mm') }); logAct(ME[role], 'Cấu hình', 'Cập nhật ngưỡng cảnh báo và kênh nhận'); message.success('Đã lưu ngưỡng; màn So sánh kế hoạch và Cảnh báo dùng ngay ngưỡng mới'); bump(); });
  const pctIn = <InputNumber min={0} max={50} step={0.5} style={{ width: '100%' }} suffix="%" />;
  return (
    <>
      <PageHead title="Ngưỡng cảnh báo và kênh nhận" tn="TN13" desc="Mọi con số dưới đây là giả định để demo, chờ P.ĐTTC chốt. Đổi ở đây là các màn dùng ngay, không cần sửa mã."
        extra={[<Button key="r" onClick={() => form.resetFields()}>Hoàn tác</Button>, <Button key="s" type="primary" onClick={save}>Lưu thay đổi</Button>]} />
      <Form form={form} layout="vertical" initialValues={{ ...S.thr, remind: dayjs(ymd(TODAY) + ' ' + S.thr.remind) }}>
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <Card title="Lệch so với kế hoạch">
              <Flex gap={12}>
                <Form.Item name="planWarn" label="Mức cần theo dõi" style={{ flex: 1 }}>{pctIn}</Form.Item>
                <Form.Item name="planBad" label="Mức cần giải trình" tooltip="Từ mức này số lệch kế hoạch được tô đậm và có nền; từ mức cần theo dõi thì có viền" style={{ flex: 1 }}>{pctIn}</Form.Item>
              </Flex>
            </Card>
            <Card title="Biến động và độ chính xác" style={{ marginTop: 16 }}>
              <Flex gap={12} wrap>
                <Form.Item name="day" label="Biến động một ngày" tooltip="Từ mức này số tăng giảm trong ngày được tô đậm và có nền" style={{ flex: 1, minWidth: 150 }}>{pctIn}</Form.Item>
                <Form.Item name="long" label="Biến động kỳ dài" tooltip="Áp cho 1 tuần, 1 tháng, từ đầu năm, cùng kỳ và dự báo so hôm nay" style={{ flex: 1, minWidth: 150 }}>{pctIn}</Form.Item>
                <Form.Item name="mape" label="MAPE dự báo tối đa" style={{ flex: 1, minWidth: 150 }}>{pctIn}</Form.Item>
                <Form.Item name="match" label="Sai số coi là khớp" style={{ flex: 1, minWidth: 150 }}><InputNumber min={0} step={0.01} style={{ width: '100%' }} suffix="%" /></Form.Item>
              </Flex>
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="Khi bot lỗi">
              <Flex gap={12} wrap>
                <Form.Item name="retry" label="Thử lại" style={{ flex: 1, minWidth: 120 }}><InputNumber min={0} max={10} style={{ width: '100%' }} suffix="lần" /></Form.Item>
                <Form.Item name="gap" label="Cách nhau" style={{ flex: 1, minWidth: 120 }}><InputNumber min={1} max={60} style={{ width: '100%' }} suffix="phút" /></Form.Item>
                <Form.Item name="remind" label="Giờ nhắc nhập tay" style={{ flex: 1, minWidth: 120 }}><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item>
              </Flex>
            </Card>
            <Card title="Kênh và người nhận" style={{ marginTop: 16 }}>
              <Form.Item name="ch" label="Kênh gửi"><Checkbox.Group options={[{ value: 'app', label: 'Trong ứng dụng' }, { value: 'email', label: 'Email' }, { value: 'sms', label: 'SMS' }]} /></Form.Item>
              <Form.Item name="to" label="Người nhận cảnh báo"><Select mode="multiple" options={S.users.map(u => ({ value: u.n, label: `${u.n} · ${u.u}` }))} /></Form.Item>
            </Card>
          </Col>
        </Row>
      </Form>
    </>
  );
}

/* ---------------- Tham số hệ thống ---------------- */
// Một chỗ duy nhất cho mốc thời gian, giờ chốt và tham số dự báo. Các màn khác chỉ đọc, không viết cứng.
// Demo lưu vào trình duyệt rồi tải lại trang; hệ thống thật lưu vào cơ sở dữ liệu và ghi nhật ký.
export function Params() {
  const { role } = useStore();
  const { modal } = AntApp.useApp();
  const [form] = Form.useForm();
  const init = { asOf: dayjs(ymd(TODAY)), sessions: CFG.sessions.map(s => dayjs(ymd(TODAY) + ' ' + s.time)), p2pSnapshot: dayjs(ymd(TODAY) + ' ' + CFG.p2pSnapshot), yearsAhead: CFG.forecast.yearsAhead, chartYearsDefault: CFG.forecast.chartYearsDefault, freeAfterMonths: CFG.forecast.freeAfterMonths, historyYears: CFG.historyYears, newsHours: CFG.news.lookbackHours, liveRefresh: CFG.liveRefreshMinutes, newsRefresh: CFG.news.refreshMinutes };
  const apply = o => { try { localStorage.setItem(CFG_KEY, JSON.stringify(o)); } catch { /* trình duyệt chặn lưu */ } location.reload(); };
  const save = () => form.validateFields().then(v => modal.confirm({
    title: 'Áp dụng tham số mới?', okText: 'Áp dụng', cancelText: 'Huỷ',
    content: 'Bản demo lưu vào trình duyệt này rồi tải lại trang để mọi màn tính lại. Hệ thống thật lưu vào cơ sở dữ liệu, có nhật ký.',
    onOk: () => { logAct(ME[role], 'Cấu hình', 'Cập nhật tham số hệ thống'); apply({ asOf: v.asOf.format('YYYY-MM-DD'), sessions: v.sessions.filter(Boolean).map(t => t.format('HH:mm')), p2pSnapshot: v.p2pSnapshot.format('HH:mm'), yearsAhead: v.yearsAhead, chartYearsDefault: Math.min(v.chartYearsDefault, v.yearsAhead), freeAfterMonths: v.freeAfterMonths, historyYears: v.historyYears, newsHours: v.newsHours, liveRefresh: v.liveRefresh, newsRefresh: v.newsRefresh }); },
  }));
  const reset = () => { try { localStorage.removeItem(CFG_KEY); } catch { /* bỏ qua */ } location.href = location.pathname + location.hash; };
  const Y0 = TODAY.getFullYear();
  return (
    <>
      <PageHead title="Tham số hệ thống" desc="Mọi mốc thời gian, giờ chốt và tham số dự báo nằm ở một chỗ này. Các màn tự tính theo ngày dữ liệu, sang tháng, quý, năm mới không phải sửa mã."
        extra={[<Button key="r" onClick={reset}>Khôi phục mặc định</Button>, <Button key="s" type="primary" onClick={save}>Lưu và áp dụng</Button>]} />
      <Form form={form} layout="vertical" initialValues={init}>
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <Card title="Ngày dữ liệu">
              <Form.Item name="asOf" label="Ngày dữ liệu" extra={CFG.asOfIsDemo ? 'Bản demo cố định theo ngày cuối của dữ liệu mẫu. Chọn ngày khác để xem các mốc tự đổi (ngày nghỉ cuối tuần lùi về thứ Sáu). Hệ thống thật luôn là hôm nay.' : 'Hệ thống thật luôn dùng ngày hôm nay.'} rules={[{ required: true }]}>
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} disabled={!CFG.asOfIsDemo} />
              </Form.Item>
              <Form.Item name="historyYears" label="Số năm dữ liệu lịch sử" extra={`Hiện tại: từ ${dmy(START)}`}><InputNumber min={3} max={30} style={{ width: '100%' }} suffix="năm" /></Form.Item>
              <Descriptions size="small" column={1} bordered items={[
                { label: 'Năm hiện tại', children: Y0 },
                { label: 'Tháng, quý hiện tại', children: `Tháng ${TODAY.getMonth() + 1} · quý ${QN[Math.floor(TODAY.getMonth() / 3)]}` },
                { label: 'Bot bắt đầu tự động', children: AUTO_FROM_S },
              ]} />
            </Card>
            <Card title="Bảng điện" style={{ marginTop: 16 }}>
              <Form.List name="sessions">
                {(fields, { add, remove }) => (
                  <>
                    {fields.map(({ key, ...f }, i) => (
                      <Flex key={key} gap={8} align="end">
                        <Form.Item {...f} label={i === 0 ? 'Giờ chốt phiên (giờ nước sở tại, giả định D2)' : ''} style={{ flex: 1 }} rules={[{ required: true, message: 'Chọn giờ' }]}><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item>
                        <Button icon={<MinusOutlined />} aria-label="Bỏ phiên" disabled={fields.length <= 1} onClick={() => remove(f.name)} style={{ marginBottom: 24 }} />
                      </Flex>
                    ))}
                    <Button icon={<PlusOutlined />} disabled={fields.length >= 4} onClick={() => add(dayjs(ymd(TODAY) + ' 14:00'))}>Thêm phiên</Button>
                  </>
                )}
              </Form.List>
              <Form.Item name="p2pSnapshot" label="Giờ chụp giá tự do cuối ngày (giả định D3)" style={{ marginTop: 16 }}><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item>
              <Form.Item name="liveRefresh" label="Bảng điện số thật tự đọc lại nguồn sau" extra="Ô nào có số mới sẽ nhấp nháy đỏ (tăng) hoặc xanh (giảm)"><InputNumber min={5} max={120} style={{ width: '100%' }} suffix="phút" /></Form.Item>
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="Dự báo">
              <Form.Item name="yearsAhead" label="Số năm dự báo sau năm nay" extra={`Mốc xa nhất: cuối năm ${Y0 + CFG.forecast.yearsAhead}. Mốc cuối tháng, cuối quý tự tính theo tháng hiện tại; mốc trùng nhau gộp làm một.`}><InputNumber min={1} max={10} style={{ width: '100%' }} suffix="năm" /></Form.Item>
              <Form.Item name="chartYearsDefault" label="Biểu đồ dự báo mặc định vẽ đến" extra="0 là cuối năm nay, 1 là cuối năm sau…"><InputNumber min={0} max={10} style={{ width: '100%' }} prefix="cuối năm +" /></Form.Item>
              <Form.Item name="freeAfterMonths" label="Dự báo giá tự do khi đã thu đủ (giả định D4)"><InputNumber min={1} max={24} style={{ width: '100%' }} suffix="tháng" /></Form.Item>
              <Descriptions size="small" column={1} bordered items={[{ label: 'Chốt kế hoạch dự báo', children: 'Tự động đầu mỗi tháng; chuyên viên chốt thêm ở So sánh kế hoạch' }]} />
            </Card>
            <Card title="Tin tức" style={{ marginTop: 16 }}>
              <Flex gap={12} wrap>
                <Form.Item name="newsHours" label="Lấy tin trong" style={{ flex: 1, minWidth: 150 }}><InputNumber min={6} max={168} style={{ width: '100%' }} suffix="giờ gần nhất" /></Form.Item>
                <Form.Item name="newsRefresh" label="Tự đọc lại sau" extra="Máy chủ giữ kết quả 15 phút" style={{ flex: 1, minWidth: 150 }}><InputNumber min={15} max={240} style={{ width: '100%' }} suffix="phút" /></Form.Item>
              </Flex>
            </Card>
            <Card title="Tham số khác đặt ở đúng màn của nó" style={{ marginTop: 16 }}>
              <Flex vertical gap={6}>
                <a onClick={() => go('qt-nguong')}>Ngưỡng cảnh báo, giờ nhắc nhập tay ›</a>
                <a onClick={() => go('qt-lich')}>Ngày nghỉ lễ (lặp lại hằng năm) và lịch chạy bot ›</a>
                <a onClick={() => go('qt-nguon')}>Danh sách thị trường, nguồn, giờ công bố, múi giờ ›</a>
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
  ['Chạy dự báo', 0, 1, 0],
  ['Cấu hình nguồn, lịch chạy, ngưỡng', 0, 0, 1],
  ['Quản lý người dùng và phân quyền', 0, 0, 1],
  ['Xem nhật ký thao tác, nạp dữ liệu lịch sử', 0, 0, 1],
];
export function Users() {
  const { role, bump } = useStore();
  const { message } = AntApp.useApp();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const add = () => form.validateFields().then(v => { S.users.push({ k: Date.now(), ...v, t: '–', on: true }); logAct(ME[role], 'Người dùng', `Thêm người dùng ${v.n} (${RN[v.r]})`); message.success('Đã thêm người dùng'); setOpen(false); form.resetFields(); bump(); });
  return (
    <>
      <PageHead title="Người dùng và phân quyền" tn="TN15" desc="Đăng nhập bằng tài khoản công ty (SSO). Ba vai trò; Quản trị không sửa được số liệu nghiệp vụ để tách quyền."
        extra={[<Button key="a" type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Thêm người dùng</Button>]} />
      <Card title="Người dùng" style={{ marginBottom: 16 }}>
        <RTable size="middle" rowKey="k" pagination={false} dataSource={S.users} scroll={{ x: 800 }} columns={[
          { title: 'Họ tên', dataIndex: 'n', render: (v, r) => <div><b>{v}</b><div style={{ fontSize: 12, opacity: .65 }}>{r.email}</div></div> },
          { title: 'Đơn vị', dataIndex: 'u' },
          { title: 'Vai trò', dataIndex: 'r', render: (v, r) => <Select size="small" value={v} style={{ width: 190 }} options={Object.entries(RN).map(([value, label]) => ({ value, label }))} onChange={x => { r.r = x; logAct(ME[role], 'Người dùng', `Đổi vai trò ${r.n} thành ${RN[x]}`); bump(); }} /> },
          { title: 'Đăng nhập gần nhất', dataIndex: 't' },
          { title: 'Hoạt động', dataIndex: 'on', render: (v, r) => <Switch size="small" checked={v} onChange={c => { r.on = c; logAct(ME[role], 'Người dùng', `${c ? 'Mở' : 'Khoá'} tài khoản ${r.n}`); bump(); }} /> },
        ]} />
      </Card>
      <Card title="Ma trận quyền">
        <RTable size="small" pagination={false} rowKey={r => r[0]} dataSource={MATRIX} columns={[
          { title: 'Chức năng', dataIndex: 0 },
          ...['viewer', 'cv', 'admin'].map((k, j) => ({ title: RN[k], dataIndex: j + 1, align: 'center', render: v => (v ? <CheckOutlined style={{ color: '#389e0d' }} /> : <MinusOutlined style={{ opacity: .35 }} />) })),
        ]} />
      </Card>
      <Modal open={open} onCancel={() => setOpen(false)} onOk={add} okText="Thêm" cancelText="Huỷ" title="Thêm người dùng" destroyOnHidden>
        <Form form={form} layout="vertical" initialValues={{ r: 'viewer' }}>
          <Form.Item name="n" label="Họ tên" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="email" label="Email công ty" rules={[{ required: true, type: 'email' }]}><Input /></Form.Item>
          <Form.Item name="u" label="Đơn vị" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="r" label="Vai trò"><Select options={Object.entries(RN).map(([value, label]) => ({ value, label }))} /></Form.Item>
        </Form>
      </Modal>
    </>
  );
}

/* ---------------- Nhật ký thao tác (TN15.3, QT08) ---------------- */
export function Audit() {
  const { message } = AntApp.useApp();
  const [type, setType] = useState();
  const [user, setUser] = useState();
  const [q, setQ] = useState('');
  const data = S.act.filter(r => (!type || r.type === type) && (!user || r.u === user) && (!q || r.a.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHead title="Nhật ký thao tác" tn="TN15.3 · QT08" desc="Ghi lại mọi lần đăng nhập, sửa số, đổi cấu hình và xuất file. Không ai sửa hay xoá được nhật ký."
        extra={[<Button key="x" icon={<DownloadOutlined />} onClick={() => message.info('Bản demo không tải file; hệ thống thật xuất Excel theo bộ lọc.')}>Xuất Excel</Button>]} />
      <Card>
        <Flex gap={12} wrap style={{ marginBottom: 16 }}>
          <Select allowClear placeholder="Loại thao tác" value={type} onChange={setType} style={{ width: 180 }} options={Object.keys(TYPE).map(v => ({ value: v, label: v }))} />
          <Select allowClear placeholder="Người thao tác" value={user} onChange={setUser} style={{ width: 200 }} options={[...new Set(S.act.map(r => r.u))].map(v => ({ value: v, label: v }))} />
          <Input.Search allowClear placeholder="Tìm trong nội dung" onSearch={setQ} onChange={e => !e.target.value && setQ('')} style={{ width: 260 }} />
        </Flex>
        <RTable size="middle" rowKey={r => r.t + r.u + r.a} dataSource={data} pagination={{ pageSize: 10 }} columns={[
          { title: 'Thời điểm', dataIndex: 't', width: 160 },
          { title: 'Người', dataIndex: 'u', width: 170 },
          { title: 'Loại', dataIndex: 'type', width: 130, render: v => <Tag color={TYPE[v]}>{v}</Tag> },
          { title: 'Nội dung', dataIndex: 'a' },
        ]} />
      </Card>
    </>
  );
}

/* ---------------- Dữ liệu lịch sử (TN04) ---------------- */
export function History() {
  const { message } = AntApp.useApp();
  const days = N;
  const rows = M.map(m => ({ key: m.id, m, from: dmy(START), days, miss: m.flag[L] === 'Lỗi nguồn' ? 1 : 0, src: m.id === 'vn' ? `MB Bank đến ${HIST_TO_S}, Vietcombank từ ${AUTO_FROM_S}` : m.src, free: m.fr ? (m.freeManual ? 'Nhập tay' : 'Binance P2P') : '–' }));
  return (
    <>
      <PageHead title="Dữ liệu lịch sử" tn="TN04" desc={`Dữ liệu từ ${dmy(START)} được nạp một lần trước go-live; sau đó bot bổ sung hằng ngày.`}
        extra={[<Button key="u" icon={<UploadOutlined />} onClick={() => message.info('Bản demo không nhận file. Hệ thống thật kiểm tra định dạng, báo dòng lỗi rồi mới nạp.')}>Nạp file Excel</Button>]} />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} lg={6}><Card><Statistic title="Số bản ghi" value={days * M.length} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Từ ngày" value={dmy(START)} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Đến ngày" value={dmy(TODAY)} /></Card></Col>
        <Col xs={12} lg={6}><Card><Statistic title="Ngày còn thiếu" value={rows.reduce((a, r) => a + r.miss, 0)} /></Card></Col>
      </Row>
      <Card title="Độ phủ theo thị trường" style={{ marginBottom: 16 }}>
        <RTable size="small" pagination={false} dataSource={rows} scroll={{ x: 760 }} columns={[
          { title: 'Thị trường', dataIndex: 'm', render: m => <b>{m.name}</b> },
          { title: 'Từ ngày', dataIndex: 'from' }, { title: 'Số ngày', dataIndex: 'days', render: v => fmt(v) },
          { title: 'Thiếu', dataIndex: 'miss', render: v => (v ? <Tag color="error">{v} ngày</Tag> : <Tag color="success">Đủ</Tag>) },
          { title: 'Nguồn niêm yết', dataIndex: 'src' }, { title: 'Nguồn tự do', dataIndex: 'free' },
        ]} />
      </Card>
      <Card title="Các lần nạp dữ liệu">
        <Timeline items={[
          { color: 'green', title: HIST_TO_S + ' 18:05', content: `Nguyễn Hải Nam nạp dữ liệu lịch sử ${START.getFullYear()} – ${HIST_TO_S} cho ${M.length} thị trường. Hợp lệ toàn bộ (số liệu mẫu).` },
          { color: 'blue', title: AUTO_FROM_S, content: 'Bắt đầu lấy số tự động hằng ngày; Việt Nam chuyển nguồn sang Vietcombank.' },
          { color: 'gray', title: 'Chờ', content: 'Giá tự do lịch sử của Lào, Burundi, Mozambique, Myanmar: P.ĐTTC cho biết có lưu hay không.' },
        ]} />
      </Card>
    </>
  );
}
